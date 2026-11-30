/**
 * 手机控制主进程服务：设备发现、按设备画质、内嵌视频会话、独立音频会话、
 * 剪贴板同步、拖入文件传输、小窗搬运与快捷操作。
 *
 * 视频与会话解耦：同一个 scrcpy-server 视频会话只负责编码与控制，
 * 画面数据按当前查看窗口路由；音频是独立 server 进程，开关不影响画面。
 */

import { mkdir, writeFile } from 'node:fs/promises'
import type {
  PhoneCodec,
  PhoneDevice,
  PhoneDiagnostics,
  PhoneErrorCode,
  PhoneInput,
  PhoneKey,
  PhoneNotice,
  PhonePushFileResult,
  PhoneResult,
  PhoneRuntimeStatus,
  PhoneSession,
  PhoneVideoSettings,
  PhoneVideoSize,
  PhoneViewerKind,
  PhoneViewerState,
  PhoneVoidResult,
} from '@fangcun/contracts'
import {
  phoneChannels,
  phoneErrorText,
  phoneFail,
  phoneNoticeSchema,
  phoneOk,
  phonePopoutChangedSchema,
  phoneSessionSchema,
} from '@fangcun/contracts'
import { emit } from '@fangcun/ipc/main'
import { configPath, log, readConfigAt, writeConfigAt } from '@fangcun/platform'
import type { WebContents } from 'electron'
import { clipboard, shell } from 'electron'
import {
  connectAdb,
  listAdbDevices,
  listMdnsEndpoints,
  pushServer,
  removeDeviceServer,
  restartAdbServer,
  sendKeyevent,
  wakeDevice,
  withDisconnectedDevices,
} from './adb'
import { collectPhoneDiagnostics, probeWindowsUsbDevices } from './diagnostics'
import { pushFilesToDevice } from './files'
import { PopoutManager } from './popout'
import {
  ACTION_DOWN,
  ACTION_MOVE,
  ACTION_UP,
  ANDROID_KEYCODE,
  canInjectTextDirectly,
  keycodeMessage,
  rotateDeviceMessage,
  scrollMessage,
  setClipboardMessage,
  textMessage,
  touchMessage,
} from './protocol'
import { detectRuntime } from './runtime'
import { AudioSession, VideoSession } from './session'
import { idleSessionSnapshot, sessionSnapshotOf } from './session-view'
import {
  deviceKey,
  loadVideoSettings,
  PhoneSettingsError,
  saveVideoSettings,
  type VideoSettingsIo,
} from './settings'
import { normalizeWifiEndpoint, scanLanForAdb } from './wireless'

export interface AudioSink {
  start(serial: string): void
  stop(serial: string): void
  packet(serial: string, ptsUs: number, data: Uint8Array): void
}

export interface PhoneServiceOptions {
  readonly runtime?: PhoneRuntimeStatus
  readonly io?: VideoSettingsIo
  readonly audioSink?: AudioSink
  readonly popoutPaths?: {
    readonly preloadPath: string
    readonly rendererFile: string
    readonly devUrl: string | undefined
  }
  readonly showMainWindow?: () => void
  readonly navigateToPhone?: () => void
  readonly isQuitting?: () => boolean
}

interface SessionRecord {
  readonly serial: string
  state: PhoneSession['state']
  settings: PhoneVideoSettings
  video: VideoSession | null
  audio: AudioSession | null
  videoSize: PhoneVideoSize | null
  codec: PhoneCodec | null
  screenOff: boolean
  audioEnabled: boolean
  audioRunning: boolean
  audioStarting: boolean
  message: string | undefined
  lastLogs: string[]
  busy: boolean
  pasteSequence: bigint
  /** 最近一次由电脑写入设备的剪贴板文本，用来识别回执、避免来回覆盖。 */
  lastClipboardText: string
  viewer: WebContents | null
  popoutOpen: boolean
  stopRequested: boolean
  generation: number
}

const KEYCODES: Record<Exclude<PhoneKey, 'wake'>, number> = {
  back: ANDROID_KEYCODE.back,
  home: ANDROID_KEYCODE.home,
  'app-switch': ANDROID_KEYCODE.appSwitch,
  'volume-up': ANDROID_KEYCODE.volumeUp,
  'volume-down': ANDROID_KEYCODE.volumeDown,
  enter: ANDROID_KEYCODE.enter,
  del: ANDROID_KEYCODE.del,
  'forward-del': ANDROID_KEYCODE.forwardDel,
  tab: ANDROID_KEYCODE.tab,
  escape: ANDROID_KEYCODE.escape,
  space: ANDROID_KEYCODE.space,
  'move-home': ANDROID_KEYCODE.moveHome,
  'move-end': ANDROID_KEYCODE.moveEnd,
  'arrow-up': ANDROID_KEYCODE.arrowUp,
  'arrow-down': ANDROID_KEYCODE.arrowDown,
  'arrow-left': ANDROID_KEYCODE.arrowLeft,
  'arrow-right': ANDROID_KEYCODE.arrowRight,
  power: ANDROID_KEYCODE.power,
}

function failureOf(error: unknown, fallback: PhoneErrorCode) {
  if (error instanceof PhoneSettingsError) return phoneFail('SETTINGS_WRITE_FAILED', error.message)
  const detail = error instanceof Error ? error.message : undefined
  return phoneFail(fallback, detail)
}

