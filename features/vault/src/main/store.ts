/**
 * 密码库文件读写：区分「文件不存在」与「文件损坏」，写入前轮转备份，损坏时不覆盖原文件。
 * 文件系统通过 VaultIo 注入，单测用内存实现，不碰真实配置目录。
 */

import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import {
  type VaultErrorCode,
  type VaultItem,
  type VaultStoredDocument,
  type VaultStoredItem,
  vaultStoredDocumentSchema,
} from '@fangcun/contracts'

export const VAULT_FILE_NAME = 'vault.local.json'

export class VaultStoreError extends Error {
  readonly code: VaultErrorCode

  constructor(code: VaultErrorCode, detail?: string) {
    super(detail === undefined ? code : `${code}: ${detail}`)
    this.name = 'VaultStoreError'
    this.code = code
  }
}

export interface VaultIo {
  /** 文件不存在返回 null；其他读取错误抛出。 */
  read(path: string): Promise<string | null>
  /** 原子写入：临时文件 + rename。 */
  write(path: string, content: string): Promise<void>
  /** 文件不存在抛出 ENOENT 以外的错误时由调用方忽略。 */
  copy(from: string, to: string): Promise<void>
  remove(path: string): Promise<void>
}

/** 默认文件系统实现：读取区分缺失，写入保持原子性。 */
export function createVaultIo(): VaultIo {
  return {
    async read(path) {
      try {
        return await readFile(path, 'utf8')
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    },
    async write(path, content) {
      const dir = dirname(path)
      await mkdir(dir, { recursive: true })
      const temp = join(dir, `.${randomUUID()}.tmp`)
      try {
        await writeFile(temp, content, 'utf8')
        await rename(temp, path)
      } catch (error) {
        await rm(temp, { force: true })
        throw error
      }
    },
    async copy(from, to) {
      await copyFile(from, to)
    },
    async remove(path) {
      await rm(path, { force: true })
    },
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

export function emptyDocument(): VaultStoredDocument {
  return { Version: 1, Items: [], UpdatedAt: '' }
}

export function backupPath(filePath: string, index: number): string {
  const name = basename(filePath)
  const base = name.replace(/\.local\.json$/, '').replace(/\.json$/, '')
  return join(dirname(filePath), `${base}.backup.${index}.json`)
}

export function corruptPath(filePath: string, now: Date): string {
  const name = basename(filePath)
  const base = name.replace(/\.local\.json$/, '').replace(/\.json$/, '')
  const stamp = now
    .toISOString()
    .replace(/[-:.TZ]/g, '')
    .slice(0, 14)
  return join(dirname(filePath), `${base}.corrupt.${stamp}.json`)
}

/** 读取密码库：缺失返回空库，解析失败返回 FILE_INVALID，绝不当成空库覆盖。 */
export async function readVaultDocument(
  io: VaultIo,
  filePath: string,
): Promise<{ document: VaultStoredDocument; exists: boolean }> {
  let raw: string | null
  try {
    raw = await io.read(filePath)
  } catch (error) {
    throw new VaultStoreError('FILE_UNREADABLE', error instanceof Error ? error.message : undefined)
  }
  if (raw === null) return { document: emptyDocument(), exists: false }

  try {
    const parsed: unknown = JSON.parse(raw)
    return { document: vaultStoredDocumentSchema.parse(parsed), exists: true }
  } catch (error) {
    throw new VaultStoreError('FILE_INVALID', error instanceof Error ? error.message : undefined)
  }
}

/** 写入前轮转最近 3 份备份：backup.3 ← .2 ← .1 ← 当前文件。 */
async function rotateBackups(io: VaultIo, filePath: string): Promise<void> {
  for (let index = 3; index > 1; index -= 1) {
    try {
      await io.copy(backupPath(filePath, index - 1), backupPath(filePath, index))
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
  }
  try {
    await io.copy(filePath, backupPath(filePath, 1))
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
}

/** 写入整份密码库；失败统一报 WRITE_FAILED，旧文件保持原样。 */
export async function writeVaultDocument(
  io: VaultIo,
  filePath: string,
  document: VaultStoredDocument,
): Promise<void> {
  try {
    await rotateBackups(io, filePath)
    await io.write(filePath, `${JSON.stringify(document, null, 2)}\n`)
  } catch (error) {
    throw new VaultStoreError('WRITE_FAILED', error instanceof Error ? error.message : undefined)
  }
}

/** 从最近一份有效备份恢复；恢复前把损坏文件另存，方便继续排查。 */
export async function restoreLatestBackup(
  io: VaultIo,
  filePath: string,
  now: Date,
): Promise<VaultStoredDocument> {
  let found = false
  for (let index = 1; index <= 3; index += 1) {
    const path = backupPath(filePath, index)
    let raw: string | null
    try {
      raw = await io.read(path)
    } catch {
      continue
    }
    if (raw === null) continue
    found = true
    try {
      const document = vaultStoredDocumentSchema.parse(JSON.parse(raw))
      try {
        const current = await io.read(filePath)
        if (current !== null) await io.write(corruptPath(filePath, now), current)
      } catch {
        // 损坏文件另存失败不阻塞恢复；原文件即将被备份内容覆盖。
      }
      await io.write(filePath, `${JSON.stringify(document, null, 2)}\n`)
      return document
    } catch {
      // 这份备份也坏了，继续找下一份。
    }
  }
  throw new VaultStoreError(found ? 'BACKUP_INVALID' : 'BACKUP_NOT_FOUND')
}

export function toStoredItem(item: VaultItem): VaultStoredItem {
  return {
    Id: item.id,
    Kind: item.kind,
    Title: item.title,
    Username: item.username,
    Password: item.password,
    Url: item.url,
    Host: item.host,
    Port: item.port,
    Protocol: item.protocol,
    Notes: item.notes,
    Tags: item.tags,
    Favorite: item.favorite,
    CreatedAt: item.createdAt,
    UpdatedAt: item.updatedAt,
  }
}

export function fromStoredItem(item: VaultStoredItem): VaultItem {
  return {
    id: item.Id,
    kind: item.Kind,
    title: item.Title,
    username: item.Username,
    password: item.Password,
    url: item.Url,
    host: item.Host,
    port: item.Port,
    protocol: item.Protocol,
    notes: item.Notes,
    tags: item.Tags,
    favorite: item.Favorite,
    createdAt: item.CreatedAt,
    updatedAt: item.UpdatedAt,
  }
}

export function storedDocumentFromItems(
  items: VaultItem[],
  updatedAt: string,
): VaultStoredDocument {
  return {
    Version: 1,
    Items: items.map(toStoredItem),
    UpdatedAt: updatedAt,
  }
}
