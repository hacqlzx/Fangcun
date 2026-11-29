/** 功能包 ACL：按 manifest 的 communication 声明校验发布、订阅、提供与消费。 */

import type { FeatureCommunicationManifest, FeatureManifest } from '@fangcun/contracts'

const CORE_SOURCE = 'core'

/** 始终允许消费的核心服务；其余 core.* 需要在 consumes 里声明。 */
const ALWAYS_ALLOWED_CONSUMES: ReadonlySet<string> = new Set([
  'core.navigation',
  'core.notifications',
])

export interface NormalizedManifest {
  readonly id: string
  readonly name: string
  readonly version: string
  readonly sdk: string
  readonly communication: Required<FeatureCommunicationManifest>
  readonly permissions: readonly string[]
  readonly requires: readonly string[]
  readonly optional: readonly string[]
}

function normalize(manifest: FeatureManifest): NormalizedManifest {
  const communication = manifest.communication ?? {}
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    sdk: manifest.sdk,
    communication: {
      publishes: communication.publishes ?? [],
      subscribes: communication.subscribes ?? [],
      provides: communication.provides ?? [],
      consumes: communication.consumes ?? [],
    },
    permissions: manifest.permissions ?? [],
    requires: manifest.requires ?? [],
    optional: manifest.optional ?? [],
  }
}

/**
 * 按 manifest 的 communication 声明做 ACL。
 * 编译期功能包是仓库可信代码，但仍按声明检查，防止误用与后续收紧时漏项。
 */
export class PermissionBroker {
  private readonly manifests = new Map<string, NormalizedManifest>()

  constructor(manifests: readonly FeatureManifest[]) {
    for (const manifest of manifests) this.manifests.set(manifest.id, normalize(manifest))
  }

  has(source: string): boolean {
    return source === CORE_SOURCE || this.manifests.has(source)
  }

  manifestOf(source: string): NormalizedManifest | undefined {
    return this.manifests.get(source)
  }

  /** 只允许发布自己命名空间下、且声明过的主题。 */
  canPublish(source: string, topic: string): boolean {
    if (source === CORE_SOURCE) return true
    const manifest = this.manifests.get(source)
    if (manifest === undefined) return false
    const owner = topic.split('.')[0]
    return owner === source && manifest.communication.publishes.includes(topic)
  }

  /** 订阅 core.* 不需要声明；跨功能包业务主题必须声明。 */
  canSubscribe(source: string, topic: string): boolean {
    if (source === CORE_SOURCE) return true
    const manifest = this.manifests.get(source)
    if (manifest === undefined) return false
    if (topic.startsWith('core.')) return true
    return manifest.communication.subscribes.includes(topic)
  }

  /** core.* 保留给基座；功能包只能提供自己命名空间下、且声明过的服务。 */
  canProvide(source: string, service: string): boolean {
    if (source === CORE_SOURCE) return true
    if (service.startsWith('core.')) return false
    const manifest = this.manifests.get(source)
    if (manifest === undefined) return false
    const owner = service.split('.')[0]
    return owner === source && manifest.communication.provides.includes(service)
  }

  canConsume(source: string, service: string): boolean {
    if (source === CORE_SOURCE) return true
    const manifest = this.manifests.get(source)
    if (manifest === undefined) return false
    if (ALWAYS_ALLOWED_CONSUMES.has(service)) return true
    return manifest.communication.consumes.includes(service)
  }

  /** 启动期校验 manifest 自身的一致性；返回错误文案或 null。 */
  validateManifest(manifest: FeatureManifest): string | null {
    const normalized = normalize(manifest)
    if (!/^[a-z][a-z0-9-]*$/.test(normalized.id)) return `功能包 id 不合法：${normalized.id}`

    for (const topic of normalized.communication.publishes) {
      if (!topic.startsWith(`${normalized.id}.`)) {
        return `只能发布 ${normalized.id}.* 命名空间的主题：${topic}`
      }
    }
    for (const service of normalized.communication.provides) {
      if (service.startsWith('core.')) return `不得提供 core.* 服务：${service}`
      if (!service.startsWith(`${normalized.id}.`)) {
        return `只能提供 ${normalized.id}.* 命名空间的服务：${service}`
      }
    }
    if (normalized.requires.includes(normalized.id)) return '不能硬依赖自己'
    if (normalized.optional.includes(normalized.id)) return '不能软依赖自己'
    return null
  }
}
