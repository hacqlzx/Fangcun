/** 快传功能主进程插件：声明保留主题与服务，注册实现集中在 index.ts。 */

import type { FeatureMainPlugin } from '@fangcun/contracts'
import { transferStatusService, transferStatusTopic } from '@fangcun/contracts'
import { registerTransferFeature } from './index'

/** 功能包生命周期钩子。 */
export const plugin: FeatureMainPlugin = {
  id: 'transfer',
  topics: [transferStatusTopic],
  services: [transferStatusService],
  register: (context) => registerTransferFeature(context),
}
