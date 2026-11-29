/** 共享表单行布局：标签、控件、提示与错误的统一排布。 */

import type { ReactNode } from 'react'

export interface FieldProps {
  readonly label: ReactNode
  readonly hint?: ReactNode
  readonly error?: ReactNode
  /** 关联控件 id；不传时退化成纯布局容器，控件自己负责可访问名称。 */
  readonly htmlFor?: string
  readonly children: ReactNode
}

/** 表单行：标签 + 控件 + 提示/错误。 */
export function Field({ label, hint, error, htmlFor, children }: FieldProps) {
  const content = (
    <>
      <span className="fc-field-label">{label}</span>
      {children}
      {error ? <span className="fc-field-error">{error}</span> : null}
      {!error && hint ? <span className="fc-field-hint">{hint}</span> : null}
    </>
  )

  if (htmlFor === undefined) return <div className="fc-field">{content}</div>
  return (
    <label className="fc-field" htmlFor={htmlFor}>
      {content}
    </label>
  )
}
