/**
 * 密码箱服务：把文件读写、条目校验、导入预览与剪贴板 / 文件对话框编排在一起。
 * 不直接依赖 Electron；剪贴板、打开目录与文件选择由 index.ts 注入，便于单测。
 */

import { randomInt, randomUUID } from 'node:crypto'
import {
  type VaultCopyField,
  type VaultDeleteManyResult,
  type VaultErrorCode,
  type VaultExportFormat,
  type VaultGenerateInput,
  type VaultImportPreview,
  type VaultImportResult,
  type VaultImportSource,
  type VaultItem,
  type VaultItemDraft,
  type VaultListOutcome,
  type VaultSaveOutcome,
  type VaultStatusOutcome,
  type VaultStoredDocument,
  type VaultVoidOutcome,
  vaultErrorResult,
  vaultErrorText,
} from '@fangcun/contracts'
import { generatePassword } from '../shared/generator'
import {
  commandFor,
  defaultPort,
  emptyDraft,
  isValidPort,
  kindLabel,
  normalizeUrl,
  parseHostPort,
  sortItems,
  toSummary,
} from '../shared/model'
import {
  createVaultIo,
  fromStoredItem,
  readVaultDocument,
  restoreLatestBackup,
  storedDocumentFromItems,
  type VaultIo,
  VaultStoreError,
  writeVaultDocument,
} from './store'
import {
  duplicateCount,
  mergeImported,
  normalizeImportedItems,
  parseImportFile,
  previewSample,
  toCsvExport,
  toJsonExport,
} from './transfer'

export interface PickedImportFile {
  readonly path: string
  readonly fileName: string
  readonly content: string
}

export interface VaultServiceDeps {
  readonly filePath: string
  readonly io?: VaultIo
  readonly now?: () => Date
  readonly idFactory?: () => string
  readonly writeClipboard: (text: string) => void
  readonly openExternal: (url: string) => Promise<void>
  readonly openDataDir: (path: string) => Promise<void>
  readonly pickImportFile: (source: VaultImportSource) => Promise<PickedImportFile | null>
  readonly pickExportFile: (
    format: VaultExportFormat,
    suggestedName: string,
  ) => Promise<string | null>
}

interface PendingImport {
  readonly fileName: string
  readonly source: VaultImportSource
  readonly items: readonly VaultItem[]
}

class VaultServiceError extends Error {
  readonly code: VaultErrorCode

  constructor(code: VaultErrorCode, detail?: string) {
    super(detail === undefined ? code : `${code}: ${detail}`)
    this.name = 'VaultServiceError'
    this.code = code
  }
}

function errorCodeOf(error: unknown): VaultErrorCode {
  if (error instanceof VaultStoreError || error instanceof VaultServiceError) return error.code
  if (error instanceof Error && error.message in vaultErrorText) {
    return error.message as VaultErrorCode
  }
  return 'UNKNOWN'
}

function fail(error: unknown): {
  readonly ok: false
  readonly error: ReturnType<typeof vaultErrorResult>['error']
} {
  const code = errorCodeOf(error)
  return vaultErrorResult(code, error instanceof Error ? error.message : undefined)
}

function trimTags(tags: readonly string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim()).filter((tag) => tag !== ''))].slice(0, 20)
}

function normalizeDraft(draft: VaultItemDraft): VaultItemDraft {
  const title = draft.title.trim()
  if (title === '') throw new VaultServiceError('TITLE_REQUIRED')
  const tags = trimTags(draft.tags)

  if (draft.kind === 'login') {
    const url = normalizeUrl(draft.url)
    if (url === null) throw new VaultServiceError('INVALID_URL')
    return {
      ...draft,
      title,
      username: draft.username.trim(),
      url,
      host: '',
      port: null,
      protocol: null,
      tags,
    }
  }

  if (draft.kind === 'server') {
    const parsed = parseHostPort(draft.host)
    if (parsed.host === '') throw new VaultServiceError('HOST_REQUIRED')
    const protocol = draft.protocol ?? 'other'
    const port = parsed.port ?? draft.port ?? defaultPort(protocol)
    if (!isValidPort(port)) throw new VaultServiceError('INVALID_PORT')
    return {
      ...draft,
      title,
      username: draft.username.trim(),
      url: '',
      host: parsed.host,
      port,
      protocol,
      tags,
    }
  }

  return {
    ...draft,
    title,
    username: '',
    password: '',
    url: '',
    host: '',
    port: null,
    protocol: null,
    tags,
  }
}

