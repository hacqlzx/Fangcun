/**
 * scrcpy 协议编解码：流解析器、控制消息与 Android keycode。
 * 版本号与标志位必须与服务端完全一致，协议本身不保证向前兼容。
 */

import type { PhoneCodec } from '@fangcun/contracts'

/** 服务端与客户端必须完全一致的版本号（scrcpy 协议不保证兼容）。 */
export const SCRCPY_SERVER_VERSION = '5.0.1'

/** 12 字节包头里的三个标志位；最高位 63 表示会话包，其余位是时间戳。 */
export const PACKET_FLAG_SESSION = 1n << 63n
export const PACKET_FLAG_CONFIG = 1n << 62n
export const PACKET_FLAG_KEY_FRAME = 1n << 61n
export const PTS_MASK = (1n << 61n) - 1n

const HEADER_LENGTH = 12
const DEVICE_NAME_LENGTH = 64

const VIDEO_CODEC_IDS: Record<number, PhoneCodec> = {
  1748121140: 'h264',
  1748121141: 'h265',
  6387249: 'av1',
}

const AUDIO_CODEC_IDS: Record<number, PhoneAudioCodec> = {
  1869641075: 'opus',
  6381923: 'aac',
  1718378851: 'flac',
  7496055: 'raw',
}

export type PhoneAudioCodec = 'opus' | 'aac' | 'flac' | 'raw'

/** 0 表示服务端主动禁用音频（例如设备不支持采集），不是致命错误。 */
export type AudioStreamCodec = PhoneAudioCodec | 'disabled'

/** 视频编码 id → 契约里的编码名；未知返回 null。 */
export function parseVideoCodecId(value: number): PhoneCodec | null {
  return VIDEO_CODEC_IDS[value] ?? null
}

/** 音频编码 id → 编码名；0 表示服务端主动禁用音频。 */
export function parseAudioCodecId(value: number): AudioStreamCodec | null {
  if (value === 0) return 'disabled'
  return AUDIO_CODEC_IDS[value] ?? null
}

export interface MediaPacket {
  readonly ptsUs: number
  readonly config: boolean
  readonly key: boolean
  readonly data: Buffer
}

export type VideoStreamEvent =
  | { readonly type: 'meta'; readonly deviceName: string }
  | { readonly type: 'codec'; readonly codec: PhoneCodec }
  | { readonly type: 'session'; readonly width: number; readonly height: number }
  | ({ readonly type: 'packet' } & MediaPacket)

export type AudioStreamEvent =
  | { readonly type: 'meta'; readonly deviceName: string }
  | { readonly type: 'codec'; readonly codec: AudioStreamCodec }
  | ({ readonly type: 'packet' } & MediaPacket)

interface PacketHeader {
  readonly size: number
  readonly ptsUs: number
  readonly config: boolean
  readonly key: boolean
}

/** 解析 12 字节头；会话包（最高位为 1）返回宽高，不在这里处理。 */
export function parsePacketHeader(header: Uint8Array): PacketHeader {
  if (header.length < HEADER_LENGTH) throw new Error('包头长度不足')
  const view = Buffer.from(header.buffer, header.byteOffset, HEADER_LENGTH)
  const ptsAndFlags = view.readBigUInt64BE(0)
  const config = (ptsAndFlags & PACKET_FLAG_CONFIG) !== 0n
  const key = (ptsAndFlags & PACKET_FLAG_KEY_FRAME) !== 0n
  const ptsUs = Number(ptsAndFlags & PTS_MASK)
  const size = view.readUInt32BE(8)
  return { size, ptsUs, config, key }
}

/** 会话包头最高位为 1；视频流据此区分分辨率包与媒体包。 */
export function isSessionHeader(header: Uint8Array): boolean {
  return header.length > 0 && ((header[0] ?? 0) & 0x80) !== 0
}

/** 会话包记录当前视频宽高（字节 4–7 与 8–11）。 */
export function parseSessionHeader(header: Uint8Array): { width: number; height: number } {
  const view = Buffer.from(header.buffer, header.byteOffset, HEADER_LENGTH)
  return { width: view.readUInt32BE(4), height: view.readUInt32BE(8) }
}

/** 设备名是固定 64 字节、NUL 结尾的 UTF-8。 */
export function parseDeviceName(raw: Uint8Array): string {
  const text = Buffer.from(raw).toString('utf8')
  const end = text.indexOf('\0')
  return (end === -1 ? text : text.slice(0, end)).trim()
}

function readCodecId(raw: Uint8Array): number {
  return Buffer.from(raw).readUInt32BE(0)
}

