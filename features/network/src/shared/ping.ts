/** 网络工具箱内共享的 Ping 统计：主进程与页面用同一份公式。 */

import type { NetworkPingAttempt, NetworkPingSummary } from '@fangcun/contracts'

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

/** 汇总发送 / 接收 / 丢包与延迟统计；没有回包时延迟字段为 null。 */
export function summarizePingAttempts(
  attempts: readonly NetworkPingAttempt[],
): NetworkPingSummary {
  const sent = attempts.length
  const latencies = attempts.flatMap((attempt) =>
    attempt.status === 'reply' && attempt.latencyMs !== null ? [attempt.latencyMs] : [],
  )
  const received = latencies.length
  const lost = sent - received
  const lossPercent = sent === 0 ? 0 : round1((lost / sent) * 100)

  if (received === 0) {
    return { sent, received, lost, lossPercent, minMs: null, avgMs: null, maxMs: null }
  }

  const total = latencies.reduce((sum, value) => sum + value, 0)
  return {
    sent,
    received,
    lost,
    lossPercent,
    minMs: round1(Math.min(...latencies)),
    avgMs: round1(total / received),
    maxMs: round1(Math.max(...latencies)),
  }
}
