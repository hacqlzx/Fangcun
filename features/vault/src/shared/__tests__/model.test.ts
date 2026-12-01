import type { VaultItemSummary } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  commandFor,
  duplicateKey,
  normalizeUrl,
  parseHostPort,
  sortItems,
  tagsFromInput,
  toSummary,
} from '../model'
import { filterItems, groupVaultItems, matchesQuery } from '../search'

describe('parseHostPort', () => {
  it('支持裸主机、host:port 与 IPv6 方括号', () => {
    expect(parseHostPort('10.0.0.8')).toEqual({ host: '10.0.0.8', port: null })
    expect(parseHostPort('10.0.0.8:2222')).toEqual({ host: '10.0.0.8', port: 2222 })
    expect(parseHostPort('[::1]:22')).toEqual({ host: '::1', port: 22 })
    expect(parseHostPort('host:99999')).toEqual({ host: 'host', port: 99999 })
  })
})

describe('normalizeUrl', () => {
  it('补 https，拒绝非 http / https 协议', () => {
    expect(normalizeUrl('github.com')).toBe('https://github.com/')
    expect(normalizeUrl('http://example.com/a')).toBe('http://example.com/a')
    expect(normalizeUrl('ftp://example.com')).toBeNull()
    expect(normalizeUrl('')).toBe('')
  })
})

describe('commandFor', () => {
  it('按协议生成可复制的连接串', () => {
    expect(
      commandFor({
        kind: 'server',
        username: 'root',
        host: '10.0.0.8',
        port: 22,
        protocol: 'ssh',
      }),
    ).toBe('ssh root@10.0.0.8 -p 22')
    expect(
      commandFor({
        kind: 'server',
        username: '',
        host: '10.0.0.8',
        port: 3389,
        protocol: 'rdp',
      }),
    ).toBe('mstsc /v:10.0.0.8:3389')
    expect(
      commandFor({
        kind: 'login',
        username: 'octocat',
        host: '',
        port: null,
        protocol: null,
      }),
    ).toBe('')
  })
})

describe('tagsFromInput', () => {
  it('支持中英文逗号、去空与去重', () => {
    expect(tagsFromInput(' 工作，运维, 工作, , ')).toEqual(['工作', '运维'])
  })
})

describe('toSummary', () => {
  it('摘要不含密码，保留备注用于搜索', () => {
    const summary = toSummary({
      id: 'id-1',
      kind: 'login',
      title: 'GitHub',
      username: 'octocat',
      password: 'secret',
      url: 'https://github.com',
      host: '',
      port: null,
      protocol: null,
      notes: '备注',
      tags: ['工作'],
      favorite: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    })
    expect(summary).not.toHaveProperty('password')
    expect(summary.notes).toBe('备注')
  })
})

const summaries: VaultItemSummary[] = [
  {
    id: '1',
    kind: 'login',
    title: 'GitHub',
    username: 'octocat',
    url: 'https://github.com',
    host: '',
    port: null,
    protocol: null,
    tags: ['工作'],
    notes: '',
    favorite: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: '2',
    kind: 'server',
    title: '生产服务器',
    username: 'root',
    url: '',
    host: '10.0.0.8',
    port: 22,
    protocol: 'ssh',
    tags: ['运维'],
    notes: '应急登录',
    favorite: true,
    updatedAt: '2026-11-30T00:00:00.000Z',
  },
]

describe('搜索与排序', () => {
  it('按主机、端口、协议与备注命中', () => {
    expect(matchesQuery(summaries[1]!, '10.0.0')).toBe(true)
    expect(matchesQuery(summaries[1]!, '22')).toBe(true)
    expect(matchesQuery(summaries[1]!, 'ssh')).toBe(true)
    expect(matchesQuery(summaries[1]!, '应急')).toBe(true)
    expect(matchesQuery(summaries[0]!, '10.0.0')).toBe(false)
  })

  it('搜索与类型筛选叠加', () => {
    expect(filterItems(summaries, '', 'server').map((entry) => entry.id)).toEqual(['2'])
    expect(filterItems(summaries, '', 'favorite').map((entry) => entry.id)).toEqual(['2'])
  })

  it('收藏优先，其余按更新时间倒序', () => {
    expect(sortItems(summaries).map((entry) => entry.id)).toEqual(['2', '1'])
  })
})

describe('groupVaultItems', () => {
  const server = (id: string, host: string, protocol: 'ssh' | 'mysql'): VaultItemSummary => ({
    id,
    kind: 'server',
    title: protocol === 'mysql' ? 'MySQL' : 'SSH',
    username: protocol === 'mysql' ? 'db' : 'root',
    url: '',
    host,
    port: protocol === 'mysql' ? 3306 : 22,
    protocol,
    tags: [],
    notes: '',
    favorite: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
  })

  it('同一主机归为一组，主机名大小写不敏感', () => {
    const grouped = groupVaultItems([
      server('a', 'Server.Example', 'ssh'),
      server('b', 'server.example', 'mysql'),
      summaries[0]!,
    ])
    const group = grouped.find((entry) => entry.type === 'group')
    expect(group?.type).toBe('group')
    if (group?.type === 'group') {
      expect(group.group.host).toBe('Server.Example')
      expect(group.group.items.map((item) => item.id)).toEqual(['a', 'b'])
    }
    expect(grouped.some((entry) => entry.type === 'item' && entry.item.id === '1')).toBe(true)
  })

  it('没有主机的服务器不归组，保留为顶层条目', () => {
    const loose = server('c', '', 'ssh')
    const grouped = groupVaultItems([loose])
    expect(grouped).toEqual([{ type: 'item', item: loose }])
  })
})

describe('duplicateKey', () => {
  it('区分类型、名称、账号、主机与密码', () => {
    const base = {
      kind: 'server' as const,
      title: '生产服务器',
      username: 'root',
      password: 'secret',
      host: '10.0.0.8',
    }
    expect(duplicateKey(base)).toBe(duplicateKey({ ...base }))
    expect(duplicateKey(base)).not.toBe(duplicateKey({ ...base, password: 'other' }))
  })
})
