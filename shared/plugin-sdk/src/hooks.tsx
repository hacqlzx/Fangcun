/** 渲染侧 hooks：保留状态订阅、实时事件与服务调用。 */

import {
  type BusError,
  busError,
  type EventMeta,
  type ServiceAvailability,
  ServiceCallError,
  type ServiceCallOptions,
  type ServiceClient,
  type ServiceDefinition,
  type TopicDefinition,
} from '@fangcun/contracts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFeatureRuntime } from './runtime'

export type BusState<T> =
  | { readonly status: 'loading'; readonly data: undefined; readonly error: null }
  | {
      readonly status: 'ready'
      readonly data: T
      readonly error: null
      readonly updatedAt: number
    }
  | {
      readonly status: 'error'
      readonly data: T | undefined
      readonly error: BusError
    }

/** 订阅保留状态：挂载时先 loading，收到 retained 值后 ready。 */
export function useBusState<T>(topic: TopicDefinition<T>): BusState<T> {
  const runtime = useFeatureRuntime()
  const [state, setState] = useState<BusState<T>>({
    status: 'loading',
    data: undefined,
    error: null,
  })

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | null = null
    setState({ status: 'loading', data: undefined, error: null })

    void runtime.bus
      .subscribe(topic.name, (payload, meta) => {
        const parsed = topic.schema.safeParse(payload)
        if (!parsed.success) {
          if (active) {
            setState({
              status: 'error',
              data: undefined,
              error: busError('invalid_payload', `${topic.name} 载荷不符合契约`),
            })
          }
          return
        }
        if (!active) return
        setState({
          status: 'ready',
          data: parsed.data,
          error: null,
          updatedAt: meta.timestamp,
        })
      })
      .then((result) => {
        if (!result.ok) {
          if (active) setState({ status: 'error', data: undefined, error: result.error })
          return
        }
        if (active) unsubscribe = result.unsubscribe
        else result.unsubscribe()
      })

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [runtime, topic])

  return state
}

/** 只处理实时事件，不消费 retained 值。 */
export function useBusEvent<T>(
  topic: TopicDefinition<T>,
  handler: (payload: T, meta: EventMeta) => void,
): void {
  const runtime = useFeatureRuntime()
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | null = null

    void runtime.bus
      .subscribe(topic.name, (payload, meta) => {
        if (meta.retained) return
        const parsed = topic.schema.safeParse(payload)
        if (parsed.success) handlerRef.current(parsed.data, meta)
      })
      .then((result) => {
        if (!result.ok) return
        if (active) unsubscribe = result.unsubscribe
        else result.unsubscribe()
      })

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [runtime, topic])
}

export type { ServiceAvailability } from '@fangcun/contracts'

export interface UseServiceResult<T extends ServiceDefinition> {
  readonly status: ServiceAvailability
  readonly client: ServiceClient<T>
}

/** 服务状态跟随 core.service.changed 更新；未启用时状态为 unavailable。 */
export function useService<T extends ServiceDefinition>(service: T): UseServiceResult<T> {
  const runtime = useFeatureRuntime()
  const [status, setStatus] = useState<ServiceAvailability>('unknown')

  useEffect(() => {
    let active = true
    void runtime.services.describe(service.name).then((result) => {
      if (!active) return
      if (!result.ok) {
        setStatus('unknown')
        return
      }
      setStatus(result.available ? 'available' : 'unavailable')
    })
    const off = runtime.services.onAvailability(service.name, (available) => {
      if (active) setStatus(available ? 'available' : 'unavailable')
    })
    return () => {
      active = false
      off()
    }
  }, [runtime, service])

  const client = useMemo(() => {
    const methods: Record<
      string,
      (request: unknown, options?: ServiceCallOptions) => Promise<unknown>
    > = {}
    for (const method of Object.keys(service.methods)) {
      methods[method] = async (request, options) => {
        const result = await runtime.services.call(service.name, method, request, options)
        if (!result.ok) throw new ServiceCallError(result.error)
        return result.value
      }
    }
    return methods as ServiceClient<T>
  }, [runtime, service])

  return { status, client }
}
