/** Ping 结果区：汇总指标、延迟柱状图与回包日志。 */

import type { NetworkPingAttempt, NetworkPingSummary } from '@fangcun/contracts'
import { IconButton, Panel } from '@fangcun/ui'
import { type ReactNode, useEffect, useState } from 'react'
import { NetworkIcon } from './icons'
import { formatMs, formatMsShort, pingClipboardText, pingStatusText } from './ping-format'

export interface PingResultsProps {
  readonly target: string
  readonly attempts: readonly NetworkPingAttempt[]
  readonly summary: NetworkPingSummary
  readonly resolvedAddress: string | null
  readonly running: boolean
}

function StatCell({ label, value }: { readonly label: string; readonly value: ReactNode }) {
  return (
    <div className="ping-stat">
      <em>{label}</em>
      <strong>{value}</strong>
    </div>
  )
}

function latencyCell(value: number | null) {
  return value === null ? (
    '—'
  ) : (
    <>
      {value}
      <small>ms</small>
    </>
  )
}

/** 结果区：未开始与运行中都有明确的空态，回包按序追加。 */
export function PingResults({
  target,
  attempts,
  summary,
  resolvedAddress,
  running,
}: PingResultsProps) {
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle')

  useEffect(() => {
    if (copyState === 'idle') return
    const timer = window.setTimeout(() => setCopyState('idle'), 1500)
    return () => window.clearTimeout(timer)
  }, [copyState])

  const copy = async () => {
    if (attempts.length === 0) return
    try {
      await navigator.clipboard.writeText(
        pingClipboardText({
          target,
          resolvedAddress,
          attempts,
          sent: summary.sent,
          received: summary.received,
          lossPercent: summary.lossPercent,
          minMs: summary.minMs,
          avgMs: summary.avgMs,
          maxMs: summary.maxMs,
        }),
      )
      setCopyState('done')
    } catch {
      setCopyState('failed')
    }
  }

  const maxLatency = Math.max(1, ...attempts.map((attempt) => attempt.latencyMs ?? 0))
  const copyLabel =
    copyState === 'done' ? '已复制' : copyState === 'failed' ? '复制失败' : '复制结果'

  return (
    <div className="ping-results">
      <div className="ping-summary">
        <StatCell label="发送" value={summary.sent} />
        <StatCell label="接收" value={summary.received} />
        <StatCell
          label="丢包"
          value={
            <>
              {summary.lossPercent}
              <small>%</small>
            </>
          }
        />
        <StatCell label="最短" value={latencyCell(summary.minMs)} />
        <StatCell label="平均" value={latencyCell(summary.avgMs)} />
        <StatCell label="最长" value={latencyCell(summary.maxMs)} />
      </div>

      <div className="ping-chart-block">
        <Panel
          title="延迟"
          actions={
            <span className="ping-panel-sub">
              {summary.received} 个回包{resolvedAddress === null ? '' : ` · ${resolvedAddress}`}
            </span>
          }
        >
          <div className="ping-chart">
            {attempts.length === 0 ? (
              <p className="ping-placeholder">{running ? '等待回包…' : '开始 Ping 后显示延迟'}</p>
            ) : (
              attempts.map((attempt) => (
                <div
                  key={attempt.seq}
                  className={`ping-bar${attempt.status === 'reply' ? '' : ' lost'}`}
                  title={`第 ${attempt.seq} 次 · ${pingStatusText[attempt.status]} · ${formatMs(attempt.latencyMs)}`}
                >
                  <i
                    style={{
                      height: `${attempt.latencyMs === null ? 5 : Math.max(8, Math.min(100, (attempt.latencyMs / maxLatency) * 100))}%`,
                    }}
                  />
                  <span>{formatMsShort(attempt.latencyMs)}</span>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>

      <div className="ping-log-block">
        <Panel
          title="回包"
          actions={
            <IconButton
              label={copyLabel}
              size="sm"
              onClick={() => void copy()}
              disabled={attempts.length === 0}
            >
              <NetworkIcon name="copy" />
            </IconButton>
          }
        >
          <div className="ping-log">
            {attempts.length === 0 ? (
              <p className="ping-placeholder">
                {running ? '正在等待第一个回包…' : '输入目标后开始 Ping'}
              </p>
            ) : (
              attempts.map((attempt) => (
                <div
                  key={attempt.seq}
                  className={`ping-log-line${attempt.status === 'reply' ? '' : ' lost'}`}
                >
                  <span className="seq">{attempt.seq}</span>
                  <span className="reply">
                    {attempt.status === 'reply' ? (
                      <>
                        来自 <b>{attempt.address ?? target}</b> 的回复
                      </>
                    ) : (
                      pingStatusText[attempt.status]
                    )}
                  </span>
                  <span className="time">{formatMs(attempt.latencyMs)}</span>
                  <span className="ttl">{attempt.ttl === null ? '—' : `TTL ${attempt.ttl}`}</span>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  )
}
