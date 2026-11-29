/** 主进程 IPC 注册与推送：入参与返回值统一走 zod，契约漂移在边界直接报错。 */

import { type IpcMainInvokeEvent, ipcMain, webContents } from 'electron'
import type { ZodType } from 'zod'

type ResponseHandler<Res> = (event: IpcMainInvokeEvent) => Res | Promise<Res>
type RequestHandler<Req, Res> = (request: Req, event: IpcMainInvokeEvent) => Res | Promise<Res>

/** 注册无入参通道：返回值先过 schema 再交给渲染进程。 */
export function handle<Res>(
  channel: string,
  response: ZodType<Res>,
  handler: ResponseHandler<Res>,
): void
/** 注册有入参通道：入参与返回值都过 schema，契约与实现不会悄悄漂移。 */
export function handle<Req, Res>(
  channel: string,
  request: ZodType<Req>,
  response: ZodType<Res>,
  handler: RequestHandler<Req, Res>,
): void
export function handle(
  channel: string,
  second: ZodType<unknown>,
  third: ZodType<unknown> | ResponseHandler<unknown>,
  fourth?: RequestHandler<unknown, unknown>,
): void {
  const withRequest = typeof third !== 'function'
  const requestSchema = withRequest ? second : null
  const responseSchema = (withRequest ? third : second) as ZodType<unknown>

  ipcMain.handle(channel, async (event, payload: unknown) => {
    if (requestSchema === null) {
      const handler = third as ResponseHandler<unknown>
      return responseSchema.parse(await handler(event))
    }
    const request = requestSchema.parse(payload)
    const handler = fourth as RequestHandler<unknown, unknown>
    return responseSchema.parse(await handler(request, event))
  })
}

/**
 * 主动推送事件到所有窗口。payload 同样先过 schema，
 * 和 `handle` 共用一套契约，避免主进程发出去的字段和渲染侧约定不一致。
 */
export function emit<T>(channel: string, schema: ZodType<T>, payload: T): void {
  const parsed = schema.parse(payload)
  for (const contents of webContents.getAllWebContents()) {
    if (contents.isDestroyed()) continue
    contents.send(channel, parsed)
  }
}
