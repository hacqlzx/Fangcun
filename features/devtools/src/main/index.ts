/** 开发者工具主进程入口：当前 JSON 查看器全部在渲染层完成，不占用主进程能力。 */

import type { FeatureHandle, FeatureMainContext } from '@fangcun/contracts'

/** 开发者工具没有主进程服务、主题或通道，仅保留生命周期句柄。 */
export async function registerDevtoolsFeature(
  _context: FeatureMainContext,
): Promise<FeatureHandle> {
  return {
    dispose: () => {
      // 暂无主进程资源需要释放。
    },
  }
}