/**
 * 手机控制主进程服务：广告（adb）设备发现、按设备画质、内嵌视频会话、
 * 独立音频会话、剪贴板同步、文件推送、小窗搬运与快捷操作。
 *
 * 视频与会话解耦：同一个 scrcpy-server 视频会话只负责编码与控制，
 * 画面数据按当前查看窗口路由；音频是独立 server 进程，开关不影响画面。
 */
export class PhoneService {
  private readonly runtimeStatus: PhoneRuntimeStatus
  private readonly io: VideoSettingsIo
  private readonly audioSink: AudioSink | null
  private readonly popout: PopoutManager | null
  private readonly showMainWindow: () => void
  private readonly navigateToPhone: () => void
  private readonly sessions = new Map<string, SessionRecord>()
  private readonly friendlyNames = new Map<string, string>()
  private readonly hardwareIds = new Map<string, string>()
  private readonly pushed = new Map<string, Promise<void>>()
  private readonly stopTimers = new Map<string, NodeJS.Timeout>()
  /** 无线端点失败退避：10 秒内不重复 connect。 */
  private readonly wifiBackoff = new Map<string, number>()
  /** 用户手动连接过或扫描命中的端点，后续轮询会尝试重连。 */
  private readonly manualEndpoints = new Set<string>()
  /** 最近一次看到的设备信息，用于设备消失后仍能显示名称与连接方式。 */
  private readonly knownDevices = new Map<string, PhoneDevice>()
  /** 开过投屏的设备（旧版「面板」）：从列表消失后保留一条「已断开」。 */
  private readonly panelSerials = new Set<string>()
  private discoveryInFlight: Promise<PhoneResult<PhoneDevice[]>> | null = null
  private devices: PhoneDevice[] = []
  /** 最近一次 adb 实际返回的全部端点（含被 USB 合并掉的无线端点），用于会话保活判断。 */
  private discoveredDevices: PhoneDevice[] = []
  /** Windows USB 观察缓存：adb 空列表时用来判断「有 ADB 接口但 daemon 没接上」。 */
  private usbProbeAt = 0
  private usbProbeNames: string[] = []
  /** 自动重启 adb daemon 的节流时间戳。 */
  private lastAdbRestartAt = 0

  constructor(options: PhoneServiceOptions = {}) {
    this.runtimeStatus = options.runtime ?? detectRuntime()
    this.io = options.io ?? {
      read: (relativePath) => readConfigAt<unknown>(relativePath, null),
      write: (relativePath, value) => writeConfigAt(relativePath, value),
    }
    this.audioSink = options.audioSink ?? null
    this.showMainWindow = options.showMainWindow ?? (() => undefined)
    this.navigateToPhone = options.navigateToPhone ?? (() => undefined)
    this.popout = options.popoutPaths
      ? new PopoutManager({
          preloadPath: options.popoutPaths.preloadPath,
          rendererFile: options.popoutPaths.rendererFile,
          devUrl: options.popoutPaths.devUrl,
          isQuitting: options.isQuitting ?? (() => false),
          onDock: (serial) => this.dockPopout(serial),
          onClosed: (serial) => {
            const record = this.sessions.get(serial)
            if (record === undefined) return
            record.popoutOpen = false
            this.emitSession(record)
            this.emitPopout(serial, false)
          },
        })
      : null
  }

  getRuntime(): PhoneRuntimeStatus {
    return this.runtimeStatus
  }

  /** 连接诊断：adb 原始输出 + Windows USB 观察，解释为什么列表为空。 */
  async diagnose(): Promise<PhoneResult<PhoneDiagnostics>> {
    try {
      return phoneOk(await collectPhoneDiagnostics(this.runtimeStatus.adbPath))
    } catch (error) {
      return failureOf(error, 'DISCOVERY_FAILED')
    }
  }

  /** 用户主动点「重启 ADB 服务」：清掉 daemon 与缓存后重新发现。 */
  async restartAdb(): Promise<PhoneVoidResult> {
    const adbPath = this.runtimeStatus.adbPath
    if (adbPath === null) return phoneFail('RUNTIME_MISSING', this.runtimeStatus.reason)
    try {
      await restartAdbServer(adbPath)
      this.friendlyNames.clear()
      this.hardwareIds.clear()
      return phoneOk()
    } catch (error) {
      return failureOf(error, 'DISCOVERY_FAILED')
    }
  }

  getDevices(): PhoneDevice[] {
    return this.devices
  }

  async listDevices(forceRefresh = false): Promise<PhoneResult<PhoneDevice[]>> {
    if (this.runtimeStatus.adbPath === null) {
      return phoneFail('DISCOVERY_FAILED', this.runtimeStatus.reason)
    }
    // 无线 connect / 网段扫描可能超过 3 秒轮询间隔：后台轮询复用进行中的结果，
    // 手动刷新等它结束后再完整扫一遍，避免请求叠加。
    const running = this.discoveryInFlight
    if (running !== null) {
      if (!forceRefresh) return running
      return running.then(() => this.startDiscovery(true))
    }
    return this.startDiscovery(forceRefresh)
  }

  private startDiscovery(forceRefresh: boolean): Promise<PhoneResult<PhoneDevice[]>> {
    const run = this.doListDevices(forceRefresh)
    this.discoveryInFlight = run
    return run.finally(() => {
      if (this.discoveryInFlight === run) this.discoveryInFlight = null
    })
  }

