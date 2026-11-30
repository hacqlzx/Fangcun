/**
 * 手机控制契约：设备发现、投屏会话、输入、音频与嵌入窗口的通道与载荷。
 * 二进制视频 / 音频不走 zod，由主进程直接推给对应窗口。
 */

import { z } from 'zod'

export const phoneChannels = {
  runtimeStatus: 'phone:runtime-status',
  listDevices: 'phone:list-devices',
  connectWifi: 'phone:connect-wifi',
  getSettings: 'phone:get-settings',
  saveSettings: 'phone:save-settings',
  start: 'phone:start',
  stop: 'phone:stop',
  startAll: 'phone:start-all',
  stopAll: 'phone:stop-all',
  applyQuality: 'phone:apply-quality',
  setAudio: 'phone:set-audio',
  sendKey: 'phone:send-key',
  input: 'phone:input',
  paste: 'phone:paste',
  pushFiles: 'phone:push-files',
  rotate: 'phone:rotate',
  toggleScreenPower: 'phone:toggle-screen-power',
  openDiagnostics: 'phone:open-diagnostics',
  diagnose: 'phone:diagnose',
  restartAdb: 'phone:restart-adb',
  sessions: 'phone:get-sessions',
  sessionState: 'phone:session-state',
  devicesChanged: 'phone:devices-changed',
  openPopout: 'phone:open-popout',
  closePopout: 'phone:close-popout',
  popoutAll: 'phone:popout-all',
  setAlwaysOnTop: 'phone:set-always-on-top',
  popoutChanged: 'phone:popout-changed',
  viewerAttach: 'phone:viewer-attach',
  viewerDetach: 'phone:viewer-detach',
  video: 'phone:video',
  audioPacket: 'phone:audio-packet',
  audioControl: 'phone:audio-control',
  audioClock: 'phone:audio-clock',
  notice: 'phone:notice',
} as const

export const phoneErrorCodeSchema = z.enum([
  'RUNTIME_MISSING',
  'HDC_MISSING',
  'DISCOVERY_FAILED',
  'WIFI_ADDRESS_INVALID',
  'WIFI_CONNECT_FAILED',
  'ADB_TIMEOUT',
  'DEVICE_COMMAND_FAILED',
  'DEVICE_NOT_READY',
  'SESSION_EXITED',
  'START_TIMEOUT',
  'UNSUPPORTED_CODEC',
  'SETTINGS_WRITE_FAILED',
  'AUDIO_UNAVAILABLE',
  'WINDOW_TRANSFER_FAILED',
  'CANCELLED',
])
export type PhoneErrorCode = z.infer<typeof phoneErrorCodeSchema>

export const phoneErrorText: Record<PhoneErrorCode, string> = {
  RUNTIME_MISSING: '手机控制组件未就绪，请重新构建或安装工具箱。',
  HDC_MISSING: '鸿蒙快捷操作组件未就绪，请配置 HDC。',
  DISCOVERY_FAILED: '无法读取手机列表，请检查连接后刷新。',
  WIFI_ADDRESS_INVALID: '请填写手机 IP 或 IP:端口，例如 192.168.1.5:5555。',
  WIFI_CONNECT_FAILED: '无法连接该地址，请确认手机已开启无线调试并在同一网络。',
  ADB_TIMEOUT: '手机响应超时，请检查连接后重试。',
  DEVICE_COMMAND_FAILED: '手机操作未完成，请检查连接后重试。',
  DEVICE_NOT_READY: '设备尚未就绪，请在手机上允许调试。',
  SESSION_EXITED: '投屏已断开，请检查连接',
  START_TIMEOUT: '等待手机画面超时。',
  UNSUPPORTED_CODEC: '投屏失败，请检查授权或改用 H.264',
  SETTINGS_WRITE_FAILED: '无法保存画质设置，请检查诊断后重试。',
  AUDIO_UNAVAILABLE: '声音转发不可用，画面继续',
  WINDOW_TRANSFER_FAILED: '无法打开手机小窗，请重新连接后重试。',
  CANCELLED: '已取消',
}

export const phoneErrorSchema = z.object({
  code: phoneErrorCodeSchema,
  message: z.string(),
  detail: z.string().optional(),
})
export type PhoneError = z.infer<typeof phoneErrorSchema>

export const phoneOkSchema = z.object({ ok: z.literal(true) })
export const phoneErrorResultSchema = z.object({ ok: z.literal(false), error: phoneErrorSchema })
/** 成功结果 schema：把任意值包进 `{ ok: true, value }`。 */
export function phoneValueResultSchema<T extends z.ZodType>(value: T) {
  return z.object({ ok: z.literal(true), value })
}
/** 组合成功 / 失败两种结果，生成手机控制通道统一的 outcome schema。 */
export function phoneOutcomeSchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [phoneValueResultSchema(value), phoneErrorResultSchema])
}
export const phoneVoidOutcomeSchema = z.discriminatedUnion('ok', [
  phoneOkSchema,
  phoneErrorResultSchema,
])

