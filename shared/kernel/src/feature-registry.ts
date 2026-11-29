/** 功能包注册表实现：发现、校验、依赖排序、激活与失败隔离。 */

import {
  coreFeaturesChangedTopic,
  type FeatureHandle,
  type FeatureMainPlugin,
  type FeatureManifest,
  type FeatureState,
  type FeatureStatus,
  type NavTarget,
} from '@fangcun/contracts'
import { createFeatureContext } from './context'
import type { Diagnostics } from './diagnostics'
import type { DisposableStore } from './disposable'
import { FeatureCommunicationError } from './errors'
import type { MessageBus } from './message-bus'
import type { PermissionBroker } from './permissions'
import { satisfiesSdk } from './semver'
import type { ServiceRegistry } from './service-registry'

export const DEFAULT_SDK_VERSION = '1.0.0'
const DEFAULT_REGISTER_TIMEOUT_MS = 10_000
const DEFAULT_DISPOSE_TIMEOUT_MS = 4000

export interface FeatureRegistryOptions {
  readonly plugins: readonly FeatureMainPlugin[]
  readonly manifests: readonly FeatureManifest[]
  readonly bus: MessageBus
  readonly services: ServiceRegistry
  readonly permissions: PermissionBroker
  readonly diagnostics: Diagnostics
  readonly dataRoot: string
  readonly navigation: {
    showMainWindow(): void
    navigate(target: NavTarget): void
  }
  readonly isQuitting: () => boolean
  readonly logger: (scope: string, message: string, detail?: unknown) => void
  readonly sdkVersion?: string
  readonly registerTimeoutMs?: number
  readonly disposeTimeoutMs?: number
}

interface FeatureEntry {
  readonly plugin: FeatureMainPlugin
  readonly manifest: FeatureManifest | null
  status: FeatureStatus
  handle: FeatureHandle | null
  disposables: DisposableStore | null
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), Math.max(1, ms))
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 功能包注册表：发现、校验、依赖排序、激活、停用与失败隔离。
 * 单个功能包注册失败不会影响其他功能包与主窗。
 */
export class FeatureRegistry {
  private readonly options: FeatureRegistryOptions
  private readonly entries = new Map<string, FeatureEntry>()
  private readonly activationOrder: FeatureEntry[] = []
  private started = false

  constructor(options: FeatureRegistryOptions) {
    this.options = options
    this.buildEntries()
  }

  async start(): Promise<void> {
    if (this.started) return
    this.started = true

    this.validateEntries()
    const ordered = this.sortEntries()
    for (const entry of ordered) {
      await this.activate(entry)
    }
    this.publishStatuses()
  }

  statuses(): FeatureStatus[] {
    return [...this.entries.values()].map((entry) => ({ ...entry.status }))
  }

  setWindowActive(active: boolean): void {
    for (const entry of this.activationOrder) {
      try {
        entry.handle?.setWindowActive?.(active)
      } catch (error) {
        this.options.logger('kernel/registry', '窗口活跃态同步失败', {
          id: entry.plugin.id,
          message: errorMessage(error),
        })
      }
    }
  }

  async disposeAll(): Promise<void> {
    for (const entry of [...this.activationOrder].reverse()) {
      const handle = entry.handle
      entry.handle = null
      if (handle !== null) {
        try {
          await withTimeout(
            Promise.resolve(handle.dispose()),
            this.options.disposeTimeoutMs ?? DEFAULT_DISPOSE_TIMEOUT_MS,
            `功能包 ${entry.plugin.id} dispose 超时`,
          )
        } catch (error) {
          this.options.logger('kernel/registry', '功能包停用失败', {
            id: entry.plugin.id,
            message: errorMessage(error),
          })
        }
      }
      this.cleanupEntry(entry)
      entry.status = { ...entry.status, state: 'stopped', reason: null }
    }
    this.activationOrder.length = 0
    this.publishStatuses()
  }

  private buildEntries(): void {
    const manifests = new Map(this.options.manifests.map((manifest) => [manifest.id, manifest]))
    for (const plugin of this.options.plugins) {
      const manifest = manifests.get(plugin.id) ?? null
      if (this.entries.has(plugin.id)) {
        this.options.diagnostics.record(
          'feature.duplicate',
          'kernel',
          `重复的功能包 id：${plugin.id}`,
        )
        continue
      }
      this.entries.set(plugin.id, {
        plugin,
        manifest,
        status: {
          id: plugin.id,
          name: manifest?.name ?? plugin.id,
          version: manifest?.version ?? '0.0.0',
          state: 'discovered',
          reason: null,
        },
        handle: null,
        disposables: null,
      })
    }
  }

