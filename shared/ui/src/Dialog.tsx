/** 通用弹窗：遮罩 + 居中面板，支持 Esc、点击遮罩关闭与焦点回到触发元素。 */

import { type ReactNode, useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './Button'
import { IconButton } from './IconButton'

export interface DialogProps {
  readonly open: boolean
  readonly title: string
  readonly children: ReactNode
  /** 底部操作区；为空时不渲染分隔栏。 */
  readonly footer?: ReactNode
  /** 面板宽度，默认由样式控制。 */
  readonly width?: number
  readonly onClose: () => void
}

/** 通用弹窗；内容与底部操作由调用方传入，便于确认、表单等场景复用。 */
export function Dialog({ open, title, children, footer, width, onClose }: DialogProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div className="fc-dialog-layer">
      <button
        type="button"
        className="fc-dialog-backdrop"
        aria-label="关闭对话框"
        onClick={onClose}
      />
      <div
        className="fc-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={panelRef}
        style={width === undefined ? undefined : { width }}
      >
        <header className="fc-dialog-head">
          <h2 id={titleId}>{title}</h2>
          <IconButton label="关闭" size="sm" onClick={onClose}>
            ×
          </IconButton>
        </header>
        <div className="fc-dialog-body">{children}</div>
        {footer === undefined ? null : <footer className="fc-dialog-footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export interface ConfirmDialogProps {
  readonly open: boolean
  readonly title: string
  readonly description: ReactNode
  readonly confirmLabel?: string
  readonly cancelLabel?: string
  readonly tone?: 'normal' | 'danger'
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

/** 确认弹窗：基于 Dialog 的双按钮封装，用于替换原生 confirm。 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确定',
  cancelLabel = '取消',
  tone = 'normal',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>{cancelLabel}</Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="fc-dialog-text">{description}</p>
    </Dialog>
  )
}
