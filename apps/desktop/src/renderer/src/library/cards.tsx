/** 收藏页卡片：分类筛选、收藏快捷行与工具卡。 */

import { Segmented } from '@fangcun/ui'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { GroupId, ToolEntry, ToolId } from '../catalog'
import { visibleGroups } from '../catalog'
import { Icon } from '../icons'
import { toolArt } from '../library-art'

export function FilterTabs({
  filter,
  onFilterChange,
}: {
  readonly filter: 'all' | GroupId
  readonly onFilterChange: (value: 'all' | GroupId) => void
}) {
  return (
    <Segmented
      ariaLabel="工具分类"
      options={[
        { value: 'all' as const, label: '全部' },
        ...visibleGroups().map((group) => ({
          value: group.id,
          label: group.name,
        })),
      ]}
      value={filter}
      onChange={onFilterChange}
    />
  )
}

function dotClassOf(status: ToolEntry['status']): string {
  if (status.category === true) return 'lib-fav-dot is-category'
  if (status.kind === 'good') return 'lib-fav-dot'
  return 'lib-fav-dot is-muted'
}

export function FavoriteChip({
  tool,
  status,
  onOpen,
  onToggleFavorite,
}: {
  readonly tool: ToolEntry
  readonly status: ToolEntry['status']
  readonly onOpen: (id: ToolId) => void
  readonly onToggleFavorite: (id: string) => void
}) {
  return (
    <article className="lib-fav" title={`${tool.name} · ${status.label}`}>
      <button
        type="button"
        className="lib-fav-open"
        aria-label={`打开${tool.name}`}
        onClick={() => onOpen(tool.id)}
      >
        <span className={`tool-icon tone-${tool.tone}`}>
          <Icon name={tool.icon} />
        </span>
        <span className="lib-fav-copy">
          <span className="lib-fav-name">
            <span className="lib-fav-label">{tool.name}</span>
            <i className={dotClassOf(status)} />
          </span>
        </span>
      </button>
      <button
        type="button"
        className="lib-star"
        aria-pressed="true"
        aria-label={`取消收藏 ${tool.name}`}
        title="取消收藏"
        onClick={() => onToggleFavorite(tool.id)}
      >
        <Icon name="star" />
      </button>
    </article>
  )
}

export function LibraryCard({
  tool,
  favorite,
  status,
  onPointerDown,
  onOpen,
  onNudge,
  onToggleFavorite,
}: {
  readonly tool: ToolEntry
  readonly favorite: boolean
  readonly status: ToolEntry['status']
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>, tool: ToolEntry) => void
  readonly onOpen: (id: ToolId) => void
  readonly onNudge: (tool: ToolEntry, delta: number) => void
  readonly onToggleFavorite: (id: string) => void
}) {
  const art = toolArt[tool.id]
  const statusClass =
    status.kind === 'good' ? '' : status.category === true ? ' is-category' : ' is-muted'
  return (
    <article
      className={art === undefined ? 'lib-card' : `lib-card palette-${art.palette}`}
      data-tool-card={tool.id}
      title="拖动卡片调整组内顺序；聚焦后可按 Alt + ← / → 移动"
      draggable={false}
      onDragStart={(event) => event.preventDefault()}
      onPointerDown={(event) => onPointerDown(event, tool)}
    >
      <button
        type="button"
        className="lib-card-open"
        aria-label={`打开${tool.name}`}
        onClick={() => onOpen(tool.id)}
        onKeyDown={(event) => {
          if (!event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) {
            return
          }
          event.preventDefault()
          onNudge(tool, event.key === 'ArrowLeft' ? -1 : 1)
        }}
      >
        <span className="lib-card-main">
          <span className="lib-card-head">
            <span className={`tool-icon tone-${tool.tone}`}>
              <Icon name={tool.icon} />
            </span>
            <span className="lib-card-copy">
              <strong>{tool.name}</strong>
              <span>{tool.desc}</span>
            </span>
          </span>
          <span className="lib-card-foot">
            <span className={`lib-status${statusClass}`}>
              {status.category === true ? null : <i />}
              {status.label}
            </span>
          </span>
        </span>
        <span
          className={art === undefined ? `lib-art lib-art-fallback tone-${tool.tone}` : 'lib-art'}
          aria-hidden="true"
        >
          {art === undefined ? (
            <Icon name={tool.icon} />
          ) : (
            <svg
              viewBox="0 0 160 160"
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
              dangerouslySetInnerHTML={{ __html: art.svg }}
            />
          )}
          <span className="lib-art-go">
            <Icon name="arrow" />
          </span>
        </span>
      </button>
      <button
        type="button"
        className="lib-star lib-card-star"
        draggable={false}
        aria-pressed={favorite}
        aria-label={`${tool.name}，${favorite ? '取消收藏' : '收藏'}`}
        title={favorite ? '取消收藏' : '收藏'}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => onToggleFavorite(tool.id)}
      >
        <Icon name="star" />
      </button>
    </article>
  )
}
