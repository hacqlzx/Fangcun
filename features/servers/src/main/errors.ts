/**
 * 服务器功能的错误映射：ssh2 / SFTP / 本地文件错误统一成稳定错误码。
 * 对外只暴露 code、中文文案与可选 detail，不泄漏底层堆栈。
 */

import { type ServersError, type ServersErrorCode, serversErrorText } from '@fangcun/contracts'

/** 功能内部统一错误：对外只暴露稳定 code + 中文文案 + 可选 detail。 */
export class ServersOperationError extends Error {
  readonly code: ServersErrorCode
  readonly detail: string | undefined

  constructor(code: ServersErrorCode, detail?: string) {
    super(detail ?? serversErrorText[code])
    this.name = 'ServersOperationError'
    this.code = code
    this.detail = detail
  }

  toServersError(): ServersError {
    return {
      code: this.code,
      message: serversErrorText[this.code],
      ...(this.detail === undefined ? {} : { detail: this.detail }),
    }
  }
}

/** 提取内部错误码；非本模块错误统一 UNKNOWN。 */
export function codeOf(error: unknown): ServersErrorCode {
  return error instanceof ServersOperationError ? error.code : 'UNKNOWN'
}

interface SshErrorLike {
  level?: unknown
  code?: unknown
  message?: unknown
  errno?: unknown
}

function isAbort(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name
  return name === 'AbortError' || name === 'CanceledError' || name === 'OperationCanceledError'
}

/**
 * ssh2 / SFTP 错误 → 稳定 code。SFTP 状态码：2 不存在、3 无权限、4 失败、8 不支持。
 * 指纹错误由会话层自己构造，这里也兜底识别。
 */
export function mapSshError(error: unknown): ServersOperationError {
  if (error instanceof ServersOperationError) return error
  if (isAbort(error)) return new ServersOperationError('CANCELLED')

  const err = (error ?? {}) as SshErrorLike
  const message = typeof err.message === 'string' ? err.message : ''

  if (/fingerprint|host verification/i.test(message)) {
    return new ServersOperationError('HOST_KEY_MISMATCH')
  }
  if (/no passphrase given|bad passphrase|incorrect passphrase/i.test(message)) {
    return new ServersOperationError('PRIVATE_KEY_PASSPHRASE_REQUIRED')
  }
  if (/cannot parse privatekey|unsupported key format|invalid private key/i.test(message)) {
    return new ServersOperationError('PRIVATE_KEY_INVALID')
  }
  if (/all configured authentication methods failed|authentication/i.test(message)) {
    return new ServersOperationError('AUTH_FAILED')
  }
  if (err.level === 'client-authentication') return new ServersOperationError('AUTH_FAILED')
  if (err.level === 'client-timeout' || /timed out|timeout/i.test(message)) {
    return new ServersOperationError('TIMEOUT')
  }
  if (
    err.level === 'client-socket' ||
    /ECONNREFUSED|ECONNRESET|EPIPE|socket hang up/i.test(message)
  ) {
    return new ServersOperationError('CONNECTION_LOST')
  }

  if (typeof err.code === 'number') {
    if (err.code === 2) return new ServersOperationError('NOT_FOUND')
    if (err.code === 3) return new ServersOperationError('PERMISSION_DENIED')
    if (err.code === 4 && /exist/i.test(message)) return new ServersOperationError('ALREADY_EXISTS')
    if (err.code === 8) return new ServersOperationError('UNKNOWN', message || undefined)
  }

  const errno = typeof err.errno === 'string' ? err.errno : ''
  if (errno === 'ENOENT') return new ServersOperationError('NOT_FOUND')
  if (errno === 'EACCES' || errno === 'EPERM') return new ServersOperationError('PERMISSION_DENIED')
  if (errno === 'EEXIST') return new ServersOperationError('ALREADY_EXISTS')

  return new ServersOperationError('UNKNOWN', message || undefined)
}

/** 本地文件错误（上传前校验）单独映射，避免把本地路径问题说成远端错误。 */
export function mapLocalFsError(error: unknown): ServersOperationError {
  if (error instanceof ServersOperationError) return error
  if (isAbort(error)) return new ServersOperationError('CANCELLED')
  const errno = (error as { code?: unknown } | null)?.code
  if (errno === 'ENOENT') return new ServersOperationError('NOT_FOUND', '本地文件不存在')
  if (errno === 'EACCES' || errno === 'EPERM') {
    return new ServersOperationError('PERMISSION_DENIED', '没有权限读取本地文件')
  }
  return new ServersOperationError('UNKNOWN', (error as { message?: string } | null)?.message)
}
