/** 共享图标按钮控件：无可见文字，可访问名称与 tooltip 依赖 label。 */

import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type IconButtonSize = 'sm' | 'md' | 'lg'
export type IconButtonVariant = 'ghost' | 'outline'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 必填：图标按钮没有可见文字，读屏与 tooltip 都依赖它。 */
  readonly label: string
  readonly size?: IconButtonSize
  readonly variant?: IconButtonVariant
  /** 对应 aria-pressed；工具栏里的开关型按钮使用。 */
  readonly active?: boolean
  readonly tone?: 'normal' | 'danger'
  readonly children: ReactNode
}

/** 图标按钮：28px 基准，`sm` 收进树行，`lg` 用于页面头部。 */
export function IconButton({
  label,
  size = 'md',
  variant = 'ghost',
  active,
  tone = 'normal',
  className,
  children,
  title,
  ...rest
}: IconButtonProps) {
  const classes = [
    'fc-icon-button',
    `fc-icon-button-size-${size}`,
    `fc-icon-button-${variant}`,
    active === true ? 'is-active' : '',
    tone === 'danger' ? 'fc-icon-button-danger' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      {...rest}
      className={classes}
      title={title ?? label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
    >
      {children}
    </button>
  )
}
