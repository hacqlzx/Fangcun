import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatGb,
  formatRate,
  formatUptime,
  formatUsedOfTotal,
  percentOf,
  toneOf,
} from '../format'

describe('系统监控显示格式', () => {
  it('字节按 1024 进位，0 不显示小数', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(1024 * 1024 * 1024 * 2.5)).toBe('2.5 GB')
    expect(formatRate(2048)).toBe('2.0 KB/s')
  })

  it('容量与已用 / 总量', () => {
    expect(formatGb(1024 ** 3)).toBe('1.0 GB')
    expect(formatUsedOfTotal(16 * 1024 ** 3, 32 * 1024 ** 3)).toBe('16.0 / 32 GB')
  })

  it('占用率与分级', () => {
    expect(percentOf(1, 4)).toBe(25)
    expect(percentOf(1, 0)).toBe(0)
    expect(toneOf(10)).toBe('normal')
    expect(toneOf(60)).toBe('warn')
    expect(toneOf(85)).toBe('bad')
    expect(toneOf(null)).toBe('normal')
  })

  it('运行时长按天 / 小时 / 分钟收敛', () => {
    expect(formatUptime(90)).toBe('1 分')
    expect(formatUptime(6 * 3600 + 12 * 60)).toBe('6 小时 12 分')
    expect(formatUptime(2 * 86400 + 3 * 3600)).toBe('2 天 3 小时')
  })
})
