/**
 * 服务器存储路径规则：相对路径归一化、名称校验与根目录拼接。
 * 渲染侧永远只传相对路径，`..` 与绝对路径一律拒绝。
 */

import { type ServersErrorCode, serversErrorText } from '@fangcun/contracts'

/** 路径校验失败：code 与旧版错误码一一对应，message 是给用户的文案。 */
export class FilesPathError extends Error {
  readonly code: ServersErrorCode

  constructor(code: ServersErrorCode, message?: string) {
    super(message ?? serversErrorText[code])
    this.name = 'FilesPathError'
    this.code = code
  }
}

const MAX_NAME_BYTES = 255
function hasControlChar(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}
const TEMP_NAME = /^\.toolbox-[0-9a-f]{32}\.part$/i

/**
 * 归一化存储根目录内的相对路径：拒绝反斜杠、NUL、绝对路径与 `.`/`..` 段。
 * 空字符串表示存储根。
 */
export function normalizeRelativePath(input: string): string {
  if (input === '') return ''
  if (input.startsWith('/')) {
    throw new FilesPathError('PATH_INVALID', '请选择存储根目录内的路径。')
  }
  if (input.includes('\\') || input.includes('\0')) {
    throw new FilesPathError('PATH_INVALID', '请选择存储根目录内的路径。')
  }

  const parts = input.split('/')
  if (parts.some((part) => part === '.' || part === '..')) {
    throw new FilesPathError('PATH_INVALID', '路径不能包含 . 或 ..。')
  }

  return parts.filter((part) => part !== '').join('/')
}

/** 校验单个文件/目录名：非空白、不含分隔符/控制字符、UTF-8 不超过 255 字节。 */
export function validateName(name: string): string {
  const invalid = new FilesPathError(
    'PATH_INVALID',
    '请填写有效名称，不能包含斜杠、控制字符或超过 255 字节。',
  )
  if (name.trim() === '' || name === '.' || name === '..') throw invalid
  if (name.includes('/') || name.includes('\\') || name.includes('\0')) throw invalid
  if (hasControlChar(name)) throw invalid
  if (Buffer.byteLength(name, 'utf8') > MAX_NAME_BYTES) throw invalid
  return name
}

/** 拼接父路径与名称，两者都会先校验。 */
export function childPath(parent: string, name: string): string {
  const base = normalizeRelativePath(parent)
  const safeName = validateName(name)
  return base === '' ? safeName : `${base}/${safeName}`
}

/** 存储根的上一级为空字符串。 */
export function parentPath(relativePath: string): string {
  const normalized = normalizeRelativePath(relativePath)
  const index = normalized.lastIndexOf('/')
  return index < 0 ? '' : normalized.slice(0, index)
}

/**
 * 存储根目录：必须是服务器绝对路径；允许 `/` 表示整个文件系统，
 * 其余部分按相对路径规则校验（不允许 `..` 逃逸）。
 */
export function normalizeRootPath(root: string): string {
  if (!root.startsWith('/')) {
    throw new FilesPathError(
      'PATH_INVALID',
      '请填写服务器上的存储根目录，例如 /home/user/share；填 / 表示整个文件系统。',
    )
  }
  const rest = normalizeRelativePath(root.replace(/^\/+/, '').replace(/\/+$/, ''))
  return rest === '' ? '/' : `/${rest}`
}

/** 拼接服务器完整路径；相对路径必须先归一化。 */
export function fullPath(root: string, relativePath: string): string {
  const safeRoot = normalizeRootPath(root)
  const relative = normalizeRelativePath(relativePath)
  if (relative === '') return safeRoot
  return safeRoot === '/' ? `/${relative}` : `${safeRoot}/${relative}`
}

/** 上传过程的临时文件；列目录时对用户隐藏。 */
export function isTemporaryName(name: string): boolean {
  return TEMP_NAME.test(name)
}
