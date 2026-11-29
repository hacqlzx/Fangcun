/** 进程内事件总线实现：主题登记、保留消息、限流与订阅错误隔离。 */

import { randomUUID } from 'node:crypto'
import {
  type BusError,
  busError,
  type Disposable,
  type EventMeta,
  type TopicDefinition,
  type TopicInfo,
} from '@fangcun/contracts'
import type { Diagnostics } from './diagnostics'
import type { PermissionBroker } from './permissions'

export interface MessageBusOptions {
  readonly permissions: PermissionBroker
  readonly diagnostics: Diagnostics
  readonly logger?: (scope: string, message: string, detail?: unknown) => void
  readonly maxPayloadBytes?: number
  readonly maxPublishesPerSecond?: number
  readonly maxSubscriberErrors?: number
  readonly now?: () => number
  readonly idFactory?: () => string
}

export interface BusPublishOptions {
  readonly source: string
  readonly retain?: boolean
  readonly correlationId?: string
}

export interface BusSubscribeOptions {
  readonly source: string
  readonly skipRetained?: boolean
}

export interface BusSubscription extends Disposable {
  readonly id: string
  readonly topic: string
  readonly source: string
}

export type BusSubscribeResult =
  | { readonly ok: true; readonly subscription: BusSubscription }
  | { readonly ok: false; readonly error: BusError }

interface SubscriberEntry {
  readonly id: string
  readonly source: string
  readonly handler: (payload: unknown, meta: EventMeta) => void
  errors: number
  active: boolean
}

interface TopicEntry {
  readonly definition: TopicDefinition<unknown>
  readonly subscribers: Map<string, SubscriberEntry>
  retained: { payload: unknown; meta: EventMeta } | null
}

const DEFAULT_MAX_PAYLOAD_BYTES = 256 * 1024
const DEFAULT_MAX_PUBLISHES_PER_SECOND = 100
const DEFAULT_MAX_SUBSCRIBER_ERRORS = 5

/**
 * 进程内事件总线：类型化主题、保留消息、订阅清理、大小 / 频率限制与错误隔离。
 * 主进程是唯一路由中心；渲染侧订阅由 IpcGateway 包一层转成 webContents.send。
 */
export class MessageBus {
  private readonly permissions: PermissionBroker
  private readonly diagnostics: Diagnostics
  private readonly logger: (scope: string, message: string, detail?: unknown) => void
  private readonly maxPayloadBytes: number
  private readonly maxPublishesPerSecond: number
  private readonly maxSubscriberErrors: number
  private readonly now: () => number
  private readonly idFactory: () => string
  private readonly topics = new Map<string, TopicEntry>()
  private readonly rate = new Map<string, number[]>()
  private disposed = false

  constructor(options: MessageBusOptions) {
    this.permissions = options.permissions
    this.diagnostics = options.diagnostics
    this.logger = options.logger ?? (() => undefined)
    this.maxPayloadBytes = options.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES
    this.maxPublishesPerSecond = options.maxPublishesPerSecond ?? DEFAULT_MAX_PUBLISHES_PER_SECOND
    this.maxSubscriberErrors = options.maxSubscriberErrors ?? DEFAULT_MAX_SUBSCRIBER_ERRORS
    this.now = options.now ?? Date.now
    this.idFactory = options.idFactory ?? randomUUID
  }

  /** 登记主题；同名同版本视为重复登记，不同版本拒绝。 */
  register(topic: TopicDefinition<unknown>): BusError | null {
    const name = topic.name.trim()
    if (name === '') return busError('topic_unknown', '主题名不能为空')
    const existing = this.topics.get(name)
    if (existing !== undefined) {
      if ((existing.definition.version ?? 1) !== (topic.version ?? 1)) {
        return busError('version_mismatch', `主题 ${name} 契约版本不一致`, { source: 'core' })
      }
      return null
    }
    this.topics.set(name, {
      definition: { ...topic, name },
      subscribers: new Map(),
      retained: null,
    })
    return null
  }

  ensureRegistered(topic: TopicDefinition<unknown>): BusError | null {
    return this.register(topic)
  }

