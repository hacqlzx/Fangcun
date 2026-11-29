/** 壁纸窗渲染：黑胶唱片、封面取色与逐字歌词滚动。 */

import type { WallpaperLyricLine, WallpaperSnapshot } from '@fangcun/contracts'
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { findLineIndex, parseLrc, wordFillRatio } from '../shared/lrc'
import { acceptSnapshot, positionAt } from '../shared/timeline'
import defaultCover from './assets/default-cover.svg'

declare global {
  interface Window {
    readonly fangcunWallpaper?: {
      onSnapshot(listener: (snapshot: WallpaperSnapshot) => void): () => void
    }
  }
}

const DEFAULT_TITLE = '等一首歌'
const DEFAULT_ARTIST = '音乐响起，故事继续'

interface Received {
  readonly snapshot: WallpaperSnapshot
  readonly monotonicMs: number
}

function lyricLinesOf(snapshot: WallpaperSnapshot | null): WallpaperLyricLine[] {
  if (snapshot === null) return []
  const timed = snapshot.wordLyrics
  if (
    Array.isArray(timed) &&
    timed.length > 0 &&
    timed.every((line) => line.words.length > 0 && line.text.trim() !== '')
  ) {
    return timed
  }
  return parseLrc(snapshot.lyrics, {
    ...(snapshot.track?.title === undefined ? {} : { title: snapshot.track.title }),
    ...(snapshot.track?.artist === undefined ? {} : { artist: snapshot.track.artist }),
  })
}

