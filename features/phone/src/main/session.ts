/**
 * scrcpy 会话层：adb forward + 设备端 server 进程 + socket 解析。
 * 视频会话带一条控制通道，音频会话只有数据通道；两者共用 Tunnel 的清理流程。
 */

import { connect, createServer, type Socket } from 'node:net'
import type { PhoneCodec, PhoneVideoSize } from '@fangcun/contracts'
import { log } from '@fangcun/platform'
import {
  addForward,
  killRemoteServer,
  removeForward,
  type ServerProcess,
  startServerProcess,
} from './adb'
import { audioServerOptions, newScid, type Scid, videoServerOptions } from './options'
import {
  type AudioStreamCodec,
  AudioStreamParser,
  DeviceMessageParser,
  type MediaPacket,
  type PhoneAudioCodec,
  resetVideoMessage,
  setDisplayPowerMessage,
  VideoStreamParser,
} from './protocol'

const CONNECT_TIMEOUT_MS = 4000
const SERVER_READY_TIMEOUT_MS = 8000
const FIRST_FRAME_TIMEOUT_MS = 15_000

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

function connectSocket(port: number, timeoutMs = CONNECT_TIMEOUT_MS): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port })
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new Error('连接投屏通道超时'))
    }, timeoutMs)
    socket.once('connect', () => {
      clearTimeout(timer)
      socket.setNoDelay(true)
      resolve(socket)
    })
    socket.once('error', (error) => {
      clearTimeout(timer)
      socket.destroy()
      reject(error)
    })
  })
}

/** 一次 adb forward + 设备端 server 进程 + N 条 socket 的公共封装。 */
class Tunnel {
  port = 0
  server: ServerProcess | null = null
  sockets: Socket[] = []
  private closed = false

  constructor(
    private readonly adbPath: string,
    private readonly serial: string,
    private readonly options: readonly string[],
    readonly scid: Scid,
  ) {}

  get logs(): readonly string[] {
    return this.server?.logs ?? []
  }

  async open(socketCount: number): Promise<Socket[]> {
    try {
      this.port = await freePort()
      await addForward(this.adbPath, this.serial, this.port, this.scid.socketName)
      this.server = startServerProcess(this.adbPath, this.serial, this.options)
      await this.waitReady()
      // 服务端在 "Device:" 之后才创建 LocalServerSocket；留一点余量，避免被 adb forward 立刻拒绝。
      await delay(350)
      const sockets: Socket[] = []
      for (let index = 0; index < socketCount; index += 1) {
        sockets.push(await connectSocket(this.port))
      }
      this.sockets = sockets
      return sockets
    } catch (error) {
      await this.close()
      throw error
    }
  }

  private async waitReady(): Promise<void> {
    const started = Date.now()
    while (Date.now() - started < SERVER_READY_TIMEOUT_MS) {
      if (this.server === null) throw new Error('投屏服务未启动')
      if (this.server.logs.some((line) => line.includes('Device:'))) return
      if (this.server.child.exitCode !== null) break
      await delay(80)
    }
    const logs = this.logs.join('\n')
    throw new Error(logs !== '' ? logs : '投屏服务启动失败')
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    for (const socket of this.sockets) socket.destroy()
    this.sockets = []
    if (this.server !== null) {
      const exited = this.server.exited
      this.server.child.kill()
      await Promise.race([exited, delay(1200)])
      this.server = null
    }
    if (this.port !== 0) await removeForward(this.adbPath, this.serial, this.port)
    await killRemoteServer(this.adbPath, this.serial, this.scid.hex)
  }
}

export interface VideoSessionHandlers {
  readonly onCodec: (codec: PhoneCodec) => void
  readonly onSession: (size: PhoneVideoSize) => void
  readonly onPacket: (packet: MediaPacket) => void
  /** 设备剪贴板变化（clipboard_autosync 推送），用于同步到电脑。 */
  readonly onClipboard: (text: string) => void
  readonly onExit: (error: Error | null) => void
}