/** 密码箱服务：内存文档 + 文件落盘；每次写入先备份再原子替换。 */
export class VaultService {
  private readonly deps: VaultServiceDeps
  private readonly io: VaultIo
  private readonly now: () => Date
  private readonly idFactory: () => string
  private document: VaultStoredDocument | null = null
  private loadError: VaultErrorCode | null = null
  private readonly pending = new Map<string, PendingImport>()

  constructor(deps: VaultServiceDeps) {
    this.deps = deps
    this.io = deps.io ?? createVaultIo()
    this.now = deps.now ?? (() => new Date())
    this.idFactory = deps.idFactory ?? (() => randomUUID().replace(/-/g, ''))
  }

  async init(): Promise<void> {
    try {
      const loaded = await readVaultDocument(this.io, this.deps.filePath)
      this.document = loaded.document
      this.loadError = null
    } catch (error) {
      this.document = null
      this.loadError = errorCodeOf(error)
    }
  }

  private items(): VaultItem[] {
    if (this.document === null) throw new VaultStoreError(this.loadError ?? 'FILE_INVALID')
    return this.document.Items.map(fromStoredItem)
  }

  private nowIso(): string {
    return this.now().toISOString()
  }

  private async commit(items: readonly VaultItem[], updatedAt = this.nowIso()): Promise<void> {
    const next = storedDocumentFromItems([...items], updatedAt)
    await writeVaultDocument(this.io, this.deps.filePath, next)
    this.document = next
    this.loadError = null
  }

  status(): VaultStatusOutcome {
    if (this.loadError !== null || this.document === null) {
      return vaultErrorResult(this.loadError ?? 'FILE_INVALID')
    }
    return {
      ok: true,
      value: {
        itemCount: this.document.Items.length,
        updatedAt: this.document.UpdatedAt,
        path: this.deps.filePath,
      },
    }
  }

  list(): VaultListOutcome {
    try {
      return { ok: true, value: { items: sortItems(this.items().map(toSummary)) } }
    } catch (error) {
      return fail(error)
    }
  }

  get(
    id: string,
  ):
    | { readonly ok: true; readonly value: { item: VaultItem } }
    | { readonly ok: false; readonly error: ReturnType<typeof vaultErrorResult>['error'] } {
    try {
      const item = this.items().find((entry) => entry.id === id)
      if (item === undefined) return vaultErrorResult('ITEM_NOT_FOUND')
      return { ok: true, value: { item } }
    } catch (error) {
      return fail(error)
    }
  }