  private async doListDevices(forceRefresh: boolean): Promise<PhoneResult<PhoneDevice[]>> {
    const adbPath = this.runtimeStatus.adbPath
    if (adbPath === null) {
      return phoneFail('DISCOVERY_FAILED', this.runtimeStatus.reason)
    }
    try {
      if (forceRefresh) {
        this.friendlyNames.clear()
        this.hardwareIds.clear()
      }
      await this.connectKnownWifi(adbPath, forceRefresh)
      let discovered = await listAdbDevices({
        adbPath,
        friendlyNames: this.friendlyNames,
        hardwareIds: this.hardwareIds,
      })
      if (discovered.length === 0) {
        discovered = (await this.recoverStuckAdb(adbPath)) ?? discovered
      }
      for (const device of discovered) this.knownDevices.set(device.serial, device)
      this.discoveredDevices = discovered
      this.devices = withDisconnectedDevices(
        discovered,
        this.knownDevices,
        this.panelSerials,
        new Set(
          [...this.sessions.values()]
            .filter((record) => record.state !== 'idle' && record.state !== 'error')
            .map((record) => record.serial),
        ),
      )
      if (this.devices.length === 0 && this.sessions.size > 0) {
        log('phone', 'listDevices 返回空列表', { sessions: [...this.sessions.keys()] })
      }
      this.syncSessionsWithDevices()
      return phoneOk(this.devices)
    } catch (error) {
      return failureOf(error, 'DISCOVERY_FAILED')
    }
  }

  /**
   * Windows 已看到 ADB 接口、但 `adb devices` 一个设备都没有时，
   * 多半是上一轮 adb daemon 卡死（旧工具箱或其他工具残留的 server）。
   * 有投屏会话时不重启（会打断 forward），其余情况最多每 60 秒自动重启一次。
   */
  private async recoverStuckAdb(adbPath: string): Promise<PhoneDevice[] | null> {
    if (this.sessions.size > 0) return null
    if (Date.now() - this.lastAdbRestartAt < 60_000) return null
    const now = Date.now()
    if (now - this.usbProbeAt > 30_000) {
      this.usbProbeAt = now
      this.usbProbeNames = await probeWindowsUsbDevices()
    }
    if (!this.usbProbeNames.some((name) => /adb/i.test(name))) return null
    this.lastAdbRestartAt = Date.now()
    log('phone', '有 ADB 接口但没有设备，自动重启 adb 服务', { usb: this.usbProbeNames })
    try {
      await restartAdbServer(adbPath)
      return await listAdbDevices({
        adbPath,
        friendlyNames: this.friendlyNames,
        hardwareIds: this.hardwareIds,
      })
    } catch (error) {
      log('phone', '自动重启 adb 服务失败', { error: String(error) })
      return null
    }
  }

  /** 手动连接无线调试地址；成功后刷新设备列表。 */
  async connectWifi(address: string): Promise<PhoneResult<{ endpoint: string }>> {
    const adbPath = this.runtimeStatus.adbPath
    if (adbPath === null) return phoneFail('RUNTIME_MISSING', this.runtimeStatus.reason)
    const endpoint = normalizeWifiEndpoint(address)
    if (endpoint === null) return phoneFail('WIFI_ADDRESS_INVALID')
    const attempt = await connectAdb(adbPath, endpoint, 8000)
    if (!attempt.connected) return phoneFail('WIFI_CONNECT_FAILED', endpoint)
    this.manualEndpoints.add(endpoint)
    this.wifiBackoff.delete(endpoint)
    await this.listDevices(false)
    return phoneOk({ endpoint })
  }

  /**
   * 无线端点接入：mDNS 发现 + 历史无线设备 + 手动地址。
   * 后台轮询只做 connect（失败 10 秒退避）；手动刷新额外扫描本机网段 5555。
   */
  private async connectKnownWifi(adbPath: string, forceRefresh: boolean): Promise<void> {
    const candidates = new Set<string>(this.manualEndpoints)
    // 列表里被 USB 合并掉的无线端点也要继续重连，否则拔掉 USB 后无法自动回到无线。
    for (const device of this.knownDevices.values()) {
      if (device.connectionType === 'wifi') candidates.add(device.serial)
    }
    for (const endpoint of await listMdnsEndpoints(adbPath)) candidates.add(endpoint.endpoint)

    const ready = new Set(this.devices.filter((device) => device.isReady).map((d) => d.serial))
    const now = Date.now()
    const attempts: string[] = []
    for (const endpoint of candidates) {
      if (ready.has(endpoint)) {
        this.wifiBackoff.delete(endpoint)
        continue
      }
      const failedAt = this.wifiBackoff.get(endpoint)
      if (failedAt !== undefined && now - failedAt < 10_000) continue
      attempts.push(endpoint)
    }
    await Promise.all(
      attempts.map(async (endpoint) => {
        const attempt = await connectAdb(adbPath, endpoint, 5000)
        if (attempt.connected) this.wifiBackoff.delete(endpoint)
        else this.wifiBackoff.set(endpoint, Date.now())
      }),
    )

    if (!forceRefresh) return
    const hosts = await scanLanForAdb()
    const results = await Promise.all(
      hosts.map(async (host) => ({
        host,
        attempt: await connectAdb(adbPath, `${host}:5555`, 5000),
      })),
    )
    for (const { host, attempt } of results) {
      const endpoint = `${host}:5555`
      if (attempt.connected) {
        this.manualEndpoints.add(endpoint)
        this.wifiBackoff.delete(endpoint)
      } else {
        this.wifiBackoff.set(endpoint, Date.now())
      }
    }
  }

