/**
 * 渲染侧进入主进程的唯一通信网关：少量固定通道 + 发送者绑定。
 * 主窗里的编译期功能是可信代码，自报 featureId；独立窗口由 bindFeature 覆盖。
 */

import {
  busError,
  busPublishInputSchema,
  busSubscribeInputSchema,
  busUnsubscribeInputSchema,
  type KernelDiagnostics,
  type KernelFeatures,
  kernelChannels,
  serviceCallInputSchema,
  serviceCancelInputSchema,
  serviceDescribeInputSchema,
} from '@fangcun/contracts'
import type { BusSubscription, Kernel } from '@fangcun/kernel'
import { type IpcMainInvokeEvent, ipcMain, type WebContents } from 'electron'

interface GatewayOptions {
  readonly kernel: Kernel
  readonly logger: (scope: string, message: string, detail?: unknown) => void
}

interface SubscriptionRecord {
  readonly senderId: number
  readonly subscription: BusSubscription
}

interface CallRecord {
  readonly senderId: number
  readonly controller: AbortController
}

const INVALID_INPUT = '请求不符合契约'

/**
 * 渲染侧进入主进程的唯一通信网关：少量固定通道 + 发送者绑定。
 * 主窗里的编译期功能是可信代码，自报 featureId；独立窗口由 bindFeature 覆盖。
 */
export class IpcGateway {
  private readonly kernel: Kernel
  private readonly logger: (scope: string, message: string, detail?: unknown) => void
  private readonly bindings = new Map<number, string>()
  private readonly watched = new Set<number>()
  private readonly subscriptions = new Map<string, SubscriptionRecord>()
  private readonly calls = new Map<string, CallRecord>()
  private installed = false

  constructor(options: GatewayOptions) {
    this.kernel = options.kernel
    this.logger = options.logger
  }

  /** 注册全部固定 IPC 通道；重复调用安全。 */
  install(): void {
    if (this.installed) return
    this.installed = true

    ipcMain.handle(kernelChannels.busPublish, (event, raw: unknown) => {
      const parsed = busPublishInputSchema.safeParse(raw)
      if (!parsed.success) return { ok: false, error: busError('invalid_payload', INVALID_INPUT) }
      const source = this.sourceOf(event, parsed.data.featureId)
      const error = this.kernel.bus.publish(parsed.data.topic, parsed.data.payload, {
        source,
        ...(parsed.data.retain === undefined ? {} : { retain: parsed.data.retain }),
      })
      return error === null ? { ok: true } : { ok: false, error }
    })

    ipcMain.handle(kernelChannels.busSubscribe, (event, raw: unknown) => {
      const parsed = busSubscribeInputSchema.safeParse(raw)
      if (!parsed.success) return { ok: false, error: busError('invalid_payload', INVALID_INPUT) }
      const { topic, subscriptionId, featureId } = parsed.data
      const source = this.sourceOf(event, featureId)
      const senderId = event.sender.id
      const key = this.keyOf(senderId, subscriptionId)
      if (this.subscriptions.has(key)) {
        return { ok: false, error: busError('invalid_payload', '订阅 id 重复') }
      }

      const result = this.kernel.bus.subscribe(
        topic,
        (payload, meta) => {
          if (event.sender.isDestroyed()) return
          event.sender.send(kernelChannels.busEvent, {
            subscriptionId,
            topic,
            payload,
            meta,
          })
        },
        { source },
      )
      if (!result.ok) return { ok: false, error: result.error }
      this.subscriptions.set(key, { senderId, subscription: result.subscription })
      return { ok: true }
    })

    ipcMain.handle(kernelChannels.busUnsubscribe, (event, raw: unknown) => {
      const parsed = busUnsubscribeInputSchema.safeParse(raw)
      if (!parsed.success) return { ok: false, error: busError('invalid_payload', INVALID_INPUT) }
      const key = this.keyOf(event.sender.id, parsed.data.subscriptionId)
      const record = this.subscriptions.get(key)
      if (record !== undefined && record.senderId === event.sender.id) {
        record.subscription.dispose()
        this.subscriptions.delete(key)
      }
      return { ok: true }
    })

    ipcMain.handle(kernelChannels.serviceCall, async (event, raw: unknown) => {
      const parsed = serviceCallInputSchema.safeParse(raw)
      if (!parsed.success) return { ok: false, error: busError('invalid_payload', INVALID_INPUT) }
      const source = this.sourceOf(event, parsed.data.featureId)
      const senderId = event.sender.id
      const key = this.keyOf(senderId, parsed.data.callId)
      const controller = new AbortController()
      this.calls.set(key, { senderId, controller })
      try {
        const result = await this.kernel.services.call(
          parsed.data.service,
          parsed.data.method,
          parsed.data.payload,
          {
            source,
            signal: controller.signal,
            ...(parsed.data.timeoutMs === undefined ? {} : { timeoutMs: parsed.data.timeoutMs }),
            ...(parsed.data.correlationId === undefined
              ? {}
              : { correlationId: parsed.data.correlationId }),
          },
        )
        return result.ok ? { ok: true, value: result.value } : { ok: false, error: result.error }
      } finally {
        this.calls.delete(key)
      }
    })

    ipcMain.handle(kernelChannels.serviceCancel, (event, raw: unknown) => {
      const parsed = serviceCancelInputSchema.safeParse(raw)
      if (!parsed.success) return { ok: false, error: busError('invalid_payload', INVALID_INPUT) }
      const key = this.keyOf(event.sender.id, parsed.data.callId)
      const record = this.calls.get(key)
      if (record !== undefined && record.senderId === event.sender.id) record.controller.abort()
      return { ok: true }
    })

    ipcMain.handle(kernelChannels.serviceDescribe, (event, raw: unknown) => {
      const parsed = serviceDescribeInputSchema.safeParse(raw)
      if (!parsed.success) return { ok: false, error: busError('invalid_payload', INVALID_INPUT) }
      const source = this.sourceOf(event, parsed.data.featureId)
      const result = this.kernel.services.describe(parsed.data.service, source)
      if (!result.ok) return { ok: false, error: result.error }
      return { ok: true, available: result.available, version: result.version }
    })

    ipcMain.handle(kernelChannels.kernelFeatures, (): KernelFeatures => {
      return { features: this.kernel.features() }
    })

    ipcMain.handle(kernelChannels.kernelDiagnostics, (): KernelDiagnostics => {
      return this.kernel.diagnosticsSnapshot()
    })
  }