/** 壁纸窗渲染：对齐旧版 legacy/wallpaper（黑胶、胶片颗粒、上下文歌词与逐字填充）。 */
export function WallpaperView() {
  const [received, setReceived] = useState<Received | null>(null)
  const [, setTick] = useState(0)
  const receivedRef = useRef<Received | null>(null)
  const coverRef = useRef<HTMLImageElement>(null)
  const viewportRef = useRef<HTMLElement>(null)
  const lyricsRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef(-2)
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('demo')) {
      // 视觉回归用：不依赖真实播放，验证当前行高亮与逐字填充。
      const wordsOf = (text: string, startMs: number): WallpaperLyricLine['words'] =>
        [...text].map((char, index) => ({
          text: char,
          startMs: startMs + index * 600,
          durationMs: 600,
        }))
      const lines: WallpaperLyricLine[] = [
        {
          timeMs: 0,
          durationMs: 3000,
          text: '把声音留在此刻',
          words: wordsOf('把声音留在此刻', 0),
        },
        {
          timeMs: 3000,
          durationMs: 3000,
          text: '让时光慢慢经过',
          words: wordsOf('让时光慢慢经过', 3000),
        },
        {
          timeMs: 6000,
          durationMs: 3000,
          text: '听风穿过安静的街',
          words: wordsOf('听风穿过安静的街', 6000),
        },
        {
          timeMs: 9000,
          durationMs: 3000,
          text: '等一首歌轻轻落下',
          words: wordsOf('等一首歌轻轻落下', 9000),
        },
      ]
      const snapshot: WallpaperSnapshot = {
        schemaVersion: 1,
        instanceId: 'demo',
        sequence: 1,
        trackGeneration: 1,
        sourceAppId: 'Tencent.QQMusic',
        sampledAt: new Date().toISOString(),
        playbackStatus: 'paused',
        positionMs: 3200,
        durationMs: 200_000,
        playbackRate: 1,
        timelineReady: true,
        track: {
          title: '合成歌词验证',
          artist: '本地验证样本',
          album: '',
          songMid: null,
          coverUrl: null,
        },
        lyricsState: 'ready',
        lyrics: '',
        wordLyrics: lines,
        systemTheme: null,
      }
      const next = { snapshot, monotonicMs: performance.now() }
      receivedRef.current = next
      setReceived(next)
      return
    }
    const bridge = window.fangcunWallpaper
    if (bridge === undefined) return
    return bridge.onSnapshot((snapshot) => {
      if (!acceptSnapshot(receivedRef.current?.snapshot ?? null, snapshot)) return
      const next = { snapshot, monotonicMs: performance.now() }
      receivedRef.current = next
      setReceived(next)
    })
  }, [])

  const snapshot = received?.snapshot ?? null

  // 主题：优先快照里的系统主题，缺省跟随系统配色。
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const theme = snapshot?.systemTheme
      document.documentElement.dataset.theme =
        theme === 'dark' || theme === 'light' ? theme : media.matches ? 'dark' : 'light'
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [snapshot?.systemTheme])

  const playing = snapshot?.playbackStatus === 'playing'

  // 播放时才走动画帧；暂停时保持最后的位置与填充。
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const loop = () => {
      setTick((value) => value + 1)
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  // 供 CSS 的 data-motion / data-playback 使用。
  useEffect(() => {
    document.body.dataset.motion = playing ? 'running' : 'paused'
    document.body.dataset.playback = snapshot?.playbackStatus ?? 'stopped'
    document.body.dataset.connection = snapshot === null ? 'connecting' : 'connected'
  }, [playing, snapshot])

  const lines = useMemo(() => lyricLinesOf(snapshot), [snapshot])
  const position =
    snapshot === null || received === null
      ? 0
      : positionAt(
          snapshot,
          received.monotonicMs,
          playing ? performance.now() : received.monotonicMs,
        )

  const timedIndex = snapshot?.timelineReady === true ? findLineIndex(lines, position) : -1
  const activeIndex =
    snapshot?.timelineReady === true ? timedIndex : Math.max(-1, activeRef.current)
  activeRef.current = activeIndex

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const lyrics = lyricsRef.current
    if (viewport === null || lyrics === null) return
    const children = lyrics.children
    if (children.length === 0) {
      setOffset(0)
      return
    }
    const selected = children[Math.max(0, activeIndex)] as HTMLElement | undefined
    if (selected === undefined) return
    setOffset(viewport.clientHeight * 0.08 - selected.offsetTop)
  }, [activeIndex, lines])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (viewport === null) return
    const observer = new ResizeObserver(() => {
      const lyrics = lyricsRef.current
      if (lyrics === null) return
      const selected = lyrics.children[Math.max(0, activeIndex)] as HTMLElement | undefined
      if (selected === undefined) return
      setOffset(viewport.clientHeight * 0.08 - selected.offsetTop)
    })
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [activeIndex])

  const awaiting = snapshot === null
  const loading =
    lines.length === 0 &&
    (awaiting || (snapshot.track !== null && snapshot.lyricsState === 'loading'))
  const hasTrack = snapshot?.track !== null && snapshot?.track !== undefined
  const placeholder =
    loading || lines.length > 0 ? '' : hasTrack ? '此刻，让旋律说话' : '打开 QQ 音乐，让一首歌开始'
  const loadingText = awaiting ? '正在连接音乐…' : '正在加载歌词…'
  const phase = loading ? 'loading' : lines.length > 0 ? 'ready' : 'empty'

  const coverSrc = snapshot?.track?.coverUrl ?? defaultCover

  const handleCoverLoad = () => {
    const cover = coverRef.current
    const root = document.documentElement
    if (cover === null) return
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (context === null) return
      context.drawImage(cover, 0, 0, 1, 1)
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data
      root.style.setProperty('--glow', `${r},${g},${b}`)
    } catch {
      // 跨源封面无法取色时保持中性背景。
    }
  }

  return (
    <main className="wallpaper" aria-label="当前音乐">
      <div className="ambient" aria-hidden="true" />
      <div className="record-stage" aria-hidden="true">
        <div className={playing ? 'record record-spinning' : 'record'} id="record">
          <div className="grooves" />
          <div className="label">
            <img
              ref={coverRef}
              id="cover"
              src={coverSrc}
              alt=""
              onLoad={handleCoverLoad}
              onError={() => {
                const cover = coverRef.current
                if (cover !== null && !cover.src.endsWith('default-cover.svg')) {
                  cover.src = defaultCover
                }
              }}
            />
          </div>
        </div>
        <div className="record-light" />
      </div>
      <section className="music">
        <header className="track">
          <h1 id="title">{snapshot?.track?.title ?? DEFAULT_TITLE}</h1>
          <p id="artist">{snapshot?.track?.artist ?? DEFAULT_ARTIST}</p>
        </header>
        <section
          ref={viewportRef}
          className="lyrics-viewport"
          aria-label="歌词"
          aria-busy={loading}
          data-phase={phase}
        >
          <div ref={lyricsRef} className="lyrics" style={{ transform: `translateY(${offset}px)` }}>
            {lines.map((line, index) => (
              <p
                key={`${line.timeMs}-${index}`}
                className={
                  index === activeIndex
                    ? 'lyric-line current'
                    : Math.abs(index - activeIndex) === 1
                      ? 'lyric-line near'
                      : 'lyric-line'
                }
              >
                {line.words.length > 0
                  ? line.words.map((word, wordIndex) => {
                      const fill = index === activeIndex ? wordFillRatio(position, word) * 100 : 0
                      return (
                        <span
                          key={`${word.startMs}-${wordIndex}`}
                          className="lyric-word"
                          style={{ '--word-fill': `${fill.toFixed(2)}%` } as CSSProperties}
                        >
                          {word.text}
                        </span>
                      )
                    })
                  : line.text}
              </p>
            ))}
          </div>
          {loading ? (
            <div className="lyric-loading">
              <div className="loading-caption">
                <span className="loading-disc" aria-hidden="true" />
                <span>{loadingText}</span>
              </div>
              <div className="loading-lines" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            </div>
          ) : null}
          {placeholder === '' ? null : <p className="lyric-placeholder">{placeholder}</p>}
        </section>
      </section>
    </main>
  )
}
