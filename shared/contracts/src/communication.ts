import { type ZodType, z } from 'zod'
import type { NavTarget } from './navigation'

/**
 * 通信契约的唯一真源：主题、服务、事件信封与功能包上下文。
 * 本文件不依赖 Electron / React，主进程、渲染进程与测试共用。
 */

/** 事件主题：名称、载荷 schema 与是否保留最新值。 */
export interface TopicDefinition<T = unknown> {
  readonly name: string
  readonly schema: ZodType<T>
  readonly retain?: boolean
  /** 契约版本；事件信封会带上 schemaVersion。 */
  readonly version?: number
}

/** 声明主题时保留原始泛型，供 `useBusState` 推断载荷类型。 */
export function defineTopic<T>(definition: TopicDefinition<T>): TopicDefinition<T> {
  return definition
}

export interface ServiceMethod<Req = unknown, Res = unknown> {
  readonly request: ZodType<Req>
  readonly response: ZodType<Res>
}

export interface ServiceDefinition {
  readonly name: string
  readonly version: number
  readonly methods: Record<string, ServiceMethod<unknown, unknown>>
}

/** 声明服务时保留方法签名，提供 / 消费两端共享同一份类型。 */
export function defineService<const T extends ServiceDefinition>(definition: T): T {
  return definition
}

export interface EventMeta {
  readonly id: string
  readonly topic: string
  readonly source: string
  readonly timestamp: number
  readonly retained: boolean
  readonly schemaVersion: number
  readonly correlationId?: string | undefined
}

export type BusErrorCode =
  | 'permission_denied'
  | 'invalid_payload'
  | 'payload_too_large'
  | 'rate_limited'
  | 'topic_unknown'
  | 'service_unavailable'
  | 'service_conflict'
  | 'service_disposed'
  | 'timeout'
  | 'cancelled'
  | 'provider_error'
  | 'version_mismatch'

export interface BusError {
  readonly code: BusErrorCode
  readonly message: string
  readonly source?: string | undefined
  readonly retryable: boolean
  readonly correlationId?: string | undefined
}

const retryableCodes: ReadonlySet<BusErrorCode> = new Set([
  'rate_limited',
  'service_disposed',
  'timeout',
  'provider_error',
])

/** 构造统一的总线错误，并按错误码自动标记是否可重试。 */
export function busError(
  code: BusErrorCode,
  message: string,
  options: { source?: string; correlationId?: string } = {},
): BusError {
  return {
    code,
    message,
    retryable: retryableCodes.has(code),
    ...(options.source === undefined ? {} : { source: options.source }),
    ...(options.correlationId === undefined ? {} : { correlationId: options.correlationId }),
  }
}

/** 服务调用失败时统一抛这个错误；`error.code` 用于 UI 区分「未启用 / 超时 / 取消」。 */
export class ServiceCallError extends Error {
  readonly error: BusError

  constructor(error: BusError) {
    super(error.message)
    this.name = 'ServiceCallError'
    this.error = error
  }
}

export const busErrorSchema = z.object({
  code: z.enum([
    'permission_denied',
    'invalid_payload',
    'payload_too_large',
    'rate_limited',
    'topic_unknown',
    'service_unavailable',
    'service_conflict',
    'service_disposed',
    'timeout',
    'cancelled',
    'provider_error',
    'version_mismatch',
  ]),
  message: z.string(),
  source: z.string().optional(),
  retryable: z.boolean(),
  correlationId: z.string().optional(),
})

export const eventMetaSchema = z.object({
  id: z.string(),
  topic: z.string(),
  source: z.string(),
  timestamp: z.number(),
  retained: z.boolean(),
  schemaVersion: z.number(),
  correlationId: z.string().optional(),
})

export interface Disposable {
  dispose(): void
}

/** 功能包上下文里的资源袋：停用或退出时逆序释放。 */
export interface DisposableStore {
  add<T extends Disposable>(item: T): T
  dispose(): void
}

export interface FeatureLogger {
  info(message: string, detail?: unknown): void
  warn(message: string, detail?: unknown): void
  error(message: string, detail?: unknown): void
}

