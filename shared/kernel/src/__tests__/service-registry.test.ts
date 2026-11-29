import { defineService, type FeatureManifest } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Diagnostics } from '../diagnostics'
import { PermissionBroker } from '../permissions'
import { ServiceRegistry } from '../service-registry'

const manifests: FeatureManifest[] = [
  {
    id: 'servers',
    name: '服务器',
    version: '1.0.0',
    sdk: '^1.0.0',
    communication: {
      publishes: [],
      subscribes: [],
      provides: ['servers.echo'],
      consumes: ['phone.echo'],
    },
  },
  {
    id: 'phone',
    name: '手机控制',
    version: '1.0.0',
    sdk: '^1.0.0',
    communication: {
      publishes: [],
      subscribes: [],
      provides: ['phone.echo'],
      consumes: ['servers.echo'],
    },
  },
  {
    id: 'wallpaper',
    name: '手机控制',
    version: '1.0.0',
    sdk: '^1.0.0',
    communication: { provides: [], consumes: [] },
  },
]

const echo = defineService({
  name: 'servers.echo',
  version: 1,
  methods: {
    echo: {
      request: z.object({ text: z.string() }),
      response: z.object({ text: z.string() }),
    },
    slow: {
      request: z.object({}),
      response: z.object({ ok: z.boolean() }),
    },
  },
})

function createRegistry() {
  const diagnostics = new Diagnostics()
  const permissions = new PermissionBroker(manifests)
  const registry = new ServiceRegistry({ permissions, diagnostics })
  registry.register(echo)
  return { registry, diagnostics }
}

type Implementation = Parameters<ServiceRegistry['provide']>[1]

function implementation(overrides: Partial<Implementation> = {}): Implementation {
  return {
    echo: (request) => ({ text: (request as { text: string }).text }),
    slow: async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
      return { ok: true }
    },
    ...overrides,
  }
}

describe('ServiceRegistry', () => {
  it('提供 / 消费成功并校验参数与返回值', async () => {
    const { registry } = createRegistry()
    const provided = registry.provide(echo, implementation(), { source: 'servers' })
    expect(provided.ok).toBe(true)

    const result = await registry.call('servers.echo', 'echo', { text: 'hi' }, { source: 'phone' })
    expect(result).toEqual({ ok: true, value: { text: 'hi' } })

    const invalid = await registry.call('servers.echo', 'echo', { text: 1 }, { source: 'phone' })
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.error.code).toBe('invalid_payload')
  })

  it('没有提供者时 service_unavailable', async () => {
    const { registry } = createRegistry()
    const result = await registry.call('servers.echo', 'echo', { text: 'hi' }, { source: 'phone' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('service_unavailable')
  })

  it('未声明消费时 permission_denied', async () => {
    const { registry } = createRegistry()
    registry.provide(echo, implementation(), { source: 'servers' })
    const result = await registry.call(
      'servers.echo',
      'echo',
      { text: 'hi' },
      { source: 'wallpaper' },
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('permission_denied')
  })

  it('重复提供者 service_conflict', () => {
    const { registry } = createRegistry()
    expect(registry.provide(echo, implementation(), { source: 'servers' }).ok).toBe(true)
    const conflict = registry.provide(echo, implementation(), { source: 'servers' })
    expect(conflict.ok).toBe(false)
    if (!conflict.ok) expect(conflict.error.code).toBe('service_conflict')
  })

  it('超时映射为 timeout', async () => {
    const { registry } = createRegistry()
    registry.provide(echo, implementation(), { source: 'servers' })
    const result = await registry.call(
      'servers.echo',
      'slow',
      {},
      { source: 'phone', timeoutMs: 10 },
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('timeout')
  })

  it('AbortSignal 取消映射为 cancelled', async () => {
    const { registry } = createRegistry()
    registry.provide(echo, implementation(), { source: 'servers' })
    const controller = new AbortController()
    const pending = registry.call(
      'servers.echo',
      'slow',
      {},
      { source: 'phone', signal: controller.signal },
    )
    controller.abort()
    const result = await pending
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('cancelled')
  })

  it('提供者停用时进行中的调用 service_disposed', async () => {
    const { registry } = createRegistry()
    const provided = registry.provide(echo, implementation(), { source: 'servers' })
    if (!provided.ok) throw new Error(provided.error.message)

    const pending = registry.call('servers.echo', 'slow', {}, { source: 'phone' })
    provided.disposable.dispose()
    const result = await pending
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('service_disposed')
  })

  it('提供者异常映射为 provider_error 且不泄漏细节', async () => {
    const { registry } = createRegistry()
    registry.provide(
      echo,
      implementation({
        echo: () => {
          throw new Error('secret detail')
        },
      }),
      { source: 'servers' },
    )
    const result = await registry.call('servers.echo', 'echo', { text: 'hi' }, { source: 'phone' })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('provider_error')
      expect(result.error.message).not.toContain('secret detail')
    }
  })

  it('可用性变化通知监听者', () => {
    const { registry } = createRegistry()
    const events: Array<[string, boolean]> = []
    registry.onAvailability((name, available) => events.push([name, available]))
    const provided = registry.provide(echo, implementation(), { source: 'servers' })
    if (!provided.ok) throw new Error(provided.error.message)
    provided.disposable.dispose()
    expect(events).toEqual([
      ['servers.echo', true],
      ['servers.echo', false],
    ])
  })
})
