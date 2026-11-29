import { describe, expect, it } from 'vitest'
import { pushRecent, RECENT_LIMIT, recentTimeText, validRecent } from '../recent'

const NOW = new Date(2026, 10, 26, 14, 30, 0).getTime()

describe('pushRecent', () => {
  it('去重后置顶', () => {
    const current = [
      { id: 'servers', at: NOW - 10_000 },
      { id: 'phone', at: NOW - 20_000 },
    ]
    const next = pushRecent(current, 'phone', NOW)
    expect(next.map((item) => item.id)).toEqual(['phone', 'servers'])
    expect(next[0]?.at).toBe(NOW)
  })

  it('超过上限时截断', () => {
    let current: ReturnType<typeof pushRecent> = []
    for (let index = 0; index < RECENT_LIMIT + 2; index += 1) {
      current = pushRecent(current, `tool-${index}`, NOW + index)
    }
    expect(current).toHaveLength(RECENT_LIMIT)
    expect(current[0]?.id).toBe(`tool-${RECENT_LIMIT + 1}`)
  })
})

describe('validRecent', () => {
  it('过滤无效 id、重复项与非数组输入', () => {
    expect(validRecent(null, ['servers'])).toEqual([])
    expect(
      validRecent(
        [
          { id: 'servers', at: NOW },
          { id: 'servers', at: NOW - 1 },
          { id: 'unknown', at: NOW },
          { id: 'phone', at: 'bad' },
        ],
        ['servers', 'phone'],
      ),
    ).toEqual([{ id: 'servers', at: NOW }])
  })
})

describe('recentTimeText', () => {
  it('按刚刚 / 分钟 / 当天时间 / 日期分级', () => {
    expect(recentTimeText(NOW - 30_000, NOW)).toBe('刚刚')
    expect(recentTimeText(NOW - 12 * 60_000, NOW)).toBe('12 分钟前')
    expect(recentTimeText(new Date(2026, 10, 26, 9, 5, 0).getTime(), NOW)).toBe('09:05')
    expect(recentTimeText(new Date(2026, 10, 20, 9, 5, 0).getTime(), NOW)).toBe('11 月 20 日')
  })
})
