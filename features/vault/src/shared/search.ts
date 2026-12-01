/** 密码箱搜索与类型筛选：纯函数，列表与页面共用。 */

import type { VaultItemKind, VaultItemSummary } from '@fangcun/contracts'
import { protocolLabel } from './model'

export type VaultFilter = 'all' | 'favorite' | VaultItemKind
/** 大小写不敏感；匹配标题、账号、网址、主机、端口、协议、标签与备注。 */
export function matchesQuery(item: VaultItemSummary, query: string): boolean {
  const keyword = query.trim().toLowerCase()
  if (keyword === '') return true
  const haystack = [
    item.title,
    item.username,
    item.url,
    item.host,
    item.port === null ? '' : String(item.port),
    protocolLabel(item.protocol),
    item.tags.join(' '),
    item.notes,
  ]
    .join('\n')
    .toLowerCase()
  return haystack.includes(keyword)
}

/** 搜索与筛选叠加；返回新数组，不修改入参。 */
export function filterItems(
  items: readonly VaultItemSummary[],
  query: string,
  filter: VaultFilter,
): VaultItemSummary[] {
  return items.filter((item) => {
    if (filter === 'favorite' && !item.favorite) return false
    if (filter !== 'all' && filter !== 'favorite' && item.kind !== filter) return false
    return matchesQuery(item, query)
  })
}

export interface VaultServerGroup {
  readonly host: string
  readonly items: readonly VaultItemSummary[]
  readonly favorite: boolean
  readonly updatedAt: string
}

export type VaultListEntry =
  | { readonly type: 'group'; readonly group: VaultServerGroup }
  | { readonly type: 'item'; readonly item: VaultItemSummary }

function sortEntries(entries: VaultListEntry[]): VaultListEntry[] {
  return entries.sort((a, b) => {
    const favoriteA = a.type === 'group' ? a.group.favorite : a.item.favorite
    const favoriteB = b.type === 'group' ? b.group.favorite : b.item.favorite
    if (favoriteA !== favoriteB) return favoriteA ? -1 : 1
    const updatedA = a.type === 'group' ? a.group.updatedAt : a.item.updatedAt
    const updatedB = b.type === 'group' ? b.group.updatedAt : b.item.updatedAt
    return updatedB.localeCompare(updatedA)
  })
}

function latestUpdatedAt(items: readonly VaultItemSummary[]): string {
  let latest = ''
  for (const item of items) {
    if (item.updatedAt > latest) latest = item.updatedAt
  }
  return latest
}

/** 服务器按主机归组，网站 / 安全笔记保持顶层；组内收藏优先、更新时间倒序。 */
export function groupVaultItems(items: readonly VaultItemSummary[]): VaultListEntry[] {
  const groups = new Map<string, { host: string; items: VaultItemSummary[] }>()
  const entries: VaultListEntry[] = []

  for (const item of items) {
    if (item.kind !== 'server' || item.host.trim() === '') {
      entries.push({ type: 'item', item })
      continue
    }
    const host = item.host.trim()
    const key = host.toLowerCase()
    const existing = groups.get(key)
    if (existing === undefined) groups.set(key, { host, items: [item] })
    else existing.items.push(item)
  }

  for (const { host, items: children } of groups.values()) {
    const sorted = [...children].sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1
      return b.updatedAt.localeCompare(a.updatedAt)
    })
    entries.push({
      type: 'group',
      group: {
        host,
        items: sorted,
        favorite: sorted.some((item) => item.favorite),
        updatedAt: latestUpdatedAt(sorted),
      },
    })
  }

  return sortEntries(entries)
}
