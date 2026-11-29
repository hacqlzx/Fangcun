import { describe, expect, it } from 'vitest'
import { formatGib, serversStatus } from '../status'

describe('服务器卡片状态', () => {
  it('空状态不伪造在线', () => {
    expect(serversStatus(null, null, 0)).toEqual({ label: '还没有服务器', kind: 'muted' })
  })

  it('区分未配置、未连接与已读取', () => {
    expect(serversStatus({ connected: false, rootLabel: null }, null, 2)).toEqual({
      label: '2 台服务器',
      kind: 'muted',
    })
    expect(
      serversStatus(
        { connected: false, rootLabel: null },
        { serverId: 'a', state: 'ready', snapshot: null, collectedAt: 1, message: null },
        1,
      ),
    ).toEqual({ label: '状态已读取', kind: 'good' })
    expect(serversStatus({ connected: true, rootLabel: '/data' }, null, 1)).toEqual({
      label: '已连接',
      kind: 'good',
    })
  })
})

describe('服务器卡片数值格式', () => {
  it('GiB 保留一位小数，空值显示破折号', () => {
    expect(formatGib(232 * 1024 ** 3)).toBe('232.0')
    expect(formatGib(null)).toBe('—')
  })
})
