import type { WallpaperLyricLine, WallpaperSnapshot } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import type { ResolvedLyrics } from '../lyrics'
import { WallpaperService, type WallpaperWindowController } from '../service'
import type { SmtcSession } from '../smtc'

function session(overrides: Partial<SmtcSession> = {}): SmtcSession {
  return {
    appId: 'Tencent.QQMusic',
    title: '晴天',
    artist: '周杰伦',
    album: '叶惠美',
    playback: 'playing',
    positionMs: 10_000,
    durationMs: 269_000,
    ...overrides,
  }
}

const lyricLine: WallpaperLyricLine = {
  timeMs: 10_000,
  durationMs: 4000,
  text: '故事的小黄花',
  words: [],
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolver) => {
    resolve = resolver
  })
  return { promise, resolve }
}

function createHarness(resolveImpl?: (track: { title: string }) => Promise<ResolvedLyrics>) {
  const pushes: WallpaperSnapshot[] = []
  let emitSessions: ((sessions: SmtcSession[]) => void) | null = null
  let sidecarStopped = false
  let now = 1000
  const windowState = { attached: false }
  const window: WallpaperWindowController = {
    attach: async () => {
      windowState.attached = true
    },
    detach: () => {
      windowState.attached = false
    },
    isAttached: () => windowState.attached,
    attachMode: () => 'desktop-window' as const,
  }
  const resolver = {
    resolve: async (track: { title: string }) =>
      resolveImpl === undefined
        ? {
            lyrics: '[00:10.00]故事的小黄花',
            wordLyrics: [lyricLine],
            lyricsState: 'ready' as const,
            songMid: 'song-mid',
            coverUrl: null,
          }
        : resolveImpl(track),
  }
  const service = new WallpaperService({
    startSmtc: async (onSessions) => {
      emitSessions = onSessions
      return {
        stop: () => {
          sidecarStopped = true
        },
      }
    },
    resolver,
    window,
    theme: () => 'dark',
    onSnapshot: (snapshot) => pushes.push(snapshot),
    now: () => now,
    setIntervalImpl: () => 0 as unknown as ReturnType<typeof setInterval>,
    clearIntervalImpl: () => undefined,
  })

  return {
    service,
    pushes,
    window,
    windowState,
    get sidecarStopped() {
      return sidecarStopped
    },
    pushSessions(sessions: SmtcSession[]) {
      emitSessions?.(sessions)
    },
    advance(ms: number) {
      now += ms
    },
    last(): WallpaperSnapshot | undefined {
      return pushes[pushes.length - 1]
    },
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('WallpaperService', () => {
  it('启动后挂载窗口并推送序列递增的快照', async () => {
    const harness = createHarness()
    const result = await harness.service.start()
    expect(result.ok).toBe(true)
    expect(harness.windowState.attached).toBe(true)
    expect(harness.last()?.schemaVersion).toBe(1)
    expect(harness.last()?.track).toBeNull()
    harness.advance(1000)
    harness.service.tick()
    const sequences = harness.pushes.map((snapshot) => snapshot.sequence)
    expect(sequences).toEqual([...sequences].sort((a, b) => a - b))
    expect(new Set(sequences).size).toBe(sequences.length)
  })

  it('连续两次相同样本才确认曲目并解析歌词', async () => {
    const harness = createHarness()
    await harness.service.start()

    harness.pushSessions([session()])
    await flush()
    expect(harness.last()?.track).toBeNull()

    harness.pushSessions([session()])
    await flush()
    await flush()
    const snapshot = harness.last()
    expect(snapshot?.track?.title).toBe('晴天')
    expect(snapshot?.lyricsState).toBe('ready')
    expect(snapshot?.wordLyrics).toHaveLength(1)
    expect(snapshot?.track?.songMid).toBe('song-mid')
  })

  it('播放中位置按锚点外推，暂停冻结', async () => {
    const harness = createHarness()
    await harness.service.start()
    harness.pushSessions([session()])
    harness.pushSessions([session()])
    await flush()
    await flush()

    const start = harness.last()?.positionMs ?? 0
    harness.advance(3000)
    harness.service.tick()
    expect(harness.last()?.positionMs ?? 0).toBeCloseTo(start + 3000, 0)

    harness.pushSessions([session({ playback: 'paused', positionMs: 20_000 })])
    harness.advance(3000)
    harness.service.tick()
    expect(harness.last()?.positionMs).toBe(20_000)
    expect(harness.last()?.playbackStatus).toBe('paused')
  })

  it('切歌时旧歌词结果不会覆盖新曲目', async () => {
    const pending = deferred<ResolvedLyrics>()
    const second = deferred<ResolvedLyrics>()
    const slow = createHarness((track) =>
      track.title === '第一首' ? pending.promise : second.promise,
    )
    await slow.service.start()
    slow.pushSessions([session({ title: '第一首' })])
    slow.pushSessions([session({ title: '第一首' })])
    await flush()
    expect(slow.last()?.lyricsState).toBe('loading')

    slow.pushSessions([session({ title: '第二首' })])
    slow.pushSessions([session({ title: '第二首' })])
    await flush()
    expect(slow.last()?.track?.title).toBe('第二首')

    pending.resolve({
      lyrics: '',
      wordLyrics: [lyricLine],
      lyricsState: 'ready',
      songMid: 'first',
      coverUrl: null,
    })
    await flush()
    await flush()
    expect(slow.last()?.track?.title).toBe('第二首')
    expect(slow.last()?.track?.songMid).toBeNull()
  })

  it('停止后关 sidecar、卸载窗口并回到空态', async () => {
    const harness = createHarness()
    await harness.service.start()
    harness.pushSessions([session()])
    harness.pushSessions([session()])
    await flush()
    await flush()

    const result = harness.service.stop()
    expect(result.ok).toBe(true)
    expect(harness.sidecarStopped).toBe(true)
    expect(harness.windowState.attached).toBe(false)
    expect(harness.last()?.track).toBeNull()
    expect(harness.last()?.lyricsState).toBe('idle')
    expect(harness.service.getState().running).toBe(false)
  })

  it('没有 QQ 音乐会话时回到空态，非 QQ 会话被忽略', async () => {
    const harness = createHarness()
    await harness.service.start()
    harness.pushSessions([session()])
    harness.pushSessions([session()])
    await flush()
    await flush()
    expect(harness.last()?.track?.title).toBe('晴天')

    harness.pushSessions([session({ appId: 'Chrome' })])
    await flush()
    expect(harness.last()?.track).toBeNull()
  })
})
