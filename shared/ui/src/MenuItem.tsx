/** 共享菜单行与分隔线控件：用于下拉菜单与右键菜单。 */

import type { ButtonHTMLAttributes, ReactNode } from 'react'

export interface MenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 前置线性图标；菜单项通常用它说明动作。 */
  readonly icon?: ReactNode
  /** 前置标记块（例如段落样式菜单里的 ¶ / H1）。 */
  readonly mark?: ReactNode
  readonly selected?: boolean
  readonly danger?: boolean
  readonly children: ReactNode
}

/** 菜单行：宽度铺满、31px 高，悬停浅底；danger 只用于删除类动作。 */
export function MenuItem({
  icon,
  mark,
  selected = false,
  danger = false,
  className,
  children,
  ...rest
}: MenuItemProps) {
  const classes = [
    'fc-menu-item',
    selected ? 'is-selected' : '',
    danger ? 'is-danger' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button type="button" {...rest} className={classes}>
      {icon === undefined ? null : <span className="fc-menu-item-icon">{icon}</span>}
      {mark === undefined ? null : <span className="fc-menu-item-mark">{mark}</span>}
      <span className="fc-menu-item-label">{children}</span>
      {selected ? (
        <span className="fc-menu-item-check" aria-hidden="true">
          ✓
        </span>
      ) : null}
    </button>
  )
}

/** 菜单分组分隔线。 */
export function MenuSeparator() {
  return <hr className="fc-menu-sep" />
}
