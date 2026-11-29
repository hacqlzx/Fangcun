/** 共享开关控件：用于即时生效的设置项，与复选框语义区分。 */

import type { InputHTMLAttributes, ReactNode } from 'react'

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'> {
  /** 可选文字；放在轨道右侧，常用于设置行。 */
  readonly label?: ReactNode
}

/** 开关：即时生效的设置项；34×20 轨道，和复选框语义区分开。 */
export function Switch({ label, className, checked, ...rest }: SwitchProps) {
  const classes = ['fc-switch', className].filter(Boolean).join(' ')

  return (
    <label className={classes}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        aria-checked={checked === true}
        {...rest}
      />
      {label === undefined ? null : <span>{label}</span>}
    </label>
  )
}
