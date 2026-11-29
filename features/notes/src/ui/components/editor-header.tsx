/** 编辑区页头。 */

import { IconButton } from '@fangcun/ui'
import type { AiIndicator } from '../../shared/ai'
import { countCharacters, formatRelative, type NotePage } from '../../shared/model'
import { NotesIcon } from '../icons'

export type SaveState = 'saved' | 'saving'

interface EditorHeaderProps {
  readonly page: NotePage
  readonly workspaceName: string
  readonly saveState: SaveState
  readonly aiIndicator: AiIndicator
  readonly onTitleChange: (title: string) => void
  readonly onToggleFavorite: () => void
  readonly onDelete: () => void
  readonly onExport: () => void
  readonly onSummarize: () => void
  readonly onOpenChat: () => void
  readonly onFocusEditor: () => void
}

/** 编辑区页头：面包屑、标题、保存状态、AI 入口与页面操作。 */
export function EditorHeader({
  page,
  workspaceName,
  saveState,
  aiIndicator,
  onTitleChange,
  onToggleFavorite,
  onDelete,
  onExport,
  onSummarize,
  onOpenChat,
  onFocusEditor,
}: EditorHeaderProps) {
  return (
    <header className="notes-doc-head">
      <div className="notes-breadcrumb">
        <span className="notes-breadcrumb-ws">
          <NotesIcon name="folder" size={11} />
          {workspaceName}
        </span>
        <span>/</span>
        <span>{page.title || '无标题笔记'}</span>
      </div>
      <input
        className="notes-title-input"
        value={page.title}
        placeholder="无标题笔记"
        aria-label="页面标题"
        onChange={(event) => onTitleChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            onFocusEditor()
          }
        }}
      />
      <div className="notes-meta">
        <span>{saveState === 'saving' ? '正在保存…' : '已自动保存'}</span>
        <span>·</span>
        <span>{formatRelative(page.updatedAt)}</span>
        <span>·</span>
        <span>{countCharacters(page.blocks)} 字</span>
        <button
          type="button"
          className={`notes-ai-chip is-${aiIndicator.tone}`}
          title={`${aiIndicator.detail}\n\n点击阅读当前笔记并生成总结`}
          aria-haspopup="dialog"
          onClick={onSummarize}
        >
          <NotesIcon name="sparkle" size={12} />
          <span className="notes-ai-label">AI 总结</span>
          <span className="notes-ai-value">{aiIndicator.value}</span>
          <span className="notes-ai-dot" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="notes-ai-chat-button"
          title="AI 写作 · 生成新文档"
          onClick={onOpenChat}
        >
          <NotesIcon name="sparkle" size={12} />
          AI 写作
        </button>
        <div className="notes-meta-actions">
          <IconButton
            label={page.favorite ? '取消收藏页面' : '收藏页面'}
            variant="outline"
            onClick={onToggleFavorite}
          >
            <NotesIcon name="star" size={15} filled={page.favorite} />
          </IconButton>
          <IconButton label="导出 Markdown" variant="outline" onClick={onExport}>
            <NotesIcon name="download" size={15} />
          </IconButton>
          <IconButton label="删除页面" variant="outline" tone="danger" onClick={onDelete}>
            <NotesIcon name="trash" size={15} />
          </IconButton>
        </div>
      </div>
    </header>
  )
}