  /** 主窗与独立窗口都要调用；窗口销毁 / 渲染进程崩溃时清理订阅与在途调用。 */
  watch(webContents: WebContents): void {
    if (this.watched.has(webContents.id)) return
    this.watched.add(webContents.id)
    webContents.once('destroyed', () => this.cleanupSender(webContents.id))
    webContents.once('render-process-gone', () => this.cleanupSender(webContents.id))
  }

  /** 独立窗口创建时绑定功能包 id；绑定时不信任渲染进程自报的 id。 */
  bindFeature(webContents: WebContents, featureId: string): void {
    this.bindings.set(webContents.id, featureId)
    this.watch(webContents)
  }

  /** 注销通道并释放全部订阅与在途调用。 */
  dispose(): void {
    if (!this.installed) return
    for (const subscription of this.subscriptions.values()) subscription.subscription.dispose()
    this.subscriptions.clear()
    for (const call of this.calls.values()) call.controller.abort()
    this.calls.clear()
    for (const channel of Object.values(kernelChannels)) {
      ipcMain.removeHandler(channel)
    }
    this.installed = false
  }

  private sourceOf(event: IpcMainInvokeEvent, reported: string | undefined): string {
    const bound = this.bindings.get(event.sender.id)
    if (bound !== undefined) return bound
    // 主窗里的壳代码不传 id，按 core 处理；传了未启用的 id 就按该 id 拒绝。
    return reported ?? 'core'
  }

  private keyOf(senderId: number, id: string): string {
    return `${senderId}:${id}`
  }

  private cleanupSender(senderId: number): void {
    this.watched.delete(senderId)
    this.bindings.delete(senderId)
    for (const [key, record] of this.subscriptions) {
      if (record.senderId !== senderId) continue
      record.subscription.dispose()
      this.subscriptions.delete(key)
    }
    for (const [key, record] of this.calls) {
      if (record.senderId !== senderId) continue
      record.controller.abort()
      this.calls.delete(key)
    }
    this.logger('kernel/gateway', '窗口通信资源已清理', { senderId })
  }
}