export type PhoneResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: PhoneError }

export type PhoneVoidResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: PhoneError }

/** 构造成功结果；无值时省略 value 字段。 */
export function phoneOk(): { readonly ok: true }
export function phoneOk<T>(value: T): { readonly ok: true; readonly value: T }
export function phoneOk<T>(value?: T) {
  return value === undefined ? { ok: true as const } : { ok: true as const, value }
}

/** 构造失败结果：按错误码取用户文案，detail 只补充上下文。 */
export function phoneFail(
  code: PhoneErrorCode,
  detail?: string,
): {
  readonly ok: false
  readonly error: PhoneError
} {
  return {
    ok: false,
    error: { code, message: phoneErrorText[code], ...(detail === undefined ? {} : { detail }) },
  }
}

export const phoneBackendSchema = z.enum(['android', 'harmony'])
export const phoneConnectionTypeSchema = z.enum(['usb', 'wifi', 'hdc'])
export const phoneDeviceStateSchema = z.enum([
  'device',
  'unauthorized',
  'authorizing',
  'connecting',
  'no-permissions',
  'offline',
  'bootloader',
  'recovery',
  'sideload',
  'host',
  'disconnected',
  'unknown',
])
export type PhoneDeviceState = z.infer<typeof phoneDeviceStateSchema>

export const phoneDeviceSchema = z.object({
  serial: z.string(),
  state: phoneDeviceStateSchema,
  model: z.string(),
  backend: phoneBackendSchema,
  connectionType: phoneConnectionTypeSchema,
  isReady: z.boolean(),
  /** 硬件序列号（`ro.serialno`）：USB 与无线端点是同一个值，用于合并成一条设备；未知时为空串。 */
  hardwareId: z.string().default(''),
  displayName: z.string(),
})
export type PhoneDevice = z.infer<typeof phoneDeviceSchema>

export const phoneDevicesSchema = z.array(phoneDeviceSchema)

export const phoneVideoSettingsSchema = z.object({
  maxFps: z.number().int().min(0).max(120),
  videoBitRateMbps: z.number().int().min(1).max(50),
  videoCodec: z.enum(['h264', 'h265', 'av1']),
  turnScreenOff: z.boolean(),
  /** 投屏期间保持设备唤醒（scrcpy stay_awake），避免自动休眠后画面停更。 */
  keepAwake: z.boolean(),
})
export type PhoneVideoSettings = z.infer<typeof phoneVideoSettingsSchema>

export const phoneSessionStateSchema = z.enum([
  'idle',
  'connecting',
  'streaming',
  'updating-quality',
  'error',
])
export type PhoneSessionState = z.infer<typeof phoneSessionStateSchema>

export const phoneVideoSizeSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})
export type PhoneVideoSize = z.infer<typeof phoneVideoSizeSchema>

export const phoneSessionSchema = z.object({
  serial: z.string(),
  state: phoneSessionStateSchema,
  videoSize: phoneVideoSizeSchema.nullable(),
  audioEnabled: z.boolean(),
  audioRunning: z.boolean(),
  popoutOpen: z.boolean(),
  screenOff: z.boolean(),
  message: z.string().optional(),
})
export type PhoneSession = z.infer<typeof phoneSessionSchema>

export const phoneSessionsSchema = z.array(phoneSessionSchema)

export const phoneRuntimeStatusSchema = z.object({
  android: z.boolean(),
  harmony: z.boolean(),
  adbPath: z.string().nullable(),
  serverPath: z.string().nullable(),
  reason: z.string().optional(),
})
export type PhoneRuntimeStatus = z.infer<typeof phoneRuntimeStatusSchema>

/** 连接诊断：把 adb 与 Windows 的原始观察结果交给页面，解释「为什么没检测到」。 */
export const phoneDiagnosticsSchema = z.object({
  adbPath: z.string().nullable(),
  adbVersion: z.string(),
  devicesOutput: z.string(),
  devicesError: z.string(),
  mdnsOutput: z.string(),
  /** Windows 当前识别到的 Android 相关 USB 设备（友好名），其他平台为空。 */
  usbDevices: z.array(z.string()),
  /** 占用 5037 端口的 adb 服务进程路径；未监听时为空串。 */
  serverOwner: z.string(),
  /** 影响 adb 连接的环境变量覆盖（ADB_SERVER_SOCKET / ANDROID_ADB_SERVER_PORT）。 */
  envOverrides: z.array(z.string()),
})
export type PhoneDiagnostics = z.infer<typeof phoneDiagnosticsSchema>

export const phoneListDevicesInputSchema = z.object({ forceRefresh: z.boolean().optional() })
export const phoneWifiConnectInputSchema = z.object({
  address: z.string().min(1).max(64),
})
export const phoneWifiConnectResultSchema = z.object({ endpoint: z.string() })
export const phoneSerialInputSchema = z.object({ serial: z.string().min(1) })
export const phoneSettingsInputSchema = z.object({
  serial: z.string().min(1),
  settings: phoneVideoSettingsSchema,
})
export const phoneAudioInputSchema = z.object({
  serial: z.string().min(1),
  enabled: z.boolean(),
})
export const phoneStartResultSchema = z.object({ serial: z.string() })
export const phoneStartAllResultSchema = z.object({ started: z.array(z.string()) })

