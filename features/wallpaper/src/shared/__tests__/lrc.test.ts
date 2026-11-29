import type { WallpaperLyricLine } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  contextWindow,
  filterLyricLines,
  findLineIndex,
  isSignatureLine,
  mergeLyricLines,
  parseLrc,
  wordFillRatio,
} from '../lrc'

describe('isSignatureLine', () => {
  it('过滤作词/作曲/编曲中英文署名行', () => {
    expect(isSignatureLine('作词：张三')).toBe(true)
    expect(isSignatureLine('作曲: 李四')).toBe(true)
    expect(isSignatureLine('Lyrics: Someone')).toBe(true)
    expect(isSignatureLine('Producer：X')).toBe(true)
    expect(isSignatureLine('晴天')).toBe(false)
  })
})

describe('parseLrc', () => {
  it('解析时间戳、排序并计算行时长', () => {
    const lines = parseLrc('[00:20.00]第二行\n[00:10.50]第一行\n')
    expect(lines.map((line) => line.text)).toEqual(['第一行', '第二行'])
    expect(lines[0]?.timeMs).toBe(10_500)
    expect(lines[0]?.durationMs).toBe(9500)
    expect(lines[1]?.durationMs).toBe(0)
  })

  it('多时间戳展开、同时间合并为「 / 」、空行与无标签行丢弃', () => {
    const lines = parseLrc('[00:01.00][00:05.00]重复\n[00:05.00]后续\n\n没有标签')
    const at1 = lines.find((line) => line.timeMs === 1000)
    const at5 = lines.find((line) => line.timeMs === 5000)
    expect(at1?.text).toBe('重复')
    expect(at5?.text).toBe('重复 / 后续')
  })

  it('offset 生效并夹紧到 0', () => {
    const lines = parseLrc('[offset:-500]\n[00:01.00]甲\n[00:02.00]乙\n')
    expect(lines[0]?.timeMs).toBe(500)
    expect(lines[1]?.timeMs).toBe(1500)

    const clamped = parseLrc('[offset:-1000000]\n[00:01.00]甲')
    // 超过 ±600 s 的 offset 被忽略，时间保持不变
    expect(clamped[0]?.timeMs).toBe(1000)
  })

  it('过滤署名行与「歌名 - 歌手」标题行', () => {
    const lines = parseLrc(
      '[00:00.00]晴天 - 周杰伦\n[00:01.00]作词：张三\n[00:02.00]故事的小黄花',
      {
        title: '晴天',
        artist: '周杰伦',
      },
    )
    expect(lines.map((line) => line.text)).toEqual(['故事的小黄花'])
  })

  it('支持毫秒三位与冒号分隔写法', () => {
    const lines = parseLrc('[00:01.234]甲\n[00:02:050]乙')
    expect(lines[0]?.timeMs).toBe(1234)
    expect(lines[1]?.timeMs).toBe(2050)
  })
})

describe('filterLyricLines', () => {
  it('过滤署名行与「歌名 - 歌手」标题行，保留正文', () => {
    const lines = parseLrc('[00:00.00]晴天 - 周杰伦\n[00:01.00]作词：张三\n[00:02.00]故事的小黄花')
    const filtered = filterLyricLines(lines, { title: '晴天', artist: '周杰伦' })
    expect(filtered.map((line) => line.text)).toEqual(['故事的小黄花'])
  })

  it('QRC 首行标题同样被过滤', () => {
    const lines = [
      { timeMs: 0, durationMs: 500, text: '晴天 - 周杰伦 (Jay Chou)', words: [] },
      { timeMs: 500, durationMs: 500, text: '故事的小黄花', words: [] },
    ]
    expect(
      filterLyricLines(lines, { title: '晴天', artist: '周杰伦' }).map((line) => line.text),
    ).toEqual(['故事的小黄花'])
  })
})

describe('mergeLyricLines', () => {
  const lrc: WallpaperLyricLine[] = [{ timeMs: 1000, durationMs: 500, text: '行歌词', words: [] }]
  const words: WallpaperLyricLine[] = [
    {
      timeMs: 1000,
      durationMs: 500,
      text: '逐字',
      words: [
        { text: '逐', startMs: 1000, durationMs: 200 },
        { text: '字', startMs: 1200, durationMs: 300 },
      ],
    },
  ]

  it('逐字有效时优先；无效时回退行歌词', () => {
    expect(mergeLyricLines(lrc, words)).toEqual(words)
    expect(mergeLyricLines(lrc, null)).toEqual(lrc)
    expect(mergeLyricLines(lrc, [{ ...words[0]!, words: [] }])).toEqual(lrc)
  })
})

describe('findLineIndex / wordFillRatio / contextWindow', () => {
  const lines = parseLrc('[00:01.00]甲\n[00:03.00]乙\n[00:05.00]丙\n[00:07.00]丁')

  it('二分查找当前行，未到第一行返回 -1', () => {
    expect(findLineIndex(lines, 500)).toBe(-1)
    expect(findLineIndex(lines, 1000)).toBe(0)
    expect(findLineIndex(lines, 4999)).toBe(1)
    expect(findLineIndex(lines, 9000)).toBe(3)
  })

  it('逐字比例线性插值并夹紧', () => {
    const line: WallpaperLyricLine = {
      timeMs: 0,
      durationMs: 1000,
      text: '你好',
      words: [
        { text: '你', startMs: 0, durationMs: 500 },
        { text: '好', startMs: 500, durationMs: 500 },
      ],
    }
    expect(wordFillRatio(250, line.words[0]!)).toBe(0.5)
    expect(wordFillRatio(900, line.words[1]!)).toBe(0.8)
    expect(wordFillRatio(2000, line.words[1]!)).toBe(1)
    expect(wordFillRatio(-100, line.words[0]!)).toBe(0)
  })

  it('上下文窗口取前后最多 3 行', () => {
    const window = contextWindow(lines, 2, 3)
    expect(window.map((item) => item.offset)).toEqual([-2, -1, 0, 1])
    const edge = contextWindow(lines, 0, 3)
    expect(edge.map((item) => item.offset)).toEqual([0, 1, 2, 3])
  })
})
