/** AI 写作抽屉。 */

import type { AiChatMessage } from '@fangcun/contracts'
import { Button, IconButton } from '@fangcun/ui'
import { type RefObject, useEffect } from 'react'
import {
  looksLikeGeneratedDocument,
  parseGeneratedDocument,
  previewGeneratedDocument,
} from '../../shared/ai'
import { NotesIcon } from '../icons'

interface AiChatDrawerProps {
  readonly messages: readonly AiChatMessage[]
  readonly input: string
  readonly loading: boolean
  readonly generating: boolean
  readonly error: string | null
  readonly model: string
  readonly workspaceName: string
  readonly inputRef: RefObject<HTMLTextAreaElement | null>
  readonly scrollRef: RefObject<HTMLDivElement | null>
  readonly onInputChange: (value: string) => void
  readonly onSend: () => void
  readonly onGenerate: () => void
  readonly onSaveDocument: (markdown: string) => void
  readonly onClose: () => void
  readonly onSuggestion: (value: string) => void
}

const chatSuggestions = ['写一篇产品需求文档', '整理一次会议纪要', '写一篇技术方案'] as const

/** AI 写作抽屉：对话、生成文档、把回复存为新笔记。 */
export function AiChatDrawer({
  messages,
  input,
  loading,
  generating,
  error,
  model,
  workspaceName,
  inputRef,
  scrollRef,
  onInputChange,
  onSend,
  onGenerate,
  onSaveDocument,
  onClose,
  onSuggestion,
}: AiChatDrawerProps) {
  const busy = loading || generating
  const hasUserMessage = messages.some((message) => message.role === 'user')
  const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant')
  const hasDocumentReply =
    lastAssistant !== undefined && looksLikeGeneratedDocument(lastAssistant.content)
  const canSend = input.trim() !== '' && !busy
  const canGenerate = hasUserMessage && !busy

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

  return (
    <>
      <button
        type="button"
        className="notes-chat-scrim"
        aria-label="关闭 AI 对话"
        onClick={onClose}
      />
      <aside
        className="notes-chat-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="AI 对话生成文档"
      >
        <header className="notes-chat-head">
          <div className="notes-chat-heading">
            <span className="notes-chat-kicker">
              <NotesIcon name="sparkle" size={13} />
              AI 写文档
            </span>
            <h3>生成新文档</h3>
            <p>
              {model.trim() === '' ? 'AI 未配置' : `模型：${model}`}
              {workspaceName.trim() === '' ? '' : ` · 自动生成到「${workspaceName}」`}
            </p>
          </div>
          <IconButton label="关闭" variant="outline" onClick={onClose}>
            <NotesIcon name="close" size={14} />
          </IconButton>
        </header>

        <div className="notes-chat-messages" ref={scrollRef}>
          {messages.length === 0 && !busy ? (
            <div className="notes-chat-empty">
              <span className="notes-chat-empty-mark">
                <NotesIcon name="sparkle" size={20} />
              </span>
              <p>描述你想写的文档</p>
              <span>AI 会先追问细节，确认后直接生成一篇可编辑的新笔记。</span>
              <div className="notes-chat-suggestions">
                {chatSuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="notes-chat-suggestion"
                    onClick={() => onSuggestion(suggestion)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message, index) => {
              if (message.role === 'assistant' && looksLikeGeneratedDocument(message.content)) {
                const document = parseGeneratedDocument(message.content)
                const preview = previewGeneratedDocument(message.content)
                return (
                  <div key={`${message.role}-${index}`} className="notes-chat-document">
                    <div className="notes-chat-document-head">
                      <span className="notes-chat-document-mark">
                        <NotesIcon name="page" size={14} />
                      </span>
                      <div className="notes-chat-document-title">
                        <strong>{document.title}</strong>
                        <span>已整理成文档 · {document.body.length} 字</span>
                      </div>
                    </div>
                    {preview !== '' && <p className="notes-chat-document-preview">{preview}</p>}
                    <div className="notes-chat-document-actions">
                      <Button
                        variant="primary"
                        size="sm"
                        className="notes-chat-document-save"
                        onClick={() => onSaveDocument(message.content)}
                      >
                        <NotesIcon name="page" size={12} />
                        存为新笔记
                      </Button>
                    </div>
                  </div>
                )
              }
              return (
                <div
                  key={`${message.role}-${index}`}
                  className={`notes-chat-message is-${message.role}`}
                >
                  <div>{message.content}</div>
                </div>
              )
            })
          )}
          {busy && (
            <div className="notes-chat-typing">
              <span className="notes-chat-typing-mark">
                <NotesIcon name="sparkle" size={12} />
              </span>
              {generating ? '正在整理成新笔记…' : 'AI 正在思考…'}
            </div>
          )}
        </div>

        {error !== null && <div className="notes-chat-error">{error}</div>}

        <footer className="notes-chat-composer">
          <textarea
            ref={inputRef}
            className="notes-chat-input"
            value={input}
            maxLength={8000}
            rows={3}
            disabled={busy}
            placeholder="描述你想生成的文档…"
            aria-label="对话内容"
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                if (canSend) onSend()
              }
            }}
          />
          <div className="notes-chat-compose-actions">
            <span className="notes-chat-hint">Enter 发送 · Shift+Enter 换行</span>
            <div className="notes-chat-buttons">
              <IconButton
                label="发送消息"
                variant="outline"
                className="notes-chat-send"
                disabled={!canSend}
                onClick={onSend}
              >
                <NotesIcon name="send" size={14} />
              </IconButton>
              <button
                type="button"
                className="notes-ai-generate"
                disabled={!canGenerate}
                onClick={onGenerate}
              >
                <NotesIcon name="sparkle" size={12} />
                {generating ? '正在生成…' : hasDocumentReply ? '存为新笔记' : '生成新笔记'}
              </button>
            </div>
          </div>
        </footer>
      </aside>
    </>
  )
}