  getSessions(): PhoneSession[] {
    return [...this.sessions.values()].map((record) => sessionSnapshotOf(record))
  }

  async getSettings(serial: string): Promise<PhoneResult<PhoneVideoSettings>> {
    try {
      return phoneOk(await loadVideoSettings(this.io, serial))
    } catch (error) {
      return failureOf(error, 'SETTINGS_WRITE_FAILED')
    }
  }

  async saveSettings(
    serial: string,
    settings: PhoneVideoSettings,
  ): Promise<PhoneResult<PhoneVideoSettings>> {
    try {
      return phoneOk(await saveVideoSettings(this.io, serial, settings))
    } catch (error) {
      return failureOf(error, 'SETTINGS_WRITE_FAILED')
    }
  }

  async start(serial: string): Promise<PhoneResult<{ serial: string }>> {
    if (this.runtimeStatus.adbPath === null || this.runtimeStatus.serverPath === null) {
      return phoneFail('RUNTIME_MISSING', this.runtimeStatus.reason)
    }
    const existing = this.sessions.get(serial)
    if (
      existing !== undefined &&
      (existing.state === 'streaming' || existing.state === 'connecting')
    ) {
      return phoneOk({ serial })
    }
    if (existing !== undefined) await this.stop(serial, 'restart', false)

    const device = this.devices.find((item) => item.serial === serial)
    if (device !== undefined && !device.isReady) return phoneFail('DEVICE_NOT_READY')

    const settings = await loadVideoSettings(this.io, serial)
    const record = this.createRecord(serial, settings)
    this.sessions.set(serial, record)
    this.panelSerials.add(serial)
    log('phone', 'start', { serial, settings })
    this.emitSession(record)

    try {
      await this.ensureServerPushed(serial)
    } catch (error) {
      record.state = 'error'
      record.message = phoneErrorText.RUNTIME_MISSING
      this.emitSession(record)
      return failureOf(error, 'RUNTIME_MISSING')
    }

    const started = await this.startVideoWithFallback(record)
    if (!started) {
      return phoneFail(record.message?.includes('超时') ? 'START_TIMEOUT' : 'SESSION_EXITED')
    }
    if (record.settings.turnScreenOff) {
      record.screenOff = true
      record.video?.setScreenPower(false)
    }
    this.emitNotice({ serial, level: 'info', message: '投屏已连接' })
    if (record.audioEnabled) void this.startAudio(record)
    return phoneOk({ serial })
  }

  async startAll(): Promise<PhoneResult<{ started: string[] }>> {
    const started: string[] = []
    for (const device of this.devices) {
      if (!device.isReady) continue
      if (this.sessions.has(device.serial)) continue
      const result = await this.start(device.serial)
      if (result.ok) started.push(device.serial)
    }
    return phoneOk({ started })
  }

  async stop(serial: string, reason = 'user', removeRecord = true): Promise<PhoneVoidResult> {
    const record = this.sessions.get(serial)
    if (record === undefined) return phoneOk()
    log('phone', 'stop', { serial, reason })
    record.stopRequested = true
    this.clearStopTimer(serial)
    if (record.popoutOpen) this.closePopout(serial, false)

    const video = record.video
    if (record.screenOff) video?.setScreenPower(true)
    record.video = null
    record.generation += 1
    await Promise.allSettled([video?.stop(), this.stopAudio(record)])
    record.audio = null
    if (removeRecord && this.sessions.get(serial) === record) {
      this.sessions.delete(serial)
      emit(phoneChannels.sessionState, phoneSessionSchema, idleSessionSnapshot(serial))
    } else if (this.sessions.get(serial) === record) {
      record.state = 'idle'
      record.videoSize = null
      record.audioRunning = false
      this.emitSession(record)
    }
    if (reason === 'error') this.emitNotice({ serial, level: 'error', message: '投屏已断开' })
    return phoneOk()
  }

  async stopAll(): Promise<PhoneVoidResult> {
    for (const serial of [...this.sessions.keys()]) await this.stop(serial)
    return phoneOk()
  }

  async applyQuality(
    serial: string,
    settings: PhoneVideoSettings,
  ): Promise<PhoneResult<PhoneVideoSettings>> {
    let saved: PhoneVideoSettings
    try {
      saved = await saveVideoSettings(this.io, serial, settings)
    } catch (error) {
      return failureOf(error, 'SETTINGS_WRITE_FAILED')
    }
    const record = this.sessions.get(serial)
    if (record === undefined || record.state === 'idle' || record.state === 'error') {
      return phoneOk(saved)
    }
    record.settings = saved
    record.state = 'updating-quality'
    this.emitSession(record)
    const generation = ++record.generation
    const old = record.video
    record.video = null
    if (record.screenOff) old?.setScreenPower(true)
    await old?.stop()
    if (record.generation !== generation || record.stopRequested) return phoneOk(saved)
    const started = await this.startVideoWithFallback(record)
    if (!started) {
      return phoneFail('SESSION_EXITED')
    }
    const effective = record.settings
    if (effective.videoCodec !== saved.videoCodec) {
      try {
        await saveVideoSettings(this.io, serial, effective)
      } catch {
        // 回退后的设置写盘失败不阻塞画面。
      }
    }
    if (effective.turnScreenOff && !record.screenOff) {
      record.screenOff = true
      this.powerOf(record)?.setScreenPower(false)
    } else if (!effective.turnScreenOff && record.screenOff) {
      record.screenOff = false
      this.powerOf(record)?.setScreenPower(true)
    }
    return phoneOk(effective)
  }

