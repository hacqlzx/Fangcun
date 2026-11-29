/** 共享复选框控件：设置页提交式选项统一使用它。 */

import type { InputHTMLAttributes, ReactNode } from 'react'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  readonly label: ReactNode
}

/** 复选框 + 文字：用于提交时统一保存的选项。 */
export function Checkbox({ label, className, ...rest }: CheckboxProps) {
  const classes = ['fc-check', className].filter(Boolean).join(' ')

  return (
    <label className={classes}>
      <input type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  )
}
