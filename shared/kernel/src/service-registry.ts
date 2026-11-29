/** 服务注册表实现：单一提供者、超时取消、可用性通知与契约校验。 */

import {
  type BusError,
  busError,
  type Disposable,
  type ServiceDefinition,
  type ServiceImplementation,
  type ServiceInfo,
} from '@fangcun/contracts'
import type { Diagnostics } from './diagnostics'
import type { PermissionBroker } from './permissions'

export interface ServiceRegistryOptions {
  readonly permissions: PermissionBroker
  readonly diagnostics: Diagnostics
  readonly logger?: (scope: string, message: string, detail?: unknown) => void
  readonly defaultTimeoutMs?: number
  readonly maxTimeoutMs?: number
}

export interface ServiceProvideOptions {
  readonly source: string
}

type ServiceImplementationMap = Record<
  string,
  (request: unknown, context: { signal: AbortSignal }) => unknown | Promise<unknown>
>

export type ServiceProvideResult =
  | { readonly ok: true; readonly disposable: Disposable }
  | { readonly ok: false; readonly error: BusError }

export type ServiceCallResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: BusError }

export interface ServiceCallRequest {
  readonly source: string
  readonly timeoutMs?: number
  readonly signal?: AbortSignal
  readonly correlationId?: string
}

interface ProviderEntry {
  readonly source: string
  readonly implementation: ServiceImplementationMap
  readonly inFlight: Set<(error: BusError) => void>
  disposed: boolean
}

interface ServiceEntry {
  readonly definition: ServiceDefinition
  provider: ProviderEntry | null
}

export type AvailabilityListener = (name: string, available: boolean, version: number) => void

const DEFAULT_TIMEOUT_MS = 5000
const MAX_TIMEOUT_MS = 30_000

function isBusError(value: unknown): value is BusError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string' &&
    typeof (value as { retryable?: unknown }).retryable === 'boolean'
  )
}

/**
 * 服务注册表：单一提供者、方法调用、可用性、超时与取消。
 * 服务方法参数和返回值都过 zod；跨进程只传纯数据。
 */
export class ServiceRegistry {
  private readonly permissions: PermissionBroker
  private readonly diagnostics: Diagnostics
  private readonly logger: (scope: string, message: string, detail?: unknown) => void
  private readonly defaultTimeoutMs: number
  private readonly maxTimeoutMs: number
  private readonly services = new Map<string, ServiceEntry>()
  private readonly availabilityListeners = new Set<AvailabilityListener>()
  private disposed = false

  constructor(options: ServiceRegistryOptions) {
    this.permissions = options.permissions
    this.diagnostics = options.diagnostics
    this.logger = options.logger ?? (() => undefined)
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS
    this.maxTimeoutMs = options.maxTimeoutMs ?? MAX_TIMEOUT_MS
  }

  register(service: ServiceDefinition): BusError | null {
    const name = service.name.trim()
    if (name === '') return busError('service_unavailable', '服务名不能为空')
    const existing = this.services.get(name)
    if (existing !== undefined) {
      if (existing.definition.version !== service.version) {
        return busError('version_mismatch', `服务 ${name} 契约版本不一致`, { source: 'core' })
      }
      return null
    }
    this.services.set(name, { definition: service, provider: null })
    return null
  }