  async setAudio(serial: string, enabled: boolean): Promise<PhoneVoidResult> {
    const record = this.sessions.get(serial)
    if (record === undefined) return phoneFail('DEVICE_NOT_READY')
    record.audioEnabled = enabled
    if (enabled) {
      if (!record.audioRunning) await this.startAudio(record)
    } else {
      await this.stopAudio(record)
      record.audioRunning = false
      this.emitSession(record)
    }
    return phoneOk()
  }

  async sendKey(serial: string, key: PhoneKey): Promise<PhoneVoidResult> {
    const adbPath = this.runtimeStatus.adbPath
    if (adbPath === null) return phoneFail('RUNTIME_MISSING')
    const record = this.sessions.get(serial)
    if (record !== undefined) {
      if (record.busy) return phoneOk()
      record.busy = true
    }
    try {
      if (key === 'wake') await wakeDevice(adbPath, serial)
      else await sendKeyevent(adbPath, serial, KEYCODES[key])
      return phoneOk()
    } catch (error) {
      return failureOf(error, 'DEVICE_COMMAND_FAILED')
    } finally {
      if (record !== undefined) record.busy = false
    }
  }

  async sendInput(serial: string, input: PhoneInput): Promise<void> {
    const record = this.sessions.get(serial)
    if (record === undefined || record.video === null) return
    const video = record.video
    switch (input.type) {
      case 'touch': {
        if (record.videoSize === null) return
        video.send(
          touchMessage({
            action:
              input.action === 'down'
                ? ACTION_DOWN
                : input.action === 'move'
                  ? ACTION_MOVE
                  : ACTION_UP,
            x: input.x,
            y: input.y,
            width: input.width,
            height: input.height,
            buttons: input.buttons ?? 1,
            actionButton: input.buttons ?? 1,
            pressure: input.action === 'up' ? 0 : 1,
          }),
        )
        return
      }
      case 'scroll': {
        video.send(
          scrollMessage({
            x: input.x,
            y: input.y,
            width: input.width,
            height: input.height,
            dx: input.dx,
            dy: input.dy,
          }),
        )
        return
      }
      case 'key': {
        if (input.key === 'wake') {
          void this.sendKey(serial, 'wake')
          return
        }
        const keycode = KEYCODES[input.key]
        video.send(keycodeMessage(ACTION_DOWN, keycode))
        video.send(keycodeMessage(ACTION_UP, keycode))
        return
      }
      case 'text': {
        this.sendText(record, input.text)
        return
      }
      case 'paste': {
        const text = await clipboard.readText()
        if (text === '') {
          this.emitNotice({ serial, level: 'info', message: '剪贴板为空' })
          return
        }
        video.send(setClipboardMessage(record.pasteSequence, text, true))
        record.pasteSequence += 1n
        record.lastClipboardText = text
        return
      }
      case 'power': {
        this.toggleScreen(record)
      }
    }
  }

  /**
   * 文本注入：ASCII 直接走 scrcpy text 消息；中文/emoji 走设备剪贴板 + 粘贴，
   * 否则会被服务端 KeyCharacterMap 丢弃（与用户手动 Ctrl+V 等价）。
   */
  private sendText(record: SessionRecord, text: string): void {
    const video = record.video
    if (video === null) return
    if (canInjectTextDirectly(text)) {
      video.send(textMessage(text))
      return
    }
    video.send(setClipboardMessage(record.pasteSequence, text, true))
    record.pasteSequence += 1n
    record.lastClipboardText = text
  }

  /**
   * 设备剪贴板变化（视频会话的 clipboard_autosync）：直接写电脑剪贴板。
   * 与刚由电脑写入设备的文本相同就跳过，否则自己发起的粘贴回执会把
   * 电脑剪贴板覆盖成同内容的副本——内容相同无害，但会打断用户正在复制的东西。
   */
  private handleDeviceClipboard(record: SessionRecord, text: string): void {
    if (text === '' || text === record.lastClipboardText) return
    clipboard.writeText(text)
    record.lastClipboardText = text
    this.emitNotice({ serial: record.serial, level: 'info', message: '手机剪贴板已同步到电脑' })
  }

  async toggleScreenPower(serial: string): Promise<PhoneResult<{ off: boolean }>> {
    const record = this.sessions.get(serial)
    if (record === undefined || record.video === null) return phoneFail('DEVICE_NOT_READY')
    this.toggleScreen(record)
    return phoneOk({ off: record.screenOff })
  }

  private toggleScreen(record: SessionRecord): void {
    record.screenOff = !record.screenOff
    record.video?.setScreenPower(!record.screenOff)
    this.emitSession(record)
    this.emitNotice({
      serial: record.serial,
      level: 'info',
      message: record.screenOff ? '已关闭手机屏幕' : '已恢复手机屏幕',
    })
  }

