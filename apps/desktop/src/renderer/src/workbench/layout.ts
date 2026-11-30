/** 工作台布局纯逻辑：坐标、占用、放置、交换、缩放与归一化。 */

import { type WidgetSize, widgetSizeDims } from '@fangcun/contracts'

export const WORKBENCH_LAYOUT_KEY = 'fangcun-workbench-layout'
export const WORKBENCH_COLUMNS = 3
export const WORKBENCH_ROWS = 3

export interface WorkbenchLayoutItem {
  readonly key: string
  readonly size: WidgetSize
  readonly x: number
  readonly y: number
}

export interface WorkbenchLayoutMeta {
  readonly key: string
  readonly sizes: readonly WidgetSize[]
  readonly defaultSize: WidgetSize
}

export interface WorkbenchLayout {
  readonly version: 2
  readonly items: readonly WorkbenchLayoutItem[]
}

export interface WorkbenchSpot {
  readonly x: number
  readonly y: number
}

export interface WorkbenchRect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** 九宫格的屏幕几何：单元格尺寸与间距。 */
export interface WorkbenchGridGeometry {
  readonly left: number
  readonly top: number
  readonly cellW: number
  readonly cellH: number
  readonly gap: number
}

function intersectionArea(left: WorkbenchRect, right: WorkbenchRect): number {
  const width = Math.min(left.right, right.right) - Math.max(left.left, right.left)
  const height = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top)
  return width > 0 && height > 0 ? width * height : 0
}

/**
 * 按拖动卡片的实际矩形与候选格的重合面积选格：重合最大者优先，
 * 重合相同取中心距离更近的；卡片完全在网格外时也回落到最近的格子。
 */