  private validateEntries(): void {
    const sdkVersion = this.options.sdkVersion ?? DEFAULT_SDK_VERSION

    for (const entry of this.entries.values()) {
      const manifest = entry.manifest
      if (manifest === null) {
        this.setInvalid(entry, '缺少功能包清单')
        continue
      }
      if (manifest.id !== entry.plugin.id) {
        this.setInvalid(entry, `清单 id ${manifest.id} 与插件 id ${entry.plugin.id} 不一致`)
        continue
      }
      if (!satisfiesSdk(manifest.sdk, sdkVersion)) {
        this.setInvalid(entry, `SDK 版本不匹配：需要 ${manifest.sdk}，基座 ${sdkVersion}`)
        continue
      }
      const manifestError = this.options.permissions.validateManifest(manifest)
      if (manifestError !== null) {
        this.setInvalid(entry, manifestError)
        continue
      }
      const definitionError = this.validateDefinitions(entry)
      if (definitionError !== null) {
        this.setInvalid(entry, definitionError)
        continue
      }

      const missing = (manifest.requires ?? []).find((id) => !this.entries.has(id))
      if (missing !== undefined) {
        this.setBlocked(entry, `缺少必需依赖：${missing}`)
        continue
      }
      entry.status = { ...entry.status, state: 'validated', reason: null }
    }

    // 依赖本身不可用的，依赖者也不激活。
    let changed = true
    while (changed) {
      changed = false
      for (const entry of this.entries.values()) {
        if (entry.status.state !== 'validated' || entry.manifest === null) continue
        const broken = (entry.manifest.requires ?? []).find((id) => {
          const dependency = this.entries.get(id)
          return (
            dependency === undefined ||
            dependency.status.state === 'invalid' ||
            dependency.status.state === 'blocked'
          )
        })
        if (broken !== undefined) {
          this.setBlocked(entry, `依赖 ${broken} 不可用`)
          changed = true
        }
      }
    }
  }

  /** 导出定义与 manifest 声明必须一致，避免「声明了但没实现」或反之。 */
  private validateDefinitions(entry: FeatureEntry): string | null {
    const communication = entry.manifest?.communication ?? {}
    const publishes = communication.publishes ?? []
    const provides = communication.provides ?? []

    for (const topic of entry.plugin.topics ?? []) {
      if (!publishes.includes(topic.name)) {
        return `主题 ${topic.name} 未在 manifest 的 publishes 声明`
      }
    }
    const serviceNames = (entry.plugin.services ?? []).map((service) => service.name)
    for (const name of serviceNames) {
      if (!provides.includes(name)) return `服务 ${name} 未在 manifest 的 provides 声明`
    }
    for (const name of provides) {
      if (!serviceNames.includes(name)) return `manifest 声明了服务 ${name}，但插件没有导出定义`
    }
    return null
  }

  /** Kahn 拓扑排序；环路里的功能包标记 blocked，不参与激活。 */
  private sortEntries(): FeatureEntry[] {
    const validated = [...this.entries.values()].filter(
      (entry) => entry.status.state === 'validated',
    )
    const validatedIds: Set<string> = new Set(validated.map((entry) => entry.plugin.id))
    const indegree = new Map<string, number>()
    const dependents = new Map<string, string[]>()

    for (const entry of validated) indegree.set(entry.plugin.id, 0)
    for (const entry of validated) {
      const manifest = entry.manifest
      if (manifest === null) continue
      for (const requirement of manifest.requires ?? []) {
        if (!validatedIds.has(requirement)) continue
        indegree.set(entry.plugin.id, (indegree.get(entry.plugin.id) ?? 0) + 1)
        const list = dependents.get(requirement) ?? []
        list.push(entry.plugin.id)
        dependents.set(requirement, list)
      }
    }

    const queue = validated.filter((entry) => (indegree.get(entry.plugin.id) ?? 0) === 0)
    const ordered: FeatureEntry[] = []
    while (queue.length > 0) {
      const next = queue.shift()
      if (next === undefined) break
      ordered.push(next)
      for (const dependent of dependents.get(next.plugin.id) ?? []) {
        const remaining = (indegree.get(dependent) ?? 0) - 1
        indegree.set(dependent, remaining)
        if (remaining === 0) {
          const entry = this.entries.get(dependent)
          if (entry !== undefined) queue.push(entry)
        }
      }
    }

    if (ordered.length < validated.length) {
      const orderedIds = new Set(ordered.map((entry) => entry.plugin.id))
      for (const entry of validated) {
        if (!orderedIds.has(entry.plugin.id)) this.setBlocked(entry, '依赖循环')
      }
    }
    return ordered
  }

