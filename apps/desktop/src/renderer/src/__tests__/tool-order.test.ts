import { describe, expect, it } from 'vitest'
import { type GroupId, tools } from '../catalog'
import { applyToolOrder, moveTool, normalizeToolOrder, reorderGroup } from '../tool-order'

function idsIn(group: GroupId): string[] {
  return tools.filter((tool) => tool.group === group).map((tool) => tool.id)
}

describe('默认工具顺序', () => {
  it('每组按基座默认顺序排列', () => {
    expect(idsIn('devices')).toEqual(['servers', 'phone', 'transfer'])
    expect(idsIn('desktop')).toEqual(['wallpaper', 'clipboard', 'capture', 'automation'])
    expect(idsIn('system')).toEqual(['monitor', 'network', 'services'])
    expect(idsIn('develop')).toEqual(['notes', 'reader', 'devtools'])
  })

  it('目录里的工具不重复', () => {
    expect(new Set(tools.map((tool) => tool.id)).size).toBe(tools.length)
  })
})

describe('normalizeToolOrder', () => {
  it('空值与异常输入回落到默认顺序', () => {
    expect(normalizeToolOrder(null, tools)).toEqual(normalizeToolOrder(undefined, tools))
    expect(normalizeToolOrder('bad', tools).develop).toEqual(['notes', 'reader', 'devtools'])
  })

  it('丢弃未知、重复与跨组 id，并补齐缺失项', () => {
    const order = normalizeToolOrder(
      { devices: ['phone', 'servers', 'unknown', 'phone', 'wallpaper'] },
      tools,
    )
    expect(order.devices).toEqual(['phone', 'servers', 'transfer'])
    expect(order.desktop).toEqual(idsIn('desktop'))
  })
})

describe('reorderGroup', () => {
  it('只改变目标分组，缺失工具按默认顺序补到末尾', () => {
    const base = normalizeToolOrder(null, tools)
    const next = reorderGroup(base, tools, 'develop', ['devtools', 'notes'])
    expect(next.develop).toEqual(['devtools', 'notes', 'reader'])
    expect(next.devices).toEqual(base.devices)
  })
})

describe('applyToolOrder', () => {
  it('按自定义顺序排列目录且保持分组顺序', () => {
    const order = reorderGroup(normalizeToolOrder(null, tools), tools, 'develop', [
      'devtools',
      'notes',
      'reader',
    ])
    const sorted = applyToolOrder(tools, order)
    expect(sorted.map((tool) => tool.id)).toEqual([
      ...idsIn('devices'),
      ...idsIn('desktop'),
      ...idsIn('system'),
      'devtools',
      'notes',
      'reader',
    ])
  })
})

describe('moveTool', () => {
  it('组内左移或右移一格，越界时保持不变', () => {
    const base = normalizeToolOrder(null, tools)
    expect(moveTool(base, tools, 'devices', 'servers', 1).devices).toEqual([
      'phone',
      'servers',
      'transfer',
    ])
    expect(moveTool(base, tools, 'devices', 'servers', -1).devices).toEqual(base.devices)
    const moved = moveTool(base, tools, 'develop', 'reader', 1)
    expect(moved.develop).toEqual(['notes', 'devtools', 'reader'])
  })
})