export function findBestCell(
  rect: WorkbenchRect,
  size: WidgetSize,
  grid: WorkbenchGridGeometry,
): WorkbenchSpot {
  const dims = widgetSizeDims[size]
  const stepX = grid.cellW + grid.gap
  const stepY = grid.cellH + grid.gap
  const cardW = dims.w * grid.cellW + (dims.w - 1) * grid.gap
  const cardH = dims.h * grid.cellH + (dims.h - 1) * grid.gap
  const centerX = (rect.left + rect.right) / 2
  const centerY = (rect.top + rect.bottom) / 2

  let bestX = 0
  let bestY = 0
  let bestArea = -1
  let bestDistance = Number.POSITIVE_INFINITY

  for (let y = 0; y <= WORKBENCH_ROWS - dims.h; y += 1) {
    for (let x = 0; x <= WORKBENCH_COLUMNS - dims.w; x += 1) {
      const left = grid.left + x * stepX
      const top = grid.top + y * stepY
      const area = intersectionArea(rect, {
        left,
        top,
        right: left + cardW,
        bottom: top + cardH,
      })
      const dx = left + cardW / 2 - centerX
      const dy = top + cardH / 2 - centerY
      const distance = dx * dx + dy * dy
      if (area > bestArea || (area === bestArea && distance < bestDistance)) {
        bestX = x
        bestY = y
        bestArea = area
        bestDistance = distance
      }
    }
  }

  return { x: bestX, y: bestY }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 两个矩形是否在 3×3 网格内相交。 */
function overlaps(item: WorkbenchLayoutItem, size: WidgetSize, x: number, y: number): boolean {
  const left = widgetSizeDims[item.size]
  const right = widgetSizeDims[size]
  return item.x < x + right.w && x < item.x + left.w && item.y < y + right.h && y < item.y + left.h
}

/** 尺寸是否能完整落在 3×3 内，且不与现有卡片重叠；同 key 卡片默认忽略自身。 */
export function canPlace(
  items: readonly WorkbenchLayoutItem[],
  key: string,
  size: WidgetSize,
  x: number,
  y: number,
  ignoreKey = key,
): boolean {
  const dims = widgetSizeDims[size]
  if (x < 0 || y < 0 || x + dims.w > WORKBENCH_COLUMNS || y + dims.h > WORKBENCH_ROWS) {
    return false
  }
  return items.every((item) => item.key === ignoreKey || !overlaps(item, size, x, y))
}

/** 从左上到右下找第一个能放下该尺寸的空位。 */
export function findFreeSpot(
  items: readonly WorkbenchLayoutItem[],
  size: WidgetSize,
  key = '__free__',
): WorkbenchSpot | null {
  for (let y = 0; y < WORKBENCH_ROWS; y += 1) {
    for (let x = 0; x < WORKBENCH_COLUMNS; x += 1) {
      if (canPlace(items, key, size, x, y)) return { x, y }
    }
  }
  return null
}

export interface WorkbenchInsertResult {
  readonly items: readonly WorkbenchLayoutItem[]
  /** 被挤开的其他卡片 key；用于拖拽预览显示「挤开 N 张」。 */
  readonly pushedKeys: readonly string[]
}

function comparePos(left: WorkbenchLayoutItem, right: WorkbenchLayoutItem): number {
  return left.y - right.y || left.x - right.x || left.key.localeCompare(right.key)
}

/** 两个布局是否在 key、尺寸和坐标上完全一致。 */
function sameLayout(
  left: readonly WorkbenchLayoutItem[],
  right: readonly WorkbenchLayoutItem[],
): boolean {
  if (left.length !== right.length) return false
  const byKey = new Map(right.map((item) => [item.key, item]))
  return left.every((item) => {
    const other = byKey.get(item.key)
    return (
      other !== undefined && other.x === item.x && other.y === item.y && other.size === item.size
    )
  })
}

/**
 * 把一张卡插入目标位置；与它重叠的卡片按顺序挤到空闲位置。
 * 同尺寸移动会优先使用原卡片腾出的位置，表现为交换；挤不下时返回 null。
 */
export function insertWithPush(
  items: readonly WorkbenchLayoutItem[],
  next: WorkbenchLayoutItem,
): WorkbenchInsertResult | null {
  const source = items.find((item) => item.key === next.key) ?? null
  const placed: WorkbenchLayoutItem[] = [next]
  const overlapping: WorkbenchLayoutItem[] = []

  for (const item of items) {
    if (item.key === next.key) continue
    if (overlaps(item, next.size, next.x, next.y)) overlapping.push(item)
    else placed.push(item)
  }

  overlapping.sort(comparePos)
  const pushedKeys: string[] = []

  for (const item of overlapping) {
    let spot: WorkbenchSpot | null = null
    if (source !== null && canPlace(placed, item.key, item.size, source.x, source.y)) {
      spot = { x: source.x, y: source.y }
    }
    if (spot === null) spot = findFreeSpot(placed, item.size)
    if (spot === null) return null

    placed.push({ ...item, x: spot.x, y: spot.y })
    pushedKeys.push(item.key)
  }

  placed.sort(comparePos)
  return { items: placed, pushedKeys }
}

/** 放置一张新卡片；同 key 已存在、挤不下或位置不变时保持原布局。 */
export function placeItem(
  items: readonly WorkbenchLayoutItem[],
  key: string,
  size: WidgetSize,
  x: number,
  y: number,
): readonly WorkbenchLayoutItem[] {
  if (items.some((item) => item.key === key)) return items
  const result = insertWithPush(items, { key, size, x, y })
  if (result === null || sameLayout(items, result.items)) return items
  return result.items
}

/** 移动卡片；目标被占用时按顺序挤开其他卡片。 */
export function moveItem(
  items: readonly WorkbenchLayoutItem[],
  key: string,
  x: number,
  y: number,
): readonly WorkbenchLayoutItem[] {
  const current = items.find((item) => item.key === key)
  if (current === undefined || (current.x === x && current.y === y)) return items
  const result = insertWithPush(items, { ...current, x, y })
  if (result === null || sameLayout(items, result.items)) return items
  return result.items
}

/** 在原位缩放卡片；放不下时保持原尺寸。 */
export function resizeItem(
  items: readonly WorkbenchLayoutItem[],
  key: string,
  size: WidgetSize,
): readonly WorkbenchLayoutItem[] {
  const current = items.find((item) => item.key === key)
  if (current === undefined || current.size === size) return items
  const result = insertWithPush(items, { ...current, size })
  if (result === null || sameLayout(items, result.items)) return items
  return result.items
}

/** 移除一张卡片。 */
export function removeItem(
  items: readonly WorkbenchLayoutItem[],
  key: string,
): readonly WorkbenchLayoutItem[] {
  return items.filter((item) => item.key !== key)
}

/**
 * 归一化本地布局：丢弃未知 / 重复 / 越界 / 重叠项；
 * 尺寸不合法时回落到默认尺寸，原位置放不下再找第一个空位。
 */
export function normalizeLayout(
  value: unknown,
  metas: readonly WorkbenchLayoutMeta[],
): WorkbenchLayoutItem[] {
  if (!isRecord(value) || value.version !== 2 || !Array.isArray(value.items)) return []

  const metaByKey = new Map(metas.map((meta) => [meta.key, meta]))
  const sorted = value.items
    .filter(isRecord)
    .flatMap((item) => {
      const key = typeof item.key === 'string' ? item.key : ''
      if (!metaByKey.has(key)) return []
      const x = typeof item.x === 'number' && Number.isInteger(item.x) ? item.x : -1
      const y = typeof item.y === 'number' && Number.isInteger(item.y) ? item.y : -1
      const size = typeof item.size === 'string' ? item.size : ''
      return [{ key, size, x, y }]
    })
    .sort(
      (left, right) => left.y - right.y || left.x - right.x || left.key.localeCompare(right.key),
    )

  const result: WorkbenchLayoutItem[] = []
  const seen = new Set<string>()

  for (const raw of sorted) {
    if (seen.has(raw.key)) continue
    seen.add(raw.key)
    const meta = metaByKey.get(raw.key)
    if (meta === undefined) continue

    const requested = meta.sizes.includes(raw.size as WidgetSize)
      ? (raw.size as WidgetSize)
      : meta.defaultSize

    if (canPlace(result, raw.key, requested, raw.x, raw.y)) {
      result.push({ key: raw.key, size: requested, x: raw.x, y: raw.y })
      continue
    }

    let size = requested
    let spot = findFreeSpot(result, size)
    if (spot === null && size !== meta.defaultSize) {
      size = meta.defaultSize
      spot = findFreeSpot(result, size)
    }
    if (spot !== null) result.push({ key: raw.key, size, x: spot.x, y: spot.y })
  }

  return result
}
