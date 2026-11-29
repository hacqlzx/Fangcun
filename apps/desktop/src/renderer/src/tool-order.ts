/** 工具组内排序：默认顺序来自目录，用户拖动后的顺序持久化并归一化。 */

import { type GroupId, groups, type ToolEntry, type ToolId, tools } from './catalog'
import { readJson, writeJson } from './storage'

const TOOL_ORDER_KEY = 'fangcun-tool-order-v1'
const MAX_RANK = Number.MAX_SAFE_INTEGER

/** 每个分类内的工具 id 顺序；分组本身仍按目录固定顺序展示。 */
export type ToolOrder = Readonly<Record<GroupId, readonly ToolId[]>>

function defaultIds(entries: readonly ToolEntry[], group: GroupId): ToolId[] {
  return entries
    .filter((entry) => entry.group === group)
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
    .map((entry) => entry.id)
}

/**
 * 归一化已保存的顺序：丢弃未知、重复与其他分组的 id，
 * 新增工具按默认顺序补到末尾。任何异常输入都回落到默认顺序。
 */
export function normalizeToolOrder(
  value: unknown,
  entries: readonly ToolEntry[] = tools,
): ToolOrder {
  const stored =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const order = {} as Record<GroupId, ToolId[]>
  for (const group of groups) {
    const fallback = defaultIds(entries, group.id)
    const available = new Set<string>(fallback)
    const seen = new Set<string>()
    const ids: ToolId[] = []
    const raw = stored[group.id]
    if (Array.isArray(raw)) {
      for (const value of raw) {
        if (typeof value !== 'string' || seen.has(value) || !available.has(value)) continue
        seen.add(value)
        ids.push(value as ToolId)
      }
    }
    for (const id of fallback) {
      if (!seen.has(id)) ids.push(id)
    }
    order[group.id] = ids
  }
  return order
}

/** 按自定义顺序排列目录；目录里缺失的条目保持稳定排在组尾。 */
export function applyToolOrder(entries: readonly ToolEntry[], order: ToolOrder): ToolEntry[] {
  const groupRank = new Map<GroupId, number>(groups.map((group, index) => [group.id, index]))
  const ranks = new Map<string, number>()
  for (const group of groups) {
    for (const [index, id] of order[group.id].entries()) ranks.set(id, index)
  }
  return [...entries].sort((left, right) => {
    const byGroup = (groupRank.get(left.group) ?? 0) - (groupRank.get(right.group) ?? 0)
    if (byGroup !== 0) return byGroup
    const byRank = (ranks.get(left.id) ?? MAX_RANK) - (ranks.get(right.id) ?? MAX_RANK)
    if (byRank !== 0) return byRank
    return left.order - right.order || left.id.localeCompare(right.id)
  })
}

/** 写入一组新顺序；越界、重复与跨组 id 由归一化丢弃。 */
export function reorderGroup(
  order: ToolOrder,
  entries: readonly ToolEntry[],
  group: GroupId,
  ids: readonly string[],
): ToolOrder {
  return normalizeToolOrder({ ...order, [group]: ids }, entries)
}

/** 键盘移动：在组内把工具左移 / 右移一格。 */
export function moveTool(
  order: ToolOrder,
  entries: readonly ToolEntry[],
  group: GroupId,
  id: ToolId,
  delta: number,
): ToolOrder {
  const ids = [...order[group]]
  const index = ids.indexOf(id)
  if (index < 0) return order
  const target = Math.max(0, Math.min(ids.length - 1, index + delta))
  if (target === index) return order
  ids.splice(index, 1)
  ids.splice(target, 0, id)
  return reorderGroup(order, entries, group, ids)
}

/** 从 localStorage 读取顺序；无记录或内容损坏时回落到默认顺序。 */
export function readToolOrder(entries: readonly ToolEntry[] = tools): ToolOrder {
  return normalizeToolOrder(readJson<unknown>(TOOL_ORDER_KEY, null), entries)
}

/** 持久化当前顺序。 */
export function writeToolOrder(order: ToolOrder): void {
  writeJson(TOOL_ORDER_KEY, order)
}
