/** 共享状态标记控件：颜色表达状态时需同时给出文字，StatusDot 仅用于紧凑场景。 */

import type { ReactNode } from 'react'

export type StatusKind = 'good' | 'warn' | 'bad' | 'muted'

export interface StatusProps {
  readonly kind?: StatusKind
  readonly children: ReactNode
}

/** 状态点 + 文字：颜色只表达状态，文字必须同时给出。 */
export function Status({ kind = 'muted', children }: StatusProps) {
  return (
    <span className={`fc-status fc-status-${kind}`}>
      <span className="fc-status-dot" />
      {children}
    </span>
  )
}

/** 只有圆点、没有文字的状态标记，用于进度条/卡片这类场景。 */
export function StatusDot({ kind = 'muted' }: { readonly kind?: StatusKind }) {
  return <span className={`fc-status-dot fc-status-dot-${kind}`} />
}