/**
 * 视频流解析器：dummy（仅 forward 隧道）→ 64 字节设备名 → 4 字节编码 id →
 * 12 字节包头。会话包携带分辨率，其余是编码数据包。
 */
export class VideoStreamParser {
  private buffer: Buffer = Buffer.alloc(0)
  private phase: 'dummy' | 'meta' | 'codec' | 'header'
  private pendingHeader: Uint8Array | null = null

  constructor(tunnelForward: boolean) {
    this.phase = tunnelForward ? 'dummy' : 'meta'
  }

  push(chunk: Buffer): VideoStreamEvent[] {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])
    const events: VideoStreamEvent[] = []
    for (;;) {
      if (this.phase === 'dummy') {
        if (this.buffer.length < 1) break
        this.buffer = this.buffer.subarray(1)
        this.phase = 'meta'
        continue
      }
      if (this.phase === 'meta') {
        if (this.buffer.length < DEVICE_NAME_LENGTH) break
        events.push({
          type: 'meta',
          deviceName: parseDeviceName(this.buffer.subarray(0, DEVICE_NAME_LENGTH)),
        })
        this.buffer = this.buffer.subarray(DEVICE_NAME_LENGTH)
        this.phase = 'codec'
        continue
      }
      if (this.phase === 'codec') {
        if (this.buffer.length < 4) break
        const codec = parseVideoCodecId(readCodecId(this.buffer.subarray(0, 4)))
        this.buffer = this.buffer.subarray(4)
        if (codec === null) throw new Error('服务端返回了未知的视频编码')
        events.push({ type: 'codec', codec })
        this.phase = 'header'
        continue
      }
      if (this.pendingHeader === null) {
        if (this.buffer.length < HEADER_LENGTH) break
        const header = this.buffer.subarray(0, HEADER_LENGTH)
        this.buffer = this.buffer.subarray(HEADER_LENGTH)
        if (isSessionHeader(header)) {
          const { width, height } = parseSessionHeader(header)
          events.push({ type: 'session', width, height })
          continue
        }
        this.pendingHeader = Buffer.from(header)
        continue
      }
      const { size, ptsUs, config, key } = parsePacketHeader(this.pendingHeader)
      if (size > 16 * 1024 * 1024) throw new Error('服务端返回了过大的视频包')
      if (this.buffer.length < size) break
      const data = this.buffer.subarray(0, size)
      this.buffer = this.buffer.subarray(size)
      this.pendingHeader = null
      events.push({ type: 'packet', ptsUs, config, key, data })
    }
    return events
  }
}

/** 音频流解析器：dummy → 设备名 → 编码 id（0 = 被禁用）→ 12 字节包。 */
export class AudioStreamParser {
  private buffer: Buffer = Buffer.alloc(0)
  private phase: 'dummy' | 'meta' | 'codec' | 'header'
  private pendingHeader: Uint8Array | null = null

  constructor(tunnelForward: boolean) {
    this.phase = tunnelForward ? 'dummy' : 'meta'
  }

  push(chunk: Buffer): AudioStreamEvent[] {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])
    const events: AudioStreamEvent[] = []
    for (;;) {
      if (this.phase === 'dummy') {
        if (this.buffer.length < 1) break
        this.buffer = this.buffer.subarray(1)
        this.phase = 'meta'
        continue
      }
      if (this.phase === 'meta') {
        if (this.buffer.length < DEVICE_NAME_LENGTH) break
        events.push({
          type: 'meta',
          deviceName: parseDeviceName(this.buffer.subarray(0, DEVICE_NAME_LENGTH)),
        })
        this.buffer = this.buffer.subarray(DEVICE_NAME_LENGTH)
        this.phase = 'codec'
        continue
      }
      if (this.phase === 'codec') {
        if (this.buffer.length < 4) break
        const codec = parseAudioCodecId(readCodecId(this.buffer.subarray(0, 4)))
        this.buffer = this.buffer.subarray(4)
        if (codec === null) throw new Error('服务端返回了未知的音频编码')
        events.push({ type: 'codec', codec })
        this.phase = 'header'
        continue
      }
      if (this.pendingHeader === null) {
        if (this.buffer.length < HEADER_LENGTH) break
        this.pendingHeader = Buffer.from(this.buffer.subarray(0, HEADER_LENGTH))
        this.buffer = this.buffer.subarray(HEADER_LENGTH)
        continue
      }
      const { size, ptsUs, config, key } = parsePacketHeader(this.pendingHeader)
      if (size > 4 * 1024 * 1024) throw new Error('服务端返回了过大的音频包')
      if (this.buffer.length < size) break
      const data = this.buffer.subarray(0, size)
      this.buffer = this.buffer.subarray(size)
      this.pendingHeader = null
      events.push({ type: 'packet', ptsUs, config, key, data })
    }
    return events
  }
}

