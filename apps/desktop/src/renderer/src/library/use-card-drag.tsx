/** 收藏页卡片拖拽：组内指针拖动、占位槽、FLIP 让位与键盘排序。 */

import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { GroupId, ToolEntry, ToolId } from '../catalog'

const DRAG_THRESHOLD = 6
const FLIP_DURATION = 200
const SETTLE_DURATION = 180

interface PendingDrag {
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  readonly card: HTMLElement
  readonly tool: ToolEntry
}

interface DragSession {
  readonly id: ToolId
  readonly group: GroupId
  readonly startX: number
  readonly startY: number
  readonly originRect: DOMRect
  readonly grid: HTMLElement
  readonly groupItems: readonly ToolEntry[]
  readonly wrap: HTMLDivElement
  readonly clone: HTMLElement
}

export interface CardDragState {
  readonly id: ToolId
  readonly group: GroupId
  readonly height: number
}

/** 在组内网格里根据指针位置算插入槽位；不把占位元素算进去。 */
function insertionIndexAt(grid: HTMLElement, clientX: number, clientY: number): number {
  const cards = Array.from(grid.querySelectorAll<HTMLElement>('[data-tool-card]')).filter(
    (element) => !element.classList.contains('lib-card-placeholder'),
  )
  let index = cards.length
  for (let cursor = 0; cursor < cards.length; cursor += 1) {
    const card = cards[cursor]
    if (card === undefined) continue
    const rect = card.getBoundingClientRect()
    if (clientY < rect.top) {
      index = cursor
      break
    }
    if (clientY <= rect.bottom && clientX < rect.left + rect.width / 2) {
      index = cursor
      break
    }
  }
  return index
}

