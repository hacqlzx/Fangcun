/** 渲染侧 IPC 调用封装：请求与响应都按契约 schema 解析，非法载荷在入口拒绝。 */

import type { BridgeApi } from '@fangcun/contracts'
import type { ZodType } from 'zod'

export interface CallContract<Req, Res> {
  readonly request: ZodType<Req>
  readonly response: ZodType<Res>
}

export interface SimpleCallContract<Res> {
  readonly response: ZodType<Res>
}

let injectedBridge: BridgeApi | null = null

/** 注入当前窗口的桥接实现：桌面端由 preload 提供，Web / 移动端在启动时注入。 */
export function setRendererBridge(bridge: BridgeApi): void {
  injectedBridge = bridge
}

/** 当前窗口的桥接：优先使用注入实现，其次回落到 preload 暴露的 `window.fangcun`。 */
export function getRendererBridge(): BridgeApi {
  if (injectedBridge !== null) return injectedBridge
  const bridge = typeof window === 'undefined' ? undefined : window.fangcun?.bridge
  if (bridge === undefined) {
    throw new Error('未找到渲染桥：桌面端需由 preload 注入，其他端请在启动时调用 setRendererBridge')
  }
  return bridge
}

/** 渲染侧调用无入参通道。 */
export function call<Res>(channel: string, contract: SimpleCallContract<Res>): Promise<Res>
/** 渲染侧调用有入参通道：请求与响应都过 schema。 */
export function call<Req, Res>(
  channel: string,
  contract: CallContract<Req, Res>,
  request: Req,
): Promise<Res>
export async function call(
  channel: string,
  contract: SimpleCallContract<unknown> | CallContract<unknown, unknown>,
  request?: unknown,
): Promise<unknown> {
  if ('request' in contract) {
    const payload = contract.request.parse(request)
    const result: unknown = await getRendererBridge().invoke(channel, payload)
    return contract.response.parse(result)
  }
  const result: unknown = await getRendererBridge().invoke(channel)
  return contract.response.parse(result)
}

/** 渲染侧订阅主进程推送，载荷同样过 schema；返回取消订阅函数。 */
export function listen<T>(
  channel: string,
  schema: ZodType<T>,
  listener: (payload: T) => void,
): () => void {
  return getRendererBridge().subscribe(channel, (payload) => {
    listener(schema.parse(payload))
  })
}

/** 单向通知：不等待返回值，适合高频输入。 */
export function notify(channel: string, payload: unknown): void {
  getRendererBridge().send(channel, payload)
}
