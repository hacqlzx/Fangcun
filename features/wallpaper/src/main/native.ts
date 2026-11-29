/**
 * WorkerW / Progman 挂载 helper 的进程封装：stdin 发 JSONL 命令，stdout 回一行结果。
 * 请求通过 Promise 队列串行化，helper 退出时让等待中的请求立即失败。
 */

import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolveResource } from '@fangcun/platform'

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

const REQUEST_TIMEOUT_MS = 5000

/** 解析随包分发的 helper 路径；开发态回退到 `resources/native`。 */
export function resolveHelperPath(): string | null {
  const fromEnv = process.env.FCAN_NATIVE_HELPER
  if (fromEnv !== undefined && fromEnv !== '' && existsSync(fromEnv)) return fromEnv
  try {
    const path = resolveResource('native', 'Fangcun.Helper.exe')
    if (existsSync(path)) return path
  } catch {
    // app 未就绪（单测）时忽略。
  }
  return null
}

/**
 * WorkerW/Progman 挂载 helper 的进程封装：stdin JSONL 发命令、stdout 回一行结果。
 * 通过 Promise 队列串行化，避免并发请求串台。
 */
export class NativeHelper {
  private child: ChildProcess | null = null
  private buffer = ''
  private readonly replies: Array<(reply: HelperReply) => void> = []
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly executable: string) {}

  start(): void {
    if (this.child !== null) return
    const child = spawn(this.executable, [], { windowsHide: true })
    child.stdout?.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf8')
      for (;;) {
        const index = this.buffer.indexOf('\n')
        if (index < 0) break
        const line = this.buffer.slice(0, index).trim()
        this.buffer = this.buffer.slice(index + 1)
        if (line === '') continue
        let parsed: HelperReply | null = null
        try {
          parsed = JSON.parse(line) as HelperReply
        } catch {
          continue
        }
        const resolver = this.replies.shift()
        resolver?.(parsed)
      }
    })
    child.on('exit', () => {
      this.child = null
      // 让等待中的请求立即失败，避免挂死。
      for (const resolver of this.replies.splice(0))
        resolver({ ok: false, mode: 'error', detail: 'helper 已退出' })
    })
    this.child = child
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
    this.child?.kill()
    this.child = null
  }

  private request(payload: Record<string, unknown>): Promise<HelperReply> {
    const task = this.queue.then(
      () =>
        new Promise<HelperReply>((resolve) => {
          const child = this.child
          if (child === null || child.stdin === null || child.stdin.destroyed) {
            resolve({ ok: false, mode: 'error', detail: 'helper 未启动' })
            return
          }
          let settled = false
          const finish = (reply: HelperReply) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            resolve(reply)
          }
          const timer = setTimeout(
            () => finish({ ok: false, mode: 'error', detail: 'helper 超时' }),
            REQUEST_TIMEOUT_MS,
          )
          this.replies.push(finish)
          child.stdin.write(`${JSON.stringify(payload)}\n`)
        }),
    )
    this.queue = task.then(
      () => undefined,
      () => undefined,
    )
    return task
  }
}
