/** 共享状态标签控件：只读展示，不承担点击。 */

import type { ReactNode } from 'react'

export type TagTone = 'neutral' | 'good' | 'warn' | 'bad' | 'accent'

export interface TagProps {
  readonly tone?: TagTone
  readonly size?: 'sm' | 'md'
  /** 前置状态圆点；状态类标签用。 */
  readonly dot?: boolean
  /** 圆点呼吸动画，用于「正在播放」这类实时状态。 */
  readonly live?: boolean
  readonly className?: string
  readonly children: ReactNode
}

/** 状态标签：只读展示，不承担点击；交互选项请用 Segmented 或 Button。 */
export function Tag({
  tone = 'neutral',
  size = 'md',
  dot = false,
  live = false,
  className,
  children,
}: TagProps) {
  const classes = [
    'fc-tag',
    `fc-tag-${tone}`,
    size === 'sm' ? 'fc-tag-size-sm' : '',
    live ? 'fc-tag-live' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <span className={classes}>
      {dot ? <i className="fc-tag-dot" /> : null}
      {children}
    </span>
  )
}
