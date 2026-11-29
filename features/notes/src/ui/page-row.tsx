/** 侧栏页面行。 */

import { IconButton, TreeItem } from '@fangcun/ui'
import type { NotePage } from '../shared/model'
import { NotesIcon } from './icons'

interface PageRowProps {
  readonly page: NotePage
  readonly active: boolean
  readonly workspaceLabel?: string
  readonly onSelect: () => void
  readonly onRename: () => void
  readonly onToggleFavorite: () => void
  readonly onDelete: () => void
}

/** 侧栏里的一行页面：双击重命名，悬停显示收藏与删除。 */
export function PageRow({
  page,
  active,
  workspaceLabel,
  onSelect,
  onRename,
  onToggleFavorite,
  onDelete,
}: PageRowProps) {
  const title = page.title || '无标题笔记'

  return (
    <TreeItem
      label={title}
      title={title}
      active={active}
      onSelect={onSelect}
      onDoubleClick={onRename}
      className="notes-page-item"
      actionsMode="overlay"
      meta={
        workspaceLabel === undefined ? undefined : (
          <span className="notes-page-ws">{workspaceLabel}</span>
        )
      }
      actions={
        <>
          <IconButton
            label={page.favorite ? '取消收藏' : '收藏'}
            size="sm"
            className={page.favorite ? 'is-favorite' : undefined}
            onClick={onToggleFavorite}
          >
            <NotesIcon name="star" size={14} filled={page.favorite} />
          </IconButton>
          <IconButton label="删除页面" size="sm" onClick={onDelete}>
            <NotesIcon name="trash" size={14} />
          </IconButton>
        </>
      }
    />
  )
}
