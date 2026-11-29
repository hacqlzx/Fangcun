import { type EventMeta, kernelChannels } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import { createRendererClient, type RendererClientBridge } from '../renderer'

interface FakeBridge {
  readonly bridge: RendererClientBridge
  readonly calls: Array<{ channel: string; payload: unknown }>
  emit(channel: string, payload: unknown): void
}

function createFakeBridge(
  handler: (channel: string, payload: unknown) => unknown = () => ({ ok: true }),
): FakeBridge {
  const listeners = new Map<string, Set<(payload: unknown) => void>>()
  const calls: Array<{ channel: string; payload: unknown }> = []
  return {
    bridge: {
      invoke: async (channel, payload) => {
        calls.push({ channel, payload })
        return handler(channel, payload)
      },
      subscribe: (channel, listener) => {
        const set = listeners.get(channel) ?? new Set()
        set.add(listener)
        listeners.set(channel, set)
        return () => {
          set.delete(listener)
        }
      },
    },
    calls,
    emit(channel, payload) {
      for (const listener of listeners.get(channel) ?? []) listener(payload)
    },
  }
}

const meta: EventMeta = {
  id: 'event-1',
  topic: 'pi.state.changed',
  source: 'pi',
  timestamp: 1,
  retained: false,
  schemaVersion: 1,
}

describe('renderer client', () => {
  it('订阅按 subscriptionId 分发事件，取消后不再收到', async () => {
    const fake = createFakeBridge()
    const client = createRendererClient(fake.bridge)
    const received: unknown[] = []
    const result = await client.bus.subscribe(
      'pi.state.changed',
      (payload) => received.push(payload),
      'pi',
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const call = fake.calls[0]
    const subscriptionId = (call?.payload as { subscriptionId?: string } | undefined)
      ?.subscriptionId
    expect(subscriptionId).toBeTruthy()
    fake.emit(kernelChannels.busEvent, {
      subscriptionId,
      topic: 'pi.state.changed',
      payload: { value: 1 },
      meta,
    })
    expect(received).toEqual([{ value: 1 }])

    result.unsubscribe()
    fake.emit(kernelChannels.busEvent, {
      subscriptionId,
      topic: 'pi.state.changed',
      payload: { value: 2 },
      meta,
    })
    expect(received).toEqual([{ value: 1 }])
    expect(fake.calls.some((item) => item.channel === kernelChannels.busUnsubscribe)).toBe(true)
  })

  it('发布权限被拒绝时返回 BusError', async () => {
    const fake = createFakeBridge(() => ({
      ok: false,
      error: {
        code: 'permission_denied',
        message: '未声明',
        retryable: false,
      },
    }))
    const client = createRendererClient(fake.bridge)
    const error = await client.bus.publish('files.state.changed', { ok: true }, 'pi')
    expect(error?.code).toBe('permission_denied')
  })

  it('服务调用与描述透传网关结果', async () => {
    const fake = createFakeBridge((channel) => {
      if (channel === kernelChannels.serviceCall) return { ok: true, value: { text: 'hi' } }
      if (channel === kernelChannels.serviceDescribe) {
        return { ok: true, available: true, version: 1 }
      }
      return { ok: true }
    })
    const client = createRendererClient(fake.bridge)
    const called = await client.services.call('pi.echo', 'echo', { text: 'hi' }, 'pi')
    expect(called).toEqual({ ok: true, value: { text: 'hi' } })
    const described = await client.services.describe('pi.echo', 'pi')
    expect(described).toEqual({ ok: true, available: true, version: 1 })
  })
})
