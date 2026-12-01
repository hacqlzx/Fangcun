/** 共享右侧面板控件：负责遮罩、Escape 关闭与焦点归还。 */

import { Icon } from '@fangcun/icons'
import type { ReactNode } from 'react'
import { useEffect, useId, useRef } from 'react'

export interface SidePanelProps {
  readonly open: boolean
  readonly title: ReactNode
  readonly onClose: () => void
  readonly children: ReactNode
}

/** 右侧面板：遮罩点击、Escape 关闭；打开时父组件负责暂停后台轮询。 */
export function SidePanel({ open, title, onClose, children }: SidePanelProps) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    closeRef.current?.focus()
    return () => {
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [open])

  if (!open) return null

  return (
    <div className="fc-side-panel-layer">
      <button
        type="button"
        className="fc-side-panel-backdrop"
        aria-label="关闭面板"
        onClick={onClose}
      />
      <aside className="fc-side-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="fc-side-panel-head">
          <h2 id={titleId}>{title}</h2>
          <button
            ref={closeRef}
            type="button"
            className="fc-icon-button"
            onClick={onClose}
            aria-label="关闭"
          >
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="fc-side-panel-body">{children}</div>
      </aside>
    </div>
  )
}
