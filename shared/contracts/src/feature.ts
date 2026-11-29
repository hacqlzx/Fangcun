/** 功能包入口契约：功能页统一入参与主进程插件接口。 */

import type { ToolId } from './catalog.generated'
import type {
  FeatureHandle,
  FeatureMainContext,
  ServiceDefinition,
  TopicDefinition,
} from './communication'

// 上下文与句柄定义在 communication.ts，这里保持既有导入路径可用。
export type {
  Disposable,
  DisposableStore,
  EventMeta,
  FeatureBus,
  FeatureHandle,
  FeatureLogger,
  FeatureMainContext,
  FeatureServiceHost,
  NavigationHost,
  ServiceCallContext,
  ServiceCallOptions,
  ServiceClient,
  ServiceDefinition,
  ServiceImplementation,
  ServiceMethod,
  TopicDefinition,
} from './communication'

/** 功能页统一入参：页面需要跳转到别的工具时使用。 */
export interface FeaturePageProps {
  readonly onOpenTool?: (id: ToolId) => void
}

/** 一个功能包的主进程入口。 */
export interface FeatureMainPlugin {
  readonly id: ToolId
  /** 功能包发布 / 订阅的主题；基座启动时登记，供渲染侧提前订阅。 */
  readonly topics?: readonly TopicDefinition<unknown>[]
  /** 功能包提供的服务定义；manifest 的 provides 必须与这里一致。 */
  readonly services?: readonly ServiceDefinition[]
  register(context: FeatureMainContext): Promise<FeatureHandle>
}
