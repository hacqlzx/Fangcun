import { describe, expect, it } from 'vitest'
import { mapLocalFsError, mapSshError, ServersOperationError } from '../errors'

function codeOf(run: () => ServersOperationError): string {
  return run().code
}

describe('mapSshError', () => {
  it('认证、超时、断线分别归码', () => {
    expect(codeOf(() => mapSshError({ level: 'client-authentication' }))).toBe('AUTH_FAILED')
    expect(codeOf(() => mapSshError({ level: 'client-timeout' }))).toBe('TIMEOUT')
    expect(codeOf(() => mapSshError({ level: 'client-socket', message: 'ECONNRESET' }))).toBe(
      'CONNECTION_LOST',
    )
    expect(
      codeOf(() => mapSshError({ message: 'All configured authentication methods failed' })),
    ).toBe('AUTH_FAILED')
  })

  it('指纹错误单独识别', () => {
    expect(codeOf(() => mapSshError({ message: 'Host verification failed' }))).toBe(
      'HOST_KEY_MISMATCH',
    )
  })

  it('SFTP 状态码映射：2 不存在、3 无权限、4 已存在、8 不支持', () => {
    expect(codeOf(() => mapSshError({ code: 2 }))).toBe('NOT_FOUND')
    expect(codeOf(() => mapSshError({ code: 3 }))).toBe('PERMISSION_DENIED')
    expect(codeOf(() => mapSshError({ code: 4, message: 'File already exists' }))).toBe(
      'ALREADY_EXISTS',
    )
    expect(codeOf(() => mapSshError({ code: 8, message: 'Operation unsupported' }))).toBe('UNKNOWN')
  })

  it('取消与包装错误原样保留', () => {
    expect(codeOf(() => mapSshError({ name: 'AbortError' }))).toBe('CANCELLED')
    const original = new ServersOperationError('TOO_LARGE')
    expect(mapSshError(original)).toBe(original)
  })

  it('未知错误归 UNKNOWN 并保留 detail', () => {
    const mapped = mapSshError({ message: 'weird failure' })
    expect(mapped.code).toBe('UNKNOWN')
    expect(mapped.detail).toBe('weird failure')
  })
})

describe('mapLocalFsError', () => {
  it('本地文件不存在 / 无权限单独说明', () => {
    expect(mapLocalFsError({ code: 'ENOENT' }).code).toBe('NOT_FOUND')
    expect(mapLocalFsError({ code: 'ENOENT' }).detail).toBe('本地文件不存在')
    expect(mapLocalFsError({ code: 'EACCES' }).code).toBe('PERMISSION_DENIED')
  })

  it('取消不当作失败', () => {
    expect(mapLocalFsError({ name: 'AbortError' }).code).toBe('CANCELLED')
  })
})
