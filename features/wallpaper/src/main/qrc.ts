/**
 * QRC 逐字歌词解码：3DES-ECB 逐块解密 + zlib 解压 + XML 属性提取 + 越界校验。
 * 不支持的行 / 字直接丢弃，任一校验失败只影响该行。
 */

import { inflateRawSync, inflateSync } from 'node:zlib'
import type { WallpaperLyricLine, WallpaperWord } from '@fangcun/contracts'
import { createTripleDesDecryptor } from './des'

/** QRC 的 24 字节密钥与旧实现一致；DES 变体逐字节移植自旧仓库。 */
const QRC_KEY = Buffer.from('!@#)(*$%123ZXC!@!@#)(NHL', 'ascii')
const decryptBlock = createTripleDesDecryptor(QRC_KEY)
const MAX_HEX_LENGTH = 2_000_000
const MAX_TEXT_BYTES = 2_000_000
const MAX_LINE_START_MS = 86_400_000
const MAX_LINE_DURATION_MS = 600_000
const MAX_OFFSET_MS = 600_000

/** QRC 密文非法（长度、解压或编码）时抛出；调用方回退到行歌词。 */
export class WallpaperPayloadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WallpaperPayloadError'
  }
}

/** QRC 十六进制密文 → XML 文本（3DES-ECB 逐块解密 + zlib 解压 + 严格 UTF-8）。 */
export function decodeQrc(hex: string): string {
  if (hex === '' || hex.length > MAX_HEX_LENGTH || hex.length % 16 !== 0) {
    throw new WallpaperPayloadError('Invalid QRC payload size')
  }
  const input = Buffer.from(hex, 'hex')
  const decrypted = Buffer.alloc(input.byteLength)
  for (let offset = 0; offset < input.byteLength; offset += 8) {
    const block = input.subarray(offset, offset + 8)
    decrypted.set(decryptBlock(block), offset)
  }

  let inflated: Buffer
  try {
    inflated = inflateSync(decrypted, { maxOutputLength: MAX_TEXT_BYTES })
  } catch {
    try {
      inflated = inflateRawSync(decrypted, { maxOutputLength: MAX_TEXT_BYTES })
    } catch {
      throw new WallpaperPayloadError('Invalid QRC payload')
    }
  }
  if (inflated.byteLength > MAX_TEXT_BYTES)
    throw new WallpaperPayloadError('QRC text exceeds limit')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(inflated)
  } catch {
    throw new WallpaperPayloadError('QRC text is not valid UTF-8')
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
}

/** 只做 HTML 实体解码，不解析 XML 实体（旧实现同样如此）。 */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? whole
  })
}

/** 解析解码后的 QRC 文本：只取 LyricContent 属性，逐行/逐字校验越界与顺序。 */
export function parseQrc(decoded: string): WallpaperLyricLine[] {
  const attribute = /LyricContent="([\s\S]*?)"/.exec(decoded)
  const content = decodeHtmlEntities(attribute?.[1] ?? decoded)

  const offsetMatch = /\[offset:([+-]?\d+)\]/i.exec(content)
  const parsedOffset = offsetMatch?.[1] === undefined ? 0 : Number.parseInt(offsetMatch[1], 10)
  const offset =
    Number.isFinite(parsedOffset) && Math.abs(parsedOffset) <= MAX_OFFSET_MS ? parsedOffset : 0

  const lines: WallpaperLyricLine[] = []
  const linePattern = /\[(\d+),(\d+)\]([^\r\n]*)/g
  for (const lineMatch of content.matchAll(linePattern)) {
    const start = Number.parseInt(lineMatch[1] ?? '', 10)
    const duration = Number.parseInt(lineMatch[2] ?? '', 10)
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(duration) ||
      start > MAX_LINE_START_MS ||
      duration <= 0 ||
      duration > MAX_LINE_DURATION_MS
    ) {
      continue
    }

    const body = lineMatch[3] ?? ''
    const words: WallpaperWord[] = []
    let valid = true
    let consumed = 0
    let previousWordStart = -1
    const wordPattern = /(.*?)\((\d+),(\d+)\)/g
    for (const wordMatch of body.matchAll(wordPattern)) {
      const wordStart = Number.parseInt(wordMatch[2] ?? '', 10)
      const wordDuration = Number.parseInt(wordMatch[3] ?? '', 10)
      if (
        !Number.isFinite(wordStart) ||
        !Number.isFinite(wordDuration) ||
        wordStart < start ||
        wordStart + wordDuration > start + duration + 100 ||
        wordDuration < 0 ||
        wordStart < previousWordStart
      ) {
        valid = false
        break
      }
      consumed = wordMatch.index + wordMatch[0].length
      previousWordStart = wordStart
      words.push({
        text: wordMatch[1] ?? '',
        startMs: Math.max(0, wordStart + offset),
        durationMs: wordDuration,
      })
    }

    const text = words.map((word) => word.text).join('')
    const trailing = body.slice(consumed)
    if (valid && words.length > 0 && text.trim() !== '' && trailing.trim() === '') {
      lines.push({
        timeMs: Math.max(0, start + offset),
        durationMs: duration,
        text,
        words,
      })
    }
  }

  const sorted = lines.sort((left, right) => left.timeMs - right.timeMs)
  const unique: WallpaperLyricLine[] = []
  for (const line of sorted) {
    const previous = unique[unique.length - 1]
    if (previous !== undefined && previous.timeMs === line.timeMs) continue
    unique.push(line)
  }
  return unique
}

/** 密文 → 逐字歌词的便捷入口。 */
export function decodeAndParseQrc(hex: string): WallpaperLyricLine[] {
  return parseQrc(decodeQrc(hex))
}