  publish(
    topic: TopicDefinition<unknown> | string,
    payload: unknown,
    options: BusPublishOptions,
  ): BusError | null {
    if (this.disposed)
      return busError('service_disposed', '事件总线已停止', { source: options.source })

    if (typeof topic !== 'string') {
      const registered = this.ensureRegistered(topic)
      if (registered !== null) return registered
    }
    const name = typeof topic === 'string' ? topic : topic.name
    const entry = this.topics.get(name)
    if (entry === undefined) {
      return this.reject('topic_unknown', `未登记的主题：${name}`, options)
    }

    if (!this.permissions.canPublish(options.source, name)) {
      return this.reject(
        'permission_denied',
        `功能包 ${options.source} 未声明发布 ${name}`,
        options,
      )
    }

    const retain = options.retain ?? entry.definition.retain ?? false
    if (payload === undefined && retain) {
      return this.clearRetained(name, options.source)
    }

    const parsed = entry.definition.schema.safeParse(payload)
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? '载荷不符合契约'
      return this.reject('invalid_payload', `${name}：${message}`, options)
    }

    const bytes = this.payloadBytes(parsed.data)
    if (bytes === null) {
      return this.reject('invalid_payload', `${name}：载荷无法序列化`, options)
    }
    if (bytes > this.maxPayloadBytes) {
      return this.reject('payload_too_large', `${name}：载荷 ${bytes} 字节超过上限`, options)
    }

    if (!this.consumeRate(options.source)) {
      return this.reject('rate_limited', `功能包 ${options.source} 发布频率超过上限`, options)
    }

    const liveMeta: EventMeta = {
      id: this.idFactory(),
      topic: name,
      source: options.source,
      timestamp: this.now(),
      retained: false,
      schemaVersion: entry.definition.version ?? 1,
      ...(options.correlationId === undefined ? {} : { correlationId: options.correlationId }),
    }

    if (retain) {
      entry.retained = { payload: parsed.data, meta: { ...liveMeta, retained: true } }
    }

