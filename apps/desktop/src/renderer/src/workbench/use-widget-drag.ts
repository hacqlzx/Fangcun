/** 工作台拖拽：卡片库拖入、编辑态整卡移动、挤位与垃圾箱移除。 */

import { type WidgetSize, widgetSizeDims } from '@fangcun/contracts'
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { findBestCell, insertWithPush, type WorkbenchLayoutItem } from './layout'
import type { WorkbenchWidgetDefinition } from './widget-defs'

export interface DragStart {
  readonly clientX: number
  readonly clientY: number
  readonly pointerId: number
  /** 网格卡片的矩形；卡片库拖入时不需要。 */
  readonly cardRect?: DOMRect
}

export type DragMode = 'place' | 'move'

export interface WorkbenchDragPreview {
  readonly mode: DragMode
  readonly key: string
  readonly size: WidgetSize
  readonly x: number
  readonly y: number
  /** 当前卡片相对起始指针的像素偏移，用于让卡片跟手。 */
  readonly dx: number
  readonly dy: number
  /** 松手时会被挤开的卡片数量。 */
  readonly pushed: number
  /** 是否悬停在顶部垃圾箱上；移动卡片时松手会移除。 */
  readonly overTrash: boolean
  readonly pointer: { readonly x: number; readonly y: number }
  readonly valid: boolean
}

interface DragRuntime {
  readonly mode: DragMode
  readonly key: string
  readonly size: WidgetSize
  readonly startClientX: number
  readonly startClientY: number
  readonly cardRect: DOMRect | null
}

interface UseWidgetDragOptions {
  readonly items: readonly WorkbenchLayoutItem[]
  readonly definitions: ReadonlyMap<string, WorkbenchWidgetDefinition>
  readonly gridRef: RefObject<HTMLDivElement | null>
  readonly trashRef: RefObject<HTMLDivElement | null>
  readonly onPlace: (key: string, size: WidgetSize, x: number, y: number) => void
  readonly onMove: (key: string, x: number, y: number) => void
  readonly onRemove: (key: string) => void
}

export interface WidgetDragController {
  readonly preview: WorkbenchDragPreview | null
  readonly beginPlace: (key: string, size: WidgetSize, start: DragStart) => void
  readonly beginMove: (key: string, start: DragStart) => void
  readonly cancel: () => void
}

function isInside(
  rect: {
    readonly left: number
    readonly top: number
    readonly right: number
    readonly bottom: number
  },
  x: number,
  y: number,
): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

