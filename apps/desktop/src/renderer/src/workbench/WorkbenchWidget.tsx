/** 工作台卡片外壳：网格定位、编辑态整卡拖动、键盘操作与拖拽跟随。 */

import { type WidgetSize, widgetSizeDims } from '@fangcun/contracts'
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { useRef } from 'react'
import type { WorkbenchLayoutItem } from './layout'
import type { DragStart } from './use-widget-drag'
import type { WorkbenchWidgetDefinition } from './widget-defs'

interface WorkbenchWidgetProps {
  readonly definition: WorkbenchWidgetDefinition
  readonly item: WorkbenchLayoutItem
  readonly size: WidgetSize
  readonly dragging: boolean
  readonly editing: boolean
  /** 拖动时卡片相对原位的像素偏移，让卡片跟着指针走。 */
  readonly dragOffset: { readonly dx: number; readonly dy: number } | null
  readonly onBeginMove: (start: DragStart) => void
  readonly onMoveTo: (x: number, y: number) => void
  readonly onResize: (size: WidgetSize) => void
  readonly onRemove: () => void
  readonly children: ReactNode
}

const ARROWS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
} as const

/** 按面积排序的尺寸列表，用于键盘缩放时前后切换。 */
function sortedSizes(sizes: readonly WidgetSize[]): WidgetSize[] {
  return [...sizes].sort((left, right) => {
    const leftDims = widgetSizeDims[left]
    const rightDims = widgetSizeDims[right]
    return leftDims.w * leftDims.h - rightDims.w * rightDims.h || leftDims.w - rightDims.w
  })
}

/** 网格里的一张卡：外框由基座提供，内部组件只负责内容。 */
export function WorkbenchWidget({
  definition,
  item,
  size,
  dragging,
  editing,
  dragOffset,
  onBeginMove,
  onMoveTo,
  onResize,
  onRemove,
  children,
}: WorkbenchWidgetProps) {
  const cardRef = useRef<HTMLElement>(null)
  const dims = widgetSizeDims[size]
  const style: CSSProperties = {
    gridColumn: `${item.x + 1} / span ${dims.w}`,
    gridRow: `${item.y + 1} / span ${dims.h}`,
    ...(dragOffset === null
      ? {}
      : { transform: `translate3d(${dragOffset.dx}px, ${dragOffset.dy}px, 0)` }),
  }

  const dragStart = (event: PointerEvent<HTMLElement>): DragStart => ({
    clientX: event.clientX,
    clientY: event.clientY,
    pointerId: event.pointerId,
    ...(cardRef.current === null ? {} : { cardRect: cardRef.current.getBoundingClientRect() }),
  })

  const handleCardPointerDown = (event: PointerEvent<HTMLElement>): void => {
    if (!editing || event.button !== 0) return
    event.preventDefault()
    onBeginMove(dragStart(event))
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      onRemove()
      return
    }

    if (!event.altKey) return
    const arrow = ARROWS[event.key as keyof typeof ARROWS]
    if (arrow === undefined) return
    event.preventDefault()

    if (event.shiftKey) {
      const sizes = sortedSizes(definition.sizes)
      const index = sizes.indexOf(item.size)
      const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
      const next = sizes[index + step]
      if (next !== undefined) onResize(next)
      return
    }

    onMoveTo(item.x + arrow[0], item.y + arrow[1])
  }

  return (
    <article
      ref={cardRef}
      className="wb-widget"
      data-widget={definition.key}
      data-size={size}
      data-frame={definition.frame}
      data-dragging={dragging ? 'true' : undefined}
      data-editing={editing ? 'true' : undefined}
      style={style}
      aria-label={`${definition.name}，${size}，第 ${item.y + 1} 行第 ${item.x + 1} 列`}
      onPointerDown={handleCardPointerDown}
    >
      <div className="wb-widget-content" inert={editing ? true : undefined}>
        {children}
      </div>

      {editing ? (
        <button
          type="button"
          className="wb-widget-keyboard"
          aria-label={`${definition.name}，编辑卡片；Alt+方向键移动，Alt+Shift+方向键缩放，Delete 移除`}
          onKeyDown={handleKeyDown}
        />
      ) : null}
    </article>
  )
}
