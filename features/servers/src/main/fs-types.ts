/**
 * 存储层依赖的 SFTP 原语类型：真实实现包 ssh2，单测用内存假实现。
 * 这样逐段校验、原子传输等编排逻辑不用连真机也能回归。
 */

import type { Readable, Writable } from 'node:stream'

export interface FileStatInfo {
  readonly isDirectory: boolean
  readonly isSymbolicLink: boolean
  readonly isFile: boolean
  readonly size: number
  readonly mtimeMs: number | null
}

export interface DirEntryInfo {
  readonly name: string
  readonly stat: FileStatInfo
}

export interface CapacityInfo {
  readonly totalBytes: number
  readonly availableBytes: number
}

/**
 * 存储层只依赖这组 SFTP 原语：真实实现包 ssh2，单测用内存假实现，
 * 这样逐段校验、原子传输等编排逻辑不用连真机也能回归。
 */
export interface SftpFileSystem {
  lstat(path: string, signal?: AbortSignal): Promise<FileStatInfo>
  readdir(path: string, signal?: AbortSignal): Promise<DirEntryInfo[]>
  mkdir(path: string, signal?: AbortSignal): Promise<void>
  rename(from: string, to: string, signal?: AbortSignal): Promise<void>
  unlink(path: string, signal?: AbortSignal): Promise<void>
  /** 仅用于测试清理与内部维护，产品不暴露删除入口。 */
  rmdir(path: string, signal?: AbortSignal): Promise<void>
  statvfs(path: string, signal?: AbortSignal): Promise<CapacityInfo | null>
  createReadStream(path: string, options?: { start?: number; end?: number }): Readable
  createWriteStream(path: string, options?: { flags?: 'w' | 'wx' }): Writable
}
