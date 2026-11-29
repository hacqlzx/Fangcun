/** 共享文本输入控件：invalid 统一映射为 aria-invalid。 */

import type { ComponentPropsWithRef } from 'react'

export interface InputProps extends ComponentPropsWithRef<'input'> {
  readonly invalid?: boolean
}

/** 文本输入：34px 高、纸灰底、焦点描边跟随强调色。 */
export function Input({ className, invalid = false, ...rest }: InputProps) {
  const classes = ['fc-input', className].filter(Boolean).join(' ')

  return <input {...rest} className={classes} aria-invalid={invalid ? true : undefined} />
}