/** 键位到 Android keycode 的固定映射；`wake` 不在表里，走 adb 单独处理。 */
export const ANDROID_KEYCODE = {
  home: 3,
  back: 4,
  wakeup: 224,
  power: 26,
  appSwitch: 187,
  volumeUp: 24,
  volumeDown: 25,
  enter: 66,
  del: 67,
  forwardDel: 112,
  tab: 61,
  escape: 111,
  space: 62,
  moveHome: 122,
  moveEnd: 123,
  arrowUp: 19,
  arrowDown: 20,
  arrowLeft: 21,
  arrowRight: 22,
} as const

/** 触摸动作码，与 scrcpy 控制协议的 MotionEvent action 一致。 */
export const ACTION_DOWN = 0
export const ACTION_UP = 1
export const ACTION_MOVE = 2

/** 触摸位置使用 32 位有符号、屏幕尺寸 16 位无符号；压力量化为 0–65535。 */
export function touchMessage(options: {
  readonly action: number
  readonly pointerId?: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly pressure?: number
  readonly actionButton?: number
  readonly buttons?: number
}): Buffer {
  const buffer = Buffer.alloc(32)
  buffer.writeUInt8(2, 0)
  buffer.writeUInt8(options.action & 0xff, 1)
  buffer.writeBigUInt64BE(BigInt.asUintN(64, BigInt(options.pointerId ?? -1)), 2)
  buffer.writeInt32BE(Math.round(options.x), 10)
  buffer.writeInt32BE(Math.round(options.y), 14)
  buffer.writeUInt16BE(Math.min(0xffff, Math.max(1, Math.round(options.width))), 18)
  buffer.writeUInt16BE(Math.min(0xffff, Math.max(1, Math.round(options.height))), 20)
  const pressure = Math.min(1, Math.max(0, options.pressure ?? 1))
  buffer.writeUInt16BE(Math.round(pressure * 0xffff), 22)
  buffer.writeUInt32BE(options.actionButton ?? 1, 24)
  buffer.writeUInt32BE(options.buttons ?? 1, 28)
  return buffer
}

/** 滚轮量按 scrcpy 的定点表示编码（-16..16 映射到 i16）。 */
export function scrollMessage(options: {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly dx: number
  readonly dy: number
  readonly buttons?: number
}): Buffer {
  const buffer = Buffer.alloc(21)
  buffer.writeUInt8(3, 0)
  buffer.writeInt32BE(Math.round(options.x), 1)
  buffer.writeInt32BE(Math.round(options.y), 5)
  buffer.writeUInt16BE(Math.min(0xffff, Math.max(1, Math.round(options.width))), 9)
  buffer.writeUInt16BE(Math.min(0xffff, Math.max(1, Math.round(options.height))), 11)
  const encodeScroll = (value: number) =>
    Math.max(-32768, Math.min(32767, Math.round(value * 2048)))
  buffer.writeInt16BE(encodeScroll(options.dx), 13)
  buffer.writeInt16BE(encodeScroll(options.dy), 15)
  buffer.writeUInt32BE(options.buttons ?? 0, 17)
  return buffer
}

/** 控制消息类型 0：按键动作 + keycode，按下与抬起各发一条。 */
export function keycodeMessage(action: number, keycode: number, repeat = 0, metastate = 0): Buffer {
  const buffer = Buffer.alloc(14)
  buffer.writeUInt8(0, 0)
  buffer.writeUInt8(action & 0xff, 1)
  buffer.writeUInt32BE(keycode, 2)
  buffer.writeUInt32BE(repeat, 6)
  buffer.writeUInt32BE(metastate, 10)
  return buffer
}

/** 控制消息类型 1：注入 UTF-8 文本（仅 ASCII 可靠）。 */
export function textMessage(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8')
  const buffer = Buffer.alloc(5 + payload.length)
  buffer.writeUInt8(1, 0)
  buffer.writeUInt32BE(payload.length, 1)
  payload.copy(buffer, 5)
  return buffer
}

/**
 * scrcpy 的文本注入走设备 KeyCharacterMap，中文/emoji 等非 ASCII 字符会被丢弃；
 * 这些字符改走「写设备剪贴板 + 粘贴」，与用户手动 Ctrl+V 等价。
 */
