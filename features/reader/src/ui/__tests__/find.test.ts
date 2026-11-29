import { describe, expect, it } from 'vitest'
import { findTextMatches } from '../find'

describe('文档内查找偏移', () => {
  it('忽略大小写并返回不重叠的匹配', () => {
    expect(findTextMatches('Hello hello HELLO', 'hello')).toEqual([
      { start: 0, end: 5 },
      { start: 6, end: 11 },
      { start: 12, end: 17 },
    ])
    expect(findTextMatches('aaa', 'aa')).toEqual([{ start: 0, end: 2 }])
  })

  it('中文与正则特殊字符按字面匹配', () => {
    expect(findTextMatches('支持加粗文本', '加粗')).toEqual([{ start: 2, end: 4 }])
    expect(findTextMatches('a.b.c', '.')).toEqual([
      { start: 1, end: 2 },
      { start: 3, end: 4 },
    ])
  })

  it('空查询与无匹配返回空列表，并遵守上限', () => {
    expect(findTextMatches('abc', '')).toEqual([])
    expect(findTextMatches('abc', 'z')).toEqual([])
    expect(findTextMatches('aaaa', 'a', 2)).toHaveLength(2)
  })

  it('大小写转换改变长度时退回区分大小写，避免偏移错位', () => {
    expect(findTextMatches('İstanbul', 'i')).toEqual([])
    expect(findTextMatches('İstanbul', 'İ')).toEqual([{ start: 0, end: 1 }])
  })
})
