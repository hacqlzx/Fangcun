import type { WallpaperSnapshot } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import { acceptSnapshot, isSeekJump, positionAt } from '../timeline'

function snapshot(overrides: Partial<WallpaperSnapshot> = {}): WallpaperSnapshot {
  return {
    schemaVersion: 1,
    instanceId: 'instance-a',
    sequence: 1,
    trackGeneration: 1,
    sourceAppId: 'Tencent.QQMusic',
    sampledAt: '2026-11-25T12:00:00.000Z',
    playbackStatus: 'playing',
    positionMs: 10_000,
    durationMs: 200_000,
    playbackRate: 1,
    timelineReady: true,
    track: null,
    lyricsState: 'idle',
    lyrics: '',
    wordLyrics: null,
    systemTheme: null,
    ...overrides,
  }
}

describe('acceptSnapshot', () => {
  it('首个快照接受；sequence 必须严格递增', () => {
    expect(acceptSnapshot(null, snapshot())).toBe(true)
    expect(acceptSnapshot(snapshot({ sequence: 2 }), snapshot({ sequence: 3 }))).toBe(true)
    expect(acceptSnapshot(snapshot({ sequence: 3 }), snapshot({ sequence: 3 }))).toBe(false)
    expect(acceptSnapshot(snapshot({ sequence: 3 }), snapshot({ sequence: 2 }))).toBe(false)
  })

  it('跨实例比较 sampledAt', () => {
    const previous = snapshot({ instanceId: 'a', sampledAt: '2026-11-25T12:00:00.000Z' })
    expect(
      acceptSnapshot(
        previous,
        snapshot({ instanceId: 'b', sampledAt: '2026-11-25T12:00:01.000Z' }),
      ),
    ).toBe(true)
    expect(
      acceptSnapshot(
        previous,
        snapshot({ instanceId: 'b', sampledAt: '2026-11-25T11:59:59.000Z' }),
      ),
    ).toBe(false)
  })

  it('schemaVersion 不为 1 拒绝', () => {
    const bad = { ...snapshot(), schemaVersion: 2 } as unknown as WallpaperSnapshot
    expect(acceptSnapshot(null, bad)).toBe(false)
  })
})

describe('positionAt', () => {
  it('播放中按速率外推并夹紧到时长', () => {
    const playing = snapshot({ positionMs: 10_000, durationMs: 20_000, playbackRate: 1 })
    expect(positionAt(playing, 1000, 3000)).toBe(12_000)
    expect(positionAt(playing, 1000, 20_000)).toBe(20_000)

    const fast = snapshot({ positionMs: 10_000, durationMs: 20_000, playbackRate: 2 })
    expect(positionAt(fast, 1000, 2000)).toBe(12_000)
  })

  it('暂停或时间线不可信时只用快照位置', () => {
    expect(positionAt(snapshot({ playbackStatus: 'paused' }), 0, 5000)).toBe(10_000)
    expect(positionAt(snapshot({ timelineReady: false }), 0, 5000)).toBe(10_000)
  })

  it('负位置夹紧到 0', () => {
    expect(positionAt(snapshot({ positionMs: -100, playbackStatus: 'paused' }), 0, 0)).toBe(0)
  })
})

describe('isSeekJump', () => {
  it('超过 750 ms 视为拖动跳转', () => {
    expect(isSeekJump(1000, 1700)).toBe(false)
    expect(isSeekJump(1000, 1800)).toBe(true)
  })
})
