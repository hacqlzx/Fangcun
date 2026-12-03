/** Base64 / URL 纯逻辑单测：UTF-8 编解码、URI 组件语义与参数解析边界。 */

import { describe, expect, it } from 'vitest'
import {
  convertText,
  decodeBase64,
  decodeUrlComponent,
  encodeBase64,
  encodeUrlComponent,
  parseUrlParams,
} from '../base64-url'

describe('Base64', () => {
  it('ASCII 结果与常规 Base64 一致', () => {
    expect(encodeBase64('hello')).toBe('aGVsbG8=')
    expect(decodeBase64('aGVsbG8=')).toEqual({ output: 'hello', error: null })
  })

  it('中文、符号与 emoji 可原样往返', () => {
    const text = '方寸工具 · 本地处理 ✨😀'
    expect(decodeBase64(encodeBase64(text))).toEqual({ output: text, error: null })
  })

  it('解码时忽略换行与空格，也接受省略 padding', () => {
    expect(decodeBase64('aGVs\nbG8=')).toEqual({ output: 'hello', error: null })
    expect(decodeBase64('aGVsbG8')).toEqual({ output: 'hello', error: null })
  })

  it('非法字符与错误 padding 给出可读错误', () => {
    expect(decodeBase64('aGVsbG8*').error).toContain('Base64')
    expect(decodeBase64('YQ=').error).toContain('padding')
    expect(decodeBase64('Y').error).toContain('padding')
    expect(decodeBase64('YQ===').error).toContain('padding')
  })

  it('非 UTF-8 字节给出明确错误而不是乱码', () => {
    expect(decodeBase64('/w==').error).toContain('UTF-8')
  })

  it('空白输入保持空结果', () => {
    expect(decodeBase64('  \n ')).toEqual({ output: '', error: null })
    expect(convertText('', 'base64', 'encode')).toEqual({ output: '', error: null })
  })
})

describe('URL 编解码', () => {
  it('空格、中文、&、?、+ 编码后可还原', () => {
    const text = '方寸 工具 & ? + /#'
    const encoded = encodeUrlComponent(text)
    expect(encoded.error).toBeNull()
    expect(encoded.output).toContain('%20')
    expect(encoded.output).toContain('%2B')
    expect(decodeUrlComponent(encoded.output)).toEqual({ output: text, error: null })
  })

  it('+ 在 URL 编解码中保持为加号', () => {
    expect(encodeUrlComponent('a+b').output).toBe('a%2Bb')
    expect(decodeUrlComponent('a%2Bb')).toEqual({ output: 'a+b', error: null })
    expect(decodeUrlComponent('a+b')).toEqual({ output: 'a+b', error: null })
  })

  it('无效 % 编码给出提示且不抛异常', () => {
    expect(decodeUrlComponent('%E4%B8').error).toContain('URL')
    expect(decodeUrlComponent('%ZZ').error).toContain('%')
  })

  it('孤立代理项无法编码时返回错误', () => {
    expect(encodeUrlComponent('\ud800').error).toContain('URL')
  })
})

describe('parseUrlParams', () => {
  it('解析完整 URL，保留重复键顺序与空值', () => {
    expect(parseUrlParams('https://example.com/search?q=方寸&tag=a&tag=b&empty=')).toEqual({
      ok: true,
      params: [
        { key: 'q', value: '方寸' },
        { key: 'tag', value: 'a' },
        { key: 'tag', value: 'b' },
        { key: 'empty', value: '' },
      ],
    })
  })

  it('裸 query 可带或不带问号，并忽略 fragment', () => {
    const expected = { ok: true, params: [{ key: 'q', value: 'fangcun' }] }
    expect(parseUrlParams('q=fangcun')).toEqual(expected)
    expect(parseUrlParams('?q=fangcun#section')).toEqual(expected)
  })

  it('按 query 语义把 + 还原成空格并解码 percent 编码', () => {
    expect(parseUrlParams('?q=a+b&name=%E6%96%B9%E5%AF%B8')).toEqual({
      ok: true,
      params: [
        { key: 'q', value: 'a b' },
        { key: 'name', value: '方寸' },
      ],
    })
  })

  it('空输入返回空列表，完整 URL 非法时报错', () => {
    expect(parseUrlParams('   ')).toEqual({ ok: true, params: [] })
    const invalid = parseUrlParams('https://exa mple.com/?a=1')
    expect(invalid.ok).toBe(false)
    if (invalid.ok) return
    expect(invalid.error).toContain('URL')
  })
})
