/** 共享内容面板控件：标题行与内容区的统一容器。 */

import type { ReactNode } from 'react'

export interface PanelProps {
  readonly title?: ReactNode
  readonly actions?: ReactNode
  /** 表格、预览这类需要贴边的内容关掉内边距。 */
  readonly padded?: boolean
  readonly children: ReactNode
}

/** 内容面板：标题行 + 内容区，功能页共用。 */
export function Panel({ title, actions, padded = true, children }: PanelProps) {
  return (
    <section className="fc-panel">
      {title !== undefined || actions !== undefined ? (
        <header className="fc-panel-head">
          <h2>{title}</h2>
          {actions ? <div className="fc-panel-actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className={padded ? 'fc-panel-body' : 'fc-panel-body fc-panel-body-flush'}>
        {children}
      </div>
    </section>
  )
}
