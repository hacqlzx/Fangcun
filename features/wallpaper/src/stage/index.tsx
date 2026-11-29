/** 壁纸舞台组件：封面回退、纯歌词滚动与工具页歌词面板。 */

import type { WallpaperLyricLine } from '@fangcun/contracts'
import { Button } from '@fangcun/ui'
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { wordFillRatio } from '../shared/lrc'
import { WallpaperIcon } from '../ui/icons'
import defaultCover from '../window/assets/default-cover.svg'
import { lyricsPlaceholder, type WallpaperStageData } from './data'
import './stage.css'

/** 封面加载失败时回退到内置插画；src 变化后重新尝试。 */
export function WallpaperCover({
  src,
  className = 'wp-cover-art',
}: {
  readonly src: string | null
  readonly className?: string
}) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [src])
  return (
    <img
      className={className}
      src={failed || src === null || src === '' ? defaultCover : src}
      alt=""
      aria-hidden="true"
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}

function LyricWords({
  line,
  active,
  positionMs,
}: {
  readonly line: WallpaperLyricLine
  readonly active: boolean
  readonly positionMs: number
}) {
  if (line.words.length === 0) return <>{line.text}</>
  return (
    <>
      {line.words.map((word) => {
        const fill = active ? wordFillRatio(positionMs, word) * 100 : 0
        return (
          <span
            key={`${word.startMs}-${word.text}`}
            className={active ? 'wp-word is-active' : 'wp-word'}
            style={active ? ({ '--wp-fill': `${fill.toFixed(2)}%` } as CSSProperties) : undefined}
          >
            {word.text}
          </span>
        )
      })}
    </>
  )
}

const CURRENT_ANCHOR = 0.38

function emptyHint(state: WallpaperStageData['lyricsState']): string {
  switch (state) {
    case 'loading':
      return '正在匹配 QQ 音乐歌词，稍等一下。'
    case 'unavailable':
      return '这首歌暂时没有歌词，换一首试试。'
    case 'error':
      return '歌词服务暂时不可用，稍后再试。'
    default:
      return '播放歌曲后，这里只保留正在唱的那一句和前后文。'
  }
}

/**
 * 纯歌词滚动：只跟随当前行平移，当前行逐字填充，前后行淡出。
 * 与桌面壁纸窗的歌词排版同源，但不再模拟唱片、封面和桌面图标。
 */
function LyricsScroll({ data }: { readonly data: WallpaperStageData }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState(0)
  const count = data.lines.length
  const currentIndex = Math.min(Math.max(0, data.activeIndex), Math.max(0, count - 1))
  const fillIndex = data.activeIndex < 0 ? -1 : currentIndex

  const place = useCallback(() => {
    const viewport = viewportRef.current
    const track = trackRef.current
    if (viewport === null || track === null) return
    const selected = track.children[currentIndex]
    if (!(selected instanceof HTMLElement)) return
    setOffset(viewport.clientHeight * CURRENT_ANCHOR - selected.offsetTop)
  }, [currentIndex])

  useLayoutEffect(() => {
    place()
  }, [place, data.lines])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (viewport === null) return
    const observer = new ResizeObserver(() => place())
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [place])

  return (
    <section ref={viewportRef} className="wp-lyrics-viewport" aria-label="当前歌词">
      <div
        ref={trackRef}
        className="wp-lyrics-track"
        style={{ transform: `translateY(${offset.toFixed(2)}px)` }}
      >
        {data.lines.map((line, index) => {
          const distance = Math.abs(index - currentIndex)
          const className =
            index === currentIndex
              ? 'wp-lyric-line is-current'
              : distance === 1
                ? 'wp-lyric-line is-near'
                : 'wp-lyric-line'
          return (
            <p key={`${line.timeMs}-${index}`} className={className}>
              <LyricWords line={line} active={index === fillIndex} positionMs={data.positionMs} />
            </p>
          )
        })}
      </div>
    </section>
  )
}

/** 工具页中间的歌词区：未启动 / 等待播放 / 加载中 / 纯歌词滚动。 */
export function WallpaperLyrics({
  data,
  phase,
  busy,
  onStart,
}: {
  readonly data: WallpaperStageData
  readonly phase: 'idle' | 'waiting' | 'playing'
  readonly busy: boolean
  readonly onStart: () => void
}) {
  return (
    <div
      className={phase === 'playing' ? 'wp-lyrics-panel is-live' : 'wp-lyrics-panel'}
      aria-live="off"
    >
      {phase === 'idle' ? (
        <div className="wp-lyrics-state">
          <span className="wp-lyrics-badge">
            <WallpaperIcon name="disc" size={22} />
          </span>
          <strong>壁纸未启动</strong>
          <p>启动后，歌词会在这里滚动，也会出现在桌面图标后面。</p>
          <Button variant="primary" onClick={onStart} disabled={busy}>
            <WallpaperIcon name="monitor" size={15} />
            {busy ? '启动中…' : '启动壁纸'}
          </Button>
        </div>
      ) : phase === 'waiting' ? (
        <div className="wp-lyrics-state">
          <span className="wp-lyrics-badge is-waiting">
            <WallpaperIcon name="disc" size={22} />
          </span>
          <strong>打开 QQ 音乐，让一首歌开始</strong>
          <p>壁纸已在桌面运行，播放歌曲后歌词会滚动起来。</p>
        </div>
      ) : data.lines.length > 0 ? (
        <LyricsScroll data={data} />
      ) : (
        <div className="wp-lyrics-state is-quiet">
          <strong>{lyricsPlaceholder(data.lyricsState)}</strong>
          <p>{emptyHint(data.lyricsState)}</p>
        </div>
      )}
    </div>
  )
}
