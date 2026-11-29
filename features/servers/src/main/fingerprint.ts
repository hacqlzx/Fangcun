/**
 * SSH 主机指纹：旧版 `SHA256:<base64>` 与 ssh2 十六进制格式之间的归一化与比较。
 * 指纹不匹配必须直接拒绝，不做 TOFU 回退。
 */

import { type ServersErrorCode, serversErrorText } from '@fangcun/contracts'

const PREFIX = 'SHA256:'
const HEX_SHA256 = /^[0-9a-f]{64}$/i
const BASE64_BODY = /^[A-Za-z0-9+/]{43}=?$/

/** 指纹格式非法时抛出，外部统一映射为 CONFIG_INVALID。 */
export class FilesFingerprintError extends Error {
  readonly code: ServersErrorCode

  constructor() {
    super(serversErrorText.CONFIG_INVALID)
    this.name = 'FilesFingerprintError'
    this.code = 'CONFIG_INVALID'
  }
}

/** 去掉 base64 尾部填充：旧版 .NET 指纹不带 `=`，ssh2 的十六进制转换结果带。 */
function trimPadding(base64: string): string {
  return base64.replace(/=+$/, '')
}

/** ssh2 `hostHash: 'sha256'` 给的是 64 位十六进制，转成旧版 `SHA256:<base64>` 格式。 */
export function fingerprintFromHex(hex: string): string {
  if (!HEX_SHA256.test(hex)) throw new FilesFingerprintError()
  return `${PREFIX}${trimPadding(Buffer.from(hex, 'hex').toString('base64'))}`
}

/** 规范化为 `SHA256:<base64 无填充>`；接受旧配置、十六进制与裸 base64。 */
export function normalizeFingerprint(value: string): string {
  const raw = value.trim()
  if (HEX_SHA256.test(raw)) return fingerprintFromHex(raw)

  const body = raw.startsWith(PREFIX) ? raw.slice(PREFIX.length) : raw
  const normalized = trimPadding(body)
  if (normalized === '' || !BASE64_BODY.test(body) || normalized.length !== 43) {
    throw new FilesFingerprintError()
  }
  return `${PREFIX}${normalized}`
}

/** 指纹比对：两端都规范化后逐字符比较，避免格式差异变成「静默放行」。 */
export function matchesFingerprint(stored: string, observed: string): boolean {
  try {
    return normalizeFingerprint(stored) === normalizeFingerprint(observed)
  } catch {
    return false
  }
}

/** 不匹配时给用户的可读说明（旧文案保留实际指纹）。 */
export function describeFingerprintMismatch(observed: string): string {
  const actual = normalizeFingerprint(observed)
  return `SSH 主机指纹不匹配，连接已拒绝。收到 ${actual}。请核对服务器身份。`
}
