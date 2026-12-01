/** 密码箱主进程插件入口：注册实现集中在 index.ts。 */

import type { FeatureMainPlugin } from '@fangcun/contracts'
import { registerVaultFeature } from './index'

/** 功能包生命周期钩子。 */
export const plugin: FeatureMainPlugin = {
  id: 'vault',
  register: (context) => registerVaultFeature(context),
}
