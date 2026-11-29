/**
 * 文本解码：BOM 优先（UTF-32 / UTF-8 / UTF-16），无 BOM 先严格 UTF-8、
 * 失败回退 GB18030；解码后再用控制字符判定二进制。
 * 纯函数，不依赖 Electron，供主进程侧的预览与阅读器共用。
 */

export type TextDecodeErrorCode = 'NOT_TEXT' | 'TOO_LARGE'

/** 文本解码失败：code 直接交给调用方映射成各自的业务错误。 */
export class TextDecodeError extends Error {
  readonly code: TextDecodeErrorCode

  constructor(code: TextDecodeErrorCode) {
    super(code)
    this.name = 'TextDecodeError'
    this.code = code
  }
}

export interface DecodedText {
  readonly content: string
  readonly encodingName: string
  readonly byteCount: number
}

/** 只允许常见可读控制字符，其余（NUL 等）视为二进制。 */
function hasBinaryControl(content: string): boolean {
  for (const char of content) {
    const code = char.codePointAt(0) ?? 0
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

interface Bom {
  readonly encoding: string
  readonly name: string
  readonly bytes: number
}

const BOMS: readonly Bom[] = [
  { encoding: 'utf-32le', name: 'UTF-32 LE', bytes: 4 },
  { encoding: 'utf-32be', name: 'UTF-32 BE', bytes: 4 },
  { encoding: 'utf-8', name: 'UTF-8', bytes: 3 },
  { encoding: 'utf-16le', name: 'UTF-16 LE', bytes: 2 },
  { encoding: 'utf-16be', name: 'UTF-16 BE', bytes: 2 },
]

function detectBom(bytes: Uint8Array): Bom | null {
  const [b0, b1, b2, b3] = bytes
  if (b0 === 0xff && b1 === 0xfe && b2 === 0x00 && b3 === 0x00) return BOMS[0] ?? null
  if (b0 === 0x00 && b1 === 0x00 && b2 === 0xfe && b3 === 0xff) return BOMS[1] ?? null
  if (b0 === 0xef && b1 === 0xbb && b2 === 0xbf) return BOMS[2] ?? null
  if (b0 === 0xff && b1 === 0xfe) return BOMS[3] ?? null
  if (b0 === 0xfe && b1 === 0xff) return BOMS[4] ?? null
  return null
}

function decodeUtf32(bytes: Uint8Array, littleEndian: boolean): string {
  if (bytes.byteLength % 4 !== 0) throw new TextDecodeError('NOT_TEXT')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let result = ''
  for (let offset = 0; offset < bytes.byteLength; offset += 4) {
    const codePoint = littleEndian ? view.getUint32(offset, true) : view.getUint32(offset, false)
    if (codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
      throw new TextDecodeError('NOT_TEXT')
    }
    result += String.fromCodePoint(codePoint)
  }
  return result
}

function decodeStrict(bytes: Uint8Array, encoding: string): string {
  if (encoding === 'utf-32le' || encoding === 'utf-32be') {
    return decodeUtf32(bytes, encoding === 'utf-32le')
  }
  return new TextDecoder(encoding, { fatal: true }).decode(bytes)
}

function decodeWithFallback(bytes: Uint8Array): { content: string; encodingName: string } {
  try {
    return { content: decodeStrict(bytes, 'utf-8'), encodingName: 'UTF-8' }
  } catch {
    // 无 BOM 的旧文本可能是 GBK/GB18030：严格解码，失败才算二进制。
  }
  try {
    return { content: decodeStrict(bytes, 'gb18030'), encodingName: 'GB18030' }
  } catch {
    throw new TextDecodeError('NOT_TEXT')
  }
}

/**
 * 文本解码：BOM 优先（UTF-32 / UTF-8 / UTF-16），无 BOM 先严格 UTF-8、
 * 失败回退 GB18030；解码后再用控制字符判定二进制（避免 UTF-16 的 NUL 误判）。
 * 超过 `maxBytes` 直接拒绝，避免把超大文件塞进渲染进程。
 */
export function decodeText(bytes: Uint8Array, maxBytes: number): DecodedText {
  if (bytes.byteLength > maxBytes) throw new TextDecodeError('TOO_LARGE')
  if (bytes.byteLength === 0) return { content: '', encodingName: 'UTF-8', byteCount: 0 }

  const bom = detectBom(bytes)
  if (bom !== null) {
    const body = bytes.subarray(bom.bytes)
    let content: string
    try {
      content = decodeStrict(body, bom.encoding)
    } catch {
      throw new TextDecodeError('NOT_TEXT')
    }
    if (hasBinaryControl(content)) throw new TextDecodeError('NOT_TEXT')
    return { content, encodingName: bom.name, byteCount: bytes.byteLength }
  }

  const decoded = decodeWithFallback(bytes)
  if (hasBinaryControl(decoded.content)) throw new TextDecodeError('NOT_TEXT')
  return {
    content: decoded.content,
    encodingName: decoded.encodingName,
    byteCount: bytes.byteLength,
  }
}