  /** 拖入文件：APK 安装，其余推到手机 Download；进度与结果都走通知栏。 */
  async pushFiles(
    serial: string,
    paths: readonly string[],
  ): Promise<PhoneResult<{ files: PhonePushFileResult[] }>> {
    const adbPath = this.runtimeStatus.adbPath
    if (adbPath === null) return phoneFail('RUNTIME_MISSING', this.runtimeStatus.reason)
    const files = await pushFilesToDevice(adbPath, serial, paths, (index, total, name) => {
      this.emitNotice({ serial, level: 'info', message: `正在传输 ${name}（${index}/${total}）` })
    })
    const failed = files.filter((file) => !file.ok)
    if (failed.length === 0) {
      const installed = files.filter((file) => file.installed === true).length
      this.emitNotice({
        serial,
        level: 'info',
        message:
          installed === files.length
            ? `已安装 ${files.length} 个应用`
            : `已传输 ${files.length} 个文件到手机`,
      })
    } else {
      const first = failed[0]
      this.emitNotice({
        serial,
        level: 'error',
        message: `${failed.length} 个文件传输失败：${first?.name ?? ''}${
          first?.message === undefined ? '' : `（${first.message}）`
        }`,
      })
    }
    return phoneOk({ files })
  }

  /** 请求设备旋转屏幕；只有投屏中才有控制通道。 */
  rotate(serial: string): PhoneVoidResult {
    const record = this.sessions.get(serial)
    if (record === undefined || record.video === null) return phoneFail('DEVICE_NOT_READY')
    record.video.send(rotateDeviceMessage())
    return phoneOk()
  }

  openPopout(serial: string): PhoneVoidResult {
    const record = this.sessions.get(serial)
    if (record === undefined || record.state !== 'streaming') {
      return phoneFail('WINDOW_TRANSFER_FAILED')
    }
    if (this.popout === null) return phoneFail('WINDOW_TRANSFER_FAILED')
    const device = this.devices.find((item) => item.serial === serial)
    const model = device?.model ?? record.serial
    const short = record.serial.slice(-4)
    const opened = this.popout.open(serial, `${model} · ${short}`, record.videoSize)
    if (!opened) {
      this.popout.focus(serial)
    }
    record.popoutOpen = true
    this.emitSession(record)
    this.emitPopout(serial, true)
    return phoneOk()
  }

  closePopout(serial: string, dock = true): PhoneVoidResult {
    const record = this.sessions.get(serial)
    if (record === undefined) return phoneFail('DEVICE_NOT_READY')
    this.popout?.close(serial)
    record.popoutOpen = false
    this.emitSession(record)
    this.emitPopout(serial, false)
    if (dock) {
      this.showMainWindow()
      this.navigateToPhone()
    }
    return phoneOk()
  }

  popoutAll(): PhoneVoidResult {
    for (const record of this.sessions.values()) {
      if (record.state === 'streaming') this.openPopout(record.serial)
    }
    return phoneOk()
  }

  setAlwaysOnTop(serial: string, on: boolean): boolean {
    return this.popout?.setAlwaysOnTop(serial, on) ?? false
  }

  viewerAttach(serial: string, kind: PhoneViewerKind, sender: WebContents): PhoneViewerState {
    const record = this.sessions.get(serial)
    if (record === undefined) {
      return { session: idleSessionSnapshot(serial), codec: null }
    }
    this.clearStopTimer(serial)
    if (kind === 'popout' || !record.popoutOpen) {
      log('phone', 'viewer attach', { serial, kind })
      record.viewer = sender
      if (record.codec !== null) {
        sender.send(phoneChannels.video, {
          kind: 'codec',
          serial,
          codec: record.codec,
        })
      }
      if (record.videoSize !== null) {
        sender.send(phoneChannels.video, {
          kind: 'session',
          serial,
          width: record.videoSize.width,
          height: record.videoSize.height,
        })
      }
      if (record.state === 'streaming') record.video?.requestKeyframe()
    }
    return { session: sessionSnapshotOf(record), codec: record.codec }
  }

  viewerDetach(serial: string, kind: PhoneViewerKind, sender: WebContents): void {
    const record = this.sessions.get(serial)
    if (record === undefined) return
    log('phone', 'viewer detach', { serial, kind, popout: record.popoutOpen })
    if (record.viewer === sender) record.viewer = null
    if (kind === 'popout') return
    if (record.popoutOpen) return
    // React StrictMode 会立即重新挂载：延迟停止，重新接入则取消。
    this.clearStopTimer(serial)
    const timer = setTimeout(() => {
      this.stopTimers.delete(serial)
      const current = this.sessions.get(serial)
      if (current === undefined) return
      if (current.viewer !== null || current.popoutOpen) return
      log('phone', 'page viewer gone, stop session', { serial })
      void this.stop(serial, 'page-left')
    }, 600)
    this.stopTimers.set(serial, timer)
  }

  /** 隐藏音频窗口上报播放时钟，转发给当前查看窗口做音画对齐。 */
  forwardClock(clock: { serial: string; ptsUs: number; atMs: number }): void {
    const record = this.sessions.get(clock.serial)
    if (record === undefined) return
    const viewer = record.viewer
    if (viewer === null || viewer.isDestroyed()) return
    viewer.send(phoneChannels.audioClock, clock)
  }

  /** 主窗隐藏到托盘时结束内嵌会话；小窗会话继续（对齐旧版行为）。 */
  setWindowActive(active: boolean): void {
    if (active) return
    log('phone', 'main window inactive')
    for (const [serial, record] of this.sessions) {
      if (record.popoutOpen) continue
      void this.stop(serial, 'window-hidden')
    }
  }

