import { describe, expect, it } from 'vitest'
import { decodeHtmlEntities, decodeQrc, parseQrc, WallpaperPayloadError } from '../qrc'

describe('parseQrc', () => {
  it('解析行与逐字，应用 offset，过滤非法行', () => {
    const decoded = [
      '<Lyric_1 LyricType="1" LyricContent="',
      '[offset:100]',
      '[1000,500]你(1000,200)好(1200,300)',
      '\\n',
      '[2000,400]世(2000,200)界(2200,200)',
      '\\n',
      '[3000,0]时长为零被丢弃',
      '\\n',
      '[4000,300]尾(4500,100)越界被丢弃',
      '\\n',
      '[5000,300]残(5000,100)余(5600,100)顺序错被丢弃',
      '\\n',
      '[6000,300]干净(6000,100)',
      '\\n',
      '[7000,300]带尾巴(7000,100) 多余内容',
      '" />',
    ]
      .join('')
      .replaceAll('\\n', '\n')

    const lines = parseQrc(decoded)
    expect(lines).toHaveLength(3)
    expect(lines[0]?.timeMs).toBe(1100)
    expect(lines[0]?.text).toBe('你好')
    expect(lines[0]?.words.map((word) => word.startMs)).toEqual([1100, 1300])
    expect(lines[2]?.timeMs).toBe(6100)
  })

  it('只取 LyricContent 属性并做 HTML 实体解码', () => {
    const decoded = `<Lyric_1 LyricContent="[0,500]A&amp;B(0,500)" other="ignored" />`
    const lines = parseQrc(decoded)
    expect(lines[0]?.text).toBe('A&B')
  })

  it('offset 超过 600 秒被忽略', () => {
    const lines = parseQrc('[offset:900000]\n[1000,500]甲(1000,500)')
    expect(lines[0]?.timeMs).toBe(1000)
  })

  it('相同时间行去重且按时间排序', () => {
    const lines = parseQrc(
      '[2000,100]乙(2000,100)\n[1000,100]甲(1000,100)\n[1000,100]重复(1000,100)',
    )
    expect(lines.map((line) => line.text)).toEqual(['甲', '乙'])
  })

  it('没有 LyricContent 时直接按原文本解析', () => {
    const lines = parseQrc('[0,100]轻(0,100)')
    expect(lines[0]?.text).toBe('轻')
  })
})

describe('decodeHtmlEntities', () => {
  it('命名与数字实体', () => {
    expect(decodeHtmlEntities('&amp;&lt;&gt;&quot;&#39;')).toBe('&<>"\'')
    expect(decodeHtmlEntities('&#20320;&#x597D;')).toBe('你好')
    expect(decodeHtmlEntities('&unknown;')).toBe('&unknown;')
  })
})

describe('decodeQrc 输入校验', () => {
  it('空/非十六进制长度/超长都拒绝', () => {
    expect(() => decodeQrc('')).toThrow(WallpaperPayloadError)
    expect(() => decodeQrc('abc')).toThrow(WallpaperPayloadError)
    expect(() => decodeQrc('z'.repeat(16))).toThrow()
  })
})
