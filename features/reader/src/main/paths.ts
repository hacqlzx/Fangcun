/**
 * 阅读器路径规则：根目录约束、隐藏条目过滤、Markdown 判定与相对链接解析。
 * 纯函数，不碰 Electron，便于单测覆盖 Windows / POSIX 两种形态。
 */

import path from 'node:path'
import {
  type ReaderEntry,
  type ReaderErrorCode,
  type ReaderFormat,
  readerErrorText,
} from '@fangcun/contracts'

/** 阅读器路径错误：code 会原样交给渲染进程，message 是给用户的文案。 */
export class ReaderPathError extends Error {
  readonly code: ReaderErrorCode

  constructor(code: ReaderErrorCode, detail?: string) {
    super(detail ?? readerErrorText[code])
    this.name = 'ReaderPathError'
    this.code = code
  }
}

const MARKDOWN_EXTENSION = /\.(md|markdown)$/i

/**
 * 作为纯文本阅读的扩展名：日志、配置与常见代码文件。
 * 只列确定的文本格式，避免把未知二进制误显示成乱码。
 */
const TEXT_EXTENSIONS = new Set([
  'txt',
  'text',
  'log',
  'csv',
  'tsv',
  'json',
  'jsonc',
  'json5',
  'yaml',
  'yml',
  'toml',
  'ini',
  'conf',
  'cfg',
  'properties',
  'xml',
  'html',
  'htm',
  'css',
  'scss',
  'less',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'mts',
  'cts',
  'tsx',
  'vue',
  'svelte',
  'py',
  'rb',
  'php',
  'java',
  'kt',
  'kts',
  'scala',
  'go',
  'rs',
  'c',
  'h',
  'cc',
  'cpp',
  'cxx',
  'hpp',
  'hh',
  'cs',
  'swift',
  'sh',
  'bash',
  'zsh',
  'fish',
  'ps1',
  'psm1',
  'bat',
  'cmd',
  'sql',
  'graphql',
  'gql',
  'proto',
  'diff',
  'patch',
])

/** 无扩展名但明确是文本的文件名（小写比较）。 */
const TEXT_FILE_NAMES = new Set([
  'dockerfile',
  'makefile',
  'license',
  'notice',
  'readme',
  'changelog',
  'authors',
  'gemfile',
  'rakefile',
  'procfile',
])

/**
 * Windows 上不以「点」开头、但属于系统或回收站的目录名（小写比较）。
 * 阅读器只负责看文档，这些目录既没有可读内容，展开也大多会被系统拒绝。
 */
const WINDOWS_SYSTEM_NAMES = new Set([
  'system volume information',
  'recycler',
  'recycled',
  'config.msi',
  'msocache',
  'recovery',
  'documents and settings',
  'onedrivetemp',
  'perflogs',
  'windowsapps',
  'wpsystem',
  'wudownloadcache',
])

/**
 * 目录树默认隐藏的条目：点开头（.git、.obsidian 等）、美元开头（$RECYCLE.BIN、
 * $WinREAgent 等）以及已知的系统目录。开关打开后由调用方跳过这一步。
 */
export function isHiddenEntryName(name: string): boolean {
  if (name.startsWith('.') || name.startsWith('$')) return true
  return WINDOWS_SYSTEM_NAMES.has(name.toLowerCase())
}

/** 只按扩展名判断，大小写不敏感。 */
export function isMarkdownFile(name: string): boolean {
  return MARKDOWN_EXTENSION.test(name)
}

/** 按扩展名或已知文件名判断文档格式；不支持的返回 null。 */
export function readerFormatOf(name: string): ReaderFormat | null {
  if (isMarkdownFile(name)) return 'markdown'
  if (name.toLowerCase().endsWith('.pdf')) return 'pdf'
  const dot = name.lastIndexOf('.')
  const extension = dot === -1 ? '' : name.slice(dot + 1).toLowerCase()
  if (TEXT_EXTENSIONS.has(extension)) return 'text'
  if (TEXT_FILE_NAMES.has(name.toLowerCase())) return 'text'
  return null
}

/** 路径必须在授权根目录内；使用 path.relative，兼容 Windows 盘符与 POSIX。 */
export function isInsideRoot(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/** 越界时抛出 PATH_INVALID，调用方统一转成阅读器错误。 */
export function assertInsideRoot(root: string, target: string): void {
  if (!isInsideRoot(root, target)) throw new ReaderPathError('PATH_INVALID')
}

/** 给界面展示的相对路径统一用正斜杠，避免 Windows 反斜杠出现在面包屑里。 */
export function toDisplayPath(root: string, target: string): string {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative === '' ? '' : relative.split(path.sep).join('/')
}

/** 目录在前，其余按中文数字序排列。 */
export function sortReaderEntries(entries: readonly ReaderEntry[]): ReaderEntry[] {
  return [...entries].sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === 'directory' ? -1 : 1
    return left.name.localeCompare(right.name, 'zh-Hans-CN', {
      numeric: true,
      sensitivity: 'base',
    })
  })
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * 把 Markdown 里的相对链接解析成文件路径：
 * - `#anchor` / 空链接不在这里处理；
 * - `http:`、`data:`、`//host` 等非本地协议拒绝；
 * - 以 `/` 开头按授权根目录解析，其余按当前文档目录解析。
 */
export function resolveRelativeFile(root: string, documentPath: string, href: string): string {
  const decoded = safeDecode(href)
  const withoutAnchor = decoded.split('#')[0] ?? ''
  const withoutQuery = withoutAnchor.split('?')[0] ?? ''
  const clean = withoutQuery.trim()
  if (clean === '') throw new ReaderPathError('PATH_INVALID')
  if (/^[a-z][a-z0-9+.-]*:/i.test(clean) || clean.startsWith('//')) {
    throw new ReaderPathError('UNSUPPORTED')
  }

  const base = clean.startsWith('/') ? root : path.dirname(documentPath)
  const target = path.resolve(base, clean.replace(/^[/\\]+/, ''))
  assertInsideRoot(root, target)
  return target
}
