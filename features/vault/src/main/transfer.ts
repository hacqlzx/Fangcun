/**
 * 密码箱导入导出：Google 密码箱 CSV、本工具 JSON / CSV 的解析、转义与合并。
 * 所有函数保持纯逻辑，文件选择与落盘由 service 负责，便于单测覆盖边界。
 */

import { randomUUID } from 'node:crypto'
import {
  type VaultImportSample,
  type VaultImportSource,
  type VaultItem,
  type VaultItemKind,
  type VaultProtocol,
  type VaultStoredDocument,
  vaultItemKindSchema,
  vaultProtocolSchema,
  vaultStoredDocumentSchema,
} from '@fangcun/contracts'
import { defaultPort, duplicateKey, isValidPort, kindLabel, protocolLabel } from '../shared/model'

export interface ParsedImport {
  /** 文件里检测到的数据行数（不含表头）。 */
  readonly total: number
  readonly items: readonly VaultItem[]
  readonly invalid: number
}

export interface ImportMergeResult {
  readonly items: readonly VaultItem[]
  readonly imported: number
  readonly skipped: number
}

function newId(): string {
  return randomUUID().replace(/-/g, '')
}

/** RFC 4180 解析：支持 BOM、引号、引号内逗号 / 换行与 CRLF。 */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') {
      field += char
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((entry) => entry.some((cell) => cell.trim() !== ''))
}

function headerIndex(header: readonly string[], ...names: readonly string[]): number {
  return header.findIndex((cell) => names.includes(cell.trim().toLowerCase()))
}

function cell(row: readonly string[], index: number): string {
  return index < 0 ? '' : (row[index] ?? '')
}

function baseItem(
  input: {
    readonly title: string
    readonly kind: VaultItemKind
    readonly username: string
    readonly password: string
    readonly url: string
    readonly host: string
    readonly port: number | null
    readonly protocol: VaultProtocol | null
    readonly notes: string
    readonly tags: readonly string[]
  },
  now: string,
  id: string,
): VaultItem {
  return {
    id,
    kind: input.kind,
    title: input.title,
    username: input.username,
    password: input.password,
    url: input.url,
    host: input.host,
    port: input.port,
    protocol: input.protocol,
    notes: input.notes,
    tags: [...input.tags],
    favorite: false,
    createdAt: now,
    updatedAt: now,
  }
}

/** Google 密码箱导出：name,url,username,password,note；列顺序可变，note 可缺省。 */
export function parseGoogleCsv(text: string, now: string): ParsedImport {
  const rows = parseCsv(text)
  const header = rows[0]
  if (header === undefined) throw new Error('IMPORT_UNRECOGNIZED')

  const nameIndex = headerIndex(header, 'name')
  const urlIndex = headerIndex(header, 'url')
  const usernameIndex = headerIndex(header, 'username')
  const passwordIndex = headerIndex(header, 'password')
  const noteIndex = headerIndex(header, 'note')
  if (nameIndex < 0 || urlIndex < 0 || usernameIndex < 0 || passwordIndex < 0) {
    throw new Error('IMPORT_UNRECOGNIZED')
  }

  const items: VaultItem[] = []
  let invalid = 0
  for (const row of rows.slice(1)) {
    const title = cell(row, nameIndex).trim()
    if (title === '') {
      invalid += 1
      continue
    }
    items.push(
      baseItem(
        {
          title,
          kind: 'login',
          username: cell(row, usernameIndex).trim(),
          password: cell(row, passwordIndex),
          url: cell(row, urlIndex).trim(),
          host: '',
          port: null,
          protocol: null,
          notes: cell(row, noteIndex),
          tags: [],
        },
        now,
        newId(),
      ),
    )
  }
  return { total: Math.max(0, rows.length - 1), items, invalid }
}

const KIND_BY_LABEL = new Map<string, VaultItemKind>([
  ['网站', 'login'],
  ['登录', 'login'],
  ['login', 'login'],
  ['服务器', 'server'],
  ['server', 'server'],
  ['安全笔记', 'note'],
  ['笔记', 'note'],
  ['note', 'note'],
])

const PROTOCOL_BY_LABEL = new Map<string, VaultProtocol>([
  ['ssh', 'ssh'],
  ['rdp', 'rdp'],
  ['smb', 'smb'],
  ['ftp', 'ftp'],
  ['mysql', 'mysql'],
  ['其他', 'other'],
  ['other', 'other'],
])

