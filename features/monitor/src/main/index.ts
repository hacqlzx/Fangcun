/**
 * 系统监控主进程装配：采样服务、设置与悬浮窗通道注册。
 * 所有渲染侧请求都经契约 schema 校验；采样失败以结果对象返回，不抛给 IPC。
 */

import { join } from 'node:path'
import {
  monitorChannels,
  monitorHistorySchema,
  monitorSampleOutcomeSchema,
  monitorSetOverlayInputSchema,
  monitorSettingsInputSchema,
  monitorSettingsSchema,
  monitorVoidResultSchema,
} from '@fangcun/contracts'
import { handle } from '@fangcun/ipc/main'
import { readConfigAt, writeConfigAt } from '@fangcun/platform'
import { MonitorService } from './service'

/** 功能包生命周期句柄：卸载时停止采样并关闭悬浮窗。 */
export interface MonitorFeatureHandle {
  dispose(): Promise<void>
}

/** 注册系统监控：配置读取、采样通道与悬浮窗生命周期。 */
export async function registerMonitorFeature(): Promise<MonitorFeatureHandle> {
  const devUrl = process.env.ELECTRON_RENDERER_URL
  const service = new MonitorService({
    io: {
      read: (path) => readConfigAt<unknown>(path, {}),
      write: (path, value) => writeConfigAt(path, value),
    },
    overlayPaths: {
      preloadPath: join(__dirname, '../preload/monitor-overlay.js'),
      rendererFile: join(__dirname, '../renderer/monitor-overlay.html'),
      devUrl,
    },
  })
  await service.init()

  handle(monitorChannels.snapshot, monitorSampleOutcomeSchema, () => service.snapshot())

  handle(monitorChannels.getSettings, monitorSettingsSchema, () => service.getSettings())

  handle(
    monitorChannels.saveSettings,
    monitorSettingsInputSchema,
    monitorSettingsSchema,
    ({ settings }) => service.saveSettings(settings),
  )

  handle(
    monitorChannels.setOverlay,
    monitorSetOverlayInputSchema,
    monitorVoidResultSchema,
    ({ enabled }) => {
      service.setOverlay(enabled)
      return { ok: true as const }
    },
  )

  handle(monitorChannels.resetOverlayPosition, monitorVoidResultSchema, () => {
    service.resetOverlayPosition()
    return { ok: true as const }
  })

  handle(monitorChannels.history, monitorHistorySchema, () => service.getHistory())

  handle(monitorChannels.clearHistory, monitorVoidResultSchema, async () => {
    await service.clearHistory()
    return { ok: true as const }
  })

  return {
    dispose: async () => service.dispose(),
  }
}
