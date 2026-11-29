/**
 * 收藏页：收藏快捷行按容器宽度自适应，全部工具按分类展示。
 * 卡片支持组内指针拖动与 Alt + ←/→ 键盘排序，顺序写回上层后持久化。
 */

import { Button } from '@fangcun/ui'
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react'
import type { GroupId, ToolEntry, ToolId } from './catalog'
import { visibleGroups } from './catalog'
import { Icon } from './icons'
import { FavoriteChip, FilterTabs, LibraryCard } from './library/cards'
import { useCardDrag } from './library/use-card-drag'

export interface LibraryViewProps {
  readonly tools: readonly ToolEntry[]
  readonly entries: readonly ToolEntry[]
  readonly favorites: readonly string[]
  readonly filter: 'all' | GroupId
  readonly onFilterChange: (value: 'all' | GroupId) => void
  readonly onOpen: (id: ToolId) => void
  readonly onToggleFavorite: (id: string) => void
  readonly onReorder: (group: GroupId, ids: readonly string[]) => void
  readonly statusOverrides: Readonly<Record<string, ToolEntry['status']>>
}

/** 收藏页：收藏快捷行默认一行，全部工具按四分类展示；卡片可在组内拖动排序。 */
export function LibraryView({
  tools,
  entries,
  favorites,
  filter,
  onFilterChange,
  onOpen,
  onToggleFavorite,
  onReorder,
  statusOverrides,
}: LibraryViewProps) {
  const favoriteSet = new Set(favorites)
  const favoriteTools = tools.filter((tool) => favoriteSet.has(tool.id))
  const favoriteGrid = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(7)
  const [expanded, setExpanded] = useState(false)

  // 快捷行按容器宽度放 4–8 个（窄窗最少 2 个），尺寸与终稿公式一致。
  useEffect(() => {
    const node = favoriteGrid.current
    if (node === null) return
    const measure = () => {
      const width = node.clientWidth || 1100
      setColumns(Math.max(2, Math.min(8, Math.floor((width + 8) / 164))))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (favoriteTools.length <= columns) setExpanded(false)
  }, [columns, favoriteTools.length])

  const { groupsRef, onCardPointerDown, nudgeTool, renderWithPlaceholder } = useCardDrag(
    entries,
    onReorder,
  )

  const hiddenCount = Math.max(0, favoriteTools.length - columns)
  const visibleFavorites = expanded ? favoriteTools : favoriteTools.slice(0, columns)

  const groups = visibleGroups()
    .map((group) => ({
      group,
      items: entries.filter((tool) => tool.group === group.id),
    }))
    .filter((entry) => entry.items.length > 0)
  const activeGroup = visibleGroups().find((group) => group.id === filter)
  const hint =
    filter === 'all'
      ? '按用途分组 · 拖动组内卡片排序'
      : `${activeGroup?.name ?? '工具'} · 拖动组内卡片排序`

  const renderCard = useCallback(
    (tool: ToolEntry) => (
      <LibraryCard
        key={tool.id}
        tool={tool}
        favorite={favoriteSet.has(tool.id)}
        status={statusOverrides[tool.id] ?? tool.status}
        onPointerDown={onCardPointerDown}
        onOpen={onOpen}
        onNudge={nudgeTool}
        onToggleFavorite={onToggleFavorite}
      />
    ),
    [favoriteSet, statusOverrides, onCardPointerDown, onOpen, nudgeTool, onToggleFavorite],
  )

  return (
    <div className="library-page">
      <header className="library-head">
        <div>
          <h1>收藏</h1>
          <p className="library-sub">常用工具默认一行，展开查看全部；完整目录在下方。</p>
        </div>
        <span className="library-meta">本机 · {tools.length} 个工具</span>
      </header>

      <section className="library-section" aria-labelledby="favorites-title">
        <header className="library-section-head">
          <div className="library-section-title">
            <h2 id="favorites-title">已收藏</h2>
            <span className="library-count">{favoriteTools.length} 个</span>
          </div>
          {hiddenCount > 0 ? (
            <button
              type="button"
              className="lib-expand"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              <span>{expanded ? '收起' : `展开 ${hiddenCount} 个`}</span>
              <Icon name="chevron" />
            </button>
          ) : null}
        </header>
        <div
          className="library-fav-grid"
          ref={favoriteGrid}
          style={{ '--fav-cols': columns } as CSSProperties}
        >
          {favoriteTools.length === 0 ? (
            <div className="lib-empty">
              <Icon name="star" />
              <span>还没有收藏。点击工具卡右上角的星标即可固定到这里。</span>
            </div>
          ) : (
            visibleFavorites.map((tool) => (
              <FavoriteChip
                key={tool.id}
                tool={tool}
                status={statusOverrides[tool.id] ?? tool.status}
                onOpen={onOpen}
                onToggleFavorite={onToggleFavorite}
              />
            ))
          )}
        </div>
      </section>

      <section className="library-section" aria-labelledby="all-tools-title">
        <header className="library-section-head">
          <div className="library-section-title">
            <h2 id="all-tools-title">全部工具</h2>
            <span className="library-count">{entries.length} 个</span>
          </div>
        </header>
        <div className="library-toolbar">
          <FilterTabs filter={filter} onFilterChange={onFilterChange} />
          <span className="library-hint">{hint}</span>
        </div>
        {entries.length > 0 ? (
          <div className="library-groups" ref={groupsRef}>
            {groups.map(({ group, items }) => (
              <section key={group.id} className="library-group" aria-label={group.name}>
                <h3>{group.name}</h3>
                <div className="library-grid">
                  {renderWithPlaceholder(group.id, items, renderCard)}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="tool-icon">
              <Icon name="folder" />
            </span>
            <h2>这个分类还没有工具</h2>
            <p>切换到其他分类，或把筛选恢复为「全部」。</p>
            <Button onClick={() => onFilterChange('all')}>查看全部工具</Button>
          </div>
        )}
      </section>
    </div>
  )
}
