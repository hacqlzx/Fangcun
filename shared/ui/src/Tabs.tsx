/** 共享页签控件：少量页面的互斥切换。 */

import type { ReactNode } from 'react'

export interface TabItem<T extends string = string> {
  readonly value: T
  readonly label: ReactNode
  /** 标签前的状态圆点，例如设备 / 连接是否在线。 */
  readonly dot?: boolean
}

export interface TabsProps<T extends string> {
  readonly items: readonly TabItem<T>[]
  readonly value: T
  readonly onChange: (value: T) => void
  readonly ariaLabel: string
  /** 页签右侧的说明与操作，放在同一个描边容器里。 */
  readonly trailing?: ReactNode
  readonly className?: string
}

/** 页签：圆角容器 + 26px 页签，选中用强调色浅底。 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  trailing,
  className,
}: TabsProps<T>) {
  const classes = ['fc-tabs', className].filter(Boolean).join(' ')

  return (
    <div className={classes} role="tablist" aria-label={ariaLabel}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          className="fc-tab"
          aria-selected={value === item.value}
          onClick={() => onChange(item.value)}
        >
          {item.dot === true ? <span className="fc-tab-dot" aria-hidden="true" /> : null}
          {item.label}
        </button>
      ))}
      {trailing === undefined ? null : (
        <>
          <span className="fc-tabs-spacer" />
          <div className="fc-tabs-actions">{trailing}</div>
        </>
      )}
    </div>
  )
}
