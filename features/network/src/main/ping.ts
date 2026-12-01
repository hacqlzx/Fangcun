/**
 * Ping 服务：逐次调用系统 `ping` 命令探测目标，边发边通过事件回报结果。
 * 目标只接受域名或 IPv4，参数全部显式传入，不经过 shell；同一时间只允许一次运行。
 */

import { type ChildProcess, execFile } from 'node:child_process'
import { isIP } from 'node:net'
import type {
  NetworkPingAttempt,
  NetworkPingEvent,
  NetworkPingInput,
  NetworkPingStartOutcome,
  NetworkVoidOutcome,
} from '@fangcun/contracts'
import { networkErrorResult } from '@fangcun/contracts'
import { summarizePingAttempts } from '../shared/ping'

export interface PingParseResult {
  readonly status: 'reply' | 'timeout' | 'unreachable' | 'error'
  readonly address: string | null
  readonly latencyMs: number | null
  readonly ttl: number | null
}

const LATENCY = /(?:time|时间|時間)\s*([=<])\s*(\d+(?:\.\d+)?)\s*ms/i
const TTL = /TTL\s*=\s*(\d+)/i
const FROM = /(?:from|来自|來自)\s+([0-9a-fA-F:.]+)/i
const BRACKET_ADDRESS = /\[([0-9a-fA-F:.]+)\]/
const TIMEOUT = /timed out|超时|逾時|超時/i
const UNREACHABLE = /unreachable|无法访问|無法存取|無法連線|目标主机|目標主機/i

/** 目标只允许域名或 IPv4；拒绝前导连字符、空格和任何可能被当成参数的内容。 */
export function isValidPingTarget(raw: string): boolean {
  const value = raw.trim()
  if (value === '' || value.length > 255 || value.startsWith('-')) return false
  if (isIP(value) === 4) return true
  if (isIP(value) !== 0) return false
  return /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/.test(
    value,
  )
}

function normalizeAddress(value: string | undefined): string | null {
  if (value === undefined) return null
  const trimmed = value.replace(/:+$/, '')
  return trimmed === '' ? null : trimmed
}

/** 解析 Windows ping 的本地化输出：中英文回包、超时与不可达都归一。 */
export function parsePingOutput(output: string): PingParseResult {
  const latencyMatch = LATENCY.exec(output)
  if (latencyMatch !== null) {
    const operator = latencyMatch[1]
    const raw = Number(latencyMatch[2])
    const value = operator === '<' ? Math.max(0.1, raw - 0.5) : raw
    const ttlMatch = TTL.exec(output)
    const ttl = ttlMatch === null ? null : Number(ttlMatch[1])
    return {
      status: 'reply',
      address:
        normalizeAddress(FROM.exec(output)?.[1]) ??
        normalizeAddress(BRACKET_ADDRESS.exec(output)?.[1]),
      latencyMs: Number.isFinite(value) ? value : null,
      ttl: ttl !== null && Number.isFinite(ttl) ? ttl : null,
    }
  }
  if (TIMEOUT.test(output)) {
    return { status: 'timeout', address: null, latencyMs: null, ttl: null }
  }
  if (UNREACHABLE.test(output)) {
    return { status: 'unreachable', address: null, latencyMs: null, ttl: null }
  }
  return { status: 'error', address: null, latencyMs: null, ttl: null }
}

export interface PingHooks {
  readonly onEvent: (event: NetworkPingEvent) => void
}

export interface PingServiceDeps {
  /** 单次探测；测试注入假实现，默认调用系统 ping。 */
  readonly probe?: (input: NetworkPingInput) => Promise<PingOnceOutcome>
}

interface ActivePing {
  readonly runId: string
  cancelled: boolean
  child: ChildProcess | null
}

interface PingOnceOutcome {
  readonly result: PingParseResult
  readonly failure: 'unavailable' | 'failed' | null
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 系统控制台输出在中文 Windows 上是 GBK；先按 UTF-8 解，出现替换字符时回退 GB18030。 */
function decodeConsoleOutput(buffer: Buffer): string {
  const utf8 = buffer.toString('utf8')
  if (!utf8.includes('�')) return utf8
  try {
    return new TextDecoder('gb18030').decode(buffer)
  } catch {
    return utf8
  }
}

/** Ping 服务：一次只跑一个目标，结果通过 `onEvent` 逐条推送。 */
export class PingService {
  private active: ActivePing | null = null
  private readonly probe: ((input: NetworkPingInput) => Promise<PingOnceOutcome>) | null

