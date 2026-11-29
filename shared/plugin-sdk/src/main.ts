/**
 * 功能包作者看到的主进程门面：只导出稳定 API，不暴露内核实现。
 * 内部功能包可以继续直接引用 @fangcun/contracts；外部包以后只依赖这里。
 */
export {
  type BusError,
  type BusErrorCode,
  type Disposable,
  type DisposableStore,
  defineService,
  defineTopic,
  type EventMeta,
  type FeatureBus,
  type FeatureCommunicationManifest,
  type FeatureHandle,
  type FeatureLogger,
  type FeatureMainContext,
  type FeatureMainPlugin,
  type FeatureManifest,
  type FeatureServiceHost,
  type FeatureState,
  type FeatureStatus,
  type NavigationHost,
  type PublishOptions,
  type ServiceCallContext,
  ServiceCallError,
  type ServiceCallOptions,
  type ServiceClient,
  type ServiceDefinition,
  type ServiceImplementation,
  type ServiceMethod,
  type SubscribeOptions,
  type TopicDefinition,
} from '@fangcun/contracts'