  private async activate(entry: FeatureEntry): Promise<void> {
    if (entry.status.state !== 'validated' || entry.manifest === null) return

    const missing = (entry.manifest.requires ?? []).find((id) => {
      const dependency = this.entries.get(id)
      return dependency === undefined || dependency.status.state !== 'active'
    })
    if (missing !== undefined) {
      this.setBlocked(entry, `依赖 ${missing} 未激活`)
      return
    }

    entry.status = { ...entry.status, state: 'registered', reason: null }
    const registrationError = this.registerDefinitions(entry)
    if (registrationError !== null) {
      this.setInvalid(entry, registrationError)
      return
    }

    const bundle = createFeatureContext({
      id: entry.plugin.id,
      dataRoot: this.options.dataRoot,
      bus: this.options.bus,
      services: this.options.services,
      navigation: this.options.navigation,
      isQuitting: this.options.isQuitting,
      logger: this.options.logger,
      diagnostics: this.options.diagnostics,
    })
    entry.disposables = bundle.disposables

    try {
      const handle = await withTimeout(
        entry.plugin.register(bundle.context),
        this.options.registerTimeoutMs ?? DEFAULT_REGISTER_TIMEOUT_MS,
        `功能包 ${entry.plugin.id} 注册超时`,
      )
      if (typeof handle?.dispose !== 'function') {
        throw new Error('register 没有返回有效句柄')
      }
      entry.handle = handle
      entry.status = { ...entry.status, state: 'active', reason: null }
      this.activationOrder.push(entry)
      this.options.diagnostics.count('feature.active')
      this.options.logger('kernel/registry', '功能包已激活', { id: entry.plugin.id })
    } catch (error) {
      const state: FeatureState =
        error instanceof FeatureCommunicationError && error.code === 'service_conflict'
          ? 'conflict'
          : 'failed'
      entry.status = { ...entry.status, state, reason: errorMessage(error) }
      this.cleanupEntry(entry)
      this.options.diagnostics.count('feature.failed')
      this.options.diagnostics.record('feature.failed', entry.plugin.id, errorMessage(error))
      this.options.logger('kernel/registry', '功能包注册失败', {
        id: entry.plugin.id,
        message: errorMessage(error),
      })
    }
  }

  private registerDefinitions(entry: FeatureEntry): string | null {
    for (const topic of entry.plugin.topics ?? []) {
      const error = this.options.bus.register(topic)
      if (error !== null) return `主题 ${topic.name} 登记失败：${error.message}`
    }
    for (const service of entry.plugin.services ?? []) {
      const error = this.options.services.register(service)
      if (error !== null) return `服务 ${service.name} 登记失败：${error.message}`
    }
    return null
  }

  private cleanupEntry(entry: FeatureEntry): void {
    entry.disposables?.dispose()
    entry.disposables = null
    this.options.bus.disposeSource(entry.plugin.id)
    this.options.services.disposeSource(entry.plugin.id)
  }

  private setInvalid(entry: FeatureEntry, reason: string): void {
    entry.status = { ...entry.status, state: 'invalid', reason }
    this.options.diagnostics.record('feature.invalid', entry.plugin.id, reason)
  }

  private setBlocked(entry: FeatureEntry, reason: string): void {
    entry.status = { ...entry.status, state: 'blocked', reason }
    this.options.diagnostics.record('feature.blocked', entry.plugin.id, reason)
  }

  private publishStatuses(): void {
    const error = this.options.bus.publish(
      coreFeaturesChangedTopic,
      { features: this.statuses() },
      { source: 'core' },
    )
    if (error !== null) {
      this.options.logger('kernel/registry', '发布功能包状态失败', { message: error.message })
    }
  }
}
