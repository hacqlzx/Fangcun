/** 功能包上下文工厂：按 id 隔离日志、数据目录、总线与服务，功能包拿不到其他功能的上下文。 */

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  type Disposable,
  type EventMeta,
  type FeatureBus,
  type FeatureLogger,
  type FeatureMainContext,
  type FeatureServiceHost,
  type NavigationHost,
  type PublishOptions,
  ServiceCallError,
  type ServiceCallOptions,
  type ServiceClient,
  type ServiceDefinition,
  type ServiceImplementation,
  type SubscribeOptions,
  type TopicDefinition,
} from '@fangcun/contracts'
import type { Diagnostics } from './diagnostics'
import { DisposableStore } from './disposable'
import { FeatureCommunicationError } from './errors'
import type { MessageBus } from './message-bus'
import type { ServiceRegistry } from './service-registry'

export interface FeatureContextOptions {
  readonly id: string
  readonly dataRoot: string
  readonly bus: MessageBus
  readonly services: ServiceRegistry
  readonly navigation: NavigationHost
  readonly isQuitting: () => boolean
  readonly logger: (scope: string, message: string, detail?: unknown) => void
  readonly diagnostics: Diagnostics
}

export interface FeatureContextBundle {
  readonly context: FeatureMainContext
  readonly disposables: DisposableStore
}

function createLogger(id: string, options: FeatureContextOptions): FeatureLogger {
  const scope = `feature:${id}`
  const write = (level: 'info' | 'warn' | 'error', message: string, detail?: unknown) => {
    options.logger(scope, message, detail)
    if (level !== 'info') {
      options.diagnostics.record(`feature.${level}`, id, message)
    }
  }
  return {
    info: (message, detail) => write('info', message, detail),
    warn: (message, detail) => write('warn', message, detail),
    error: (message, detail) => write('error', message, detail),
  }
}

function createBus(id: string, bus: MessageBus, log: FeatureLogger): FeatureBus {
  return {
    publish<T>(topic: TopicDefinition<T>, payload: T, options?: PublishOptions): void {
      const error = bus.publish(topic, payload, {
        source: id,
        ...(options?.retain === undefined ? {} : { retain: options.retain }),
        ...(options?.correlationId === undefined ? {} : { correlationId: options.correlationId }),
      })
      if (error !== null) {
        log.warn(`发布 ${topic.name} 失败：${error.message}`)
      }
    },
    subscribe<T>(
      topic: TopicDefinition<T>,
      handler: (payload: T, meta: EventMeta) => void,
      options?: SubscribeOptions,
    ): Disposable {
      const result = bus.subscribe(topic, (payload, meta) => handler(payload as T, meta), {
        source: id,
        ...(options?.skipRetained === undefined ? {} : { skipRetained: options.skipRetained }),
      })
      if (!result.ok) {
        log.error(`订阅 ${topic.name} 失败：${result.error.message}`)
        return { dispose: () => undefined }
      }
      return result.subscription
    },
    state<T>(topic: TopicDefinition<T>): T | undefined {
      return bus.state(topic) as T | undefined
    },
  }
}

function createServiceClient<T extends ServiceDefinition>(
  id: string,
  definition: T,
  services: ServiceRegistry,
): ServiceClient<T> {
  const client: Record<
    string,
    (request: unknown, options?: ServiceCallOptions) => Promise<unknown>
  > = {}
  for (const method of Object.keys(definition.methods)) {
    client[method] = async (request, options) => {
      const result = await services.call(definition.name, method, request, {
        source: id,
        ...(options?.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
        ...(options?.signal === undefined ? {} : { signal: options.signal }),
        ...(options?.correlationId === undefined ? {} : { correlationId: options.correlationId }),
      })
      if (!result.ok) throw new ServiceCallError(result.error)
      return result.value
    }
  }
  return client as ServiceClient<T>
}

function createServices(
  id: string,
  services: ServiceRegistry,
  log: FeatureLogger,
): FeatureServiceHost {
  return {
    provide<T extends ServiceDefinition>(
      service: T,
      implementation: ServiceImplementation<T>,
    ): Disposable {
      const result = services.provide(service, implementation, { source: id })
      if (!result.ok) {
        log.error(`提供 ${service.name} 失败：${result.error.message}`)
        throw new FeatureCommunicationError(result.error)
      }
      return result.disposable
    },
    consume<T extends ServiceDefinition>(service: T): ServiceClient<T> {
      return createServiceClient(id, service, services)
    },
    available(service: ServiceDefinition | string): boolean {
      return services.available(typeof service === 'string' ? service : service.name)
    },
    onAvailability(
      service: ServiceDefinition | string,
      listener: (available: boolean) => void,
    ): Disposable {
      const name = typeof service === 'string' ? service : service.name
      return services.onAvailability((changed, available) => {
        if (changed === name) listener(available)
      })
    },
  }
}

/** 按功能包 id 隔离日志、数据目录、总线与服务；功能包拿不到其他功能的上下文。 */
export function createFeatureContext(options: FeatureContextOptions): FeatureContextBundle {
  const dataDir = join(options.dataRoot, options.id, 'data')
  mkdirSync(dataDir, { recursive: true })

  const disposables = new DisposableStore()
  const log = createLogger(options.id, options)
  const bus = createBus(options.id, options.bus, log)
  const services = createServices(options.id, options.services, log)
  const navigation: NavigationHost = {
    showMainWindow: () => options.navigation.showMainWindow(),
    navigate: (target) => options.navigation.navigate(target),
  }

  const context: FeatureMainContext = {
    id: options.id,
    dataDir,
    log,
    bus,
    services,
    navigation,
    isQuitting: () => options.isQuitting(),
    disposables,
    showMainWindow: () => navigation.showMainWindow(),
    navigate: (target) => navigation.navigate(target),
  }

  return { context, disposables }
}
