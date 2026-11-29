/**
 * 阅读器的文件系统操作：目录树、Markdown / 文本 / PDF 读取、相对资源与任务勾选写回。
 * 所有路径先经过真实路径校验，符号链接不得把读取带出授权根目录。
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import type {
  ReaderDocument,
  ReaderEntry,
  ReaderFile,
  ReaderResource,
  ReaderTree,
} from '@fangcun/contracts'
import { decodeText, TextDecodeError } from '@fangcun/platform'
import {
  assertInsideRoot,
  isHiddenEntryName,
  isMarkdownFile,
  ReaderPathError,
  readerFormatOf,
  resolveRelativeFile,
  sortReaderEntries,
  toDisplayPath,
} from './paths'

/** 单个 Markdown 文件上限：超过后主进程直接拒绝，避免渲染进程被大文档拖死。 */
export const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024
/** 单个文本文件上限：超过后提示，不把整篇文本塞进渲染进程。 */
export const MAX_TEXT_BYTES = 8 * 1024 * 1024
/** PDF 上限：pdf.js 需要整份文件，二进制还要经一次 IPC 传输。 */
export const MAX_PDF_BYTES = 50 * 1024 * 1024
/** 相对图片/附件上限：只用于阅读预览，不替代文件管理器。 */
export const MAX_RESOURCE_BYTES = 8 * 1024 * 1024

const SKIP_DIRECTORIES = new Set(['.git', 'node_modules'])

/**
 * GFM 任务列表行：`- [ ]`、`* [x]`、`1. [X]`，允许缩进与 `>` 引用前缀。
 * 分组依次是「行首到 `[`」「勾选字符」「`]`」，写回时只替换中间的字符。
 */
const TASK_LINE = /^([ \t]*(?:>[ \t]*)*(?:[-+*]|\d{1,9}[.)])[ \t]+\[)([ xX])(\])/

