import { describe, expect, it } from 'vitest'
import {
  canPlace,
  findBestCell,
  findFreeSpot,
  insertWithPush,
  moveItem,
  normalizeLayout,
  placeItem,
  removeItem,
  resizeItem,
  type WorkbenchLayoutItem,
  type WorkbenchLayoutMeta,
} from '../layout'

const metas: readonly WorkbenchLayoutMeta[] = [
  { key: 'a', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x1' },
  { key: 'b', sizes: ['1x1', '1x2'], defaultSize: '1x1' },
  { key: 'c', sizes: ['1x3'], defaultSize: '1x3' },
]

const item = (
  key: string,
  size: WorkbenchLayoutItem['size'],
  x: number,
  y: number,
): WorkbenchLayoutItem => ({ key, size, x, y })

describe('canPlace', () => {
  it('越界时不允许放置', () => {
    expect(canPlace([], 'a', '2x2', 2, 0)).toBe(false)
    expect(canPlace([], 'a', '3x1', 0, 3)).toBe(false)
  })

  it('与已有卡片重叠时不允许放置', () => {
    const items = [item('a', '2x2', 0, 0)]
    expect(canPlace(items, 'b', '1x1', 1, 1)).toBe(false)
    expect(canPlace(items, 'b', '1x1', 2, 0)).toBe(true)
  })

  it('移动自身时忽略原来的占位', () => {
    const items = [item('a', '1x2', 0, 0), item('b', '1x1', 2, 0)]
    expect(canPlace(items, 'a', '1x2', 1, 0, 'a')).toBe(false)
    expect(canPlace(items, 'a', '1x2', 1, 1, 'a')).toBe(true)
  })
})

describe('findFreeSpot', () => {
  it('按左上到右下返回第一个空位', () => {
    const items = [item('c', '1x3', 0, 0)]
    expect(findFreeSpot(items, '1x1')).toEqual({ x: 0, y: 1 })
  })

  it('没有空位时返回 null', () => {
    const items = [item('c', '1x3', 0, 0), item('c2', '1x3', 0, 1), item('c3', '1x3', 0, 2)]
    expect(findFreeSpot(items, '1x1')).toBeNull()
  })
})

describe('moveItem', () => {
  it('同尺寸卡片交换位置', () => {
    const items = [item('a', '1x1', 0, 0), item('b', '1x1', 1, 0)]
    expect(moveItem(items, 'a', 1, 0)).toEqual([item('b', '1x1', 0, 0), item('a', '1x1', 1, 0)])
  })

  it('不同尺寸占用的目标会把对方挤到空位', () => {
    const items = [item('a', '1x2', 0, 0), item('b', '1x1', 2, 0)]
    expect(moveItem(items, 'b', 0, 0)).toEqual([item('b', '1x1', 0, 0), item('a', '1x2', 1, 0)])
  })

  it('没有空间挤开时保持原布局', () => {
    const items = [
      item('a', '1x3', 0, 0),
      item('b', '1x1', 0, 1),
      item('c', '1x1', 1, 1),
      item('d', '1x1', 2, 1),
      item('e', '1x1', 0, 2),
      item('f', '1x1', 1, 2),
      item('g', '1x1', 2, 2),
    ]
    expect(moveItem(items, 'b', 0, 0)).toBe(items)
  })

  it('移动到空闲位置', () => {
    const items = [item('a', '1x1', 0, 0)]
    expect(moveItem(items, 'a', 2, 2)).toEqual([item('a', '1x1', 2, 2)])
  })
})

describe('resizeItem', () => {
  it('放大后与相邻卡片重叠时把对方挤开', () => {
    const items = [item('a', '1x1', 0, 0), item('b', '1x1', 1, 0)]
    expect(resizeItem(items, 'a', '1x2')).toEqual([item('a', '1x2', 0, 0), item('b', '1x1', 2, 0)])
  })

  it('没有空间挤开时保持原尺寸', () => {
    const items = [
      item('a', '1x1', 0, 0),
      item('b', '1x1', 1, 0),
      item('c', '1x1', 2, 0),
      item('d', '1x1', 0, 1),
      item('e', '1x1', 1, 1),
      item('f', '1x1', 2, 1),
      item('g', '1x1', 0, 2),
      item('h', '1x1', 1, 2),
      item('i', '1x1', 2, 2),
    ]
    expect(resizeItem(items, 'a', '1x2')).toBe(items)
  })

  it('空间足够时按声明尺寸缩放', () => {
    const items = [item('a', '1x1', 0, 0)]
    expect(resizeItem(items, 'a', '1x2')).toEqual([item('a', '1x2', 0, 0)])
  })
})

describe('insertWithPush', () => {
  it('同尺寸移动优先使用原卡片腾出的位置', () => {
    const items = [item('a', '1x1', 0, 0), item('b', '1x1', 1, 0)]
    expect(insertWithPush(items, item('a', '1x1', 1, 0))).toEqual({
      items: [item('b', '1x1', 0, 0), item('a', '1x1', 1, 0)],
      pushedKeys: ['b'],
    })
  })

  it('返回被挤开的卡片 key', () => {
    const items = [item('a', '2x1', 0, 0), item('b', '1x1', 2, 0)]
    const result = insertWithPush(items, item('b', '1x1', 0, 0))
    expect(result?.pushedKeys).toEqual(['a'])
  })

  it('挤不下时返回 null', () => {
    const items = [item('a', '3x3', 0, 0)]
    expect(insertWithPush(items, item('b', '1x1', 0, 0))).toBeNull()
  })
})

describe('findBestCell', () => {
  const grid = { left: 0, top: 0, cellW: 100, cellH: 100, gap: 10 }

  it('卡片完整落在某格时选择该格', () => {
    expect(findBestCell({ left: 220, top: 110, right: 320, bottom: 210 }, '1x1', grid)).toEqual({
      x: 2,
      y: 1,
    })
  })

  it('跨两格时选择重合面积更大的格', () => {
    expect(findBestCell({ left: 160, top: 10, right: 260, bottom: 110 }, '1x1', grid)).toEqual({
      x: 1,
      y: 0,
    })
    expect(findBestCell({ left: 170, top: 10, right: 270, bottom: 110 }, '1x1', grid)).toEqual({
      x: 2,
      y: 0,
    })
  })

  it('宽卡按整块矩形计算重合', () => {
    expect(findBestCell({ left: 150, top: 10, right: 360, bottom: 110 }, '1x2', grid)).toEqual({
      x: 1,
      y: 0,
    })
  })

  it('完全在网格外时回落到最近的格子', () => {
    expect(findBestCell({ left: 500, top: 110, right: 600, bottom: 210 }, '1x1', grid)).toEqual({
      x: 2,
      y: 1,
    })
  })
})

describe('normalizeLayout', () => {
  it('空值与坏版本返回空布局', () => {
    expect(normalizeLayout(null, metas)).toEqual([])
    expect(normalizeLayout({ version: 2, items: [] }, metas)).toEqual([])
  })

  it('丢弃未知 key 与重复 key', () => {
    const value = {
      version: 2,
      items: [item('a', '1x1', 0, 0), item('a', '1x1', 0, 0), item('missing', '1x1', 1, 0)],
    }
    expect(normalizeLayout(value, metas)).toEqual([item('a', '1x1', 0, 0)])
  })

  it('尺寸不合法时回落到默认尺寸', () => {
    const value = { version: 2, items: [{ key: 'a', size: '9x9', x: 0, y: 0 }] }
    expect(normalizeLayout(value, metas)).toEqual([item('a', '2x1', 0, 0)])
  })

  it('越界项找第一个空位', () => {
    const value = { version: 2, items: [{ key: 'a', size: '2x2', x: 2, y: 2 }] }
    expect(normalizeLayout(value, metas)).toEqual([item('a', '2x2', 0, 0)])
  })

  it('重叠项按顺序保留，后来的找空位', () => {
    const value = {
      version: 2,
      items: [item('b', '1x1', 0, 0), item('a', '1x1', 0, 0)],
    }
    expect(normalizeLayout(value, metas)).toEqual([item('a', '1x1', 0, 0), item('b', '1x1', 1, 0)])
  })

  it('空 items 合法', () => {
    expect(normalizeLayout({ version: 2, items: [] }, metas)).toEqual([])
  })
})

describe('placeItem / removeItem', () => {
  it('同 key 不重复放置', () => {
    const items = [item('a', '1x1', 0, 0)]
    expect(placeItem(items, 'a', '1x1', 1, 0)).toBe(items)
  })

  it('挤不下时保持原布局', () => {
    const items = [item('c', '3x3', 0, 0)]
    expect(placeItem(items, 'a', '1x1', 0, 0)).toBe(items)
  })

  it('移除指定卡片', () => {
    const items = [item('a', '1x1', 0, 0), item('b', '1x1', 1, 0)]
    expect(removeItem(items, 'a')).toEqual([item('b', '1x1', 1, 0)])
  })
})