  provide<T extends ServiceDefinition>(
    service: T,
    implementation: ServiceImplementation<T>,
    options: ServiceProvideOptions,
  ): ServiceProvideResult
  provide(
    service: ServiceDefinition | string,
    implementation: ServiceImplementationMap,
    options: ServiceProvideOptions,
  ): ServiceProvideResult
  provide(
    service: ServiceDefinition | string,
    implementation: ServiceImplementationMap,
    options: ServiceProvideOptions,
  ): ServiceProvideResult {
    if (this.disposed) {
      return { ok: false, error: busError('service_disposed', '服务注册表已停止') }
    }

    let entry =
      typeof service === 'string' ? this.services.get(service) : this.services.get(service.name)
    if (typeof service !== 'string') {
      const registered = this.register(service)
      if (registered !== null) return { ok: false, error: registered }
      entry = this.services.get(service.name)
    }
    if (entry === undefined) {
      return {
        ok: false,
        error: busError('service_unavailable', `未登记的服务：${String(service)}`, {
          source: options.source,
        }),
      }
    }

    const name = entry.definition.name
    if (!this.permissions.canProvide(options.source, name)) {
      return {
        ok: false,
        error: busError('permission_denied', `功能包 ${options.source} 未声明提供 ${name}`, {
          source: options.source,
        }),
      }
    }
    if (entry.provider !== null) {
      this.diagnostics.count('service.conflict')
      return {
        ok: false,
        error: busError('service_conflict', `服务 ${name} 已有提供者`, {
          source: options.source,
        }),
      }
    }

    const provider: ProviderEntry = {
      source: options.source,
      implementation,
      inFlight: new Set(),
      disposed: false,
    }
    entry.provider = provider
    this.diagnostics.count('service.provide')
    this.diagnostics.record('service.provide', options.source, name)
    this.notifyAvailability(name, true, entry.definition.version)

    return {
      ok: true,
      disposable: {
        dispose: () => this.unprovide(entry, provider),
      },
    }
  }

  /** 消费是惰性的：这里只查定义与权限，不要求提供者现在就存在。 */
  async call(
    serviceName: string,
    methodName: string,
    payload: unknown,
    request: ServiceCallRequest,
  ): Promise<ServiceCallResult> {
    if (this.disposed) {
      return { ok: false, error: busError('service_disposed', '服务注册表已停止') }
    }

    const entry = this.services.get(serviceName)
    if (entry === undefined) {
      return {
        ok: false,
        error: busError('service_unavailable', `服务未登记：${serviceName}`, {
          source: request.source,
        }),
      }
    }
    if (!this.permissions.canConsume(request.source, serviceName)) {
      return {
        ok: false,
        error: busError('permission_denied', `功能包 ${request.source} 未声明消费 ${serviceName}`, {
          source: request.source,
        }),
      }
    }

    const provider = entry.provider
    if (provider === null || provider.disposed) {
      return {
        ok: false,
        error: busError('service_unavailable', `服务 ${serviceName} 当前不可用`, {
          source: request.source,
        }),
      }
    }

    const method = entry.definition.methods[methodName]
    if (method === undefined) {
      return {
        ok: false,
        error: busError('provider_error', `服务 ${serviceName} 没有方法 ${methodName}`, {
          source: request.source,
        }),
      }
    }

    const parsed = method.request.safeParse(payload)
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? '参数不符合契约'
      return {
        ok: false,
        error: busError('invalid_payload', `${serviceName}.${methodName}：${message}`, {
          source: request.source,
        }),
      }
    }

    const implementation = provider.implementation[methodName]
    if (implementation === undefined) {
      return {
        ok: false,
        error: busError('provider_error', `服务 ${serviceName} 缺少方法 ${methodName} 的实现`, {
          source: request.source,
        }),
      }
    }

    const timeoutMs = Math.min(
      Math.max(request.timeoutMs ?? this.defaultTimeoutMs, 1),
      this.maxTimeoutMs,
    )
    const startedAt = Date.now()
    const controller = new AbortController()
    let rejectFailure: ((error: BusError) => void) | null = null
    const failure = new Promise<never>((_, reject) => {
      rejectFailure = reject
    })
    // 调用成功 / 超时后 failure 可能永远不会被 await，挂一个空 catch 防止未处理拒绝。
    void failure.catch(() => undefined)

    const rejectWith = (error: BusError) => {
      rejectFailure?.(error)
    }
    const onProviderDisposed = (error: BusError) => rejectWith(error)
    provider.inFlight.add(onProviderDisposed)

    const timer = setTimeout(() => {
      controller.abort()
      rejectWith(
        busError('timeout', `服务 ${serviceName}.${methodName} 调用超时`, {
          source: request.source,
          ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
        }),
      )
    }, timeoutMs)

    const onAbort = () => {
      controller.abort()
      rejectWith(
        busError('cancelled', `服务 ${serviceName}.${methodName} 调用已取消`, {
          source: request.source,
          ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
        }),
      )
    }
    if (request.signal?.aborted === true) onAbort()
    else request.signal?.addEventListener('abort', onAbort, { once: true })

