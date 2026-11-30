/** 工作台 FLIP 动画：布局变化后让卡片从旧位置滑到新位置。 */

import { type RefObject, useLayoutEffect, useRef } from 'react'
import type { WorkbenchLayoutItem } from './layout'

const MOVE_DURATION = 300
const ENTER_DURATION = 240
const EASING = 'cubic-bezier(.2,.8,.2,1)'

/** 拖拽松手时卡片跟手所在的视觉位置，优先作为 FLIP 起点。 */
export interface WorkbenchFlipOrigin {
  readonly key: string
  readonly rect: DOMRect
}

/** 记录上一次卡片位置，并在 items 变化后播放位移 / 新卡淡入动画。 */
export function useWorkbenchFlip(
  gridRef: RefObject<HTMLDivElement | null>,
  items: readonly WorkbenchLayoutItem[],
  pendingRef?: RefObject<WorkbenchFlipOrigin | null>,
): void {
  const previousRef = useRef<Map<string, DOMRect>>(new Map())

  useLayoutEffect(() => {
    const grid = gridRef.current
    if (grid === null) {
      previousRef.current = new Map()
      return
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const pending = pendingRef?.current ?? null
    const next = new Map<string, DOMRect>()

    for (const element of grid.querySelectorAll<HTMLElement>('.wb-widget')) {
      const key = element.dataset.widget
      if (key === undefined) continue
      const rect = element.getBoundingClientRect()
      next.set(key, rect)
      if (reduceMotion) continue

      const previous = pending?.key === key ? pending.rect : previousRef.current.get(key)
      if (previous === undefined) {
        element.animate(
          [
            { opacity: 0, transform: 'scale(.96)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          { duration: ENTER_DURATION, easing: EASING },
        )
        continue
      }

      const dx = previous.left - rect.left
      const dy = previous.top - rect.top
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
      element.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration: MOVE_DURATION, easing: EASING },
      )
    }

    previousRef.current = next
    if (pendingRef !== undefined) pendingRef.current = null
  }, [gridRef, items, pendingRef])
}
