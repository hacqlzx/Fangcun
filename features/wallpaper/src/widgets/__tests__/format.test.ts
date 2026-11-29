import { describe, expect, it } from 'vitest'
import { formatTrackTime, wallpaperStatus } from '../format'

describe('壁纸卡片状态', () => {
  it('空状态不伪造运行中', () => {
    expect(wallpaperStatus(null)).toEqual({ label: '未启动', kind: 'muted' })
  })

  it('暂停与未挂载给出警告', () => {
    expect(
      wallpaperStatus({
        running: true,
        attached: true,
        paused: true,
        playback: 'paused',
        lyricsState: 'ready',
        theme: 'dark',
        updatedAt: null,
        layoutRevision: 'workbench',
      }),
    ).toEqual({ label: '已暂停', kind: 'warn' })
  })
})

describe('壁纸卡片时间格式', () => {
  it('播放时间按 m:ss 展示', () => {
    expect(formatTrackTime(0)).toBe('0:00')
    expect(formatTrackTime(102_000)).toBe('1:42')
    expect(formatTrackTime(223_000)).toBe('3:43')
  })
})
