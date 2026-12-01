import { monitorDefaultSettings } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import { loadMonitorSettings, MONITOR_SETTINGS_PATH, saveMonitorSettings } from '../settings'

function memoryIo(initial: unknown) {
  const files = new Map<string, unknown>([[MONITOR_SETTINGS_PATH, initial]])
  return {
    files,
    read: async (path: string) => files.get(path),
    write: async (path: string, value: unknown) => {
      files.set(path, value)
    },
  }
}

describe('系统监控设置', () => {
  it('损坏或缺失时回退默认值', async () => {
    expect(await loadMonitorSettings(memoryIo(null))).toEqual(monitorDefaultSettings)
    expect(await loadMonitorSettings(memoryIo({ intervalMs: 99999 }))).toEqual(
      monitorDefaultSettings,
    )
  })

  it('保存后补齐默认字段并可再次读取', async () => {
    const io = memoryIo(null)
    const saved = await saveMonitorSettings(io, { ...monitorDefaultSettings, intervalMs: 5000 })
    expect(saved.intervalMs).toBe(5000)
    expect(await loadMonitorSettings(io)).toEqual(saved)
  })

  it('默认使用透明悬浮窗，并将旧样式设置迁移为透明背景', async () => {
    expect(monitorDefaultSettings.overlayBackground).toBe('none')

    const io = memoryIo({ styleVersion: 3, overlayBackground: 'soft' })
    const settings = await loadMonitorSettings(io)

    expect(settings.overlayBackground).toBe('none')
    expect(settings.styleVersion).toBe(4)
    expect(io.files.get(MONITOR_SETTINGS_PATH)).toEqual(settings)
  })

  it('保留当前版本显式选择的背景样式', async () => {
    const saved = { ...monitorDefaultSettings, overlayBackground: 'soft' as const }
    expect(await loadMonitorSettings(memoryIo(saved))).toEqual(saved)
  })
})
