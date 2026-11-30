/** 工作台首页：日常 / 编辑双状态，固定 3×3，卡片库拖入与挤位布局。 */

import { type WidgetSize, widgetSizeDims } from '@fangcun/contracts'
import { Button } from '@fangcun/ui'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { type ToolId, toolById, tools } from '../catalog'
import { Icon } from '../icons'
import { CardLibrary } from './CardLibrary'
import { QuickActions } from './QuickActions'
import { type RecentItem, RecentPanel } from './RecentPanel'
import type { RecentTool } from './recent'
import type { WorkbenchAction } from './types'
import { useWidgetDrag } from './use-widget-drag'
import { useWorkbenchFlip, type WorkbenchFlipOrigin } from './use-workbench-flip'
import { useWorkbenchLayout } from './use-workbench-layout'
import { WidgetErrorBoundary } from './WidgetErrorBoundary'
import { WorkbenchWidget } from './WorkbenchWidget'
import {
  groupedWidgetDefinitions,
  type WorkbenchWidgetDefinition,
  widgetDefinitionByKey,
  widgetLayoutMetas,
} from './widget-defs'
import './workbench.css'
import './widget-shell.css'
import './cards.css'
import './library.css'

export interface WorkbenchViewProps {
  readonly recent: readonly RecentTool[]
  readonly onOpenTool: (id: ToolId) => void
  readonly onOpenLibrary: () => void
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

const SLOTS = Array.from({ length: 9 }, (_, index) => ({
  x: index % 3,
  y: Math.floor(index / 3),
}))

const WIDGET_GROUPS = groupedWidgetDefinitions()

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** 工作台页头的本机时钟：秒级走时，切走页面后自动清理。 */
function useClock(): { time: string; date: string; iso: string } {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const weekday = WEEKDAYS[now.getDay()] ?? ''
  return {
    time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`,
    date: `${now.getMonth() + 1} 月 ${now.getDate()} 日 ${weekday}`,
    iso: now.toISOString(),
  }
}

/** 卡片懒加载骨架：按尺寸保持占位，避免拖动时布局跳动。 */
function WidgetSkeleton({ size }: { readonly size: WidgetSize }) {
  return (
    <section className="wb-card wb-widget-skeleton" data-size={size}>
      <span className="wb-skeleton-line wb-skeleton-short" />
      <span className="wb-skeleton-block" />
      <span className="wb-skeleton-line" />
    </section>
  )
}

/** 工作台：日常态只读，编辑态整卡拖动、挤位与垃圾箱移除。 */
export function WorkbenchView({ recent, onOpenTool, onOpenLibrary }: WorkbenchViewProps) {
  const availableTools = tools.filter((tool) => tool.available)
  const clock = useClock()
  const [editing, setEditing] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const gridRef = useRef<HTMLDivElement>(null)
  const trashRef = useRef<HTMLDivElement>(null)
  const pendingFlipRef = useRef<WorkbenchFlipOrigin | null>(null)
  const { items, place, placeFirstFree, move, resize, remove } =
    useWorkbenchLayout(widgetLayoutMetas)

  useWorkbenchFlip(gridRef, items, pendingFlipRef)

  const nameOf = useCallback((key: string) => widgetDefinitionByKey.get(key)?.name ?? '卡片', [])

  const handlePlace = useCallback(
    (key: string, size: WidgetSize, x: number, y: number) => {
      if (place(key, size, x, y)) setAnnouncement(`已放置${nameOf(key)}`)
    },
    [nameOf, place],
  )

  const handleMove = useCallback(
    (key: string, x: number, y: number) => {
      const element = gridRef.current?.querySelector<HTMLElement>(`[data-widget="${key}"]`)
      pendingFlipRef.current =
        element === null || element === undefined
          ? null
          : { key, rect: element.getBoundingClientRect() }
      if (move(key, x, y)) {
        setAnnouncement(`已移动${nameOf(key)}`)
      } else {
        pendingFlipRef.current = null
        setAnnouncement('这里放不下这张卡片')
      }
    },
    [move, nameOf],
  )

  const handleResize = useCallback(
    (key: string, size: WidgetSize) => {
      setAnnouncement(
        resize(key, size)
          ? `已调整${nameOf(key)}为 ${size.replace('x', '×')}`
          : '当前空间放不下更大尺寸',
      )
    },
    [nameOf, resize],
  )

  const handleRemove = useCallback(
    (key: string) => {
      if (remove(key)) setAnnouncement(`已移除${nameOf(key)}`)
    },
    [nameOf, remove],
  )

  const handlePlaceCard = useCallback(
    (key: string, size: WidgetSize) => {
      const definition = widgetDefinitionByKey.get(key)
      if (definition === undefined) return
      const placed = items.some((item) => item.key === key)
      if (placed) {
        setAnnouncement(
          resize(key, size)
            ? `已调整${definition.name}为 ${size.replace('x', '×')}`
            : '当前空间放不下这个尺寸',
        )
        return
      }
      if (placeFirstFree(key, size)) {
        setAnnouncement(`已放置${definition.name}`)
      } else {
        setAnnouncement('工作台已满，先移除或缩小一张卡片')
      }
    },
    [items, placeFirstFree, resize],
  )

  const drag = useWidgetDrag({
    items,
    definitions: widgetDefinitionByKey,
    gridRef,
    trashRef,
    onPlace: handlePlace,
    onMove: handleMove,
    onRemove: handleRemove,
  })

  const enterEdit = useCallback(() => {
    setEditing(true)
    if (items.length === 0) setLibraryOpen(true)
    setAnnouncement('已进入编辑状态')
  }, [items.length])

  const exitEdit = useCallback(() => {
    drag.cancel()
    setLibraryOpen(false)
    setEditing(false)
    setAnnouncement('已退出编辑状态')
  }, [drag.cancel])

  useEffect(() => {
    if (!editing) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (drag.preview !== null) return
      exitEdit()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drag.preview, editing, exitEdit])

  const quickActions: WorkbenchAction[] = [
    { id: 'library', label: '全部工具', icon: 'star', run: onOpenLibrary },
    ...availableTools.map((tool) => ({
      id: `open-${tool.id}`,
      label: `打开${tool.name}`,
      icon: tool.icon,
      run: () => onOpenTool(tool.id),
    })),
  ]

  const recentItems: RecentItem[] = []
  for (const entry of recent) {
    const tool = toolById(entry.id)
    if (tool !== undefined) recentItems.push({ ...entry, tool })
    if (recentItems.length >= 6) break
  }

  const placedSizes = new Map(items.map((item) => [item.key, item.size]))
  const preview = drag.preview

  const renderWidget = (definition: WorkbenchWidgetDefinition, size: WidgetSize) => {
    if (definition.kind === 'feature') {
      const Component = definition.component
      return (
        <Suspense fallback={<WidgetSkeleton size={size} />}>
          <WidgetErrorBoundary name={definition.name}>
            <Component
              tool={definition.tool}
              size={size}
              openTool={() => onOpenTool(definition.tool.id)}
            />
          </WidgetErrorBoundary>
        </Suspense>
      )
    }
    if (definition.kind === 'quick-actions') {
      return <QuickActions size={size} actions={quickActions} />
    }
    return <RecentPanel size={size} items={recentItems} onOpen={onOpenTool} />
  }

  return (
    <div
      className="wb-page"
      data-editing={editing ? 'true' : 'false'}
      data-library={libraryOpen ? 'open' : undefined}
    >
      <header className="wb-head">
        <div>
          <h1>工作台</h1>
          <p className="wb-summary">
            <span className={editing ? 'wb-edit-dot' : 'wb-live-dot'} />
            {editing
              ? '编辑布局：拖动卡片调整位置，拖到其他卡片上会挤开它们，拖到顶部垃圾箱移除。'
              : `已启用 ${availableTools.length} 个功能，卡片由你自己搭配。`}
          </p>
        </div>
        <div className="wb-head-actions">
          {availableTools.length === 0 ? null : editing ? (
            <>
              <Button
                variant={libraryOpen ? 'primary' : 'secondary'}
                size="sm"
                className="wb-library-toggle"
                aria-expanded={libraryOpen}
                onClick={() => setLibraryOpen((open) => !open)}
              >
                <Icon name="grid" />
                卡片库
              </Button>
              <Button variant="primary" size="sm" onClick={exitEdit}>
                完成
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" className="wb-library-toggle" onClick={enterEdit}>
              <Icon name="grid" />
              编辑
            </Button>
          )}
          <div className="wb-clock">
            <time dateTime={clock.iso}>{clock.time}</time>
            <span>{clock.date}</span>
          </div>
        </div>
      </header>

      {availableTools.length === 0 ? (
        <section className="wb-empty-state">
          <span className="tool-icon">
            <Icon name="plus" />
          </span>
          <h2>还没有启用功能</h2>
          <p>在 features.config.json 里选择功能后重新构建，已安装的功能包会自动出现在这里。</p>
        </section>
      ) : (
        <div className="wb-grid" ref={gridRef} data-empty={items.length === 0 ? 'true' : undefined}>
          {SLOTS.map((slot) => (
            <div
              key={`${slot.x}-${slot.y}`}
              className="wb-slot"
              style={{ gridColumn: slot.x + 1, gridRow: slot.y + 1 }}
            />
          ))}

          {items.map((item) => {
            const definition = widgetDefinitionByKey.get(item.key)
            if (definition === undefined) return null
            const dragOffset =
              preview !== null && preview.mode === 'move' && preview.key === item.key
                ? { dx: preview.dx, dy: preview.dy }
                : null
            return (
              <WorkbenchWidget
                key={item.key}
                definition={definition}
                item={item}
                size={item.size}
                dragging={dragOffset !== null}
                editing={editing}
                dragOffset={dragOffset}
                onBeginMove={(start) => drag.beginMove(item.key, start)}
                onMoveTo={(x, y) => handleMove(item.key, x, y)}
                onResize={(next) => handleResize(item.key, next)}
                onRemove={() => handleRemove(item.key)}
              >
                {renderWidget(definition, item.size)}
              </WorkbenchWidget>
            )
          })}

          {preview !== null && !preview.overTrash ? (
            <div
              className="wb-drop-preview"
              data-state={preview.valid ? 'valid' : 'invalid'}
              style={{
                gridColumn: `${preview.x + 1} / span ${widgetSizeDims[preview.size].w}`,
                gridRow: `${preview.y + 1} / span ${widgetSizeDims[preview.size].h}`,
              }}
            >
              {preview.valid
                ? preview.pushed > 0
                  ? `挤开 ${preview.pushed} 张`
                  : '放到这里'
                : '不可放置'}
            </div>
          ) : null}

          {items.length === 0 ? (
            <div className="wb-empty-overlay">
              <div className="wb-empty-panel">
                <span className="wb-empty-icon">
                  <Icon name="grid" />
                </span>
                <h2>{editing ? '工作台还是空的' : '还没有卡片'}</h2>
                <p>
                  {editing
                    ? '从卡片库拖入卡片，自己搭配九宫格。'
                    : '进入编辑状态，从卡片库挑选要展示的卡片。'}
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={editing ? () => setLibraryOpen(true) : enterEdit}
                >
                  {editing ? '打开卡片库' : '开始编辑'}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <CardLibrary
        open={libraryOpen && editing && availableTools.length > 0}
        dragging={preview !== null}
        groups={WIDGET_GROUPS}
        placedSizes={placedSizes}
        onClose={() => setLibraryOpen(false)}
        onPlace={handlePlaceCard}
        onBeginDrag={drag.beginPlace}
      />

      {preview !== null ? (
        <div
          ref={trashRef}
          className={`wb-trash${preview.overTrash ? ' is-over' : ''}`}
          aria-hidden="true"
        >
          <Icon name="trash" />
          <span>{preview.mode === 'move' ? '拖到这里移除' : '拖到这里取消'}</span>
        </div>
      ) : null}

      {preview !== null ? (
        <div
          className="wb-drag-ghost"
          data-state={preview.overTrash ? 'trash' : preview.valid ? 'valid' : 'invalid'}
          style={{ left: preview.pointer.x, top: preview.pointer.y }}
        >
          {preview.overTrash ? (
            <span>{preview.mode === 'move' ? '松手移除' : '松手取消'}</span>
          ) : (
            <>
              <span>{nameOf(preview.key)}</span>
              <span>{preview.size.replace('x', '×')}</span>
            </>
          )}
        </div>
      ) : null}

      <p className="wb-sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  )
}
