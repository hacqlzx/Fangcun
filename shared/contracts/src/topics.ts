import { aiConfigChangedTopic } from './ai'
import { coreFeaturesChangedTopic, coreServiceChangedTopic } from './core'
import { serversConnectionTopic, serversStatusTopic } from './servers'
import { transferStatusTopic } from './transfer'

/**
 * 当前所有已知主题；基座启动时全部登记，未启用的功能包对应主题仍然可订阅，
 * 只是没有生产者。这样消费者不用因为提供者被裁掉而切换成 topic_unknown。
 */
export const knownTopicDefinitions = [
  coreFeaturesChangedTopic,
  coreServiceChangedTopic,
  aiConfigChangedTopic,
  serversConnectionTopic,
  serversStatusTopic,
  transferStatusTopic,
] as const
