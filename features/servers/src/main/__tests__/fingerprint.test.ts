import { describe, expect, it } from 'vitest'
import {
  describeFingerprintMismatch,
  FilesFingerprintError,
  fingerprintFromHex,
  matchesFingerprint,
  normalizeFingerprint,
} from '../fingerprint'

// 真机 192.168.1.7 上实测：ssh2 给 64 位 hex，旧配置里是不带 = 的 base64。
const REAL_BASE64_NO_PAD = '8S15UrwqEmpDHH0R7HgIDGa4ZduZ5maA9dhPca3dxk8'
const REAL_HEX = Buffer.from(`${REAL_BASE64_NO_PAD}=`, 'base64').toString('hex')
const REAL_CONFIG = `SHA256:${REAL_BASE64_NO_PAD}`

describe('fingerprintFromHex', () => {
  it('64 位十六进制 → 旧版 SHA256:base64（不带填充）', () => {
    expect(fingerprintFromHex(REAL_HEX)).toBe(`SHA256:${REAL_BASE64_NO_PAD}`)
  })

  it('拒绝非 SHA256 长度的十六进制', () => {
    expect(() => fingerprintFromHex('f12d79')).toThrow(FilesFingerprintError)
    expect(() => fingerprintFromHex('z'.repeat(64))).toThrow(FilesFingerprintError)
  })
})

describe('normalizeFingerprint', () => {
  it('十六进制、带填充 base64、旧配置三种写法归一化一致', () => {
    const fromHex = normalizeFingerprint(REAL_HEX)
    const fromPadded = normalizeFingerprint(`SHA256:${REAL_BASE64_NO_PAD}=`)
    const fromConfig = normalizeFingerprint(REAL_CONFIG)
    expect(fromHex).toBe(fromConfig)
    expect(fromPadded).toBe(fromConfig)
  })

  it('拒绝空值与非法 base64', () => {
    for (const value of ['', 'SHA256:', 'SHA256:not base64', 'md5:abc']) {
      expect(() => normalizeFingerprint(value)).toThrow(FilesFingerprintError)
    }
  })
})

describe('matchesFingerprint', () => {
  it('真机指纹与旧配置匹配', () => {
    expect(matchesFingerprint(REAL_CONFIG, REAL_HEX)).toBe(true)
    expect(matchesFingerprint(REAL_CONFIG, `SHA256:${REAL_BASE64_NO_PAD}=`)).toBe(true)
  })

  it('指纹不一致不静默放行', () => {
    const other = 'SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
    expect(matchesFingerprint(REAL_CONFIG, other)).toBe(false)
    expect(matchesFingerprint(REAL_CONFIG, 'not-a-fingerprint')).toBe(false)
  })

  it('不匹配说明里回显实际指纹', () => {
    const message = describeFingerprintMismatch(REAL_HEX)
    expect(message).toContain(`SHA256:${REAL_BASE64_NO_PAD}`)
    expect(message).toContain('SSH 主机指纹不匹配')
  })
})
