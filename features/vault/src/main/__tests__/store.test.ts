import type { VaultStoredDocument } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  backupPath,
  corruptPath,
  readVaultDocument,
  restoreLatestBackup,
  storedDocumentFromItems,
  type VaultIo,
  VaultStoreError,
  writeVaultDocument,
} from '../store'

const FILE = '/fake/vault.local.json'

function memoryIo(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial))
  const io: VaultIo = {
    async read(path) {
      return files.get(path) ?? null
    },
    async write(path, content) {
      files.set(path, content)
    },
    async copy(from, to) {
      const value = files.get(from)
      if (value === undefined) {
        const error = new Error('ENOENT') as NodeJS.ErrnoException
        error.code = 'ENOENT'
        throw error
      }
      files.set(to, value)
    },
    async remove(path) {
      files.delete(path)
    },
  }
  return { files, io }
}

function document(title: string): VaultStoredDocument {
  return storedDocumentFromItems(
    [
      {
        id: 'id-1',
        kind: 'login',
        title,
        username: 'user',
        password: 'pass',
        url: 'https://example.com',
        host: '',
        port: null,
        protocol: null,
        notes: '',
        tags: [],
        favorite: false,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    '2026-12-01T00:00:00.000Z',
  )
}

describe('readVaultDocument', () => {
  it('文件缺失时返回空库而不是报错', async () => {
    const { io } = memoryIo()
    const loaded = await readVaultDocument(io, FILE)
    expect(loaded.exists).toBe(false)
    expect(loaded.document.Items).toEqual([])
    expect(loaded.document.Version).toBe(1)
  })

  it('损坏的 JSON 返回 FILE_INVALID，不当成空库', async () => {
    const { io } = memoryIo({ [FILE]: '{ broken' })
    await expect(readVaultDocument(io, FILE)).rejects.toMatchObject({ code: 'FILE_INVALID' })
  })

  it('版本或字段不合法时返回 FILE_INVALID', async () => {
    const { io } = memoryIo({ [FILE]: JSON.stringify({ Version: 2, Items: [] }) })
    await expect(readVaultDocument(io, FILE)).rejects.toMatchObject({ code: 'FILE_INVALID' })
  })
})

describe('writeVaultDocument', () => {
  it('第一次写入不产生备份，第二次写入把旧文件放进 backup.1', async () => {
    const { files, io } = memoryIo()
    await writeVaultDocument(io, FILE, document('第一次'))
    expect(files.has(backupPath(FILE, 1))).toBe(false)

    await writeVaultDocument(io, FILE, document('第二次'))
    expect(files.get(backupPath(FILE, 1))).toContain('第一次')
    expect(files.get(FILE)).toContain('第二次')
  })

  it('连续写入按 3 份轮转备份', async () => {
    const { files, io } = memoryIo()
    for (const title of ['一', '二', '三', '四']) {
      await writeVaultDocument(io, FILE, document(title))
    }
    expect(files.get(backupPath(FILE, 1))).toContain('三')
    expect(files.get(backupPath(FILE, 2))).toContain('二')
    expect(files.get(backupPath(FILE, 3))).toContain('一')
  })
})

describe('restoreLatestBackup', () => {
  it('优先使用 backup.1，并把损坏文件另存', async () => {
    const { files, io } = memoryIo()
    await writeVaultDocument(io, FILE, document('备份内容'))
    files.set(backupPath(FILE, 1), files.get(FILE) ?? '')
    files.set(FILE, '{ broken')
    const now = new Date('2026-12-01T08:00:00Z')

    const restored = await restoreLatestBackup(io, FILE, now)
    expect(restored.Items[0]?.Title).toBe('备份内容')
    expect(files.get(FILE)).toContain('备份内容')
    expect(files.has(corruptPath(FILE, now))).toBe(true)
  })

  it('没有备份时返回 BACKUP_NOT_FOUND', async () => {
    const { io } = memoryIo()
    await expect(
      restoreLatestBackup(io, FILE, new Date('2026-12-01T08:00:00Z')),
    ).rejects.toBeInstanceOf(VaultStoreError)
  })
})
