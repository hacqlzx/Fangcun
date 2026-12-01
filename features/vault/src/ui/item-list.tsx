/** 密码箱列表：搜索、类型筛选、收藏与条目摘要。 */

import type { VaultItemSummary, VaultProtocol } from '@fangcun/contracts'
import { Button, Input } from '@fangcun/ui'
import { useMemo, useState } from 'react'
import { protocolLabel } from '../shared/model'
import { groupVaultItems, type VaultFilter } from '../shared/search'
import { Favicon } from './favicon'
import { VaultIcon } from './icons'

const FILTERS: readonly { value: VaultFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'favorite', label: '收藏' },
  { value: 'login', label: '网站' },
  { value: 'server', label: '服务器' },
  { value: 'note', label: '安全笔记' },
]

function updatedLabel(iso: string): string {
  if (iso === '') return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const now = new Date()
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
}

function hostOf(url: string): string {
  if (url === '') return ''
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function subtitleOf(item: VaultItemSummary): string {
  if (item.kind === 'server') {
    const port = item.port === null ? '' : `:${item.port}`
    const user = item.username === '' ? '' : `${item.username} · `
    return `${user}${item.host}${port}${item.protocol === null ? '' : ` · ${protocolLabel(item.protocol)}`}`
  }
  if (item.kind === 'note') {
    return item.notes === '' ? '安全笔记' : item.notes.slice(0, 42)
  }
  const host = hostOf(item.url)
  return [item.username, host].filter((value) => value !== '').join(' · ') || '未填写账号'
}

function accountSubtitle(item: VaultItemSummary): string {
  const protocol = item.protocol === null ? '其他' : protocolLabel(item.protocol)
  const port = item.port === null ? '' : `:${item.port}`
  const user = item.username === '' ? '未填写账号' : item.username
  return `${protocol}${port} · ${user}`
}

function accountBadge(protocol: VaultProtocol | null): string {
  if (protocol === 'mysql') return 'SQL'
  if (protocol === null) return '···'
  return protocolLabel(protocol).toUpperCase()
}

function groupSubtitle(group: { items: readonly VaultItemSummary[] }): string {
  const protocols = [
    ...new Set(
      group.items.map((item) => (item.protocol === null ? '其他' : protocolLabel(item.protocol))),
    ),
  ]
  return `${group.items.length} 个账号${protocols.length > 0 ? ` · ${protocols.join(' / ')}` : ''}`
}

export interface ItemListProps {
  readonly items: readonly VaultItemSummary[]
  readonly allItems: readonly VaultItemSummary[]
  readonly selectedId: string | null
  readonly query: string
  readonly filter: VaultFilter
  readonly loading: boolean
  readonly selecting: boolean
  readonly selectedIds: ReadonlySet<string>
  readonly onQueryChange: (value: string) => void
  readonly onFilterChange: (value: VaultFilter) => void
  readonly onSelect: (id: string) => void
  readonly onNew: () => void
  readonly onToggleSelecting: () => void
  readonly onToggleSelect: (id: string) => void
  readonly onSelectAllVisible: () => void
  readonly onClearSelection: () => void
  readonly onDeleteSelected: () => void
  readonly onToggleSelectGroup: (ids: readonly string[]) => void
  readonly onAddAccount: (host: string) => void
}

/** 左栏：搜索 + 筛选 + 条目列表。 */
export function ItemList({
  items,
  allItems,
  selectedId,
  query,
  filter,
  loading,
  selecting,
  selectedIds,
  onQueryChange,
  onFilterChange,
  onSelect,
  onNew,
  onToggleSelecting,
  onToggleSelect,
  onSelectAllVisible,
  onClearSelection,
  onDeleteSelected,
  onToggleSelectGroup,
  onAddAccount,
}: ItemListProps) {
  const entries = useMemo(() => groupVaultItems(items), [items])
  const [collapsedHosts, setCollapsedHosts] = useState<ReadonlySet<string>>(new Set())
  const forceExpanded = query.trim() !== ''
  const toggleHost = (host: string) => {
    setCollapsedHosts((current) => {
      const next = new Set(current)
      if (next.has(host)) next.delete(host)
      else next.add(host)
      return next
    })
  }
  const counts: Record<VaultFilter, number> = {
    all: allItems.length,
    favorite: allItems.filter((item) => item.favorite).length,
    login: allItems.filter((item) => item.kind === 'login').length,
    server: allItems.filter((item) => item.kind === 'server').length,
    note: allItems.filter((item) => item.kind === 'note').length,
  }

  return (
    <section className="vault-list-panel" aria-label="密码条目">
      <div className="vault-search">
        <VaultIcon name="search" size={15} />
        <Input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索名称、账号、主机、端口或标签"
          aria-label="搜索密码箱"
        />
        {query === '' ? null : (
          <Button variant="ghost" size="sm" onClick={() => onQueryChange('')}>
            清空
          </Button>
        )}
      </div>

      <div className="vault-filters">
        {FILTERS.map((entry) => (
          <button
            key={entry.value}
            type="button"
            className={`vault-filter${filter === entry.value ? ' active' : ''}`}
            onClick={() => onFilterChange(entry.value)}
          >
            {entry.label}
            <span>{counts[entry.value]}</span>
          </button>
        ))}
      </div>

      <div className="vault-select-bar">
        {selecting ? (
          <>
            <strong>已选 {selectedIds.size} 条</strong>
            <span className="spacer" />
            <Button variant="ghost" size="sm" onClick={onSelectAllVisible}>
              全选可见
            </Button>
            {selectedIds.size > 0 ? (
              <Button variant="ghost" size="sm" onClick={onClearSelection}>
                清空
              </Button>
            ) : null}
            <Button
              variant="danger"
              size="sm"
              onClick={onDeleteSelected}
              disabled={selectedIds.size === 0}
            >
              <VaultIcon name="trash" size={14} />
              删除
            </Button>
            <Button variant="ghost" size="sm" onClick={onToggleSelecting}>
              取消
            </Button>
          </>
        ) : (
          <>
            <span className="vault-select-hint">{items.length} 条</span>
            <span className="spacer" />
            <Button variant="ghost" size="sm" onClick={onToggleSelecting}>
              多选
            </Button>
          </>
        )}
      </div>

      {loading ? <p className="vault-list-empty">正在读取密码箱…</p> : null}
      {!loading && items.length === 0 ? (
        <div className="vault-list-empty">
          <VaultIcon name="search" size={22} />
          <strong>{query === '' ? '还没有条目' : '没有匹配的条目'}</strong>
          <span>{query === '' ? '在顶部快速录入第一条记录。' : '换个关键词或清空筛选。'}</span>
          {query === '' && filter === 'all' ? (
            <Button variant="primary" size="sm" onClick={onNew}>
              <VaultIcon name="plus" size={14} />
              快速录入
            </Button>
          ) : null}
        </div>
      ) : null}

      {!loading && items.length > 0 ? (
        <ul className="vault-list">
          {entries.map((entry) => {
            if (entry.type === 'item') {
              const item = entry.item
              const selected = selectedIds.has(item.id)
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`vault-row${item.id === selectedId && !selecting ? ' active' : ''}${
                      selecting ? ' selecting' : ''
                    }${selected ? ' selected' : ''}`}
                    onClick={() => (selecting ? onToggleSelect(item.id) : onSelect(item.id))}
                  >
                    {selecting ? (
                      <span className={`vault-select-box${selected ? ' on' : ''}`}>
                        {selected ? <VaultIcon name="check" size={11} /> : null}
                      </span>
                    ) : null}
                    <span className={`vault-row-icon kind-${item.kind}`}>
                      <Favicon url={item.url} kind={item.kind} size={16} />
                    </span>
                    <span className="vault-row-copy">
                      <strong>
                        {item.favorite ? (
                          <VaultIcon name="star" size={11} className="vault-row-star" />
                        ) : null}
                        {item.title}
                      </strong>
                      <em>{subtitleOf(item)}</em>
                    </span>
                    <span className="vault-row-side">
                      {item.tags.length > 0 ? <span>{item.tags[0]}</span> : null}
                      <time>{updatedLabel(item.updatedAt)}</time>
                    </span>
                  </button>
                </li>
              )
            }

            const { group } = entry
            const ids = group.items.map((item) => item.id)
            const allSelected = ids.length > 0 && ids.every((id) => selectedIds.has(id))
            const someSelected = !allSelected && ids.some((id) => selectedIds.has(id))
            const expanded = forceExpanded || !collapsedHosts.has(group.host)
            const hasActive = !selecting && group.items.some((item) => item.id === selectedId)

            return (
              <li key={`host:${group.host}`} className="vault-group">
                <div className={`vault-group-row${hasActive ? ' has-active' : ''}`}>
                  {selecting ? (
                    <button
                      type="button"
                      className={`vault-select-box${allSelected ? ' on' : ''}${someSelected ? ' partial' : ''}`}
                      aria-label={`选择 ${group.host} 下全部账号`}
                      onClick={() => onToggleSelectGroup(ids)}
                    >
                      {allSelected ? <VaultIcon name="check" size={11} /> : null}
                      {someSelected ? <span className="vault-select-dash" /> : null}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="vault-group-toggle"
                    aria-expanded={expanded}
                    onClick={() => toggleHost(group.host)}
                  >
                    <VaultIcon name={expanded ? 'chevronDown' : 'chevronRight'} size={13} />
                    <span className="vault-row-icon kind-server">
                      <VaultIcon name="server" size={16} />
                    </span>
                    <span className="vault-row-copy">
                      <strong>
                        {group.favorite ? (
                          <VaultIcon name="star" size={11} className="vault-row-star" />
                        ) : null}
                        {group.host}
                      </strong>
                      <em>{groupSubtitle(group)}</em>
                    </span>
                    <span className="vault-row-side">
                      <time>{updatedLabel(group.updatedAt)}</time>
                    </span>
                  </button>
                  {selecting ? null : (
                    <button
                      type="button"
                      className="vault-group-add"
                      title={`在 ${group.host} 下添加账号`}
                      aria-label={`在 ${group.host} 下添加账号`}
                      onClick={() => onAddAccount(group.host)}
                    >
                      <VaultIcon name="plus" size={14} />
                    </button>
                  )}
                </div>

                {expanded ? (
                  <ul className="vault-group-children">
                    {group.items.map((item) => {
                      const selected = selectedIds.has(item.id)
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            className={`vault-row vault-row-child${
                              item.id === selectedId && !selecting ? ' active' : ''
                            }${selecting ? ' selecting' : ''}${selected ? ' selected' : ''}`}
                            onClick={() =>
                              selecting ? onToggleSelect(item.id) : onSelect(item.id)
                            }
                          >
                            {selecting ? (
                              <span className={`vault-select-box${selected ? ' on' : ''}`}>
                                {selected ? <VaultIcon name="check" size={11} /> : null}
                              </span>
                            ) : null}
                            <span className="vault-account-badge">
                              {accountBadge(item.protocol)}
                            </span>
                            <span className="vault-row-copy">
                              <strong>
                                {item.favorite ? (
                                  <VaultIcon name="star" size={11} className="vault-row-star" />
                                ) : null}
                                {item.title}
                              </strong>
                              <em>{accountSubtitle(item)}</em>
                            </span>
                            <span className="vault-row-side">
                              {item.tags.length > 0 ? <span>{item.tags[0]}</span> : null}
                              <time>{updatedLabel(item.updatedAt)}</time>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </section>
  )
}
