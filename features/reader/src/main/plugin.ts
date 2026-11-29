/** 阅读器功能主进程插件入口：注册实现集中在 index.ts。 */

import type { FeatureMainPlugin } from '@fangcun/contracts'
import { registerReaderFeature } from './index'

/** 功能包生命周期钩子。 */
export const plugin: FeatureMainPlugin = {
  id: 'reader',
  register: (context) => registerReaderFeature(context),
}
