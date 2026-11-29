import type { FeatureMainPlugin } from '@fangcun/contracts'

/**
 * 笔记 PoC 的主进程入口。
 *
 * 当前只验证 BlockNote 编辑器与本地草稿，页面不落盘、不同步，
 * 因此没有需要注册的服务或主题；保留空句柄以符合功能包生命周期。
 */
export const plugin: FeatureMainPlugin = {
  id: 'notes',
  register: async () => ({
    dispose: () => {
      // 暂无主进程资源。
    },
  }),
}
