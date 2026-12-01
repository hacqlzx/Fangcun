/** 开发者工具主进程插件入口：注册实现集中在 index.ts。 */

import type { FeatureMainPlugin } from '@fangcun/contracts'
import { registerDevtoolsFeature } from './index'

/** 功能包生命周期钩子。 */
export const plugin: FeatureMainPlugin = {
  id: 'devtools',
  register: (context) => registerDevtoolsFeature(context),
}
