/** 基座内核装配：把权限、总线、服务、诊断与功能包注册表组装成一个门面。 */

import {
  coreNavigationService,
  coreNotificationsService,
  coreServiceChangedTopic,
  type FeatureMainPlugin,
  type FeatureManifest,
  type FeatureStatus,
  type KernelDiagnostics,
  knownTopicDefinitions,
  type NavTarget,
} from '@fangcun/contracts'
import { Diagnostics } from './diagnostics'
import { FeatureRegistry } from './feature-registry'
import { MessageBus } from './message-bus'
import { PermissionBroker } from './permissions'
import { ServiceRegistry } from './service-registry'

export const PLUGIN_SDK_VERSION = '1.0.0'

export interface KernelNavigation {
  showMainWindow(): void
  navigate(target: NavTarget): void
}

export interface KernelOptions {
  readonly plugins: readonly FeatureMainPlugin[]
  readonly manifests: readonly FeatureManifest[]
  readonly dataRoot: string
  readonly logger: (scope: string, message: string, detail?: unknown) => void
  readonly navigation: KernelNavigation
  readonly isQuitting: () => boolean
  readonly notify: (level: 'info' | 'warn' | 'error', message: string) => void
  readonly sdkVersion?: string
  readonly registerTimeoutMs?: number
  readonly disposeTimeoutMs?: number
  readonly maxPayloadBytes?: number
  readonly maxPublishesPerSecond?: number
  readonly maxSubscriberErrors?: number
  /** 服务调用超时上限；生图这类长请求需要高于默认的 30s。 */
  readonly serviceMaxTimeoutMs?: number
}

/**
 * 基座内核门面：装配权限、总线、服务、诊断与功能包注册表。
 * 主进程只需要创建一次，然后把 registry 的窗口活跃态和退出清理接上。
 */
export class Kernel {
  readonly diagnostics: Diagnostics
  readonly permissions: PermissionBroker
  readonly bus: MessageBus
  readonly services: ServiceRegistry
  readonly registry: FeatureRegistry

  constructor(options: KernelOptions) {
    this.diagnostics = new Diagnostics()
    this.permissions = new PermissionBroker(options.manifests)
    this.bus = new MessageBus({
      permissions: this.permissions,
      diagnostics: this.diagnostics,
      logger: options.logger,
      ...(options.maxPayloadBytes === undefined
        ? {}
        : { maxPayloadBytes: options.maxPayloadBytes }),
      ...(options.maxPublishesPerSecond === undefined
        ? {}
        : { maxPublishesPerSecond: options.maxPublishesPerSecond }),
      ...(options.maxSubscriberErrors === undefined
        ? {}
        : { maxSubscriberErrors: options.maxSubscriberErrors }),
    })
    this.services = new ServiceRegistry({
      permissions: this.permissions,
      diagnostics: this.diagnostics,
      logger: options.logger,
      ...(options.serviceMaxTimeoutMs === undefined
        ? {}
        : { maxTimeoutMs: options.serviceMaxTimeoutMs }),
    })

    for (const topic of knownTopicDefinitions) {
      const error = this.bus.register(topic)
      if (error !== null) {
        options.logger('kernel', '核心主题登记失败', {
          topic: topic.name,
          message: error.message,
        })
      }
    }
    for (const service of [coreNavigationService, coreNotificationsService]) {
      const error = this.services.register(service)
      if (error !== null) {
        options.logger('kernel', '核心服务登记失败', {
          service: service.name,
          message: error.message,
        })
      }
    }

    this.services.onAvailability((name, available, version) => {
      this.bus.publish(coreServiceChangedTopic, { name, available, version }, { source: 'core' })
    })

    const navigationImplementation = {
      navigate: ({ target }: { target: NavTarget }) => {
        options.navigation.navigate(target)
        return { ok: true as const }
      },
      showMainWindow: () => {
        options.navigation.showMainWindow()
        return { ok: true as const }
      },
    }
    const notificationImplementation = {
      toast: ({ level, message }: { level: 'info' | 'warn' | 'error'; message: string }) => {
        options.notify(level, message)
        return { ok: true as const }
      },
    }

    const navigation = this.services.provide(coreNavigationService, navigationImplementation, {
      source: 'core',
    })
    if (!navigation.ok) {
      options.logger('kernel', '导航服务注册失败', { message: navigation.error.message })
    }
    const notifications = this.services.provide(
      coreNotificationsService,
      notificationImplementation,
      { source: 'core' },
    )
    if (!notifications.ok) {
      options.logger('kernel', '通知服务注册失败', { message: notifications.error.message })
    }

    this.registry = new FeatureRegistry({
      plugins: options.plugins,
      manifests: options.manifests,
      bus: this.bus,
      services: this.services,
      permissions: this.permissions,
      diagnostics: this.diagnostics,
      dataRoot: options.dataRoot,
      navigation: options.navigation,
      isQuitting: options.isQuitting,
      logger: options.logger,
      ...(options.sdkVersion === undefined ? {} : { sdkVersion: options.sdkVersion }),
      ...(options.registerTimeoutMs === undefined
        ? {}
        : { registerTimeoutMs: options.registerTimeoutMs }),
      ...(options.disposeTimeoutMs === undefined
        ? {}
        : { disposeTimeoutMs: options.disposeTimeoutMs }),
    })
  }

  start(): Promise<void> {
    return this.registry.start()
  }

  setWindowActive(active: boolean): void {
    this.registry.setWindowActive(active)
  }

  features(): FeatureStatus[] {
    return this.registry.statuses()
  }

  diagnosticsSnapshot(): KernelDiagnostics {
    return this.diagnostics.snapshot(this.bus.describe(), this.services.describeAll())
  }

  async dispose(): Promise<void> {
    await this.registry.disposeAll()
    this.services.dispose()
    this.bus.dispose()
  }
}
