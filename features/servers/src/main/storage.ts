/**
 * 远端存储操作：逐段目录校验、原子上传（临时名 → rename）、下载（本地 .part）
 * 与文本预览限流。所有路径先归一化，绝不接受绝对路径或 `..`。
 */

import { randomUUID } from 'node:crypto'
import {
  createReadStream as createLocalReadStream,
  createWriteStream as createLocalWriteStream,
} from 'node:fs'
import { rm as removeLocal, rename as renameLocal, stat as statLocal } from 'node:fs/promises'
import { basename } from 'node:path'
import { type Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ServersEntry, ServersPreviewResult } from '@fangcun/contracts'
import { mapLocalFsError, mapSshError, ServersOperationError } from './errors'
import type { DirEntryInfo, FileStatInfo, SftpFileSystem } from './fs-types'
import {
  childPath,
  fullPath,
  isTemporaryName,
  normalizeRelativePath,
  parentPath,
  validateName,
} from './paths'
import { decodeTextPreview, MAX_PREVIEW_BYTES, TextPreviewError } from './text-preview'

export interface TransferProgress {
  readonly completed: number
  readonly total: number
}

export type ProgressHandler = (progress: TransferProgress) => void

function progressStream(total: number, onProgress?: ProgressHandler): Transform {
  let completed = 0
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      completed += chunk.length
      onProgress?.({ completed, total })
      callback(null, chunk)
    },
  })
}

function newGuid(): string {
  return randomUUID().replace(/-/g, '')
}

async function collect(readable: Readable, signal?: AbortSignal): Promise<Buffer> {
  const chunks: Buffer[] = []
  const onAbort = () => readable.destroy(new ServersOperationError('CANCELLED'))
  if (signal?.aborted) throw new ServersOperationError('CANCELLED')
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    for await (const chunk of readable) chunks.push(Buffer.from(chunk as Buffer))
  } catch (error) {
    throw mapSshError(error)
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
  return Buffer.concat(chunks)
}

/**
 * 远端存储操作：逐段目录校验、原子上传（临时名 → rename）、下载（本地 .part）、
 * 文本预览限流。所有路径先归一化，绝不接受绝对路径或 `..`。
 */
export class ServersStorage {
  constructor(
    private readonly fs: SftpFileSystem,
    private readonly rootPath: string,
  ) {}

  async list(
    relativePath: string,
    signal?: AbortSignal,
  ): Promise<{ path: string; entries: ServersEntry[] }> {
    const normalized = normalizeRelativePath(relativePath)
    await this.requireDirectory(normalized, signal)
    const raw = await this.fs.readdir(fullPath(this.rootPath, normalized), signal)

    const entries = raw
      .filter((entry) => !isTemporaryName(entry.name))
      .map((entry) => this.toServersEntry(normalized, entry))
      .sort((left, right) => {
        if (left.isDirectory !== right.isDirectory) return left.isDirectory ? -1 : 1
        return left.name.localeCompare(right.name, 'zh-Hans-CN')
      })

    return { path: normalized, entries }
  }

  async capacity(signal?: AbortSignal) {
    try {
      return await this.fs.statvfs(this.rootPath, signal)
    } catch {
      return null
    }
  }

  async mkdir(parent: string, name: string, signal?: AbortSignal): Promise<ServersEntry> {
    const parentPathValue = normalizeRelativePath(parent)
    const safeName = validateName(name)
    await this.requireDirectory(parentPathValue, signal)

    const siblings = await this.fs.readdir(fullPath(this.rootPath, parentPathValue), signal)
    if (siblings.some((entry) => entry.name === safeName)) {
      throw new ServersOperationError('ALREADY_EXISTS')
    }

    await this.fs.mkdir(fullPath(this.rootPath, childPath(parentPathValue, safeName)), signal)
    const now = Date.now()
    return {
      name: safeName,
      path: childPath(parentPathValue, safeName),
      isDirectory: true,
      isSymbolicLink: false,
      isRegularFile: false,
      size: 0,
      modifiedIso: new Date(now).toISOString(),
    }
  }

  async preview(relativePath: string, signal?: AbortSignal): Promise<ServersPreviewResult> {
    const { entry } = await this.findEntry(relativePath, signal)
    if (entry.stat.isSymbolicLink || !entry.stat.isFile) {
      throw new ServersOperationError('NOT_REGULAR_FILE', '请选择普通文本文件进行预览。')
    }
    if (entry.stat.size > MAX_PREVIEW_BYTES) throw new ServersOperationError('TOO_LARGE')

    const readable = this.fs.createReadStream(fullPath(this.rootPath, relativePath), {
      start: 0,
      end: MAX_PREVIEW_BYTES,
    })
    const bytes = await collect(readable, signal)
    try {
      return decodeTextPreview(new Uint8Array(bytes))
    } catch (error) {
      if (error instanceof TextPreviewError) throw new ServersOperationError(error.code)
      throw mapSshError(error)
    }
  }

