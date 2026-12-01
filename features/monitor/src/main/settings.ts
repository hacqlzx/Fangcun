/**
 * 系统监控设置：默认值、读写与回退。配置放在隔离配置目录的 Monitor/ 下，
 * 只保存采样间隔与悬浮窗偏好，不记录任何采样历史。
 */

import {
  type MonitorSettings,
  monitorDefaultSettings,
  monitorSettingsSchema,
} from '@fangcun/contracts'

export const MONITOR_SETTINGS_PATH = 'Monitor/settings.json'

export interface MonitorSettingsIo {
  read(path: string): Promise<unknown>
  write(path: string, value: unknown): Promise<void>
}

/** 读取设置；文件损坏或字段越界时整份回退默认值。 */
export async function loadMonitorSettings(io: MonitorSettingsIo): Promise<MonitorSettings> {
  const raw = await io.read(MONITOR_SETTINGS_PATH)
  const parsed = monitorSettingsSchema.safeParse(raw)
  if (!parsed.success) return monitorDefaultSettings
  const settings = parsed.data
  const rawSettings =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null
  const previousStyleVersion =
    rawSettings !== null && typeof rawSettings.styleVersion === 'number'
      ? rawSettings.styleVersion
      : 0
  if (rawSettings !== null && previousStyleVersion < 4) {
    if (settings.overlayValueColor.toLowerCase() === '#ffa73d') {
      settings.overlayValueColor = '#f2f6f4'
    }
    settings.overlayBackground = 'none'
    settings.styleVersion = 4
    try {
      await io.write(MONITOR_SETTINGS_PATH, settings)
    } catch {
      // 迁移写盘失败不阻塞读取，下次启动再试。
    }
  }
  return settings
}

/** 校验后写盘；返回值是实际生效的设置（含默认值补齐）。 */
export async function saveMonitorSettings(
  io: MonitorSettingsIo,
  settings: MonitorSettings,
): Promise<MonitorSettings> {
  const parsed = monitorSettingsSchema.parse(settings)
  await io.write(MONITOR_SETTINGS_PATH, parsed)
  return parsed
}
