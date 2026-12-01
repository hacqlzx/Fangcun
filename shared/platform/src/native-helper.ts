/**
 * 随包 native helper 的通用进程封装：stdin 发 JSONL 命令，stdout 按行返回 JSON。
 * 请求串行化，helper 退出或超时时让等待中的请求立即失败，调用方负责降级。
 */

import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolveResource } from './paths'

export interface NativeHelperReply {
  readonly ok?: boolean
  readonly [key: string]: unknown
}

/** 解析随包分发的 helper 路径；开发态可用 FCAN_NATIVE_HELPER 覆盖。 */
export function resolveNativeHelperPath(): string | null {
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
 * helper 进程封装：每个请求按顺序写一行 JSON，回复按行解析。
 * 同一时间只有一个请求在飞，避免 stdout 回复错位。
 */
export class NativeHelperProcess {
  private child: ChildProcess | null = null
  private buffer = ''
  private readonly replies: Array<(reply: NativeHelperReply) => void> = []
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly executable: string,
    private readonly timeoutMs = 8000,
  ) {}

  get running(): boolean {
    return this.child !== null
  }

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
        let parsed: NativeHelperReply | null = null
        try {
          parsed = JSON.parse(line) as NativeHelperReply
        } catch {
          continue
        }
        this.replies.shift()?.(parsed)
      }
    })
    child.on('exit', () => {
      this.child = null
      for (const resolver of this.replies.splice(0)) {
        resolver({ ok: false, mode: 'error', detail: 'helper 已退出' })
      }
    })
    this.child = child
  }

  request(payload: Record<string, unknown>): Promise<NativeHelperReply> {
    const task = this.queue.then(
      () =>
        new Promise<NativeHelperReply>((resolve) => {
          const child = this.child
          if (child === null || child.stdin === null || child.stdin.destroyed) {
            resolve({ ok: false, mode: 'error', detail: 'helper 未启动' })
            return
          }
          let settled = false
          const finish = (reply: NativeHelperReply) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            resolve(reply)
          }
          const timer = setTimeout(
            () => finish({ ok: false, mode: 'error', detail: 'helper 超时' }),
            this.timeoutMs,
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

  dispose(): void {
    this.child?.kill()
    this.child = null
  }
}