    try {
      const raw = await Promise.race([
        Promise.resolve().then(() => implementation(parsed.data, { signal: controller.signal })),
        failure,
      ])
      const response = method.response.safeParse(raw)
      if (!response.success) {
        const message = response.error.issues[0]?.message ?? '返回值不符合契约'
        this.diagnostics.count('service.error')
        this.diagnostics.record(
          'service.invalid_response',
          request.source,
          `${serviceName}.${methodName}：${message}`,
        )
        return {
          ok: false,
          error: busError('provider_error', `服务 ${serviceName}.${methodName} 返回值不符合契约`, {
            source: request.source,
          }),
        }
      }
      this.diagnostics.count('service.call.ok')
      return { ok: true, value: response.data }
    } catch (error) {
      if (isBusError(error)) {
        this.diagnostics.count('service.call.error')
        this.diagnostics.record(
          `service.call.${error.code}`,
          request.source,
          `${serviceName}.${methodName}`,
        )
        return { ok: false, error }
      }
      const message = error instanceof Error ? error.message : String(error)
      this.logger('kernel/service', '服务提供者异常', {
        service: serviceName,
        method: methodName,
        message,
      })
      this.diagnostics.count('service.error')
      this.diagnostics.record(
        'service.provider_error',
        request.source,
        `${serviceName}.${methodName}`,
      )
      return {
        ok: false,
        error: busError('provider_error', `服务 ${serviceName}.${methodName} 执行失败`, {
          source: request.source,
          ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
        }),
      }
    } finally {
      clearTimeout(timer)
      request.signal?.removeEventListener('abort', onAbort)
      provider.inFlight.delete(onProviderDisposed)
      const elapsed = Date.now() - startedAt
      if (elapsed >= 1000) {
        this.diagnostics.count('service.slow')
        this.diagnostics.record(
          'service.slow',
          request.source,
          `${serviceName}.${methodName} ${elapsed}ms`,
        )
      }
    }
  }

  describe(
    serviceName: string,
    source: string,
  ): { ok: true; available: boolean; version: number | null } | { ok: false; error: BusError } {
    if (!this.permissions.canConsume(source, serviceName)) {
      return {
        ok: false,
        error: busError('permission_denied', `功能包 ${source} 未声明消费 ${serviceName}`, {
          source,
        }),
      }
    }
    const entry = this.services.get(serviceName)
    if (entry === undefined) return { ok: true, available: false, version: null }
    return {
      ok: true,
      available: entry.provider !== null && !entry.provider.disposed,
      version: entry.definition.version,
    }
  }

  available(serviceName: string): boolean {
    const entry = this.services.get(serviceName)
    return entry !== undefined && entry.provider !== null && !entry.provider.disposed
  }

  onAvailability(listener: AvailabilityListener): Disposable {
    this.availabilityListeners.add(listener)
    return { dispose: () => this.availabilityListeners.delete(listener) }
  }

  describeAll(): ServiceInfo[] {
    return [...this.services.entries()]
      .map(([name, entry]) => ({
        name,
        version: entry.definition.version,
        available: entry.provider !== null && !entry.provider.disposed,
      }))
      .sort((left, right) => left.name.localeCompare(right.name))
  }

  disposeSource(source: string): void {
    for (const entry of this.services.values()) {
      if (entry.provider?.source === source) this.unprovide(entry, entry.provider)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const entry of this.services.values()) {
      if (entry.provider !== null) this.unprovide(entry, entry.provider)
    }
    this.availabilityListeners.clear()
  }

  private unprovide(entry: ServiceEntry, provider: ProviderEntry): void {
    if (entry.provider !== provider || provider.disposed) return
    provider.disposed = true
    entry.provider = null
    for (const reject of [...provider.inFlight]) {
      reject(
        busError('service_disposed', `服务 ${entry.definition.name} 的提供者已停用`, {
          source: provider.source,
        }),
      )
    }
    provider.inFlight.clear()
    this.diagnostics.count('service.unprovide')
    this.diagnostics.record('service.unprovide', provider.source, entry.definition.name)
    this.notifyAvailability(entry.definition.name, false, entry.definition.version)
  }

  private notifyAvailability(name: string, available: boolean, version: number): void {
    for (const listener of [...this.availabilityListeners]) {
      try {
        listener(name, available, version)
      } catch (error) {
        this.logger('kernel/service', '可用性监听器异常', {
          name,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }
}