export interface PublishOptions {
  readonly retain?: boolean
  readonly correlationId?: string
}

export interface SubscribeOptions {
  /** 只要实时消息，不要订阅瞬间补发的保留值。 */
  readonly skipRetained?: boolean
}

/** 功能包主进程看到的事件总线；source 由基座绑定，功能包不能冒充别人。 */
export interface FeatureBus {
  publish<T>(topic: TopicDefinition<T>, payload: T, options?: PublishOptions): void
  subscribe<T>(
    topic: TopicDefinition<T>,
    handler: (payload: T, meta: EventMeta) => void,
    options?: SubscribeOptions,
  ): Disposable
  state<T>(topic: TopicDefinition<T>): T | undefined
}

export interface ServiceCallOptions {
  readonly timeoutMs?: number
  readonly signal?: AbortSignal
  readonly correlationId?: string
}

export interface ServiceCallContext {
  readonly signal: AbortSignal
}

export type ServiceImplementation<T extends ServiceDefinition> = {
  readonly [K in keyof T['methods']]: (
    request: z.output<T['methods'][K]['request']>,
    context: ServiceCallContext,
  ) => z.input<T['methods'][K]['response']> | Promise<z.input<T['methods'][K]['response']>>
}

export type ServiceClient<T extends ServiceDefinition> = {
  readonly [K in keyof T['methods']]: (
    request: z.input<T['methods'][K]['request']>,
    options?: ServiceCallOptions,
  ) => Promise<z.output<T['methods'][K]['response']>>
}

/** 功能包主进程看到的服务注册表；消费是惰性的，调用时才检查可用性。 */
export interface FeatureServiceHost {
  provide<T extends ServiceDefinition>(
    service: T,
    implementation: ServiceImplementation<T>,
  ): Disposable
  consume<T extends ServiceDefinition>(service: T): ServiceClient<T>
  available(service: ServiceDefinition | string): boolean
  onAvailability(
    service: ServiceDefinition | string,
    listener: (available: boolean) => void,
  ): Disposable
}

export interface NavigationHost {
  showMainWindow(): void
  navigate(target: NavTarget): void
}

/** 主进程注册功能时由基座注入的能力，功能包不直接依赖应用壳。 */
export interface FeatureMainContext {
  readonly id: string
  readonly dataDir: string
  readonly log: FeatureLogger
  readonly bus: FeatureBus
  readonly services: FeatureServiceHost
  readonly navigation: NavigationHost
  readonly isQuitting: () => boolean
  readonly disposables: DisposableStore

  /** 兼容旧上下文；内部转 navigation，新代码优先用 navigation。 */
  readonly showMainWindow: () => void
  readonly navigate: (target: NavTarget) => void
}

/** 功能注册后返回的句柄；基座负责统一清理与窗口活跃态同步。 */
export interface FeatureHandle {
  dispose(): void | Promise<void>
  setWindowActive?(active: boolean): void
}

export interface FeatureCommunicationManifest {
  readonly publishes?: readonly string[]
  readonly subscribes?: readonly string[]
  readonly provides?: readonly string[]
  readonly consumes?: readonly string[]
}

/** 功能包清单；编译期由 package.json 生成，运行时从 feature.json 读取。 */
export interface FeatureManifest {
  readonly id: string
  readonly name: string
  readonly version: string
  readonly sdk: string
  readonly communication?: FeatureCommunicationManifest
  readonly permissions?: readonly string[]
  readonly requires?: readonly string[]
  readonly optional?: readonly string[]
}

export const featureStates = [
  'discovered',
  'validated',
  'registered',
  'active',
  'disabled',
  'invalid',
  'failed',
  'blocked',
  'conflict',
  'stopped',
] as const

export type FeatureState = (typeof featureStates)[number]

export interface FeatureStatus {
  readonly id: string
  readonly name: string
  readonly version: string
  readonly state: FeatureState
  readonly reason: string | null
}

/** 服务在渲染侧的可用性：可用 / 不可用 / 尚未确认。 */
export type ServiceAvailability = 'available' | 'unavailable' | 'unknown'
