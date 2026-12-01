/**
 * WorkerW / Progman 挂载 helper 的类型化包装：通用进程通信在 `@fangcun/platform`，
 * 这里只把 attach / relayout / detach 的回复收敛成壁纸需要的结构。
 */

import { NativeHelperProcess, resolveNativeHelperPath } from '@fangcun/platform'

export type AttachMode = 'progman' | 'workerw' | 'failed'
export type DesktopAttachMode = 'workerw' | 'desktop-window' | 'none'

export interface AttachResult {
  readonly ok: boolean
  readonly mode: AttachMode | 'error'
  readonly detail?: string
}

interface HelperReply {
  readonly ok?: boolean
  readonly mode?: string
  readonly detail?: string
}

/** 解析随包分发的 helper 路径；开发态回退到 `resources/native`。 */
export function resolveHelperPath(): string | null {
  return resolveNativeHelperPath()
}

/** WorkerW/Progman 挂载 helper：请求由通用客户端串行化，避免回复串台。 */
export class NativeHelper {
  private readonly helper: NativeHelperProcess

  constructor(executable: string) {
    this.helper = new NativeHelperProcess(executable)
  }

  start(): void {
    this.helper.start()
  }

  /** 把 Electron 窗口挂到桌面层；失败由调用方降级。 */
  attach(hwnd: number): Promise<AttachResult> {
    return this.request({ cmd: 'attach', hwnd }).then((reply) => this.toAttachResult(reply))
  }

  /** 分辨率/缩放/显示器变化后重新铺满桌面（helper 会按当前桌面矩形重新挂载）。 */
  relayout(): Promise<AttachResult> {
    return this.request({ cmd: 'relayout' }).then((reply) => this.toAttachResult(reply))
  }

  private toAttachResult(reply: HelperReply): AttachResult {
    return {
      ok: reply.ok === true,
      mode: reply.mode === 'progman' || reply.mode === 'workerw' ? reply.mode : 'failed',
      ...(reply.detail === undefined ? {} : { detail: reply.detail }),
    }
  }

  detach(): Promise<void> {
    return this.request({ cmd: 'detach' }).then(() => undefined)
  }

  dispose(): void {
    this.helper.dispose()
  }

  private async request(payload: Record<string, unknown>): Promise<HelperReply> {
    const reply = await this.helper.request(payload)
    return {
      ok: reply.ok === true,
      ...(typeof reply.mode === 'string' ? { mode: reply.mode } : {}),
      ...(typeof reply.detail === 'string' ? { detail: reply.detail } : {}),
    }
  }
}
