/** 工作台布局状态：读取、归一化、修改并写回本机。 */

import type { WidgetSize } from '@fangcun/contracts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { readJson, writeJson } from '../storage'
import {
  findFreeSpot,
  moveItem,
  normalizeLayout,
  placeItem,
  removeItem,
  resizeItem,
  WORKBENCH_LAYOUT_KEY,
  type WorkbenchLayoutItem,
  type WorkbenchLayoutMeta,
} from './layout'

export interface WorkbenchLayoutController {
  readonly items: readonly WorkbenchLayoutItem[]
  readonly place: (key: string, size: WidgetSize, x: number, y: number) => boolean
  readonly placeFirstFree: (key: string, size: WidgetSize) => boolean
  readonly move: (key: string, x: number, y: number) => boolean
  readonly resize: (key: string, size: WidgetSize) => boolean
  readonly remove: (key: string) => boolean
}

/** 读本机布局并归一化；每次修改立即写回，空布局也合法。 */
export function useWorkbenchLayout(
  metas: readonly WorkbenchLayoutMeta[],
): WorkbenchLayoutController {
  const [items, setItems] = useState<readonly WorkbenchLayoutItem[]>(() =>
    normalizeLayout(readJson<unknown>(WORKBENCH_LAYOUT_KEY, null), metas),
  )
  const itemsRef = useRef(items)

  useEffect(() => {
    itemsRef.current = items
    writeJson(WORKBENCH_LAYOUT_KEY, { version: 2, items })
  }, [items])

  const commit = useCallback((next: readonly WorkbenchLayoutItem[]) => {
    if (next === itemsRef.current) return false
    itemsRef.current = next
    setItems(next)
    return true
  }, [])

  const place = useCallback(
    (key: string, size: WidgetSize, x: number, y: number) =>
      commit(placeItem(itemsRef.current, key, size, x, y)),
    [commit],
  )

  const placeFirstFree = useCallback(
    (key: string, size: WidgetSize) => {
      if (itemsRef.current.some((item) => item.key === key)) return false
      const spot = findFreeSpot(itemsRef.current, size)
      if (spot === null) return false
      return commit(placeItem(itemsRef.current, key, size, spot.x, spot.y))
    },
    [commit],
  )

  const move = useCallback(
    (key: string, x: number, y: number) => commit(moveItem(itemsRef.current, key, x, y)),
    [commit],
  )

  const resize = useCallback(
    (key: string, size: WidgetSize) => commit(resizeItem(itemsRef.current, key, size)),
    [commit],
  )

  const remove = useCallback((key: string) => commit(removeItem(itemsRef.current, key)), [commit])

  return { items, place, placeFirstFree, move, resize, remove }
}
