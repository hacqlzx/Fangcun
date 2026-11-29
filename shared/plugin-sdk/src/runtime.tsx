/** 渲染侧功能包作用域：Provider 与 featureId 绑定的客户端。 */

import type {
  BusError,
  EventMeta,
  ServiceCallOptions,
  ServiceCallResult,
  ServiceDescribeResult,
} from '@fangcun/contracts'
import { createContext, type ReactNode, useContext, useMemo } from 'react'
import { createRendererClient, type RendererBusSubscription, type RendererClient } from './client'

/** Provider 暴露给 hooks 的作用域客户端；featureId 决定 ACL 与发布者身份。 */
export interface FeatureRuntime {
  readonly featureId: string
  /** 同一窗口共享的原始客户端；嵌套 Provider 复用它。 */
  readonly client: RendererClient
  readonly bus: {
    publish(topic: string, payload: unknown): Promise<BusError | null>
    subscribe(
      topic: string,
      handler: (payload: unknown, meta: EventMeta) => void,
    ): Promise<RendererBusSubscription>
  }
  readonly services: {
    call(
      service: string,
      method: string,
      payload: unknown,
      options?: ServiceCallOptions,
    ): Promise<ServiceCallResult>
    describe(service: string): Promise<ServiceDescribeResult>
    onAvailability(service: string, listener: (available: boolean) => void): () => void
  }
}

function scopeClient(client: RendererClient, featureId: string): FeatureRuntime {
  return {
    featureId,
    client,
    bus: {
      publish: (topic, payload) => client.bus.publish(topic, payload, featureId),
      subscribe: (topic, handler) => client.bus.subscribe(topic, handler, featureId),
    },
    services: {
      call: (service, method, payload, options) =>
        client.services.call(service, method, payload, featureId, options),
      describe: (service) => client.services.describe(service, featureId),
      onAvailability: (service, listener) =>
        client.services.onAvailability(service, listener, featureId),
    },
  }
}

let sharedClient: RendererClient | null = null

/** 同一渲染窗口共用一个客户端；Provider 与嵌套 Provider 都复用它。 */
export function getRendererClient(): RendererClient {
  sharedClient ??= createRendererClient()
  return sharedClient
}

export interface FeatureRuntimeProviderProps {
  readonly featureId: string
  readonly children: ReactNode
  /** 测试或独立窗口可以注入客户端；默认复用父 Provider 或窗口单例。 */
  readonly client?: RendererClient
}

const RuntimeContext = createContext<FeatureRuntime | null>(null)

/** 为子树绑定功能包身份；默认复用父 Provider 或窗口单例客户端。 */
export function FeatureRuntimeProvider({
  featureId,
  children,
  client,
}: FeatureRuntimeProviderProps) {
  const parent = useContext(RuntimeContext)
  const active = client ?? parent?.client ?? getRendererClient()
  const runtime = useMemo(() => scopeClient(active, featureId), [active, featureId])

  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>
}

/** 读取当前功能包作用域；缺少 Provider 时直接报错，避免静默拿错身份。 */
export function useFeatureRuntime(): FeatureRuntime {
  const runtime = useContext(RuntimeContext)
  if (runtime === null) {
    throw new Error('缺少 FeatureRuntimeProvider：功能页 / 卡片必须由基座挂载')
  }
  return runtime
}