  async openDiagnostics(serial: string): Promise<PhoneVoidResult> {
    try {
      const directory = configPath(`PhoneControl/devices/${deviceKey(serial)}`)
      await mkdir(directory, { recursive: true })
      const record = this.sessions.get(serial)
      const logs = record?.video?.logs ?? record?.lastLogs ?? []
      const header = `# ${new Date().toISOString()} ${serial}\n`
      await writeFile(`${directory}/phone.log`, header + logs.join('\n'), 'utf8')
      const error = await shell.openPath(directory)
      return error === '' ? phoneOk() : phoneFail('DEVICE_COMMAND_FAILED', error)
    } catch (error) {
      return failureOf(error, 'DEVICE_COMMAND_FAILED')
    }
  }

  async dispose(): Promise<void> {
    for (const timer of this.stopTimers.values()) clearTimeout(timer)
    this.stopTimers.clear()
    this.popout?.dispose()
    const serials = [...this.sessions.keys()]
    await Promise.allSettled(serials.map((serial) => this.stop(serial, 'quit')))
    for (const serial of serials) {
      this.audioSink?.stop(serial)
      if (this.runtimeStatus.adbPath !== null) {
        await removeDeviceServer(this.runtimeStatus.adbPath, serial)
      }
    }
    this.sessions.clear()
  }

  // ---------- 内部实现 ----------

  private createRecord(serial: string, settings: PhoneVideoSettings): SessionRecord {
    return {
      serial,
      state: 'connecting',
      settings,
      video: null,
      audio: null,
      videoSize: null,
      codec: null,
      screenOff: false,
      audioEnabled: true,
      audioRunning: false,
      audioStarting: false,
      message: undefined,
      lastLogs: [],
      busy: false,
      pasteSequence: 1n,
      lastClipboardText: '',
      viewer: null,
      popoutOpen: false,
      stopRequested: false,
      generation: 0,
    }
  }

  /** 启动视频；编码不可用时自动回退 H.264（对齐旧版「改用 H.264」提示）。 */
  private async startVideoWithFallback(record: SessionRecord): Promise<boolean> {
    const started = await this.startVideo(record, record.settings.videoCodec === 'h264')
    if (started) return true
    if (record.stopRequested || record.settings.videoCodec === 'h264') return false
    log('phone', 'codec fallback to h264', { serial: record.serial })
    record.settings = { ...record.settings, videoCodec: 'h264' }
    record.state = 'connecting'
    record.message = undefined
    this.emitSession(record)
    const retried = await this.startVideo(record)
    if (retried) {
      this.emitNotice({
        serial: record.serial,
        level: 'info',
        message: '当前编码不可用，已改用 H.264',
      })
      if (record.audioEnabled && !record.audioRunning) void this.startAudio(record)
    }
    return retried
  }

  private async startVideo(record: SessionRecord, announceError = true): Promise<boolean> {
    const adbPath = this.runtimeStatus.adbPath
    const serverPath = this.runtimeStatus.serverPath
    if (adbPath === null || serverPath === null) return false
    const generation = ++record.generation
    const video = new VideoSession(adbPath, record.serial, record.settings, {
      onCodec: (codec) => {
        if (record.generation !== generation) return
        record.codec = codec
        this.sendToViewer(record, { kind: 'codec', serial: record.serial, codec })
      },
      onSession: (size) => {
        if (record.generation !== generation) return
        record.videoSize = size
        if (record.popoutOpen) this.popout?.setVideoAspect(record.serial, size.width, size.height)
        this.sendToViewer(record, {
          kind: 'session',
          serial: record.serial,
          width: size.width,
          height: size.height,
        })
      },
      onPacket: (packet) => {
        if (record.generation !== generation) return
        this.sendToViewer(record, {
          kind: 'packet',
          serial: record.serial,
          ptsUs: packet.ptsUs,
          key: packet.key,
          config: packet.config,
          data: packet.data,
        })
      },
      onClipboard: (text) => {
        if (record.generation !== generation) return
        this.handleDeviceClipboard(record, text)
      },
      onExit: (error) => {
        if (record.generation !== generation || record.stopRequested) return
        record.lastLogs = [...video.logs]
        this.handleVideoExit(record, error)
      },
    })
    record.video = video
    record.state = 'connecting'
    this.emitSession(record)
    try {
      await video.start()
    } catch (error) {
      record.lastLogs = [...video.logs]
      if (record.generation !== generation) return false
      if ((record.state as PhoneSession['state']) === 'error') return false
      record.state = 'error'
      record.message =
        error instanceof Error && error.message.includes('超时')
          ? phoneErrorText.START_TIMEOUT
          : phoneErrorText.SESSION_EXITED
      record.video = null
      void video.stop()
      this.emitSession(record)
      if (announceError) {
        this.emitNotice({ serial: record.serial, level: 'error', message: record.message })
      }
      return false
    }
    if (record.generation !== generation || record.stopRequested) return false
    record.state = 'streaming'
    record.videoSize = video.size ?? record.videoSize
    record.codec = video.codec ?? record.codec
    this.emitSession(record)
    return true
  }