const RESOURCE_MIME: Readonly<Record<string, string>> = {
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

function rootNameOf(root: string): string {
  return path.basename(root) || root
}

function errorCodeOf(error: unknown): 'NOT_FOUND' | 'PATH_INVALID' | 'READ_FAILED' {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  if (code === 'ENOENT') return 'NOT_FOUND'
  if (code === 'EACCES' || code === 'EPERM' || code === 'ENOTDIR' || code === 'EISDIR') {
    return 'PATH_INVALID'
  }
  return 'READ_FAILED'
}

function asReaderError(error: unknown): never {
  if (error instanceof ReaderPathError) throw error
  const code = errorCodeOf(error)
  throw new ReaderPathError(code, error instanceof Error ? error.message : undefined)
}

/** 真实路径必须仍落在根目录内，防止目录里的符号链接把读取带出授权范围。 */
async function realInsideRoot(root: string, target: string): Promise<string> {
  assertInsideRoot(root, target)
  const real = await fs.realpath(target)
  assertInsideRoot(root, real)
  return real
}

/** 列出目录：只保留可阅读的文件与顶层子目录。 */
export async function listDirectory(root: string, directoryPath: string): Promise<ReaderTree> {
  try {
    const realDirectory = await realInsideRoot(root, directoryPath)
    const stat = await fs.stat(realDirectory)
    if (!stat.isDirectory()) throw new ReaderPathError('NOT_DIRECTORY')

    const dirents = await fs.readdir(realDirectory, { withFileTypes: true })
    const entries: ReaderEntry[] = []
    for (const dirent of dirents) {
      if (SKIP_DIRECTORIES.has(dirent.name)) continue
      // 系统 / 隐藏目录不进入树，阅读器只列可读的文档目录。
      if (isHiddenEntryName(dirent.name)) continue
      // 符号链接一律不进入树，避免跨目录读取与循环。
      if (dirent.isSymbolicLink()) continue

      const fullPath = path.join(realDirectory, dirent.name)
      if (dirent.isDirectory()) {
        entries.push({
          name: dirent.name,
          path: fullPath,
          relativePath: toDisplayPath(root, fullPath),
          kind: 'directory',
          format: null,
          size: 0,
          mtime: 0,
        })
        continue
      }
      if (!dirent.isFile()) continue
      const format = readerFormatOf(dirent.name)
      if (format === null) continue
      const fileStat = await fs.stat(fullPath)
      entries.push({
        name: dirent.name,
        path: fullPath,
        relativePath: toDisplayPath(root, fullPath),
        kind: 'file',
        format,
        size: fileStat.size,
        mtime: Math.trunc(fileStat.mtimeMs),
      })
    }

    return {
      rootPath: root,
      rootName: rootNameOf(root),
      path: realDirectory,
      relativePath: toDisplayPath(root, realDirectory),
      entries: sortReaderEntries(entries),
    }
  } catch (error) {
    return asReaderError(error)
  }
}

/** 按扩展名读取文档；Markdown 仍按 UTF-8 读取以兼容任务勾选写回，文本走编码探测。 */
export async function readDocument(root: string, filePath: string): Promise<ReaderDocument> {
  try {
    const realFile = await realInsideRoot(root, filePath)
    const format = readerFormatOf(path.basename(realFile))
    if (format === null) throw new ReaderPathError('UNSUPPORTED_FILE')

    const stat = await fs.stat(realFile)
    if (!stat.isFile()) throw new ReaderPathError('NOT_REGULAR_FILE')

    if (format === 'pdf') {
      if (stat.size > MAX_PDF_BYTES) throw new ReaderPathError('TOO_LARGE')
      const buffer = await fs.readFile(realFile)
      return {
        path: realFile,
        relativePath: toDisplayPath(root, realFile),
        name: path.basename(realFile),
        format: 'pdf',
        data: new Uint8Array(buffer),
        size: stat.size,
        mtime: Math.trunc(stat.mtimeMs),
      }
    }

    if (format === 'markdown') {
      if (stat.size > MAX_MARKDOWN_BYTES) throw new ReaderPathError('TOO_LARGE')
      const raw = await fs.readFile(realFile, 'utf8')
      const content = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
      return {
        path: realFile,
        relativePath: toDisplayPath(root, realFile),
        name: path.basename(realFile),
        format: 'markdown',
        encoding: 'UTF-8',
        content,
        size: stat.size,
        mtime: Math.trunc(stat.mtimeMs),
      }
    }

    if (stat.size > MAX_TEXT_BYTES) throw new ReaderPathError('TOO_LARGE')
    const buffer = await fs.readFile(realFile)
    let decoded: { content: string; encodingName: string }
    try {
      decoded = decodeText(new Uint8Array(buffer), MAX_TEXT_BYTES)
    } catch (error) {
      if (error instanceof TextDecodeError) {
        throw new ReaderPathError(error.code === 'TOO_LARGE' ? 'TOO_LARGE' : 'NOT_TEXT')
      }
      throw error
    }
    return {
      path: realFile,
      relativePath: toDisplayPath(root, realFile),
      name: path.basename(realFile),
      format: 'text',
      encoding: decoded.encodingName,
      content: decoded.content,
      size: stat.size,
      mtime: Math.trunc(stat.mtimeMs),
    }
  } catch (error) {
    return asReaderError(error)
  }
}

/** 按当前文档解析相对链接后读取目标文档。 */
export async function readDocumentLink(
  root: string,
  documentPath: string,
  href: string,
): Promise<ReaderDocument> {
  const target = resolveRelativeFile(root, documentPath, href)
  return readDocument(root, target)
}

/**
 * 写回一条 GFM 任务列表的勾选状态。
 *
 * `lineNumber` 是渲染时拿到的源文件行号，`current` 是渲染时看到的状态；
 * 写入前会核对目标行仍是任务项且状态与 `current` 一致，避免文件在外部被改动后
 * 误改别的行。只替换 `[ ]` / `[x]` 里的一个字符，其余内容（BOM、CRLF、缩进）原样保留。
 */
export async function toggleTask(
  root: string,
  filePath: string,
  lineNumber: number,
  current: boolean,
): Promise<ReaderFile> {
  let realFile: string
  let raw: string
  try {
    realFile = await realInsideRoot(root, filePath)
    if (!isMarkdownFile(path.basename(realFile))) throw new ReaderPathError('NOT_MARKDOWN')

    const stat = await fs.stat(realFile)
    if (!stat.isFile()) throw new ReaderPathError('NOT_REGULAR_FILE')
    if (stat.size > MAX_MARKDOWN_BYTES) throw new ReaderPathError('TOO_LARGE')
    raw = await fs.readFile(realFile, 'utf8')
  } catch (error) {
    return asReaderError(error)
  }

  const hasBom = raw.charCodeAt(0) === 0xfeff
  const lines = (hasBom ? raw.slice(1) : raw).split('\n')
  const original = lines[lineNumber - 1]
  if (original === undefined) throw new ReaderPathError('NOT_TASK')

  const match = TASK_LINE.exec(original)
  if (match === null) throw new ReaderPathError('NOT_TASK')

  const actual = (match[2] ?? ' ').toLowerCase() === 'x'
  if (actual !== current) throw new ReaderPathError('CONTENT_CHANGED')

  const nextMarker = current ? ' ' : 'x'
  lines[lineNumber - 1] =
    `${match[1] ?? ''}${nextMarker}${match[3] ?? ']'}${original.slice(match[0].length)}`
  const content = lines.join('\n')

  try {
    await fs.writeFile(realFile, hasBom ? `\uFEFF${content}` : content, 'utf8')
  } catch (error) {
    throw new ReaderPathError('WRITE_FAILED', error instanceof Error ? error.message : undefined)
  }

  const nextStat = await fs.stat(realFile)
  return {
    path: realFile,
    relativePath: toDisplayPath(root, realFile),
    name: path.basename(realFile),
    format: 'markdown',
    encoding: 'UTF-8',
    content,
    size: nextStat.size,
    mtime: Math.trunc(nextStat.mtimeMs),
  }
}

/** 读取相对图片 / 附件并转成 data URL，只允许常见图片类型。 */
export async function readResource(
  root: string,
  documentPath: string,
  resourcePath: string,
): Promise<ReaderResource> {
  try {
    const realDocument = await realInsideRoot(root, documentPath)
    const target = resolveRelativeFile(root, realDocument, resourcePath)
    const realResource = await realInsideRoot(root, target)
    const stat = await fs.stat(realResource)
    if (!stat.isFile()) throw new ReaderPathError('NOT_REGULAR_FILE')
    if (stat.size > MAX_RESOURCE_BYTES) throw new ReaderPathError('TOO_LARGE')

    const mime = RESOURCE_MIME[path.extname(realResource).toLowerCase()]
    if (mime === undefined) throw new ReaderPathError('UNSUPPORTED')

    const buffer = await fs.readFile(realResource)
    return {
      mime,
      dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
    }
  } catch (error) {
    return asReaderError(error)
  }
}
