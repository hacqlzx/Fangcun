/** 共享页头控件：功能页标题、说明与主操作的统一排版。 */

import type { ReactNode } from 'react'

export interface PageHeaderProps {
  readonly title: string
  readonly description?: ReactNode
  readonly actions?: ReactNode
}

/** 工具页统一页头：一行放标题、必要说明与主操作。 */
export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="fc-page-header">
      <div className="fc-page-header-text">
        <h1 className="fc-page-header-title">{title}</h1>
        {description ? <p className="fc-page-header-desc">{description}</p> : null}
      </div>
      {actions ? <div className="fc-page-header-actions">{actions}</div> : null}
    </header>
  )
}
