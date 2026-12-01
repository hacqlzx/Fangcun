/** Ping 面板的选项、状态文案与数值格式化。 */

import type { NetworkPingAttemptStatus } from '@fangcun/contracts'
import type { SelectOption } from '@fangcun/ui'

export const pingStatusText: Record<NetworkPingAttemptStatus, string> = {
  reply: '回复',
  timeout: '超时',
  unreachable: '不可达',
  error: '失败',
}

export const countOptions: readonly SelectOption[] = [
  { value: '4', label: '4 次' },
  { value: '8', label: '8 次' },
  { value: '16', label: '16 次' },
  { value: '32', label: '32 次' },
]

export const intervalOptions: readonly SelectOption[] = [
  { value: '500', label: '0.5 秒' },
  { value: '1000', label: '1 秒' },
  { value: '2000', label: '2 秒' },
]

export const packetOptions: readonly SelectOption[] = [
  { value: '32', label: '32 字节' },
  { value: '64', label: '64 字节' },
  { value: '128', label: '128 字节' },
]

export const timeoutOptions: readonly SelectOption[] = [
  { value: '1000', label: '1 秒' },
  { value: '2000', label: '2 秒' },
  { value: '5000', label: '5 秒' },
]

/** 延迟显示：小于 1 ms 时保留「<1 ms」的信息，不四舍五入成 0。 */
export function formatMs(value: number | null): string {
  if (value === null) return '—'
  if (value < 1) return '<1 ms'
  return Number.isInteger(value) ? `${value} ms` : `${value.toFixed(1)} ms`
}

/** 图表柱子上的短标签：整数毫秒，丢包显示破折号。 */
export function formatMsShort(value: number | null): string {
  if (value === null) return '—'
  return value < 1 ? '<1' : String(Math.round(value))
}

/** 复制到剪贴板的纯文本结果。 */
export function pingClipboardText(input: {
  readonly target: string
  readonly resolvedAddress: string | null
  readonly attempts: readonly {
    readonly seq: number
    readonly status: NetworkPingAttemptStatus
    readonly address: string | null
    readonly latencyMs: number | null
    readonly ttl: number | null
  }[]
  readonly sent: number
  readonly received: number
  readonly lossPercent: number
  readonly minMs: number | null
  readonly avgMs: number | null
  readonly maxMs: number | null
}): string {
  const header =
    input.resolvedAddress === null
      ? `Ping ${input.target}`
      : `Ping ${input.target} (${input.resolvedAddress})`
  const lines = input.attempts.map((attempt) =>
    attempt.status === 'reply'
      ? `${attempt.seq}\t${attempt.address ?? input.target}\t${formatMs(attempt.latencyMs)}\tTTL ${attempt.ttl ?? '—'}`
      : `${attempt.seq}\t${pingStatusText[attempt.status]}`,
  )
  const summary = `发送 ${input.sent} · 接收 ${input.received} · 丢包 ${input.lossPercent}% · 最短 ${formatMs(input.minMs)} · 平均 ${formatMs(input.avgMs)} · 最长 ${formatMs(input.maxMs)}`
  return [header, ...lines, summary].join('\n')
}