/** 本工具导出的通用 CSV：名称, 类型, 账号, 密码, 网址, 主机, 端口, 协议, 标签, 备注。 */
export function parseGenericCsv(text: string, now: string): ParsedImport {
  const rows = parseCsv(text)
  const header = rows[0]
  if (header === undefined) throw new Error('IMPORT_UNRECOGNIZED')

  const titleIndex = headerIndex(header, '名称', 'title', 'name')
  const kindIndex = headerIndex(header, '类型', 'kind')
  const usernameIndex = headerIndex(header, '账号', 'username')
  const passwordIndex = headerIndex(header, '密码', 'password')
  const urlIndex = headerIndex(header, '网址', 'url')
  const hostIndex = headerIndex(header, '主机', 'host')
  const portIndex = headerIndex(header, '端口', 'port')
  const protocolIndex = headerIndex(header, '协议', 'protocol')
  const tagsIndex = headerIndex(header, '标签', 'tags')
  const notesIndex = headerIndex(header, '备注', 'notes', 'note')
  if (titleIndex < 0) throw new Error('IMPORT_UNRECOGNIZED')

  const items: VaultItem[] = []
  let invalid = 0
  for (const row of rows.slice(1)) {
    const title = cell(row, titleIndex).trim()
    if (title === '') {
      invalid += 1
      continue
    }
    const kind = KIND_BY_LABEL.get(cell(row, kindIndex).trim().toLowerCase()) ?? 'login'
    const protocolValue = cell(row, protocolIndex).trim().toLowerCase()
    const protocol = protocolValue === '' ? null : (PROTOCOL_BY_LABEL.get(protocolValue) ?? null)
    const portText = cell(row, portIndex).trim()
    const port = portText === '' ? defaultPort(protocol) : Number(portText)
    if (!isValidPort(port)) {
      invalid += 1
      continue
    }
    items.push(
      baseItem(
        {
          title,
          kind,
          username: cell(row, usernameIndex).trim(),
          password: cell(row, passwordIndex),
          url: cell(row, urlIndex).trim(),
          host: cell(row, hostIndex).trim(),
          port,
          protocol,
          notes: cell(row, notesIndex),
          tags: cell(row, tagsIndex)
            .split(/[,，/]/)
            .map((tag) => tag.trim())
            .filter((tag) => tag !== ''),
        },
        now,
        newId(),
      ),
    )
  }
  return { total: Math.max(0, rows.length - 1), items, invalid }
}

/** 读取本工具导出的 JSON；只接受 Version 1 文档。 */
export function parseJsonDocument(text: string, now: string): ParsedImport {
  let parsed: VaultStoredDocument
  try {
    parsed = vaultStoredDocumentSchema.parse(JSON.parse(text))
  } catch {
    throw new Error('IMPORT_INVALID')
  }
  const items = parsed.Items.map((item) =>
    baseItem(
      {
        title: item.Title,
        kind: item.Kind,
        username: item.Username,
        password: item.Password,
        url: item.Url,
        host: item.Host,
        port: item.Port,
        protocol: item.Protocol,
        notes: item.Notes,
        tags: item.Tags,
      },
      item.UpdatedAt || now,
      item.Id,
    ),
  )
  return { total: items.length, items, invalid: 0 }
}

/** 按来源解析导入文件；空文件直接报 IMPORT_EMPTY。 */
export function parseImportFile(
  source: VaultImportSource,
  text: string,
  now: string,
): ParsedImport {
  const parsed =
    source === 'google-csv'
      ? parseGoogleCsv(text, now)
      : source === 'csv'
        ? parseGenericCsv(text, now)
        : parseJsonDocument(text, now)
  if (parsed.items.length === 0) throw new Error('IMPORT_EMPTY')
  return parsed
}

/** CSV 字段转义：含逗号、引号或换行时加引号，内部引号翻倍。 */
export function csvEscape(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** 通用 CSV 导出；带 UTF-8 BOM，方便 Excel 直接打开中文。 */
export function toCsvExport(items: readonly VaultItem[]): string {
  const lines = [
    ['名称', '类型', '账号', '密码', '网址', '主机', '端口', '协议', '标签', '备注'].join(','),
  ]
  for (const item of items) {
    lines.push(
      [
        item.title,
        kindLabel(item.kind),
        item.username,
        item.password,
        item.url,
        item.host,
        item.port === null ? '' : String(item.port),
        protocolLabel(item.protocol),
        item.tags.join(' / '),
        item.notes,
      ]
        .map(csvEscape)
        .join(','),
    )
  }
  return `﻿${lines.join('\r\n')}\r\n`
}

export function toJsonExport(document: VaultStoredDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`
}

/** 合并导入：默认跳过重复；新条目统一生成新 Id，不覆盖现有数据。 */
export function mergeImported(
  existing: readonly VaultItem[],
  imported: readonly VaultItem[],
  skipDuplicates: boolean,
  now: string,
): ImportMergeResult {
  const keys = new Set(existing.map(duplicateKey))
  const result = [...existing]
  let importedCount = 0
  let skipped = 0

  for (const item of imported) {
    const key = duplicateKey(item)
    if (skipDuplicates && keys.has(key)) {
      skipped += 1
      continue
    }
    result.push({ ...item, id: newId(), createdAt: now, updatedAt: now })
    keys.add(key)
    importedCount += 1
  }

  return { items: result, imported: importedCount, skipped }
}

export function previewSample(items: readonly VaultItem[]): VaultImportSample[] {
  return items.slice(0, 3).map((item) => ({
    title: item.title,
    kind: item.kind,
    username: item.username,
    url: item.url,
    host: item.host,
    port: item.port,
  }))
}

export function duplicateCount(
  existing: readonly VaultItem[],
  imported: readonly VaultItem[],
): number {
  const keys = new Set(existing.map(duplicateKey))
  return imported.filter((item) => keys.has(duplicateKey(item))).length
}

/** 预览时校验类型与协议枚举，避免损坏的 JSON 把非法值带进内存。 */
export function normalizeImportedItems(items: readonly VaultItem[]): VaultItem[] {
  return items
    .filter(
      (item) =>
        vaultItemKindSchema.safeParse(item.kind).success &&
        (item.protocol === null || vaultProtocolSchema.safeParse(item.protocol).success),
    )
    .map((item) => ({ ...item, tags: [...item.tags] }))
}