export function canInjectTextDirectly(text: string): boolean {
  return /^[\t\n\r\x20-\x7e]*$/.test(text)
}

/** 控制消息类型 4：BACK 或点亮屏幕。 */
export function backOrScreenOnMessage(action: number): Buffer {
  return Buffer.from([4, action & 0xff])
}

/** 控制消息类型 10：设置显示电源（熄屏 / 亮屏）。 */
export function setDisplayPowerMessage(on: boolean): Buffer {
  return Buffer.from([10, on ? 1 : 0])
}

/** 控制消息类型 17：请求服务端重发关键帧（新窗口接入时用）。 */
export function resetVideoMessage(): Buffer {
  return Buffer.from([17])
}

/** 控制消息类型 11：请求设备旋转屏幕（横竖屏切换）。 */
export function rotateDeviceMessage(): Buffer {
  return Buffer.from([11])
}

/** 控制消息类型 9：写设备剪贴板；`paste` 为真时服务端会触发粘贴。 */
export function setClipboardMessage(sequence: bigint, text: string, paste: boolean): Buffer {
  const payload = Buffer.from(text, 'utf8')
  const buffer = Buffer.alloc(14 + payload.length)
  buffer.writeUInt8(9, 0)
  buffer.writeBigUInt64BE(sequence, 1)
  buffer.writeUInt8(paste ? 1 : 0, 9)
  buffer.writeUInt32BE(payload.length, 10)
  payload.copy(buffer, 14)
  return buffer
}

/** 剪贴板复制键，scrcpy 协议里固定为 1。 */
export const COPY_KEY_COPY = 1

/** 控制消息类型 8：读取设备剪贴板。 */
export function getClipboardMessage(copyKey = COPY_KEY_COPY): Buffer {
  return Buffer.from([8, copyKey])
}

/**
 * 设备 → 客户端的反向控制消息：剪贴板内容、粘贴回执与 UHID 输出。
 * 客户端只关心剪贴板；UHID 输出照常解析是为了不破坏后续消息的边界。
 */
export type DeviceMessage =
  | { readonly type: 'clipboard'; readonly sequence: bigint; readonly text: string }
  | { readonly type: 'clipboard-ack'; readonly sequence: bigint }
  | { readonly type: 'uhid-output'; readonly id: number; readonly data: Uint8Array }

const DEVICE_MESSAGE_CLIPBOARD = 0
const DEVICE_MESSAGE_ACK_CLIPBOARD = 1
const DEVICE_MESSAGE_UHID_OUTPUT = 2
const MAX_CLIPBOARD_BYTES = 4 * 1024 * 1024

/**
 * 控制通道反向消息解析器：类型字节 + 定长字段，数据不足时留在缓冲区等下一块。
 * 未知类型无法推算长度，直接抛错，由调用方停止解析（协议版本不一致）。
 */
export class DeviceMessageParser {
  private buffer: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): DeviceMessage[] {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])
    const messages: DeviceMessage[] = []
    for (;;) {
      const type = this.buffer[0]
      if (type === undefined) break
      if (type === DEVICE_MESSAGE_CLIPBOARD) {
        if (this.buffer.length < 13) break
        const length = this.buffer.readUInt32BE(9)
        if (length > MAX_CLIPBOARD_BYTES) throw new Error('服务端返回了过大的剪贴板内容')
        if (this.buffer.length < 13 + length) break
        const sequence = this.buffer.readBigUInt64BE(1)
        const text = this.buffer.subarray(13, 13 + length).toString('utf8')
        this.buffer = this.buffer.subarray(13 + length)
        messages.push({ type: 'clipboard', sequence, text })
        continue
      }
      if (type === DEVICE_MESSAGE_ACK_CLIPBOARD) {
        if (this.buffer.length < 9) break
        const sequence = this.buffer.readBigUInt64BE(1)
        this.buffer = this.buffer.subarray(9)
        messages.push({ type: 'clipboard-ack', sequence })
        continue
      }
      if (type === DEVICE_MESSAGE_UHID_OUTPUT) {
        if (this.buffer.length < 5) break
        const id = this.buffer.readUInt16BE(1)
        const size = this.buffer.readUInt16BE(3)
        if (this.buffer.length < 5 + size) break
        const data = this.buffer.subarray(5, 5 + size)
        this.buffer = this.buffer.subarray(5 + size)
        messages.push({ type: 'uhid-output', id, data })
        continue
      }
      throw new Error(`未知的控制消息类型 ${type}`)
    }
    return messages
  }
}
