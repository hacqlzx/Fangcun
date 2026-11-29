/**
 * 画质设置：默认值、范围校验、旧配置解析与设备 / 全局回退链。
 * 设备目录用序列号的 SHA256 命名，规避 `:` 等路径非法字符。
 */

import { createHash } from 'node:crypto'
import type { PhoneVideoSettings } from '@fangcun/contracts'

/** 内置默认画质：60 fps、8 Mbps、H.264，不主动熄屏与保活。 */
export const DEFAULT_VIDEO_SETTINGS: PhoneVideoSettings = {
  maxFps: 60,
  videoBitRateMbps: 8,
  videoCodec: 'h264',
  turnScreenOff: false,
  keepAwake: false,
}

/** 设置校验失败：message 直接展示给用户。 */
export class PhoneSettingsError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PhoneSettingsError'
  }
}

/** 设备目录键：SHA256(serial) 的大写十六进制，天然规避 `:`、`/` 等非法路径字符。 */
export function deviceKey(serial: string): string {
  return createHash('sha256').update(serial, 'utf8').digest('hex').toUpperCase()
}

/** 全局设置的相对路径；由注入的 io 决定实际根目录。 */
export function globalSettingsPath(): string {
  return 'PhoneControl/video-settings.json'
}

/** 单台设备设置的相对路径。 */
export function deviceSettingsPath(serial: string): string {
  return `PhoneControl/devices/${deviceKey(serial)}/video-settings.json`
}

/** 校验画质范围：FPS 0–120（0 为不限）、码率 1–50、编码三选一。 */
export function validateVideoSettings(input: PhoneVideoSettings): PhoneVideoSettings {
  if (!Number.isInteger(input.maxFps) || input.maxFps < 0 || input.maxFps > 120) {
    throw new PhoneSettingsError('帧率需要在 0–120 之间（0 表示不限制）。')
  }
  if (
    !Number.isInteger(input.videoBitRateMbps) ||
    input.videoBitRateMbps < 1 ||
    input.videoBitRateMbps > 50
  ) {
    throw new PhoneSettingsError('码率需要在 1–50 Mbps 之间。')
  }
  if (!['h264', 'h265', 'av1'].includes(input.videoCodec)) {
    throw new PhoneSettingsError('视频编码只能是 H.264、H.265 或 AV1。')
  }
  return {
    maxFps: input.maxFps,
    videoBitRateMbps: input.videoBitRateMbps,
    videoCodec: input.videoCodec,
    turnScreenOff: input.turnScreenOff === true,
    keepAwake: input.keepAwake === true,
  }
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/**
 * 解析旧配置文件（PascalCase）或新写法（camelCase）：
 * 缺编码字段时保留帧率/码率并采用 H.264；任一项越界或缺失则视为无效（由回退链处理）。
 */
export function parseVideoSettings(raw: unknown): PhoneVideoSettings | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const maxFps = num(record.MaxFps ?? record.maxFps)
  const bitrate = num(record.VideoBitRateMbps ?? record.videoBitRateMbps)
  const codecRaw = record.VideoCodec ?? record.videoCodec
  const turnScreenOff = record.TurnScreenOff ?? record.turnScreenOff
  const keepAwake = record.KeepAwake ?? record.keepAwake

  if (maxFps === null || bitrate === null) return null
  const codec =
    codecRaw === 'h264' || codecRaw === 'h265' || codecRaw === 'av1'
      ? codecRaw
      : codecRaw === undefined
        ? 'h264'
        : null
  if (codec === null) return null

  try {
    return validateVideoSettings({
      maxFps,
      videoBitRateMbps: bitrate,
      videoCodec: codec,
      turnScreenOff: typeof turnScreenOff === 'boolean' ? turnScreenOff : false,
      keepAwake: typeof keepAwake === 'boolean' ? keepAwake : false,
    })
  } catch {
    // 缺少必填字段或取值越界时按未设置处理。
    return null
  }
}

export interface VideoSettingsIo {
  read(relativePath: string): Promise<unknown | null>
  write(relativePath: string, value: unknown): Promise<void>
}

async function readParsed(io: VideoSettingsIo, path: string): Promise<PhoneVideoSettings | null> {
  try {
    return parseVideoSettings(await io.read(path))
  } catch {
    // 文件不存在或读盘失败都按未设置处理，继续回退下一层。
    return null
  }
}

/** 回退链：设备文件 → 全局文件 → 内置默认值。 */
export async function loadVideoSettings(
  io: VideoSettingsIo,
  serial: string,
): Promise<PhoneVideoSettings> {
  const device = await readParsed(io, deviceSettingsPath(serial))
  if (device !== null) return device
  const global = await readParsed(io, globalSettingsPath())
  if (global !== null) return global
  return DEFAULT_VIDEO_SETTINGS
}

/** 保存前先校验；写入失败提示「无法保存画质设置」。 */
export async function saveVideoSettings(
  io: VideoSettingsIo,
  serial: string,
  settings: PhoneVideoSettings,
): Promise<PhoneVideoSettings> {
  const valid = validateVideoSettings(settings)
  try {
    await io.write(deviceSettingsPath(serial), valid)
  } catch {
    throw new PhoneSettingsError('无法保存画质设置，请检查诊断后重试。')
  }
  return valid
}
