import type { VaultItem } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import { storedDocumentFromItems } from '../store'
import {
  csvEscape,
  duplicateCount,
  mergeImported,
  parseCsv,
  parseGenericCsv,
  parseGoogleCsv,
  parseJsonDocument,
  toCsvExport,
} from '../transfer'

const NOW = '2026-12-01T00:00:00.000Z'

function item(overrides: Partial<VaultItem> = {}): VaultItem {
  return {
    id: 'id-1',
    kind: 'login',
    title: 'GitHub',
    username: 'octocat',
    password: 'p,a"ss',
    url: 'https://github.com',
    host: '',
    port: null,
    protocol: null,
    notes: '第一行\n第二行',
    tags: ['工作'],
    favorite: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

describe('parseCsv', () => {
  it('处理 BOM、引号、引号内逗号与换行', () => {
    const rows = parseCsv('﻿a,"b,c","d""e"\r\nx,"y\nz",w\r\n')
    expect(rows).toEqual([
      ['a', 'b,c', 'd"e'],
      ['x', 'y\nz', 'w'],
    ])
  })
})

describe('parseGoogleCsv', () => {
  it('映射 name / url / username / password / note，空名称计为无效', () => {
    const parsed = parseGoogleCsv(
      '﻿name,url,username,password,note\r\n' +
        'GitHub,https://github.com,octocat,"p,a""ss","第一行\n第二行"\r\n' +
        ',https://empty.example,,,\r\n',
      NOW,
    )
    expect(parsed.total).toBe(2)
    expect(parsed.invalid).toBe(1)
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0]).toMatchObject({
      title: 'GitHub',
      kind: 'login',
      username: 'octocat',
      password: 'p,a"ss',
      notes: '第一行\n第二行',
    })
  })

  it('缺少必要列时识别失败', () => {
    expect(() => parseGoogleCsv('name,note\nA,B', NOW)).toThrow('IMPORT_UNRECOGNIZED')
  })
})

describe('parseGenericCsv', () => {
  it('识别服务器类型、协议默认端口与标签', () => {
    const parsed = parseGenericCsv(
      '名称,类型,账号,密码,网址,主机,端口,协议,标签,备注\r\n' +
        '生产服务器,服务器,root,secret,,10.0.0.8,,SSH,生产/运维,应急\r\n',
      NOW,
    )
    expect(parsed.items[0]).toMatchObject({
      title: '生产服务器',
      kind: 'server',
      host: '10.0.0.8',
      port: 22,
      protocol: 'ssh',
      tags: ['生产', '运维'],
    })
  })

  it('通用 CSV 往返保留密码里的逗号与引号', () => {
    const csv = toCsvExport([item()])
    const parsed = parseGenericCsv(csv, NOW)
    expect(parsed.items[0]).toMatchObject({
      title: 'GitHub',
      username: 'octocat',
      password: 'p,a"ss',
      notes: '第一行\n第二行',
      tags: ['工作'],
    })
  })
})

describe('parseJsonDocument', () => {
  it('读取本工具导出的 JSON 文档', () => {
    const text = JSON.stringify(storedDocumentFromItems([item()], NOW))
    const parsed = parseJsonDocument(text, NOW)
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0]?.password).toBe('p,a"ss')
  })

  it('非法 JSON 返回 IMPORT_INVALID', () => {
    expect(() => parseJsonDocument('{ broken', NOW)).toThrow('IMPORT_INVALID')
  })
})

describe('mergeImported', () => {
  it('默认跳过重复，且导入条目生成新 Id', () => {
    const existing = item()
    const imported = [item({ id: 'incoming' })]
    const skipped = mergeImported([existing], imported, true, NOW)
    expect(skipped.imported).toBe(0)
    expect(skipped.skipped).toBe(1)
    expect(skipped.items).toHaveLength(1)

    const merged = mergeImported([existing], imported, false, NOW)
    expect(merged.imported).toBe(1)
    expect(merged.items[1]?.id).not.toBe('incoming')
  })

  it('统计重复数量', () => {
    expect(duplicateCount([item()], [item(), item({ title: 'Figma' })])).toBe(1)
  })
})

describe('csvEscape', () => {
  it('含逗号、引号或换行时加引号并翻倍内部引号', () => {
    expect(csvEscape('plain')).toBe('plain')
    expect(csvEscape('a,b')).toBe('"a,b"')
    expect(csvEscape('a"b')).toBe('"a""b"')
    expect(csvEscape('a\nb')).toBe('"a\nb"')
  })
})
