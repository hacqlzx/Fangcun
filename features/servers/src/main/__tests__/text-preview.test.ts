import { describe, expect, it } from 'vitest'
import { decodeTextPreview, MAX_PREVIEW_BYTES, TextPreviewError } from '../text-preview'

const utf8 = (text: string) => new TextEncoder().encode(text)

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0)
  const merged = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    merged.set(part, offset)
    offset += part.byteLength
  }
  return merged
}

function expectCode(run: () => unknown, code: string) {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(TextPreviewError)
    expect((error as TextPreviewError).code).toBe(code)
    return
  }
  throw new Error('期望抛出错误')
}

describe('文本预览解码（旧检查 8-19）', () => {
  it('UTF-8 中文、CRLF 与 tab 原样往返', () => {
    const text = '中文\r\n\ttab 结尾'
    const preview = decodeTextPreview(utf8(text))
    expect(preview.content).toBe(text)
    expect(preview.encodingName).toBe('UTF-8')
    expect(preview.byteCount).toBe(utf8(text).byteLength)
  })

  it('空字节 → 空内容，不报错', () => {
    expect(decodeTextPreview(new Uint8Array()).content).toBe('')
  })

  it('识别并剔除 UTF-8 BOM', () => {
    const preview = decodeTextPreview(concat(new Uint8Array([0xef, 0xbb, 0xbf]), utf8('你好')))
    expect(preview.content).toBe('你好')
    expect(preview.encodingName).toBe('UTF-8')
    expect(preview.content).not.toContain('\uFEFF')
  })

  it('识别并剔除 UTF-16 LE / BE BOM', () => {
    const leBody = new Uint8Array(Buffer.from('你好', 'utf16le'))
    const le = decodeTextPreview(concat(new Uint8Array([0xff, 0xfe]), leBody))
    expect(le.content).toBe('你好')
    expect(le.encodingName).toBe('UTF-16 LE')

    const beBody = new Uint8Array(Buffer.from('你好', 'utf16le'))
    const swapped = new Uint8Array(beBody.byteLength)
    for (let index = 0; index < beBody.byteLength; index += 2) {
      swapped[index] = beBody[index + 1] ?? 0
      swapped[index + 1] = beBody[index] ?? 0
    }
    const be = decodeTextPreview(concat(new Uint8Array([0xfe, 0xff]), swapped))
    expect(be.content).toBe('你好')
    expect(be.encodingName).toBe('UTF-16 BE')
  })

  it('识别并剔除 UTF-32 LE / BE BOM', () => {
    const codePoint = 0x4f60 // 你
    const leBody = new Uint8Array([0x60, 0x4f, 0x00, 0x00])
    const le = decodeTextPreview(concat(new Uint8Array([0xff, 0xfe, 0x00, 0x00]), leBody))
    expect(le.content).toBe('你')
    expect(le.encodingName).toBe('UTF-32 LE')

    const beBody = new Uint8Array([0x00, 0x00, 0x4f, codePoint & 0xff ? 0x60 : 0x60])
    const be = decodeTextPreview(concat(new Uint8Array([0x00, 0x00, 0xfe, 0xff]), beBody))
    expect(be.content).toBe('你')
    expect(be.encodingName).toBe('UTF-32 BE')
  })

  it('GBK 中文经 GB18030 回退可读', () => {
    const gbk = new Uint8Array([0xd6, 0xd0, 0xce, 0xc4])
    const preview = decodeTextPreview(gbk)
    expect(preview.content).toBe('中文')
    expect(preview.encodingName).toBe('GB18030')
  })

  it('二进制（PNG 魔数）被拒', () => {
    expectCode(
      () => decodeTextPreview(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      'NOT_TEXT',
    )
  })

  it('畸形 BOM 被拒', () => {
    expectCode(() => decodeTextPreview(new Uint8Array([0xef, 0xbb, 0xbf, 0xff])), 'NOT_TEXT')
  })

  it('超过 1 MiB 被拒，恰好 1 MiB 可接受', () => {
    expectCode(
      () => decodeTextPreview(new Uint8Array(MAX_PREVIEW_BYTES + 1).fill(0x61)),
      'TOO_LARGE',
    )

    const preview = decodeTextPreview(new Uint8Array(MAX_PREVIEW_BYTES).fill(0x61))
    expect(preview.byteCount).toBe(MAX_PREVIEW_BYTES)
    expect(preview.content.length).toBe(MAX_PREVIEW_BYTES)
  })
})