/** 拖入文件：一次最多 50 个，路径在主进程再校验存在性与类型。 */
export const phonePushFilesInputSchema = z.object({
  serial: z.string().min(1),
  paths: z.array(z.string().min(1).max(1024)).min(1).max(50),
})
export const phonePushFileResultSchema = z.object({
  name: z.string(),
  ok: z.boolean(),
  /** APK 走 `adb install`，成功即已安装到手机。 */
  installed: z.boolean().optional(),
  message: z.string().optional(),
})
export const phonePushFilesResultSchema = z.object({ files: z.array(phonePushFileResultSchema) })
export type PhonePushFileResult = z.infer<typeof phonePushFileResultSchema>

export const phoneKeySchema = z.enum([
  'wake',
  'back',
  'home',
  'app-switch',
  'volume-up',
  'volume-down',
  'enter',
  'del',
  'forward-del',
  'tab',
  'escape',
  'space',
  'move-home',
  'move-end',
  'arrow-up',
  'arrow-down',
  'arrow-left',
  'arrow-right',
  'power',
])
export type PhoneKey = z.infer<typeof phoneKeySchema>

export const phoneKeyInputSchema = z.object({
  serial: z.string().min(1),
  key: phoneKeySchema,
})

export const phoneTouchActionSchema = z.enum(['down', 'move', 'up'])

/** 画面输入：坐标已是视频像素坐标（按当前视频尺寸）。 */
export const phoneInputSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('touch'),
    action: phoneTouchActionSchema,
    x: z.number(),
    y: z.number(),
    width: z.number().positive(),
    height: z.number().positive(),
    buttons: z.number().int().min(0).max(31).optional(),
  }),
  z.object({
    type: z.literal('scroll'),
    x: z.number(),
    y: z.number(),
    width: z.number().positive(),
    height: z.number().positive(),
    dx: z.number(),
    dy: z.number(),
  }),
  z.object({ type: z.literal('key'), key: phoneKeySchema }),
  z.object({ type: z.literal('text'), text: z.string().min(1).max(300) }),
  z.object({ type: z.literal('paste') }),
  z.object({ type: z.literal('power') }),
])
export type PhoneInput = z.infer<typeof phoneInputSchema>

export const phoneInputMessageSchema = z.object({
  serial: z.string().min(1),
  input: phoneInputSchema,
})

export const phoneViewerKindSchema = z.enum(['page', 'popout'])
export type PhoneViewerKind = z.infer<typeof phoneViewerKindSchema>

export const phoneViewerAttachSchema = z.object({
  serial: z.string().min(1),
  kind: phoneViewerKindSchema,
})

export const phoneViewerStateSchema = z.object({
  session: phoneSessionSchema,
  codec: z.enum(['h264', 'h265', 'av1']).nullable(),
})
export type PhoneViewerState = z.infer<typeof phoneViewerStateSchema>

export const phonePopoutChangedSchema = z.object({
  serial: z.string(),
  open: z.boolean(),
})

export const phoneNoticeSchema = z.object({
  serial: z.string().optional(),
  level: z.enum(['info', 'error']),
  message: z.string(),
})
export type PhoneNotice = z.infer<typeof phoneNoticeSchema>

export const phoneAlwaysOnTopInputSchema = z.object({
  serial: z.string().min(1),
  on: z.boolean(),
})

export const phoneClosePopoutInputSchema = z.object({
  serial: z.string().min(1),
  dock: z.boolean().optional(),
})

export const phoneScreenPowerResultSchema = z.object({ off: z.boolean() })

/** 音频时钟：atMs（渲染进程 performance.now）时，播放位置对应 ptsUs。 */
export const phoneClockSchema = z.object({
  serial: z.string(),
  ptsUs: z.number(),
  atMs: z.number(),
})

export type PhoneCodec = 'h264' | 'h265' | 'av1'

/** 视频推送（二进制，不走 zod）：主进程只发给当前查看窗口。 */
export type PhoneVideoMessage =
  | { readonly kind: 'codec'; readonly serial: string; readonly codec: PhoneCodec }
  | {
      readonly kind: 'session'
      readonly serial: string
      readonly width: number
      readonly height: number
    }
  | {
      readonly kind: 'packet'
      readonly serial: string
      readonly ptsUs: number
      readonly key: boolean
      readonly config: boolean
      readonly data: Uint8Array
    }

/** 音频推送（二进制）：主进程发给隐藏的音频窗口。 */
export type PhoneAudioMessage =
  | {
      readonly kind: 'packet'
      readonly serial: string
      readonly ptsUs: number
      readonly data: Uint8Array
    }
  | { readonly kind: 'reset'; readonly serial: string }

export const phoneAudioControlSchema = z.object({
  serial: z.string(),
  action: z.enum(['start', 'stop']),
})