/** 拖动期间让卡片跟手；松手时才写回布局，取消不产生副作用。 */
export function useWidgetDrag({
  items,
  definitions,
  gridRef,
  trashRef,
  onPlace,
  onMove,
  onRemove,
}: UseWidgetDragOptions): WidgetDragController {
  const [preview, setPreview] = useState<WorkbenchDragPreview | null>(null)
  const previewRef = useRef<WorkbenchDragPreview | null>(null)
  const runtimeRef = useRef<DragRuntime | null>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items
  const cleanupRef = useRef<(() => void) | null>(null)

  const finish = useCallback(
    (commit: boolean) => {
      const runtime = runtimeRef.current
      const current = previewRef.current
      cleanupRef.current?.()
      cleanupRef.current = null
      runtimeRef.current = null
      previewRef.current = null
      setPreview(null)
      document.body.classList.remove('wb-dragging')
      if (!commit || runtime === null || current === null) return

      if (current.overTrash) {
        if (runtime.mode === 'move') onRemove(runtime.key)
        return
      }
      if (!current.valid) return
      if (runtime.mode === 'place') onPlace(runtime.key, current.size, current.x, current.y)
      else onMove(runtime.key, current.x, current.y)
    },
    [onMove, onPlace, onRemove],
  )

  const update = useCallback(
    (clientX: number, clientY: number) => {
      const runtime = runtimeRef.current
      const grid = gridRef.current
      if (runtime === null || grid === null) return
      const rect = grid.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return

      const style = getComputedStyle(grid)
      const gap = Number.parseFloat(style.columnGap) || 14
      const rowGap = Number.parseFloat(style.rowGap) || 14
      const cellW = (rect.width - gap * 2) / 3
      const cellH = (rect.height - rowGap * 2) / 3
      if (cellW <= 0 || cellH <= 0) return

      const pointer = { x: clientX, y: clientY }
      const list = itemsRef.current
      const trash = trashRef.current
      const overTrash =
        trash !== null ? isInside(trash.getBoundingClientRect(), clientX, clientY) : false

      const dims = widgetSizeDims[runtime.size]
      const cardW = dims.w * cellW + (dims.w - 1) * gap
      const cardH = dims.h * cellH + (dims.h - 1) * rowGap
      const dx = runtime.mode === 'move' ? clientX - runtime.startClientX : 0
      const dy = runtime.mode === 'move' ? clientY - runtime.startClientY : 0
      const visual =
        runtime.cardRect === null
          ? {
              left: clientX - cardW / 2,
              top: clientY - cardH / 2,
              right: clientX + cardW / 2,
              bottom: clientY + cardH / 2,
            }
          : {
              left: runtime.cardRect.left + dx,
              top: runtime.cardRect.top + dy,
              right: runtime.cardRect.right + dx,
              bottom: runtime.cardRect.bottom + dy,
            }
      const { x, y } = findBestCell(visual, runtime.size, {
        left: rect.left,
        top: rect.top,
        cellW,
        cellH,
        gap,
      })
      const insideGrid = isInside(
        rect,
        (visual.left + visual.right) / 2,
        (visual.top + visual.bottom) / 2,
      )
      const plan = insertWithPush(list, { key: runtime.key, size: runtime.size, x, y })
      const next: WorkbenchDragPreview = {
        mode: runtime.mode,
        key: runtime.key,
        size: runtime.size,
        x,
        y,
        dx,
        dy,
        pushed: plan?.pushedKeys.length ?? 0,
        overTrash,
        pointer,
        valid: insideGrid && plan !== null,
      }
      previewRef.current = next
      setPreview(next)
    },
    [gridRef, trashRef],
  )

  const begin = useCallback(
    (mode: DragMode, key: string, start: DragStart, sizeOverride?: WidgetSize) => {
      finish(false)
      const definition = definitions.get(key)
      const item = mode === 'place' ? null : itemsRef.current.find((entry) => entry.key === key)
      if (definition === undefined || (mode !== 'place' && item === undefined)) return

      const cardRect = start.cardRect ?? null
      runtimeRef.current = {
        mode,
        key,
        size:
          mode === 'place'
            ? (sizeOverride ?? definition.defaultSize)
            : (item?.size ?? definition.defaultSize),
        startClientX: start.clientX,
        startClientY: start.clientY,
        cardRect,
      }
      document.body.classList.add('wb-dragging')

      let moved = false
      const handleMove = (event: PointerEvent): void => {
        if (event.pointerId !== start.pointerId) return
        if (!moved) {
          if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 3) return
          moved = true
        }
        event.preventDefault()
        update(event.clientX, event.clientY)
      }
      const handleUp = (event: PointerEvent): void => {
        if (event.pointerId !== start.pointerId) return
        finish(true)
      }
      const handleCancel = (event: PointerEvent): void => {
        if (event.pointerId !== start.pointerId) return
        finish(false)
      }
      const handleKey = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        finish(false)
      }

      window.addEventListener('pointermove', handleMove, { passive: false })
      window.addEventListener('pointerup', handleUp)
      window.addEventListener('pointercancel', handleCancel)
      window.addEventListener('keydown', handleKey, true)
      cleanupRef.current = () => {
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', handleUp)
        window.removeEventListener('pointercancel', handleCancel)
        window.removeEventListener('keydown', handleKey, true)
      }
    },
    [definitions, finish, update],
  )

  const beginPlace = useCallback(
    (key: string, size: WidgetSize, start: DragStart) => begin('place', key, start, size),
    [begin],
  )
  const beginMove = useCallback(
    (key: string, start: DragStart) => begin('move', key, start),
    [begin],
  )
  const cancel = useCallback(() => finish(false), [finish])

  useEffect(
    () => () => {
      cleanupRef.current?.()
      document.body.classList.remove('wb-dragging')
    },
    [],
  )

  return { preview, beginPlace, beginMove, cancel }
}
