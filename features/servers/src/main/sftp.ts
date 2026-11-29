/**
 * ssh2 SFTPWrapper → 存储原语的适配层：统一操作超时、取消与错误映射。
 * statvfs 是 OpenSSH 扩展，服务端不支持时静默返回 null。
 */

import type { FileEntry, SFTPWrapper, Stats } from 'ssh2'
import { mapSshError, ServersOperationError } from './errors'
import type { FileStatInfo, SftpFileSystem } from './fs-types'

function toStatInfo(stats: Stats): FileStatInfo {
  return {
    isDirectory: stats.isDirectory(),
    isSymbolicLink: stats.isSymbolicLink(),
    isFile: stats.isFile(),
    size: stats.size,
    mtimeMs: typeof stats.mtime === 'number' ? stats.mtime * 1000 : null,
  }
}

/** readdir 给的是 Attributes（无 isXxx 方法），按 mode 的文件类型位判断。 */
function toStatInfoFromAttrs(attrs: { mode: number; size: number; mtime?: number }): FileStatInfo {
  const type = attrs.mode & 0o170000
  return {
    isDirectory: type === 0o040000,
    isSymbolicLink: type === 0o120000,
    isFile: type === 0o100000,
    size: attrs.size,
    mtimeMs: typeof attrs.mtime === 'number' ? attrs.mtime * 1000 : null,
  }
}

function invoke<T>(
  action: (callback: (error?: Error | null, result?: T) => void) => void,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const cleanup = () => {
      if (timer !== null) clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
    const finish = (run: () => void) => {
      if (settled) return
      settled = true
      cleanup()
      run()
    }
    const onAbort = () => finish(() => reject(new ServersOperationError('CANCELLED')))

    if (signal?.aborted) {
      finish(() => reject(new ServersOperationError('CANCELLED')))
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    timer = setTimeout(() => finish(() => reject(new ServersOperationError('TIMEOUT'))), timeoutMs)

    action((error, result) => {
      if (error) finish(() => reject(mapSshError(error)))
      else finish(() => resolve(result as T))
    })
  })
}

/** 把 ssh2 的 SFTPWrapper 包成带操作超时与取消的存储原语。 */
export function createSftpFileSystem(
  sftp: SFTPWrapper,
  operationTimeoutMs = 20_000,
): SftpFileSystem {
  // ssh2 的类型声明没有暴露 openssh 扩展方法，仅在运行时存在时读取。
  const statvfs = (
    sftp as unknown as {
      ext_openssh_statvfs?: (
        path: string,
        callback: (
          error: Error | null,
          info?: { f_bsize: number; f_blocks: number; f_bavail: number },
        ) => void,
      ) => void
    }
  ).ext_openssh_statvfs

  return {
    async lstat(path, signal) {
      const stats = await invoke<Stats>(
        (callback) => sftp.lstat(path, callback),
        operationTimeoutMs,
        signal,
      )
      return toStatInfo(stats)
    },

    async readdir(path, signal) {
      const entries = await invoke<FileEntry[]>(
        (callback) => sftp.readdir(path, callback),
        operationTimeoutMs,
        signal,
      )
      return entries.map((entry) => ({
        name: entry.filename,
        stat: toStatInfoFromAttrs(entry.attrs),
      }))
    },

    async mkdir(path, signal) {
      await invoke<void>((callback) => sftp.mkdir(path, callback), operationTimeoutMs, signal)
    },

    async rename(from, to, signal) {
      await invoke<void>((callback) => sftp.rename(from, to, callback), operationTimeoutMs, signal)
    },

    async unlink(path, signal) {
      await invoke<void>((callback) => sftp.unlink(path, callback), operationTimeoutMs, signal)
    },

    async rmdir(path, signal) {
      await invoke<void>((callback) => sftp.rmdir(path, callback), operationTimeoutMs, signal)
    },

    async statvfs(path, signal) {
      if (statvfs === undefined) return null
      try {
        const info = await invoke<{
          f_bsize: number
          f_blocks: number
          f_bavail: number
        }>((callback) => statvfs.call(sftp, path, callback), operationTimeoutMs, signal)
        return {
          totalBytes: info.f_bsize * info.f_blocks,
          availableBytes: info.f_bsize * info.f_bavail,
        }
      } catch {
        // 服务器不支持该扩展时静默降级：容量只是展示项，不该让整页报错。
        return null
      }
    },

    createReadStream(path, options) {
      return sftp.createReadStream(path, options ?? {})
    },

    createWriteStream(path, options) {
      return sftp.createWriteStream(
        path,
        options?.flags === undefined ? {} : { flags: options.flags },
      )
    },
  }
}
