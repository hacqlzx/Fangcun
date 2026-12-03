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

/** 物理像素矩形（helper 侧 Per-Monitor V2，需与 Win32 虚拟屏幕坐标一致）。 */
export interface PixelRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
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

  /** 把 Electron 窗口挂到桌面层并定位到指定屏幕矩形；失败由调用方降级。 */
  attach(hwnd: number, rect: PixelRect): Promise<AttachResult> {
    return this.request({ cmd: 'attach', hwnd, rect }).then((reply) => this.toAttachResult(reply))
  }

  private toAttachResult(reply: HelperReply): AttachResult {
    return {
      ok: reply.ok === true,
      mode: reply.mode === 'progman' || reply.mode === 'workerw' ? reply.mode : 'failed',
      ...(reply.detail === undefined ? {} : { detail: reply.detail }),
    }
  }

  /** 解挂指定窗口；不传 hwnd 时清掉 helper 内的全部窗口。 */
  detach(hwnd?: number): Promise<void> {
    return this.request(hwnd === undefined ? { cmd: 'detach' } : { cmd: 'detach', hwnd }).then(
      () => undefined,
    )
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
