/** 密码箱纯逻辑：摘要投影、排序、端口默认值、连接串与输入归一。 */

import {
  type VaultItem,
  type VaultItemDraft,
  type VaultItemKind,
  type VaultItemSummary,
  type VaultProtocol,
  vaultKindLabels,
  vaultProtocolDefaultPort,
  vaultProtocolLabels,
} from '@fangcun/contracts'

/** 列表只拿摘要；备注保留用于搜索，密码始终不出现在摘要里。 */
export function toSummary(item: VaultItem): VaultItemSummary {
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    username: item.username,
    url: item.url,
    host: item.host,
    port: item.port,
    protocol: item.protocol,
    tags: item.tags,
    notes: item.notes,
    favorite: item.favorite,
    updatedAt: item.updatedAt,
  }
}

/** 收藏优先，其余按更新时间倒序。 */
export function sortItems(items: readonly VaultItemSummary[]): VaultItemSummary[] {
  return [...items].sort((a, b) => {
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

export function kindLabel(kind: VaultItemKind): string {
  return vaultKindLabels[kind]
}

export function protocolLabel(protocol: VaultProtocol | null): string {
  return protocol === null ? '' : vaultProtocolLabels[protocol]
}

export function defaultPort(protocol: VaultProtocol | null): number | null {
  return protocol === null ? null : vaultProtocolDefaultPort[protocol]
}

/** 解析 `host` 或 `host:port`；IPv6 支持 `[addr]:port`。 */
export function parseHostPort(input: string): { host: string; port: number | null } {
  const value = input.trim()
  if (value === '') return { host: '', port: null }

  if (value.startsWith('[')) {
    const end = value.indexOf(']')
    if (end > 1) {
      const host = value.slice(1, end)
      const rest = value.slice(end + 1)
      const port =
        rest.startsWith(':') && /^\d+$/.test(rest.slice(1)) ? Number(rest.slice(1)) : null
      return { host, port }
    }
  }

  const lastColon = value.lastIndexOf(':')
  if (lastColon > 0 && value.indexOf(':') === lastColon) {
    const maybePort = value.slice(lastColon + 1)
    if (/^\d+$/.test(maybePort)) {
      return { host: value.slice(0, lastColon), port: Number(maybePort) }
    }
  }

  return { host: value, port: null }
}

export function isValidPort(port: number | null): boolean {
  return port === null || (Number.isInteger(port) && port >= 1 && port <= 65_535)
}

/** 网址只接受 http / https；没写协议时补 https。非法协议返回 null。 */
export function normalizeUrl(input: string): string | null {
  const value = input.trim()
  if (value === '') return ''
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`
  try {
    const url = new URL(withScheme)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/** 标签输入：支持中文逗号，去空、去重，最多 20 个。 */
export function tagsFromInput(input: string): string[] {
  const tags = input
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter((tag) => tag !== '')
  return [...new Set(tags)].slice(0, 20)
}

/** 服务器连接串；只返回可复制的文本，不执行任何连接。 */
export function commandFor(
  item: Pick<VaultItem, 'kind' | 'username' | 'host' | 'port' | 'protocol'>,
): string {
  if (item.kind !== 'server' || item.host === '') return ''
  const protocol = item.protocol ?? 'other'
  const port = item.port === null ? '' : `:${item.port}`
  const user = item.username === '' ? '' : `${item.username}@`
  switch (protocol) {
    case 'ssh':
      return `ssh ${user}${item.host}${item.port === null ? '' : ` -p ${item.port}`}`
    case 'rdp':
      return `mstsc /v:${item.host}${port}`
    case 'smb':
      return `smb://${user}${item.host}`
    case 'ftp':
      return `ftp://${user}${item.host}${port}`
    case 'mysql':
      return `mysql -h ${item.host}${item.port === null ? '' : ` -P ${item.port}`}${
        item.username === '' ? '' : ` -u ${item.username}`
      } -p`
    case 'other':
      return `${item.host}${port}`
  }
}

/** 重复判定：类型 + 名称 + 账号 + 主机 + 密码。 */
export function duplicateKey(
  item: Pick<VaultItemDraft, 'kind' | 'title' | 'username' | 'host' | 'password'>,
): string {
  return [item.kind, item.title, item.username, item.host, item.password].join('\u0000')
}

/** 新建条目的空草稿，页面切类型时复用。 */
export function emptyDraft(kind: VaultItemKind): VaultItemDraft {
  return {
    kind,
    title: '',
    username: '',
    password: '',
    url: '',
    host: '',
    port: defaultPort(kind === 'server' ? 'ssh' : null),
    protocol: kind === 'server' ? 'ssh' : null,
    notes: '',
    tags: [],
    favorite: false,
  }
}
