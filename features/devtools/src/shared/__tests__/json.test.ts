/** JSON 查看器纯逻辑单测：解析定位、排序、序列化、转义、统计与路径。 */

import { describe, expect, it } from 'vitest'
import {
  byteLength,
  collectStats,
  copyValueText,
  countLines,
  escapeNonAscii,
  formatBytes,
  nodePath,
  parseJson,
  serializeJson,
  sortKeysDeep,
} from '../json'

describe('parseJson', () => {
  it('解析合法 JSON', () => {
    const result = parseJson('{"a": [1, true, null]}')
    expect(result).toEqual({ ok: true, value: { a: [1, true, null] } })
  })

  it('把解析错误换算成行列号', () => {
    const result = parseJson('{\n  "a": ,\n}')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.line).toBe(2)
    expect(result.error.column).toBeGreaterThan(1)
    expect(result.error.message).not.toBe('')
  })

  it('提前结束时给出可读提示', () => {
    const result = parseJson('{"a": 1')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.message).toContain('提前结束')
  })
})

describe('sortKeysDeep', () => {
  it('递归排序对象键且保持数组顺序', () => {
    expect(sortKeysDeep({ b: 1, a: { d: 2, c: 3 }, list: [3, 1, 2] })).toEqual({
      a: { c: 3, d: 2 },
      b: 1,
      list: [3, 1, 2],
    })
  })

  it('不把 __proto__ 当成原型赋值', () => {
    const value = JSON.parse('{"__proto__": {"polluted": true}, "a": 1}') as Record<string, unknown>
    const sorted = sortKeysDeep(value as never) as Record<string, unknown>
    expect(Object.getPrototypeOf(sorted)).toBe(Object.prototype)
    expect(Object.keys(sorted)).toContain('__proto__')
  })
})

describe('serializeJson', () => {
  const value = { name: '方寸', count: 2, ok: true }

  it('按缩进与排序输出', () => {
    expect(serializeJson(value, { indent: '2', sortKeys: true, escapeUnicode: false })).toBe(
      '{\n  "count": 2,\n  "name": "方寸",\n  "ok": true\n}',
    )
  })

  it('压缩时忽略缩进', () => {
    expect(serializeJson(value, { indent: '4', sortKeys: true, escapeUnicode: false }, true)).toBe(
      '{"count":2,"name":"方寸","ok":true}',
    )
  })

  it('转义非 ASCII', () => {
    expect(
      serializeJson({ name: '方寸' }, { indent: '2', sortKeys: false, escapeUnicode: true }, true),
    ).toBe('{"name":"\\u65b9\\u5bf8"}')
  })
})

describe('escapeNonAscii', () => {
  it('逐码元转义中文与代理对', () => {
    expect(escapeNonAscii('中😀')).toBe('\\u4e2d\\ud83d\\ude00')
    expect(escapeNonAscii('plain')).toBe('plain')
  })
})

describe('collectStats', () => {
  it('统计节点、深度与容器个数', () => {
    const stats = collectStats({ a: [1, { b: 2 }], c: true })
    expect(stats).toEqual({ nodes: 6, depth: 4, objects: 2, arrays: 1 })
  })

  it('空容器深度为 1', () => {
    expect(collectStats([])).toEqual({ nodes: 1, depth: 1, objects: 0, arrays: 1 })
  })
})

describe('nodePath', () => {
  it('普通键、特殊键与数组下标', () => {
    expect(nodePath('$', 'server')).toBe('$.server')
    expect(nodePath('$', 'a.b')).toBe('$["a.b"]')
    expect(nodePath('$.list', 3)).toBe('$.list[3]')
  })
})

describe('copyValueText', () => {
  it('字符串去掉引号，容器保留格式化结果', () => {
    expect(copyValueText('hello')).toBe('hello')
    expect(copyValueText(null)).toBe('null')
    expect(copyValueText({ a: 1 })).toBe('{\n  "a": 1\n}')
  })
})

describe('measure helpers', () => {
  it('格式化字节数', () => {
    expect(formatBytes(608)).toBe('608 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(2048)).toBe('2.0 KB')
  })

  it('按 UTF-8 统计字节与行数', () => {
    expect(byteLength('中')).toBe(3)
    expect(countLines('a\nb')).toBe(2)
    expect(countLines('')).toBe(1)
  })
})
