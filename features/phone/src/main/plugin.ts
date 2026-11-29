/** 手机功能主进程插件入口：注册实现集中在 index.ts。 */

import type { FeatureMainPlugin } from '@fangcun/contracts'
import { registerPhoneFeature } from './index'

/** 功能包生命周期钩子。 */
export const plugin: FeatureMainPlugin = {
  id: 'phone',
  register: (context) =>
    registerPhoneFeature({
      showMainWindow: context.showMainWindow,
      navigateToPhone: () => context.navigate('phone'),
      isQuitting: context.isQuitting,
    }),
}