  private handleVideoExit(record: SessionRecord, error: Error | null): void {
    if (record.stopRequested) return
    log('phone', 'video exit', { serial: record.serial, message: error?.message })
    record.video = null
    record.state = 'error'
    record.videoSize = null
    record.message =
      error?.message.includes('超时') === true
        ? phoneErrorText.START_TIMEOUT
        : phoneErrorText.SESSION_EXITED
    record.lastLogs = [...(error?.message ? [error.message] : []), ...record.lastLogs].slice(0, 80)
    void this.stopAudio(record)
    this.emitSession(record)
    this.emitNotice({
      serial: record.serial,
      level: 'error',
      message: record.message,
    })
  }

  private async startAudio(record: SessionRecord): Promise<void> {
    const adbPath = this.runtimeStatus.adbPath
    const serverPath = this.runtimeStatus.serverPath
    if (adbPath === null || serverPath === null) return
    if (record.audioStarting || record.audio !== null) return
    record.audioStarting = true
    const generation = record.generation
    const audio = new AudioSession(adbPath, record.serial, {
      onCodec: (codec) => {
        if (record.generation !== generation) return
        if (codec === 'disabled') {
          record.audioRunning = false
          record.audioEnabled = false
          this.audioSink?.stop(record.serial)
          this.emitSession(record)
          this.emitNotice({
            serial: record.serial,
            level: 'error',
            message: phoneErrorText.AUDIO_UNAVAILABLE,
          })
          void audio.stop()
          record.audio = null
          return
        }
        record.audioRunning = true
        this.audioSink?.start(record.serial)
        this.emitSession(record)
      },
      onPacket: (packet) => {
        if (record.generation !== generation || !record.audioRunning) return
        if (packet.config) return
        this.audioSink?.packet(record.serial, packet.ptsUs, packet.data)
      },
      onExit: (error) => {
        if (record.generation !== generation || record.stopRequested) return
        record.audioRunning = false
        record.audio = null
        this.audioSink?.stop(record.serial)
        this.emitSession(record)
        if (error !== null && record.audioEnabled) {
          this.emitNotice({
            serial: record.serial,
            level: 'error',
            message: phoneErrorText.AUDIO_UNAVAILABLE,
          })
        }
      },
    })
    record.audio = audio
    try {
      await audio.start()
    } catch (error) {
      record.audio = null
      record.audioRunning = false
      record.audioEnabled = false
      this.audioSink?.stop(record.serial)
      this.emitSession(record)
      this.emitNotice({
        serial: record.serial,
        level: 'error',
        message: `${phoneErrorText.AUDIO_UNAVAILABLE}${error instanceof Error ? `（${error.message}）` : ''}`,
      })
      void audio.stop()
    } finally {
      record.audioStarting = false
    }
  }

  private async stopAudio(record: SessionRecord): Promise<void> {
    const audio = record.audio
    record.audio = null
    if (audio !== null) {
      this.audioSink?.stop(record.serial)
      await audio.stop()
    }
    record.audioRunning = false
  }

  private async ensureServerPushed(serial: string): Promise<void> {
    const adbPath = this.runtimeStatus.adbPath
    const serverPath = this.runtimeStatus.serverPath
    if (adbPath === null || serverPath === null) throw new Error('runtime missing')
    const existing = this.pushed.get(serial)
    if (existing !== undefined) return existing
    const promise = pushServer(adbPath, serial, serverPath).catch((error: unknown) => {
      this.pushed.delete(serial)
      throw error
    })
    this.pushed.set(serial, promise)
    return promise
  }

  private powerOf(record: SessionRecord): VideoSession | null {
    return record.video
  }

  private sendToViewer(record: SessionRecord, message: unknown): void {
    const viewer = record.viewer
    if (viewer === null || viewer.isDestroyed()) return
    viewer.send(phoneChannels.video, message)
  }

  private emitSession(record: SessionRecord): void {
    emit(phoneChannels.sessionState, phoneSessionSchema, sessionSnapshotOf(record))
  }

  private emitPopout(serial: string, open: boolean): void {
    emit(phoneChannels.popoutChanged, phonePopoutChangedSchema, { serial, open })
  }

  private emitNotice(notice: PhoneNotice): void {
    emit(phoneChannels.notice, phoneNoticeSchema, notice)
  }

  private clearStopTimer(serial: string): void {
    const timer = this.stopTimers.get(serial)
    if (timer !== undefined) {
      clearTimeout(timer)
      this.stopTimers.delete(serial)
    }
  } /** 小窗关闭按钮：收回主窗并切到手机页，投屏与音频继续。 */
  private dockPopout(serial: string): void {
    log('phone', 'dock popout', { serial })
    const record = this.sessions.get(serial)
    if (record !== undefined) {
      record.popoutOpen = false
      record.viewer = null
      this.emitSession(record)
      this.emitPopout(serial, false)
    }
    this.popout?.close(serial)
    this.showMainWindow()
    this.navigateToPhone()
  }

  /** 设备消失时结束会话（旧版会保留面板并标记断开，这里只做会话收敛）。 */
  private syncSessionsWithDevices(): void {
    for (const [serial, record] of this.sessions) {
      // 用完整端点列表判断会话是否还在线，避免同一台手机的无线端点被 USB 合并后误停投屏。
      const device = this.discoveredDevices.find((item) => item.serial === serial)
      if (device === undefined || device.isReady) continue
      if (record.state === 'idle' || record.state === 'error') continue
      log('phone', 'device lost, stop session', { serial, state: device?.state })
      void this.stop(serial, 'device-lost')
      this.emitNotice({ serial, level: 'error', message: '设备已断开，请检查 USB 连接' })
    }
  }
}
