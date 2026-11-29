import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  coreNavigationService,
  coreNotificationsService,
  defineTopic,
  type FeatureMainPlugin,
  type FeatureManifest,
} from '@fangcun/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { Kernel } from '../kernel'

const serversTopic = defineTopic({
  name: 'servers.state.changed',
  schema: z.object({ value: z.number() }),
  retain: true,
})

const manifests: FeatureManifest[] = [
  {
    id: 'servers',
    name: '服务器',
    version: '1.0.0',
    sdk: '^1.0.0',
    communication: {
      publishes: ['servers.state.changed'],
      subscribes: [],
      provides: [],
      consumes: [],
    },
  },
]

const tempDirs: string[] = []
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('Kernel', () => {
  it('装配核心导航 / 通知服务，并允许功能包通过上下文调用', async () => {
    const navigate = vi.fn()
    const showMainWindow = vi.fn()
    const notify = vi.fn()
    const dataRoot = mkdtempSync(join(tmpdir(), 'fangcun-kernel-'))
    tempDirs.push(dataRoot)

    const plugin: FeatureMainPlugin = {
      id: 'servers',
      topics: [serversTopic],
      register: async (context) => {
        const navigation = context.services.consume(coreNavigationService)
        await navigation.navigate({ target: 'servers' })
        await navigation.showMainWindow({})
        const notifications = context.services.consume(coreNotificationsService)
        await notifications.toast({ level: 'info', message: '已连接' })
        context.bus.publish(serversTopic, { value: 1 })
        return { dispose: () => undefined }
      },
    }

    const kernel = new Kernel({
      plugins: [plugin],
      manifests,
      dataRoot,
      logger: () => undefined,
      navigation: { navigate, showMainWindow },
      isQuitting: () => false,
      notify,
    })

    await kernel.start()
    expect(navigate).toHaveBeenCalledWith('servers')
    expect(showMainWindow).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith('info', '已连接')
    expect(kernel.features()[0]?.state).toBe('active')

    const diagnostics = kernel.diagnosticsSnapshot()
    expect(diagnostics.topics.some((topic) => topic.name === 'servers.state.changed')).toBe(true)
    expect(diagnostics.services.some((service) => service.name === 'core.navigation')).toBe(true)
    expect(diagnostics.counters['bus.publish']).toBeGreaterThan(0)

    await kernel.dispose()
    expect(kernel.features()[0]?.state).toBe('stopped')
  })
})
