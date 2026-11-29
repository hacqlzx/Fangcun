/** 服务器功能主进程插件：声明保留主题与服务，注册实现集中在 index.ts。 */

import {
  type FeatureMainPlugin,
  serversConnectionTopic,
  serversStateService,
  serversStatusTopic,
} from '@fangcun/contracts'
import { registerServersFeature } from './index'

/** 功能包生命周期钩子。 */
export const plugin: FeatureMainPlugin = {
  id: 'servers',
  // 连接与状态走基座保留主题；服务器摘要供工作台读取。
  topics: [serversConnectionTopic, serversStatusTopic],
  services: [serversStateService],
  register: (context) => registerServersFeature(context),
}