/** 一次视频投屏：等待首帧后进入 streaming，控制通道负责输入与屏幕电源。 */
export class VideoSession {
  private tunnel: Tunnel | null = null
  private parser: VideoStreamParser | null = null
  private control: Socket | null = null
  private stopping = false
  private firstFrameSeen = false
  private firstFrameWaiter: {
    resolve: () => void
    reject: (error: Error) => void
  } | null = null
  codec: PhoneCodec | null = null
  size: PhoneVideoSize | null = null

  constructor(
    private readonly adbPath: string,
    private readonly serial: string,
    private readonly settings: Parameters<typeof videoServerOptions>[0],
    private readonly handlers: VideoSessionHandlers,
  ) {}

  async start(): Promise<void> {
    this.stopping = false
    this.firstFrameSeen = false
    this.codec = null
    this.size = null
    this.parser = new VideoStreamParser(true)
    const scid = newScid()
    const tunnel = new Tunnel(
      this.adbPath,
      this.serial,
      videoServerOptions(this.settings, scid),
      scid,
    )
    this.tunnel = tunnel
    const sockets = await tunnel.open(2)
    const [videoSocket, controlSocket] = sockets
    if (videoSocket === undefined || controlSocket === undefined) {
      throw new Error('投屏通道不完整')
    }
    this.control = controlSocket
    videoSocket.on('data', (chunk: Buffer) => this.handleChunk(chunk))
    videoSocket.on('close', () => this.fail(new Error('投屏画面通道已关闭')))
    videoSocket.on('error', (error) => this.fail(error))
    controlSocket.on('error', (error) => this.fail(error))
    // 控制通道是双向的：设备把剪贴板变化写回来，解析失败只停回执，不影响画面。
    const replyParser = new DeviceMessageParser()
    let repliesBroken = false
    controlSocket.on('data', (chunk: Buffer) => {
      if (repliesBroken) return
      try {
        for (const message of replyParser.push(chunk)) {
          if (message.type === 'clipboard') this.handlers.onClipboard(message.text)
        }
      } catch (error) {
        repliesBroken = true
        log('phone', '控制通道回执解析失败', {
          serial: this.serial,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    })
    await this.waitForFirstFrame()
  }

  private handleChunk(chunk: Buffer): void {
    if (this.parser === null) return
    let events: ReturnType<VideoStreamParser['push']>
    try {
      events = this.parser.push(chunk)
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)))
      return
    }
    for (const event of events) {
      if (event.type === 'codec') {
        this.codec = event.codec
        this.handlers.onCodec(event.codec)
      } else if (event.type === 'session') {
        this.size = { width: event.width, height: event.height }
        this.handlers.onSession(this.size)
      } else if (event.type === 'packet') {
        this.handlers.onPacket({
          ptsUs: event.ptsUs,
          config: event.config,
          key: event.key,
          data: event.data,
        })
        if (!this.firstFrameSeen && event.key && !event.config) {
          this.firstFrameSeen = true
          this.firstFrameWaiter?.resolve()
          this.firstFrameWaiter = null
        }
      }
    }
  }

  private waitForFirstFrame(): Promise<void> {
    if (this.firstFrameSeen) return Promise.resolve()
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error('等待手机画面超时')
        this.firstFrameWaiter = null
        this.fail(error)
        reject(error)
      }, FIRST_FRAME_TIMEOUT_MS)
      this.firstFrameWaiter = {
        resolve: () => {
          clearTimeout(timer)
          resolve()
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      }
    })
  }

  private fail(error: Error): void {
    if (this.stopping) return
    this.stopping = true
    this.firstFrameWaiter?.reject(error)
    this.firstFrameWaiter = null
    this.handlers.onExit(error)
  }

  get logs(): readonly string[] {
    return this.tunnel?.logs ?? []
  }

  send(message: Buffer): void {
    if (this.control === null || this.control.destroyed) return
    this.control.write(message)
  }

  setScreenPower(on: boolean): void {
    this.send(setDisplayPowerMessage(on))
  }

  /** 请求关键帧（新窗口接入时用）：服务端会重发会话包 + 配置 + 关键帧。 */
  requestKeyframe(): void {
    this.send(resetVideoMessage())
  }

  async stop(): Promise<void> {
    this.stopping = true
    this.firstFrameWaiter?.reject(new Error('投屏已停止'))
    this.firstFrameWaiter = null
    const tunnel = this.tunnel
    this.tunnel = null
    this.control = null
    this.parser = null
    if (tunnel !== null) await tunnel.close()
  }
}

