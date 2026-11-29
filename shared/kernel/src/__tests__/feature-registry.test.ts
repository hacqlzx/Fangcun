import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  coreFeaturesChangedTopic,
  defineTopic,
  type FeatureHandle,
  type FeatureMainPlugin,
  type FeatureManifest,
} from '@fangcun/contracts'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Diagnostics } from '../diagnostics'
import { FeatureRegistry } from '../feature-registry'
import { MessageBus } from '../message-bus'
import { PermissionBroker } from '../permissions'
import { ServiceRegistry } from '../service-registry'

const serversTopic = defineTopic({
  name: 'servers.state.changed',
  schema: z.object({ value: z.number() }),
  retain: true,
})

const tempDirs: string[] = []
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function manifest(id: string, overrides: Partial<FeatureManifest> = {}): FeatureManifest {
  return {
    id,
    name: id,
    version: '1.0.0',
    sdk: '^1.0.0',
    communication: { publishes: [], subscribes: [], provides: [], consumes: [] },
    ...overrides,
  }
}

function createRegistry(
  plugins: readonly FeatureMainPlugin[],
  manifests: readonly FeatureManifest[],
  sdkVersion = '1.0.0',
) {
  const diagnostics = new Diagnostics()
  const permissions = new PermissionBroker(manifests)
  const bus = new MessageBus({ permissions, diagnostics })
  const services = new ServiceRegistry({ permissions, diagnostics })
  bus.register(coreFeaturesChangedTopic)
  bus.register(serversTopic)
  const dataRoot = mkdtempSync(join(tmpdir(), 'fangcun-kernel-'))
  tempDirs.push(dataRoot)
  const registry = new FeatureRegistry({
    plugins,
    manifests,
    bus,
    services,
    permissions,
    diagnostics,
    dataRoot,
    navigation: { showMainWindow: () => undefined, navigate: () => undefined },
    isQuitting: () => false,
    logger: () => undefined,
    sdkVersion,
  })
  return { registry, bus, services, dataRoot }
}

describe('FeatureRegistry', () => {
  it('按依赖顺序激活，逆序释放，并允许功能包通过上下文通信', async () => {
    const order: string[] = []
    const received: number[] = []
    let phoneActive = false

    const serversPlugin: FeatureMainPlugin = {
      id: 'servers',
      topics: [serversTopic],
      register: async (context) => {
        order.push('servers')
        expect(context.dataDir).toContain('servers')
        expect(phoneActive).toBe(true)
        context.bus.publish(serversTopic, { value: 7 })
        return {
          dispose: () => {
            order.push('dispose:servers')
          },
        }
      },
    }
    const phonePlugin: FeatureMainPlugin = {
      id: 'phone',
      register: async (context) => {
        order.push('phone')
        phoneActive = true
        context.bus.subscribe(serversTopic, (payload) => {
          received.push((payload as { value: number }).value)
        })
        return {
          dispose: () => {
            order.push('dispose:phone')
          },
        }
      },
    }

    const manifests = [
      manifest('servers', {
        requires: ['phone'],
        communication: {
          publishes: ['servers.state.changed'],
          subscribes: [],
          provides: [],
          consumes: [],
        },
      }),
      manifest('phone', {
        communication: {
          publishes: [],
          subscribes: ['servers.state.changed'],
          provides: [],
          consumes: [],
        },
      }),
    ]
    const { registry, bus } = createRegistry([serversPlugin, phonePlugin], manifests)

    await registry.start()
    expect(order).toEqual(['phone', 'servers'])
    expect(received).toEqual([7])
    expect(bus.state(serversTopic)).toEqual({ value: 7 })
    expect(registry.statuses().map((status) => status.state)).toEqual(['active', 'active'])

    await registry.disposeAll()
    expect(order).toEqual(['phone', 'servers', 'dispose:servers', 'dispose:phone'])
    expect(registry.statuses().map((status) => status.state)).toEqual(['stopped', 'stopped'])
  })

  it('单个功能包注册失败不阻塞其他功能包', async () => {
    const phonePlugin: FeatureMainPlugin = {
      id: 'phone',
      register: async () => ({ dispose: () => undefined }),
    }
    const serversPlugin: FeatureMainPlugin = {
      id: 'servers',
      register: async () => {
        throw new Error('boom')
      },
    }
    const { registry } = createRegistry(
      [serversPlugin, phonePlugin],
      [manifest('servers'), manifest('phone')],
    )

    await registry.start()
    const statuses = registry.statuses()
    expect(statuses.find((status) => status.id === 'servers')?.state).toBe('failed')
    expect(statuses.find((status) => status.id === 'phone')?.state).toBe('active')
  })

  it('缺少必需依赖时 blocked，不调用 register', async () => {
    let called = false
    const plugin: FeatureMainPlugin = {
      id: 'servers',
      register: async () => {
        called = true
        return { dispose: () => undefined }
      },
    }
    const { registry } = createRegistry(
      [plugin],
      [manifest('servers', { requires: ['wallpaper'] })],
    )

    await registry.start()
    expect(called).toBe(false)
    const status = registry.statuses()[0]
    expect(status?.state).toBe('blocked')
    expect(status?.reason).toContain('wallpaper')
  })

  it('依赖循环全部 blocked', async () => {
    const serversPlugin: FeatureMainPlugin = {
      id: 'servers',
      register: async () => ({ dispose: () => undefined }),
    }
    const phonePlugin: FeatureMainPlugin = {
      id: 'phone',
      register: async () => ({ dispose: () => undefined }),
    }
    const { registry } = createRegistry(
      [serversPlugin, phonePlugin],
      [manifest('servers', { requires: ['phone'] }), manifest('phone', { requires: ['servers'] })],
    )

    await registry.start()
    expect(registry.statuses().every((status) => status.state === 'blocked')).toBe(true)
  })

  it('SDK 版本不匹配时 invalid', async () => {
    const plugin: FeatureMainPlugin = {
      id: 'servers',
      register: async () => ({ dispose: () => undefined }),
    }
    const { registry } = createRegistry([plugin], [manifest('servers', { sdk: '^2.0.0' })])
    await registry.start()
    expect(registry.statuses()[0]?.state).toBe('invalid')
  })

  it('manifest 声明了服务但插件没有导出定义时 invalid', async () => {
    const plugin: FeatureMainPlugin = {
      id: 'servers',
      register: async () => ({ dispose: () => undefined }),
    }
    const { registry } = createRegistry(
      [plugin],
      [
        manifest('servers', {
          communication: {
            publishes: [],
            subscribes: [],
            provides: ['servers.status'],
            consumes: [],
          },
        }),
      ],
    )
    await registry.start()
    const status = registry.statuses()[0]
    expect(status?.state).toBe('invalid')
    expect(status?.reason).toContain('servers.status')
  })

  it('窗口活跃态转发给所有已激活句柄', async () => {
    const states: boolean[] = []
    const plugin: FeatureMainPlugin = {
      id: 'servers',
      register: async (): Promise<FeatureHandle> => ({
        dispose: () => undefined,
        setWindowActive: (active) => states.push(active),
      }),
    }
    const { registry } = createRegistry([plugin], [manifest('servers')])
    await registry.start()
    registry.setWindowActive(false)
    expect(states).toEqual([false])
  })
})
