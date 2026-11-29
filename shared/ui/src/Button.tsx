/** 共享按钮控件：功能包统一复用，变体与尺寸样式集中在共享样式表。 */

import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
  /** 占满整行；用于空态或侧板里的主操作。 */
  readonly block?: boolean
  readonly children: ReactNode
}

/** 基础按钮；配色、尺寸与 hover / pressed 由 `.fc-button-*` 统一提供。 */
export function Button({
  variant = 'secondary',
  size = 'md',
  block = false,
  className,
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'fc-button',
    `fc-button-${variant}`,
    `fc-button-size-${size}`,
    block ? 'fc-button-block' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button type="button" {...rest} className={classes}>
      {children}
    </button>
  )
}
