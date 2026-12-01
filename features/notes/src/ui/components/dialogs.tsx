/** 笔记页的输入与确认弹窗。 */

import { Button, IconButton, Input } from '@fangcun/ui'
import { useCallback, useEffect, useId, useState } from 'react'
import type { AiSummaryState } from '../../shared/ai'
import { NotesIcon } from '../icons'

interface TextPromptProps {
  readonly title: string
  readonly label: string
  readonly initialValue: string
  readonly confirmLabel?: string
  readonly onCancel: () => void
  readonly onConfirm: (value: string) => void
}

/** 单输入框弹窗：重命名页面 / 工作区、新建工作区共用。 */
export function TextPrompt({
  title,
  label,
  initialValue,
  confirmLabel = '确定',
  onCancel,
  onConfirm,
}: TextPromptProps) {
  const [value, setValue] = useState(initialValue)
  const trimmed = value.trim()
  const inputId = useId()

  const focusInput = useCallback((input: HTMLInputElement | null) => {
    input?.focus()
    input?.select()
  }, [])

  const submit = () => {
    if (trimmed !== '') onConfirm(trimmed)
  }

  return (
    <div className="notes-modal-scrim" role="presentation">
      <div className="notes-modal" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <label className="notes-modal-label" htmlFor={inputId}>
          {label}
          <Input
            id={inputId}
            ref={focusInput}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submit()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                onCancel()
              }
            }}
          />
        </label>
        <div className="notes-modal-actions">
          <Button onClick={onCancel}>取消</Button>
          <Button variant="primary" disabled={trimmed === ''} onClick={submit}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

interface ConfirmDialogProps {
  readonly title: string
  readonly message: string
  readonly confirmLabel: string
  readonly onCancel: () => void
  readonly onConfirm: () => void
}

/** 删除确认弹窗。 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <div className="notes-modal-scrim" role="presentation">
      <div className="notes-modal" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <p className="notes-modal-message">{message}</p>
        <div className="notes-modal-actions">
          <Button onClick={onCancel}>取消</Button>
          <Button variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

interface AiSummaryDialogProps {
  readonly summary: AiSummaryState
  readonly onClose: () => void
  readonly onRetry: () => void
}

/** AI 文档总结弹窗，支持复制、重试与取消。 */
export function AiSummaryDialog({ summary, onClose, onRetry }: AiSummaryDialogProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')

  useEffect(() => {
    setCopyState('idle')
  }, [summary.status, summary.content])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  const copy = () => {
    void navigator.clipboard
      .writeText(summary.content)
      .then(() => setCopyState('copied'))
      .catch(() => setCopyState('error'))
  }

  return (
    <div className="notes-modal-scrim" role="presentation">
      <div className="notes-ai-modal" role="dialog" aria-modal="true" aria-label="AI 文档总结">
        <header className="notes-ai-modal-head">
          <div className="notes-ai-modal-title">
            <span className="notes-ai-modal-kicker">
              <NotesIcon name="sparkle" size={13} />
              AI 总结
            </span>
            <h3>{summary.title}</h3>
          </div>
          <IconButton label="关闭" variant="outline" onClick={onClose}>
            <NotesIcon name="close" size={14} />
          </IconButton>
        </header>

        <div className="notes-ai-modal-body">
          {summary.status === 'loading' && (
            <div className="notes-ai-loading">
              <span className="notes-ai-loading-mark">
                <NotesIcon name="sparkle" size={20} />
              </span>
              <p>正在阅读当前笔记…</p>
              <span>模型：{summary.model || '当前配置'}</span>
            </div>
          )}
          {summary.status === 'error' && (
            <div className="notes-ai-error">
              <p>{summary.error}</p>
            </div>
          )}
          {summary.status === 'done' && (
            <>
              {summary.truncated && (
                <p className="notes-ai-truncated">笔记较长，本次只阅读了前 18,000 字。</p>
              )}
              <div className="notes-ai-summary-text">{summary.content}</div>
              <p className="notes-ai-model">模型：{summary.model} · AI 生成内容仅供参考</p>
            </>
          )}
        </div>

        <footer className="notes-ai-modal-actions">
          {summary.status === 'loading' && <Button onClick={onClose}>取消</Button>}
          {summary.status === 'error' && (
            <>
              <Button onClick={onRetry}>
                <NotesIcon name="refresh" />
                重试
              </Button>
              <Button variant="primary" onClick={onClose}>
                关闭
              </Button>
            </>
          )}
          {summary.status === 'done' && (
            <>
              <Button onClick={copy}>
                <NotesIcon name={copyState === 'copied' ? 'check' : 'copy'} />
                {copyState === 'copied' ? '已复制' : copyState === 'error' ? '复制失败' : '复制'}
              </Button>
              <Button onClick={onRetry}>
                <NotesIcon name="sparkle" />
                重新生成
              </Button>
              <Button variant="primary" onClick={onClose}>
                完成
              </Button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