  constructor(deps: PingServiceDeps = {}) {
    this.probe = deps.probe ?? null
  }

  /** 启动 Ping；runId 由渲染侧生成，便于事件精确归属。 */
  start(input: NetworkPingInput, hooks: PingHooks): NetworkPingStartOutcome {
    if (this.active !== null) return networkErrorResult('PING_BUSY')
    const target = input.target.trim()
    if (!isValidPingTarget(target)) return networkErrorResult('PING_INVALID_TARGET')

    const state: ActivePing = { runId: input.runId, cancelled: false, child: null }
    this.active = state
    void this.run(state, { ...input, target }, hooks)
    return { ok: true, value: { runId: state.runId, target } }
  }

  /** 停止指定运行；不匹配的 runId 不做任何事。 */
  cancel(runId: string): NetworkVoidOutcome {
    const state = this.active
    if (state === null || state.runId !== runId) return networkErrorResult('PING_NOT_RUNNING')
    state.cancelled = true
    state.child?.kill()
    return { ok: true }
  }

  dispose(): void {
    const state = this.active
    if (state === null) return
    state.cancelled = true
    state.child?.kill()
    this.active = null
  }

  private async run(state: ActivePing, input: NetworkPingInput, hooks: PingHooks): Promise<void> {
    const started = Date.now()
    const attempts: NetworkPingAttempt[] = []
    let resolvedAddress: string | null = null
    let failure: 'unavailable' | 'failed' | null = null

    for (let seq = 1; seq <= input.count; seq += 1) {
      if (seq > 1) await delay(input.intervalMs)
      if (state.cancelled) break

      const outcome =
        this.probe === null ? await this.pingOnce(state, input) : await this.probe(input)
      if (state.cancelled) break
      if (outcome.failure !== null) {
        failure = outcome.failure
        break
      }
      if (outcome.result.address !== null) {
        resolvedAddress ??= outcome.result.address
      }
      const attempt: NetworkPingAttempt = { seq, ...outcome.result }
      attempts.push(attempt)
      hooks.onEvent({ kind: 'attempt', runId: state.runId, attempt })
    }

    const cancelled = state.cancelled
    if (this.active === state) this.active = null

    if (failure !== null) {
      hooks.onEvent({
        kind: 'error',
        runId: state.runId,
        error: networkErrorResult(failure === 'unavailable' ? 'PING_UNAVAILABLE' : 'PING_FAILED')
          .error,
      })
      return
    }

    hooks.onEvent({
      kind: 'done',
      runId: state.runId,
      target: input.target,
      resolvedAddress,
      summary: summarizePingAttempts(attempts),
      durationMs: Date.now() - started,
      cancelled,
    })
  }

  private pingOnce(state: ActivePing, input: NetworkPingInput): Promise<PingOnceOutcome> {
    return new Promise((resolve) => {
      let child: ChildProcess | null = null
      child = execFile(
        'ping',
        [
          '-4',
          '-n',
          '1',
          '-w',
          String(input.timeoutMs),
          '-l',
          String(input.packetSize),
          input.target,
        ],
        {
          timeout: input.timeoutMs + 1500,
          windowsHide: true,
          maxBuffer: 64 * 1024,
          encoding: 'buffer',
        },
        (error, stdout, stderr) => {
          if (state.child === child) state.child = null
          const code = (error as NodeJS.ErrnoException | null)?.code
          if (code === 'ENOENT') {
            resolve({
              result: { status: 'error', address: null, latencyMs: null, ttl: null },
              failure: 'unavailable',
            })
            return
          }
          if (code === 'EACCES' || code === 'EPERM') {
            resolve({
              result: { status: 'error', address: null, latencyMs: null, ttl: null },
              failure: 'failed',
            })
            return
          }
          resolve({
            result: parsePingOutput(
              `${decodeConsoleOutput(stdout)}\n${decodeConsoleOutput(stderr)}`,
            ),
            failure: null,
          })
        },
      )
      state.child = child
    })
  }
}
