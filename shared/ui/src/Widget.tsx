/** 工作台卡片共用构件：功能包卡片与宿主通用卡共用同一套标题、页脚与空态。 */

import type { ReactNode } from 'react'
import { IconButton } from './IconButton'

export type WidgetStatusKind = 'good' | 'warn' | 'bad' | 'muted'

export interface WidgetStatusView {
  readonly label: string
  readonly kind?: WidgetStatusKind
}

export interface WidgetHeadProps {
  readonly tone: string
  readonly icon: ReactNode
  readonly title: string
  readonly subtitle: ReactNode
  readonly status: WidgetStatusView
  readonly actions?: ReactNode
}

/** 卡片标题行：图标、名称、真实状态与可选操作。 */
export function WidgetHead({ tone, icon, title, subtitle, status, actions }: WidgetHeadProps) {
  return (
    <header className="wb-card-head">
      <span className={`wb-glyph tone-${tone}`}>{icon}</span>
      <div className="wb-head-copy">
        <h2>{title}</h2>
        <span className="wb-head-sub">{subtitle}</span>
      </div>
      <div className="wb-head-tools">
        <span className={`wb-status wb-status-${status.kind ?? 'muted'}`}>
          <span className="wb-status-dot" />
          {status.label}
        </span>
        {actions}
      </div>
    </header>
  )
}

export interface WidgetFootProps {
  readonly note: ReactNode
  readonly children?: ReactNode
}

/** 卡片页脚：左侧说明，右侧可选操作区。 */
export function WidgetFoot({ note, children }: WidgetFootProps) {
  return (
    <footer className="wb-card-foot">
      <span className="wb-foot-note">{note}</span>
      {children ? <span className="wb-foot-actions">{children}</span> : null}
    </footer>
  )
}

export interface WidgetLinkProps {
  readonly label: string
  readonly onClick: () => void
}

/** 右箭头文本按钮，用于跳转到工具页。 */
export function WidgetLink({ label, onClick }: WidgetLinkProps) {
  return (
    <button type="button" className="wb-text-btn" onClick={onClick}>
      {label}
      <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true">
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </svg>
    </button>
  )
}

export interface WidgetIconButtonProps {
  readonly label: string
  readonly onClick: () => void
  readonly disabled?: boolean
  readonly children: ReactNode
}

/** 卡片标题行里的图标按钮：label 同时作为 title 与 aria-label。 */
export function WidgetIconButton({ label, onClick, disabled, children }: WidgetIconButtonProps) {
  return (
    <IconButton
      label={label}
      size="sm"
      className="wb-iconbtn"
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </IconButton>
  )
}

export interface WidgetEmptyProps {
  readonly icon: ReactNode
  readonly title: string
  readonly body: ReactNode
  readonly children?: ReactNode
}

/** 卡片内的空态：图标、标题、说明与主操作。 */
export function WidgetEmpty({ icon, title, body, children }: WidgetEmptyProps) {
  return (
    <div className="wb-empty-body">
      <span className="wb-empty-icon">{icon}</span>
      <div className="wb-empty-copy">
        <strong>{title}</strong>
        <span>{body}</span>
      </div>
      {children}
    </div>
  )
}