    this.diagnostics.count('bus.publish')
    this.diagnostics.count(`bus.publish.${name}`)
    this.deliver(entry, parsed.data, liveMeta, options.source)
    return null
  }

  subscribe(
    topic: TopicDefinition<unknown> | string,
    handler: (payload: unknown, meta: EventMeta) => void,
    options: BusSubscribeOptions,
  ): BusSubscribeResult {
    if (this.disposed) {
      return { ok: false, error: busError('service_disposed', '事件总线已停止') }
    }

    if (typeof topic !== 'string') {
      const registered = this.ensureRegistered(topic)
      if (registered !== null) return { ok: false, error: registered }
    }
    const name = typeof topic === 'string' ? topic : topic.name
    const entry = this.topics.get(name)
    if (entry === undefined) {
      return {
        ok: false,
        error: busError('topic_unknown', `未登记的主题：${name}`, { source: options.source }),
      }
    }

    if (!this.permissions.canSubscribe(options.source, name)) {
      return {
        ok: false,
        error: busError('permission_denied', `功能包 ${options.source} 未声明订阅 ${name}`, {
          source: options.source,
        }),
      }
    }

    const id = this.idFactory()
    const subscriber: SubscriberEntry = {
      id,
      source: options.source,
      handler,
      errors: 0,
      active: true,
    }
    entry.subscribers.set(id, subscriber)
    this.diagnostics.count('bus.subscribe')

    const subscription: BusSubscription = {
      id,
      topic: name,
      source: options.source,
      dispose: () => this.removeSubscriber(entry, id),
    }

    if (entry.retained !== null && options.skipRetained !== true) {
      try {
        handler(entry.retained.payload, entry.retained.meta)
      } catch (error) {
        this.subscriberFailed(entry, subscriber, error)
      }
    }

    return { ok: true, subscription }
  }

  state(topic: TopicDefinition<unknown> | string): unknown {
    const name = typeof topic === 'string' ? topic : topic.name
    return this.topics.get(name)?.retained?.payload
  }

  clearRetained(topic: string, source: string): BusError | null {
    const entry = this.topics.get(topic)
    if (entry === undefined) return busError('topic_unknown', `未登记的主题：${topic}`)
    const owner = topic.split('.')[0]
    if (source !== 'core' && owner !== source) {
      return busError('permission_denied', `只有 ${owner} 可以清空保留值：${topic}`, { source })
    }
    entry.retained = null
    this.diagnostics.count('bus.retained.clear')
    return null
  }

  subscriberCount(topic: string): number {
    return this.topics.get(topic)?.subscribers.size ?? 0
  }

  describe(): TopicInfo[] {
    return [...this.topics.entries()]
      .map(([name, entry]) => ({
        name,
        subscribers: entry.subscribers.size,
        retained: entry.retained !== null,
      }))
      .sort((left, right) => left.name.localeCompare(right.name))
  }

  /** 功能包停用 / 失败时清理它留下的订阅与保留状态。 */
  disposeSource(source: string): void {
    for (const [name, entry] of this.topics) {
      for (const [id, subscriber] of entry.subscribers) {
        if (subscriber.source === source) entry.subscribers.delete(id)
      }
      const owner = name.split('.')[0]
      if (owner === source) entry.retained = null
    }
    this.rate.delete(source)
  }

  dispose(): void {
    this.disposed = true
    for (const entry of this.topics.values()) {
      entry.subscribers.clear()
      entry.retained = null
    }
    this.rate.clear()
  }

  private deliver(entry: TopicEntry, payload: unknown, meta: EventMeta, source: string): void {
    for (const subscriber of [...entry.subscribers.values()]) {
      if (!subscriber.active) continue
      try {
        subscriber.handler(payload, meta)
        subscriber.errors = 0
      } catch (error) {
        this.subscriberFailed(entry, subscriber, error, source)
      }
    }
  }

  private subscriberFailed(
    entry: TopicEntry,
    subscriber: SubscriberEntry,
    error: unknown,
    source = subscriber.source,
  ): void {
    subscriber.errors += 1
    const message = error instanceof Error ? error.message : String(error)
    this.diagnostics.count('bus.subscriber.error')
    this.diagnostics.record(
      'bus.subscriber.error',
      subscriber.source,
      `${entry.definition.name}：${message}`,
    )
    this.logger('kernel/bus', '订阅者异常', {
      topic: entry.definition.name,
      source,
      message,
    })
    if (subscriber.errors >= this.maxSubscriberErrors) {
      subscriber.active = false
      entry.subscribers.delete(subscriber.id)
      this.diagnostics.count('bus.subscriber.paused')
      this.diagnostics.record(
        'bus.subscriber.paused',
        subscriber.source,
        `${entry.definition.name} 连续异常 ${subscriber.errors} 次，已暂停订阅`,
      )
    }
  }

  private reject(code: BusError['code'], message: string, options: BusPublishOptions): BusError {
    this.diagnostics.count('bus.rejected')
    this.diagnostics.count(`bus.rejected.${code}`)
    this.diagnostics.record(`bus.rejected.${code}`, options.source, message)
    this.logger('kernel/bus', '发布被拒绝', { code, message, source: options.source })
    return busError(code, message, {
      source: options.source,
      ...(options.correlationId === undefined ? {} : { correlationId: options.correlationId }),
    })
  }

  private consumeRate(source: string): boolean {
    if (this.maxPublishesPerSecond <= 0) return true
    const now = this.now()
    const windowStart = now - 1000
    const stamps = (this.rate.get(source) ?? []).filter((stamp) => stamp > windowStart)
    if (stamps.length >= this.maxPublishesPerSecond) {
      this.rate.set(source, stamps)
      return false
    }
    stamps.push(now)
    this.rate.set(source, stamps)
    return true
  }

  private payloadBytes(payload: unknown): number | null {
    try {
      return new TextEncoder().encode(JSON.stringify(payload)).byteLength
    } catch {
      return null
    }
  }

  private removeSubscriber(entry: TopicEntry, id: string): void {
    const subscriber = entry.subscribers.get(id)
    if (subscriber === undefined) return
    subscriber.active = false
    entry.subscribers.delete(id)
  }
}