  /** 上传：先查重（绝不覆盖），写远端 `.toolbox-*.part`，再 rename 发布，失败清理临时文件。 */
  async upload(
    localPath: string,
    remoteDirectory: string,
    onProgress?: ProgressHandler,
    signal?: AbortSignal,
  ): Promise<void> {
    let localInfo: Awaited<ReturnType<typeof statLocal>>
    try {
      localInfo = await statLocal(localPath)
    } catch (error) {
      throw mapLocalFsError(error)
    }
    if (!localInfo.isFile()) {
      throw new ServersOperationError('NOT_REGULAR_FILE', '暂不支持上传文件夹。')
    }

    const directory = normalizeRelativePath(remoteDirectory)
    const name = validateName(basename(localPath))
    await this.requireDirectory(directory, signal)

    const siblings = await this.fs.readdir(fullPath(this.rootPath, directory), signal)
    if (siblings.some((entry) => entry.name === name)) {
      throw new ServersOperationError('ALREADY_EXISTS', `${name} 已存在，请先重命名本地文件。`)
    }

    const total = localInfo.size
    onProgress?.({ completed: 0, total })
    const temporaryName = `.toolbox-${newGuid()}.part`
    const temporaryPath = fullPath(this.rootPath, childPath(directory, temporaryName))

    try {
      await pipeline(
        createLocalReadStream(localPath, { highWaterMark: 64 * 1024 }),
        progressStream(total, onProgress),
        this.fs.createWriteStream(temporaryPath),
        { signal },
      )
      await this.fs.rename(temporaryPath, fullPath(this.rootPath, childPath(directory, name)))
    } catch (error) {
      throw mapSshError(error)
    } finally {
      // 发布成功或失败都尝试清理临时文件；断线时保留可识别的 .part 供人工处理。
      await this.fs.unlink(temporaryPath).catch(() => undefined)
    }
  }

  /** 下载：本地写 `.part` 再替换目标，取消时不改动既有文件。 */
  async download(
    relativePath: string,
    localPath: string,
    onProgress?: ProgressHandler,
    signal?: AbortSignal,
  ): Promise<void> {
    const { entry } = await this.findEntry(relativePath, signal)
    if (entry.stat.isSymbolicLink || !entry.stat.isFile) {
      throw new ServersOperationError('NOT_REGULAR_FILE', '请选择普通文件进行下载。')
    }

    const total = entry.stat.size
    onProgress?.({ completed: 0, total })
    const temporaryLocal = `${localPath}.toolbox-${newGuid()}.part`
    const readable = this.fs.createReadStream(fullPath(this.rootPath, relativePath))

    try {
      await pipeline(
        readable,
        progressStream(total, onProgress),
        createLocalWriteStream(temporaryLocal, { flags: 'wx' }),
        { signal },
      )
      await renameLocal(temporaryLocal, localPath)
    } catch (error) {
      throw mapSshError(error)
    } finally {
      await removeLocal(temporaryLocal, { force: true }).catch(() => undefined)
    }
  }

  /** 逐段 lstat 校验目录链：任一段是符号链接或普通文件就拒绝，不从 `/` 之外跟随。 */
  private async requireDirectory(relativePath: string, signal?: AbortSignal): Promise<void> {
    const normalized = normalizeRelativePath(relativePath)
    const rootSegments = this.rootPath.split('/').filter((segment) => segment !== '')
    const segments = [...rootSegments, ...(normalized === '' ? [] : normalized.split('/'))]

    let current = ''
    for (const segment of segments) {
      current = `${current}/${segment}`
      let stat: FileStatInfo
      try {
        stat = await this.fs.lstat(current, signal)
      } catch (error) {
        if (error instanceof ServersOperationError && error.code === 'NOT_FOUND') {
          throw new ServersOperationError(
            'NOT_FOUND',
            `目录不存在：${current}。请先创建或修改存储目录。`,
          )
        }
        throw error
      }
      if (stat.isSymbolicLink || !stat.isDirectory) {
        throw new ServersOperationError('SYMLINK_REJECTED')
      }
    }
  }

  private async findEntry(
    relativePath: string,
    signal?: AbortSignal,
  ): Promise<{ entry: DirEntryInfo; parent: string }> {
    const normalized = normalizeRelativePath(relativePath)
    if (normalized === '') {
      throw new ServersOperationError('PATH_INVALID', '请选择存储根目录内的路径。')
    }
    const parent = parentPath(normalized)
    const name = parent === '' ? normalized : normalized.slice(parent.length + 1)
    await this.requireDirectory(parent, signal)

    const entries = await this.fs.readdir(fullPath(this.rootPath, parent), signal)
    const entry = entries.find((item) => item.name === name)
    if (entry === undefined) throw new ServersOperationError('NOT_FOUND')
    return { entry, parent }
  }

  private toServersEntry(relativeDirectory: string, entry: DirEntryInfo): ServersEntry {
    return {
      name: entry.name,
      path: childPath(relativeDirectory, entry.name),
      isDirectory: entry.stat.isDirectory,
      isSymbolicLink: entry.stat.isSymbolicLink,
      isRegularFile: entry.stat.isFile,
      size: entry.stat.size,
      modifiedIso: entry.stat.mtimeMs === null ? null : new Date(entry.stat.mtimeMs).toISOString(),
    }
  }
}
