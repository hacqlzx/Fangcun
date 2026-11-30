/**
 * 应用内核装配：把壳的窗口 / 导航 / 通知能力注入内核，并挂载当前构建启用的功能包。
 */

import { join } from 'node:path'
import type { NavTarget } from '@fangcun/contracts'
import { Kernel } from '@fangcun/kernel'
import { dataDir, log } from '@fangcun/platform'
import { Notification } from 'electron'
import { featureManifests, featurePlugins } from './features.generated'

/** 应用壳注入内核的窗口 / 导航 / 退出能力。 */
export interface AppKernelPlatform {
  showMainWindow(): void
  navigate(target: NavTarget): void
  isQuitting(): boolean
}

/** 把应用壳的窗口 / 导航 / 通知能力注入内核，并装配当前构建选中的功能包。 */
export function createAppKernel(platform: AppKernelPlatform): Kernel {
  return new Kernel({
    plugins: featurePlugins,
    manifests: featureManifests,
    dataRoot: join(dataDir(), 'features'),
    logger: (scope, message, detail) => log(scope, message, detail),
    navigation: {
      showMainWindow: () => platform.showMainWindow(),
      navigate: (target) => platform.navigate(target),
    },
    isQuitting: () => platform.isQuitting(),
    // 生图需要 150s 左右的服务调用预算，默认 30s 会在高质量图片返回前被切断。
    serviceMaxTimeoutMs: 180_000,
    notify: (level, message) => {
      log('kernel/notify', message, { level })
      if (!Notification.isSupported()) return
      try {
        new Notification({ title: '方寸', body: message }).show()
      } catch (error) {
        log('kernel/notify', '通知发送失败', {
          message: error instanceof Error ? error.message : String(error),
        })
      }
    },
  })
}
