/** 共享指标卡控件：数值、可选进度条与说明行的统一展示。 */

import type { ReactNode } from 'react'

export interface StatProps {
  readonly label: ReactNode
  readonly value: ReactNode
  readonly hint?: ReactNode
  /** 0–100；不传则不显示进度条（CPU 占用这类只显示数字）。 */
  readonly percent?: number | null
  readonly tone?: 'normal' | 'warn' | 'bad'
}

/** 指标卡：数值 + 可选进度条 + 说明行。 */
export function Stat({ label, value, hint, percent, tone = 'normal' }: StatProps) {
  return (
    <div className="fc-stat">
      <div className="fc-stat-label">{label}</div>
      <div className={`fc-stat-value fc-stat-value-${tone}`}>{value}</div>
      {percent === undefined || percent === null ? null : (
        <div className="fc-stat-bar">
          <i
            className={`fc-stat-bar-fill fc-stat-bar-fill-${tone}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {hint === undefined ? null : <div className="fc-stat-hint">{hint}</div>}
    </div>
  )
}
