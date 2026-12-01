import { describe, expect, it } from 'vitest'
import { filterLogLines, logTimestamp } from '../format'

const now = new Date(2026, 11, 1, 12, 0, 0).getTime()

describe('日志时间解析', () => {
  it('ISO 时间按自带时区解析', () => {
    expect(logTimestamp('2026-12-01T21:14:20+0800 hello')).toBe(
      Date.parse('2026-12-01T21:14:20+08:00'),
    )
    expect(logTimestamp('2026-12-01T13:14:20Z hello')).toBe(Date.parse('2026-12-01T13:14:20Z'))
  })

  it('syslog 时间按本机时区就近到今年', () => {
    expect(logTimestamp('Dec  1 09:00:00 pi sshd[1]: msg', now)).toBe(
      new Date(2026, 11, 1, 9, 0, 0).getTime(),
    )
  })

  it('跨年查看 12 月底日志时回退一年', () => {
    const january = new Date(2026, 0, 2, 12, 0, 0).getTime()
    expect(logTimestamp('Dec 31 23:00:00 pi sshd[1]: msg', january)).toBe(
      new Date(2025, 11, 31, 23, 0, 0).getTime(),
    )
  })

  it('无法识别时间返回 null', () => {
    expect(logTimestamp('hello world')).toBeNull()
  })
})

describe('日志过滤', () => {
  const lines = [
    '2026-12-01T12:00:00+0800 a sshd: session open',
    '2026-12-01T11:59:00+0800 a kernel: error: disk',
    '2026-12-01T11:50:00+0800 a cron: job done',
  ]
  const all = { keyword: '', rangeMinutes: 0 as const, importantOnly: false }

  it('关键词不区分大小写', () => {
    expect(filterLogLines(lines, { ...all, keyword: 'SSHD' })).toEqual([lines[0]])
    expect(filterLogLines(lines, { ...all, keyword: 'error' })).toEqual([lines[1]])
  })

  it('按最新一条时间过滤范围', () => {
    expect(filterLogLines(lines, { ...all, rangeMinutes: 5 })).toEqual([lines[0], lines[1]])
    expect(filterLogLines(lines, { ...all, rangeMinutes: 1440 })).toEqual(lines)
  })

  it('高价值只看警告与错误', () => {
    expect(filterLogLines(lines, { ...all, importantOnly: true })).toEqual([lines[1]])
  })

  it('关键词和时间同时生效', () => {
    expect(filterLogLines(lines, { ...all, keyword: 'cron', rangeMinutes: 5 })).toEqual([])
    expect(filterLogLines(lines, { ...all, keyword: 'cron' })).toEqual([lines[2]])
  })
})