  async save(id: string | null, input: VaultItemDraft): Promise<VaultSaveOutcome> {
    try {
      const existing = id === null ? undefined : this.items().find((entry) => entry.id === id)
      if (id !== null && existing === undefined) return vaultErrorResult('ITEM_NOT_FOUND')

      const draft = normalizeDraft(input)
      const now = this.nowIso()
      const item: VaultItem = {
        ...draft,
        id: existing?.id ?? this.idFactory(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      const items = this.items()
      const nextItems =
        existing === undefined
          ? [item, ...items]
          : items.map((entry) => (entry.id === existing.id ? item : entry))
      await this.commit(nextItems, now)
      return { ok: true, value: { item } }
    } catch (error) {
      return fail(error)
    }
  }

  async remove(id: string): Promise<VaultVoidOutcome> {
    const result = await this.removeMany([id])
    if (!result.ok) return result
    return { ok: true, value: { ok: true } }
  }

  async removeMany(
    ids: readonly string[],
  ): Promise<
    { readonly ok: true; readonly value: VaultDeleteManyResult } | ReturnType<typeof fail>
  > {
    try {
      const wanted = new Set(ids)
      const items = this.items()
      const remaining = items.filter((entry) => !wanted.has(entry.id))
      const deleted = items.length - remaining.length
      if (deleted === 0) return vaultErrorResult('ITEM_NOT_FOUND')
      await this.commit(remaining)
      return {
        ok: true,
        value: { deleted, updatedAt: this.document?.UpdatedAt ?? '' },
      }
    } catch (error) {
      return fail(error)
    }
  }

  copy(id: string, field: VaultCopyField): VaultVoidOutcome {
    try {
      const item = this.items().find((entry) => entry.id === id)
      if (item === undefined) return vaultErrorResult('ITEM_NOT_FOUND')
      const value =
        field === 'username'
          ? item.username
          : field === 'password'
            ? item.password
            : field === 'host'
              ? item.host
              : commandFor(item)
      if (value === '') {
        return vaultErrorResult('CLIPBOARD_FAILED', '该条目没有可复制的内容')
      }
      this.deps.writeClipboard(value)
      return { ok: true, value: { ok: true } }
    } catch (error) {
      return fail(error)
    }
  }

  generate(input: VaultGenerateInput): { readonly ok: true; readonly value: { password: string } } {
    return { ok: true, value: { password: generatePassword(input, randomInt) } }
  }

  async previewImport(
    source: VaultImportSource,
  ): Promise<{ readonly ok: true; readonly value: VaultImportPreview } | ReturnType<typeof fail>> {
    try {
      const picked = await this.deps.pickImportFile(source)
      if (picked === null) return vaultErrorResult('DIALOG_CANCELLED')

      const now = this.nowIso()
      let actual = source
      let parsed: ReturnType<typeof parseImportFile>
      try {
        parsed = parseImportFile(actual, picked.content, now)
      } catch (error) {
        if (actual !== 'csv' || errorCodeOf(error) !== 'IMPORT_UNRECOGNIZED') throw error
        actual = 'google-csv'
        parsed = parseImportFile(actual, picked.content, now)
      }

      const valid = normalizeImportedItems(parsed.items)
      const invalid = parsed.invalid + (parsed.items.length - valid.length)
      const duplicates = duplicateCount(this.items(), valid)
      const token = randomUUID()
      this.pending.set(token, { fileName: picked.fileName, source: actual, items: valid })
      if (this.pending.size > 3) {
        const oldest = this.pending.keys().next().value
        if (oldest !== undefined) this.pending.delete(oldest)
      }

      return {
        ok: true,
        value: {
          token,
          fileName: picked.fileName,
          source: actual,
          total: parsed.total,
          importable: valid.length - duplicates,
          duplicates,
          invalid,
          sample: previewSample(valid),
        },
      }
    } catch (error) {
      return fail(error)
    }
  }

  async applyImport(
    token: string,
    skipDuplicates: boolean,
  ): Promise<{ readonly ok: true; readonly value: VaultImportResult } | ReturnType<typeof fail>> {
    try {
      const pending = this.pending.get(token)
      if (pending === undefined) return vaultErrorResult('IMPORT_TOKEN_INVALID')
      const now = this.nowIso()
      const merged = mergeImported(this.items(), pending.items, skipDuplicates, now)
      await this.commit(merged.items, now)
      this.pending.delete(token)
      return {
        ok: true,
        value: { imported: merged.imported, skipped: merged.skipped },
      }
    } catch (error) {
      return fail(error)
    }
  }

  async exportFile(
    format: VaultExportFormat,
  ): Promise<{ readonly ok: true; readonly value: { path: string } } | ReturnType<typeof fail>> {
    try {
      const suggested = format === 'json' ? 'vault-backup.json' : 'vault-export.csv'
      const target = await this.deps.pickExportFile(format, suggested)
      if (target === null) return vaultErrorResult('DIALOG_CANCELLED')
      const items = this.items()
      const content =
        format === 'json'
          ? toJsonExport(storedDocumentFromItems(items, this.nowIso()))
          : toCsvExport(items)
      await this.io.write(target, content)
      return { ok: true, value: { path: target } }
    } catch (error) {
      if (error instanceof VaultStoreError) return fail(error)
      return vaultErrorResult('EXPORT_FAILED', error instanceof Error ? error.message : undefined)
    }
  }

  async openDataDir(): Promise<VaultVoidOutcome> {
    try {
      await this.deps.openDataDir(this.deps.filePath)
      return { ok: true, value: { ok: true } }
    } catch (error) {
      return vaultErrorResult('OPEN_FAILED', error instanceof Error ? error.message : undefined)
    }
  }

  async restoreBackup(): Promise<VaultStatusOutcome> {
    try {
      const document = await restoreLatestBackup(this.io, this.deps.filePath, this.now())
      this.document = document
      this.loadError = null
      return {
        ok: true,
        value: {
          itemCount: document.Items.length,
          updatedAt: document.UpdatedAt,
          path: this.deps.filePath,
        },
      }
    } catch (error) {
      return fail(error)
    }
  }

  async clear(): Promise<VaultVoidOutcome> {
    try {
      const now = this.nowIso()
      await this.commit([], now)
      return { ok: true, value: { ok: true } }
    } catch (error) {
      return fail(error)
    }
  }

  async openUrl(url: string): Promise<VaultVoidOutcome> {
    try {
      const normalized = normalizeUrl(url)
      if (normalized === null || normalized === '') return vaultErrorResult('INVALID_URL')
      await this.deps.openExternal(normalized)
      return { ok: true, value: { ok: true } }
    } catch (error) {
      return vaultErrorResult('OPEN_FAILED', error instanceof Error ? error.message : undefined)
    }
  }

  dispose(): void {
    this.pending.clear()
    this.document = null
  }
}

/** 供页面复用：空草稿与名称 / 类型文案。 */
export { emptyDraft, kindLabel }