/** 管理收藏页卡片的拖动会话；顺序变化通过 onReorder 交给上层持久化。 */
export function useCardDrag(
  entries: readonly ToolEntry[],
  onReorder: (group: GroupId, ids: readonly string[]) => void,
) {
  const groupsRef = useRef<HTMLDivElement>(null)
  const positionsRef = useRef(new Map<string, DOMRect>())
  const pendingRef = useRef<PendingDrag | null>(null)
  const sessionRef = useRef<DragSession | null>(null)
  const insertIndexRef = useRef(0)
  const cleanupRef = useRef<(() => void) | null>(null)
  const settleTimerRef = useRef<number | null>(null)
  const floatingWrapRef = useRef<HTMLDivElement | null>(null)
  const [drag, setDrag] = useState<CardDragState | null>(null)
  const [insertIndex, setInsertIndex] = useState(0)

  const capturePositions = useCallback(() => {
    const container = groupsRef.current
    if (container === null) return
    const next = new Map<string, DOMRect>()
    for (const element of container.querySelectorAll<HTMLElement>('[data-tool-card]')) {
      const id = element.dataset.toolCard
      if (id !== undefined) next.set(id, element.getBoundingClientRect())
    }
    positionsRef.current = next
  }, [])

  // FLIP：让位 / 换位时给卡片补上从旧位置滑到新位置的动画。
  useLayoutEffect(() => {
    const container = groupsRef.current
    if (container === null) return
    const previous = positionsRef.current
    const next = new Map<string, DOMRect>()
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const animations: Animation[] = []
    for (const element of container.querySelectorAll<HTMLElement>('[data-tool-card]')) {
      const id = element.dataset.toolCard
      if (id === undefined) continue
      const rect = element.getBoundingClientRect()
      next.set(id, rect)
      if (reduceMotion) continue
      const before = previous.get(id)
      if (before === undefined) continue
      const deltaX = before.left - rect.left
      const deltaY = before.top - rect.top
      if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) continue
      animations.push(
        element.animate(
          [{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: 'translate(0, 0)' }],
          { duration: FLIP_DURATION, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        ),
      )
    }
    positionsRef.current = next
    return () => {
      for (const animation of animations) animation.cancel()
    }
  }, [entries, insertIndex, drag])

  const idsOfGroup = useCallback(
    (group: GroupId) => entries.filter((tool) => tool.group === group).map((tool) => tool.id),
    [entries],
  )

  const nudgeTool = (tool: ToolEntry, delta: number) => {
    if (drag !== null) return
    const ids = idsOfGroup(tool.group)
    const index = ids.indexOf(tool.id)
    if (index < 0) return
    const target = index + delta
    if (target < 0 || target >= ids.length) return
    ids.splice(index, 1)
    ids.splice(target, 0, tool.id)
    capturePositions()
    onReorder(tool.group, ids)
  }

  const applyDropOrder = (session: DragSession) => {
    const ids = session.groupItems.filter((item) => item.id !== session.id).map((item) => item.id)
    const index = Math.min(insertIndexRef.current, ids.length)
    ids.splice(index, 0, session.id)
    onReorder(session.group, ids)
  }

  const clearDragState = () => {
    setDrag(null)
    setInsertIndex(0)
    insertIndexRef.current = 0
  }

  const finishDrag = (commit: boolean) => {
    const session = sessionRef.current
    if (session === null) return
    sessionRef.current = null
    document.body.classList.remove('card-dragging')

    const placeholder = session.grid.querySelector<HTMLElement>('.lib-card-placeholder')
    if (placeholder !== null) {
      for (const animation of placeholder.getAnimations()) animation.finish()
    }
    const target = placeholder?.getBoundingClientRect() ?? session.originRect
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (!commit) {
      capturePositions()
      clearDragState()
      if (reduceMotion) {
        session.wrap.remove()
        if (floatingWrapRef.current === session.wrap) floatingWrapRef.current = null
        return
      }
      session.wrap.style.transition =
        'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 160ms var(--fc-ease)'
      session.wrap.style.transform = 'translate3d(0, 0, 0)'
      session.wrap.style.opacity = '0'
      session.clone.style.animation = 'none'
      session.clone.style.transition = 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)'
      session.clone.style.transform = 'none'
      window.setTimeout(() => {
        session.wrap.remove()
        if (floatingWrapRef.current === session.wrap) floatingWrapRef.current = null
      }, 170)
      return
    }

    // 先写回顺序，再做落位动画：动画期间离开页面也不会丢掉排序。
    applyDropOrder(session)
    if (reduceMotion) {
      session.wrap.remove()
      if (floatingWrapRef.current === session.wrap) floatingWrapRef.current = null
      clearDragState()
      return
    }
    session.wrap.style.transition = 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)'
    session.wrap.style.transform = `translate3d(${target.left - session.originRect.left}px, ${target.top - session.originRect.top}px, 0)`
    session.clone.style.animation = 'none'
    session.clone.style.transition = 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)'
    session.clone.style.transform = 'none'
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null
      session.wrap.remove()
      if (floatingWrapRef.current === session.wrap) floatingWrapRef.current = null
      clearDragState()
    }, SETTLE_DURATION + 10)
  }

  const startDrag = (pending: PendingDrag, event: PointerEvent): boolean => {
    const card = pending.card
    const grid = card.closest<HTMLElement>('.library-grid')
    if (grid === null) return false
    const group = pending.tool.group
    const groupItems = entries.filter((item) => item.group === group)
    const originIndex = groupItems.findIndex((item) => item.id === pending.tool.id)
    if (originIndex < 0) return false
    const rect = card.getBoundingClientRect()
    capturePositions()

    const wrap = document.createElement('div')
    wrap.className = 'lib-card-clone-wrap'
    wrap.style.left = `${rect.left}px`
    wrap.style.top = `${rect.top}px`
    wrap.style.width = `${rect.width}px`
    wrap.style.height = `${rect.height}px`
    wrap.style.transform = `translate3d(${event.clientX - pending.startX}px, ${event.clientY - pending.startY}px, 0)`
    const clone = card.cloneNode(true) as HTMLElement
    clone.classList.add('lib-card-clone')
    clone.removeAttribute('data-tool-card')
    clone.removeAttribute('draggable')
    clone.removeAttribute('title')
    clone.setAttribute('aria-hidden', 'true')
    for (const button of clone.querySelectorAll('button')) button.tabIndex = -1
    wrap.append(clone)
    document.body.append(wrap)
    floatingWrapRef.current = wrap

    sessionRef.current = {
      id: pending.tool.id,
      group,
      startX: pending.startX,
      startY: pending.startY,
      originRect: rect,
      grid,
      groupItems,
      wrap,
      clone,
    }
    insertIndexRef.current = originIndex
    setInsertIndex(originIndex)
    setDrag({ id: pending.tool.id, group, height: rect.height })
    document.body.classList.add('card-dragging')
    return true
  }

  const updateDrag = (event: PointerEvent) => {
    const session = sessionRef.current
    if (session === null) return
    session.wrap.style.transform = `translate3d(${event.clientX - session.startX}px, ${event.clientY - session.startY}px, 0)`
    const rect = session.grid.getBoundingClientRect()
    if (
      event.clientX < rect.left - 32 ||
      event.clientX > rect.right + 32 ||
      event.clientY < rect.top - 32 ||
      event.clientY > rect.bottom + 32
    ) {
      return
    }
    const next = insertionIndexAt(session.grid, event.clientX, event.clientY)
    if (next === insertIndexRef.current) return
    capturePositions()
    insertIndexRef.current = next
    setInsertIndex(next)
  }

  const onCardPointerDown = (event: ReactPointerEvent<HTMLElement>, tool: ToolEntry) => {
    if (event.button !== 0 || drag !== null || pendingRef.current !== null) return
    if (event.target instanceof Element && event.target.closest('.lib-card-star') !== null) return
    const pending: PendingDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      card: event.currentTarget,
      tool,
    }
    pendingRef.current = pending

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('dragstart', preventNativeDrag, true)
      pendingRef.current = null
      cleanupRef.current = null
    }
    const preventNativeDrag = (dragEvent: DragEvent) => dragEvent.preventDefault()
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pending.pointerId) return
      if (sessionRef.current === null) {
        const distance = Math.hypot(
          moveEvent.clientX - pending.startX,
          moveEvent.clientY - pending.startY,
        )
        if (distance < DRAG_THRESHOLD) return
        moveEvent.preventDefault()
        if (!startDrag(pending, moveEvent)) {
          cleanup()
          return
        }
      }
      updateDrag(moveEvent)
    }
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pending.pointerId) return
      if (sessionRef.current !== null) {
        // 拖拽结束后浏览器可能补发 click，吞掉它，避免顺手打开工具。
        const swallowClick = (clickEvent: MouseEvent) => {
          clickEvent.preventDefault()
          clickEvent.stopPropagation()
        }
        window.addEventListener('click', swallowClick, { capture: true, once: true })
        window.setTimeout(
          () => window.removeEventListener('click', swallowClick, { capture: true }),
          160,
        )
        finishDrag(true)
      }
      cleanup()
    }
    const onCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pending.pointerId) return
      if (sessionRef.current !== null) finishDrag(false)
      cleanup()
    }
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape' || sessionRef.current === null) return
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      finishDrag(false)
      cleanup()
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('dragstart', preventNativeDrag, true)
    cleanupRef.current = cleanup
  }

  useEffect(
    () => () => {
      cleanupRef.current?.()
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current)
      floatingWrapRef.current?.remove()
      floatingWrapRef.current = null
      sessionRef.current = null
      document.body.classList.remove('card-dragging')
    },
    [],
  )

  const renderWithPlaceholder = (
    groupId: GroupId,
    items: readonly ToolEntry[],
    renderCard: (tool: ToolEntry) => ReactNode,
  ): ReactNode[] => {
    if (drag === null || drag.group !== groupId) return items.map(renderCard)
    const remaining = items.filter((item) => item.id !== drag.id)
    const nodes: ReactNode[] = remaining.map(renderCard)
    const index = Math.min(insertIndex, nodes.length)
    nodes.splice(
      index,
      0,
      <div
        key={`${drag.id}-placeholder`}
        className="lib-card lib-card-placeholder"
        data-tool-card={drag.id}
        style={{ minHeight: drag.height }}
        aria-hidden="true"
      />,
    )
    return nodes
  }

  return {
    groupsRef,
    drag,
    insertIndex,
    onCardPointerDown,
    nudgeTool,
    renderWithPlaceholder,
  }
}