export interface AudioSessionHandlers {
  readonly onCodec: (codec: AudioStreamCodec) => void
  readonly onPacket: (packet: MediaPacket) => void
  readonly onExit: (error: Error | null) => void
}

/** 独立音频会话：等服务端回报编码 id，`disabled` 表示设备侧禁用采集。 */
export class AudioSession {
  private tunnel: Tunnel | null = null
  private parser: AudioStreamParser | null = null
  private socket: Socket | null = null
  private stopping = false
  private codecSeen = false
  private codecWaiter: {
    resolve: () => void
    reject: (error: Error) => void
  } | null = null
  codec: PhoneAudioCodec | null = null

  constructor(
    private readonly adbPath: string,
    private readonly serial: string,
    private readonly handlers: AudioSessionHandlers,
  ) {}

  async start(): Promise<void> {
    this.stopping = false
    this.parser = new AudioStreamParser(true)
    const scid = newScid()
    const tunnel = new Tunnel(this.adbPath, this.serial, audioServerOptions(scid), scid)
    this.tunnel = tunnel
    const sockets = await tunnel.open(1)
    const [socket] = sockets
    if (socket === undefined) throw new Error('音频通道不完整')
    this.socket = socket
    socket.on('data', (chunk: Buffer) => this.handleChunk(chunk))
    socket.on('close', () => this.fail(new Error('音频通道已关闭')))
    socket.on('error', (error) => this.fail(error))
    await this.waitForCodec()
  }

  private waitForCodec(): Promise<void> {
    if (this.codecSeen) return Promise.resolve()
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error('等待音频通道超时')
        this.codecWaiter = null
        this.fail(error)
        reject(error)
      }, FIRST_FRAME_TIMEOUT_MS)
      this.codecWaiter = {
        resolve: () => {
          clearTimeout(timer)
          resolve()
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      }
    })
  }

  private handleChunk(chunk: Buffer): void {
    if (this.parser === null) return
    let events: ReturnType<AudioStreamParser['push']>
    try {
      events = this.parser.push(chunk)
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)))
      return
    }
    for (const event of events) {
      if (event.type === 'codec') {
        this.codec = event.codec === 'disabled' ? null : event.codec
        this.codecSeen = true
        this.handlers.onCodec(event.codec)
        this.codecWaiter?.resolve()
        this.codecWaiter = null
      } else if (event.type === 'packet') {
        this.handlers.onPacket({
          ptsUs: event.ptsUs,
          config: event.config,
          key: event.key,
          data: event.data,
        })
      }
    }
  }

  private fail(error: Error): void {
    if (this.stopping) return
    this.stopping = true
    this.codecWaiter?.reject(error)
    this.codecWaiter = null
    this.handlers.onExit(error)
  }

  get logs(): readonly string[] {
    return this.tunnel?.logs ?? []
  }

  async stop(): Promise<void> {
    this.stopping = true
    this.codecWaiter?.reject(new Error('音频已停止'))
    this.codecWaiter = null
    const tunnel = this.tunnel
    this.tunnel = null
    this.parser = null
    this.socket?.destroy()
    this.socket = null
    if (tunnel !== null) await tunnel.close()
  }
}
