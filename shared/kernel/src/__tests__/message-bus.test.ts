import { defineTopic, type FeatureManifest, type TopicDefinition } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Diagnostics } from '../diagnostics'
import { MessageBus } from '../message-bus'
import { PermissionBroker } from '../permissions'

const manifests: FeatureManifest[] = [
  {
    id: 'servers',
    name: '服务器',
    version: '1.0.0',
    sdk: '^1.0.0',
    communication: {
      publishes: ['servers.state.changed'],
      subscribes: ['phone.state.changed'],
      provides: [],
      consumes: [],
    },
  },
  {
    id: 'phone',
    name: '手机控制',
    version: '1.0.0',
    sdk: '^1.0.0',
    communication: {
      publishes: ['phone.state.changed'],
      subscribes: ['servers.state.changed'],
      provides: [],
      consumes: [],
    },
  },
]

const serversState = defineTopic({
  name: 'servers.state.changed',
  schema: z.object({ value: z.number() }),
  retain: true,
})
const phoneState = defineTopic({
  name: 'phone.state.changed',
  schema: z.object({ ok: z.boolean() }),
  retain: true,
})

function createBus(options: Partial<ConstructorParameters<typeof MessageBus>[0]> = {}) {
  const diagnostics = new Diagnostics()
  const permissions = new PermissionBroker(manifests)
  const bus = new MessageBus({ permissions, diagnostics, ...options })
  bus.register(serversState as TopicDefinition<unknown>)
  bus.register(phoneState as TopicDefinition<unknown>)
  return { bus, diagnostics }
}

describe('MessageBus', () => {
  it('晚订阅者立即收到保留值', () => {
    const { bus } = createBus()
    expect(bus.publish(serversState, { value: 42 }, { source: 'servers' })).toBeNull()

    const received: Array<{ value: number; retained: boolean }> = []
    bus.subscribe(
      serversState,
      (payload, meta) => {
        received.push({ ...(payload as { value: number }), retained: meta.retained })
      },
      { source: 'phone' },
    )

    expect(received).toEqual([{ value: 42, retained: true }])
    expect(bus.state(serversState)).toEqual({ value: 42 })
  })

  it('未声明的发布 / 订阅返回 permission_denied', () => {
    const { bus } = createBus()
    const denied = bus.publish(phoneState, { ok: true }, { source: 'servers' })
    expect(denied?.code).toBe('permission_denied')

    const subscription = bus.subscribe(serversState, () => undefined, { source: 'servers' })
    expect(subscription.ok).toBe(false)
    if (!subscription.ok) expect(subscription.error.code).toBe('permission_denied')
  })

  it('载荷不符合 schema 时拒绝', () => {
    const { bus } = createBus()
    const error = bus.publish(serversState, { value: 'bad' }, { source: 'servers' })
    expect(error?.code).toBe('invalid_payload')
  })

  it('超过载荷上限时拒绝', () => {
    const { bus } = createBus({ maxPayloadBytes: 8 })
    const error = bus.publish(serversState, { value: 123456 }, { source: 'servers' })
    expect(error?.code).toBe('payload_too_large')
  })

  it('超过发布频率时拒绝', () => {
    const { bus } = createBus({ maxPublishesPerSecond: 2 })
    expect(bus.publish(serversState, { value: 1 }, { source: 'servers' })).toBeNull()
    expect(bus.publish(serversState, { value: 2 }, { source: 'servers' })).toBeNull()
    expect(bus.publish(serversState, { value: 3 }, { source: 'servers' })?.code).toBe(
      'rate_limited',
    )
  })

  it('单个订阅者抛错不影响其他订阅者，连续异常后暂停', () => {
    const { bus } = createBus({ maxSubscriberErrors: 2 })
    let good = 0
    bus.subscribe(
      serversState,
      () => {
        throw new Error('boom')
      },
      { source: 'phone' },
    )
    bus.subscribe(
      serversState,
      () => {
        good += 1
      },
      { source: 'phone' },
    )

    bus.publish(serversState, { value: 1 }, { source: 'servers' })
    bus.publish(serversState, { value: 2 }, { source: 'servers' })
    bus.publish(serversState, { value: 3 }, { source: 'servers' })

    expect(good).toBe(3)
    expect(bus.subscriberCount('servers.state.changed')).toBe(1)
  })

  it('取消订阅后不再接收，且可以清空保留值', () => {
    const { bus } = createBus()
    let calls = 0
    const result = bus.subscribe(
      serversState,
      () => {
        calls += 1
      },
      { source: 'phone' },
    )
    if (!result.ok) throw new Error(result.error.message)
    result.subscription.dispose()
    bus.publish(serversState, { value: 1 }, { source: 'servers' })
    expect(calls).toBe(0)
    expect(bus.clearRetained('servers.state.changed', 'servers')).toBeNull()
    expect(bus.state(serversState)).toBeUndefined()
  })

  it('只有主题所有者可以清空保留值', () => {
    const { bus } = createBus()
    bus.publish(serversState, { value: 1 }, { source: 'servers' })
    expect(bus.clearRetained('servers.state.changed', 'phone')?.code).toBe('permission_denied')
  })
})
