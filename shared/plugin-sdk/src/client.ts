/** 渲染侧通信客户端：只经固定 IPC 网关与基座交互。 */

import {
  type BridgeApi,
  type BusError,
  busError,
  busEventSchema,
  busPublishResultSchema,
  busSubscribeResultSchema,
  coreServiceChangedTopic,
  type EventMeta,
  kernelChannels,
  type ServiceCallOptions,
  type ServiceCallResult,
  type ServiceDescribeResult,
  serviceCallResultSchema,
  serviceDescribeResultSchema,
} from '@fangcun/contracts'
import { getRendererBridge } from '@fangcun/ipc/renderer'

export type RendererClientBridge = Pick<BridgeApi, 'invoke' | 'subscribe'>

export type RendererBusSubscription =
  | { readonly ok: true; readonly unsubscribe: () => void }
  | { readonly ok: false; readonly error: BusError }

export interface RendererClient {
  readonly bus: {
    publish(topic: string, payload: unknown, featureId: string): Promise<BusError | null>
    subscribe(
      topic: string,
      handler: (payload: unknown, meta: EventMeta) => void,
      featureId: string,
    ): Promise<RendererBusSubscription>
  }
  readonly services: {
    call(
      service: string,
      method: string,
      payload: unknown,
      featureId: string,
      options?: ServiceCallOptions,
    ): Promise<ServiceCallResult>
    describe(service: string, featureId: string): Promise<ServiceDescribeResult>
    onAvailability(
      service: string,
      listener: (available: boolean) => void,
      featureId: string,
    ): () => void
  }
  dispose(): void
}

let sequence = 0

function nextId(prefix: string): string {
  const cryptoValue = globalThis.crypto
  if (typeof cryptoValue?.randomUUID === 'function') return `${prefix}-${cryptoValue.randomUUID()}`
  sequence += 1
  return `${prefix}-${Date.now().toString(36)}-${sequence}`
}

function transportError(message: string): BusError {
  return busError('provider_error', message)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 渲染侧通信客户端：只通过固定 IPC 通道与基座网关交互。
 * 一个窗口共用一个实例；不同功能包用 featureId 作用域调用。
 */
export function createRendererClient(
  bridge: RendererClientBridge = getRendererBridge(),
): RendererClient {
  const handlers = new Map<string, (payload: unknown, meta: EventMeta) => void>()
  const offEvent = bridge.subscribe(kernelChannels.busEvent, (raw) => {
    const parsed = busEventSchema.safeParse(raw)
    if (!parsed.success) return
    handlers.get(parsed.data.subscriptionId)?.(parsed.data.payload, parsed.data.meta)
  })

  const bus: RendererClient['bus'] = {
    async publish(topic, payload, featureId) {
      try {
        const raw = await bridge.invoke(kernelChannels.busPublish, {
          featureId,
          topic,
          payload,
        })
        const result = busPublishResultSchema.safeParse(raw)
        if (!result.success) return transportError('发布响应不符合契约')
        return result.data.ok ? null : result.data.error
      } catch (error) {
        return transportError(`发布失败：${errorMessage(error)}`)
      }
    },

    async subscribe(topic, handler, featureId) {
      const subscriptionId = nextId('sub')
      handlers.set(subscriptionId, handler)
      try {
        const raw = await bridge.invoke(kernelChannels.busSubscribe, {
          featureId,
          subscriptionId,
          topic,
        })
        const result = busSubscribeResultSchema.safeParse(raw)
        if (!result.success) {
          handlers.delete(subscriptionId)
          return { ok: false, error: transportError('订阅响应不符合契约') }
        }
        if (!result.data.ok) {
          handlers.delete(subscriptionId)
          return { ok: false, error: result.data.error }
        }
        let active = true
        return {
          ok: true,
          unsubscribe: () => {
            if (!active) return
            active = false
            handlers.delete(subscriptionId)
            void bridge
              .invoke(kernelChannels.busUnsubscribe, { featureId, subscriptionId })
              .catch(() => undefined)
          },
        }
      } catch (error) {
        handlers.delete(subscriptionId)
        return { ok: false, error: transportError(`订阅失败：${errorMessage(error)}`) }
      }
    },
  }

  const services: RendererClient['services'] = {
    async call(service, method, payload, featureId, options) {
      if (options?.signal?.aborted === true) {
        return { ok: false, error: busError('cancelled', '调用已取消') }
      }
      const callId = nextId('call')
      const onAbort = () => {
        void bridge
          .invoke(kernelChannels.serviceCancel, { featureId, callId })
          .catch(() => undefined)
      }
      options?.signal?.addEventListener('abort', onAbort, { once: true })
      try {
        const raw = await bridge.invoke(kernelChannels.serviceCall, {
          featureId,
          callId,
          service,
          method,
          payload,
          ...(options?.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
          ...(options?.correlationId === undefined ? {} : { correlationId: options.correlationId }),
        })
        const result = serviceCallResultSchema.safeParse(raw)
        if (!result.success) return { ok: false, error: transportError('服务响应不符合契约') }
        return result.data
      } catch (error) {
        return { ok: false, error: transportError(`服务调用失败：${errorMessage(error)}`) }
      } finally {
        options?.signal?.removeEventListener('abort', onAbort)
      }
    },

    async describe(service, featureId) {
      try {
        const raw = await bridge.invoke(kernelChannels.serviceDescribe, { featureId, service })
        const result = serviceDescribeResultSchema.safeParse(raw)
        if (!result.success) return { ok: false, error: transportError('服务描述响应不符合契约') }
        return result.data
      } catch (error) {
        return { ok: false, error: transportError(`服务描述失败：${errorMessage(error)}`) }
      }
    },

    onAvailability(service, listener, featureId) {
      let active = true
      let off: (() => void) | null = null
      void bus
        .subscribe(
          coreServiceChangedTopic.name,
          (payload) => {
            const parsed = coreServiceChangedTopic.schema.safeParse(payload)
            if (parsed.success && parsed.data.name === service) listener(parsed.data.available)
          },
          featureId,
        )
        .then((result) => {
          if (!result.ok) return
          if (active) off = result.unsubscribe
          else result.unsubscribe()
        })
      return () => {
        active = false
        off?.()
        off = null
      }
    },
  }

  return {
    bus,
    services,
    dispose: () => {
      offEvent()
      handlers.clear()
    },
  }
}
