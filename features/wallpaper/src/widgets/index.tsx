/** 音乐壁纸工作台卡：1×1 / 1×2 / 2×2 三种全出血媒体布局。 */

import type { FeatureWidgetContext } from '@fangcun/contracts'
import { WallpaperIcon } from '../ui/icons'
import { currentLyric, formatTrackTime, wallpaperHint, wallpaperStatus } from './format'
import { useWallpaperOverview } from './use-wallpaper-overview'
import './widgets.css'

function CoverArt() {
  return (
    <svg
      className="wb-wallpaper-art"
      viewBox="0 0 600 340"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="wbWallpaperSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d2923" />
          <stop offset=".58" stopColor="#2c5245" />
          <stop offset="1" stopColor="#8ba07b" />
        </linearGradient>
      </defs>
      <rect width="600" height="340" fill="url(#wbWallpaperSky)" />
      <circle cx="446" cy="92" r="58" fill="#f1e6c4" opacity=".1" />
      <circle cx="446" cy="92" r="27" fill="#f1e6c4" />
      <g fill="#f6efd5">
        <circle cx="116" cy="64" r="1.4" opacity=".8" />
        <circle cx="176" cy="106" r="1" opacity=".55" />
        <circle cx="266" cy="52" r="1.2" opacity=".7" />
        <circle cx="338" cy="88" r=".9" opacity=".45" />
        <circle cx="516" cy="48" r="1.3" opacity=".6" />
        <circle cx="548" cy="132" r="1" opacity=".4" />
      </g>
      <path
        d="M138 122q7-6 14 0q7-6 14 0M172 104q5-4 10 0q5-4 10 0"
        fill="none"
        stroke="#f3f1e4"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity=".3"
      />
      <path
        d="M0 224c88-30 158-14 238-28 82-14 164 14 236 2 54-9 92-2 126-8v150H0z"
        fill="#2b4a3b"
      />
      <path d="M0 258c108-32 190-4 292-22 98-18 192 14 308-8v112H0z" fill="#1c362a" />
      <path d="M0 300c120-30 224 4 334-18 108-22 198 14 266 0v58H0z" fill="#10241b" />
    </svg>
  )
}

/** 音乐壁纸：真实曲目、歌词与进度；启动 / 停止直接调用壁纸命令。 */
export function WallpaperWidget({ tool, size, openTool }: FeatureWidgetContext) {
  const { state, snapshot, busy, error, toggle } = useWallpaperOverview()
  const status = wallpaperStatus(state)
  const running = state?.running === true
  const track = running ? (snapshot?.track ?? null) : null
  const position = snapshot?.positionMs ?? 0
  const duration = snapshot?.durationMs ?? 0
  const hint = wallpaperHint(state, snapshot)
  const lyric = track === null ? hint : (currentLyric(snapshot) ?? hint)
  const progress =
    track !== null && duration > 0 ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0
  const title = track?.title ?? '桌面歌词'
  const artist =
    track === null
      ? running
        ? '等待 QQ 音乐播放'
        : '壁纸未启动'
      : `${track.artist}${track.album === '' ? '' : ` · ${track.album}`}`

  return (
    <section className={`wb-card wb-wallpaper palette-${tool.palette}`} data-size={size}>
      <CoverArt />
      <div className="wb-wallpaper-shade" />

      <div className="wb-wallpaper-top">
        <span className="wb-wallpaper-state" data-kind={status.kind ?? 'muted'}>
          {status.label}
        </span>
        {snapshot?.wordLyrics === null || snapshot?.wordLyrics === undefined ? null : (
          <span className="wb-wallpaper-badge">LRC</span>
        )}
      </div>

      <div className="wb-wallpaper-main">
        <strong className="wb-wallpaper-title" title={title}>
          {title}
        </strong>
        <span className="wb-wallpaper-artist">{artist}</span>

        {size === '1x1' ? null : <p className="wb-wallpaper-lyric">{lyric}</p>}

        {size === '1x1' || track === null || duration <= 0 ? null : (
          <div className="wb-wallpaper-progress">
            <div className="wb-wallpaper-bar">
              <i style={{ width: `${progress}%` }} />
            </div>
            <span>
              {formatTrackTime(position)} / {formatTrackTime(duration)}
            </span>
          </div>
        )}

        {error === null ? null : <p className="wb-wallpaper-error">{error}</p>}

        <div className="wb-wallpaper-actions">
          <button
            type="button"
            className={`wb-wallpaper-play${busy ? ' is-busy' : ''}`}
            onClick={toggle}
            disabled={busy || state === null}
            aria-label={running ? '停止壁纸' : '启动壁纸'}
            title={running ? '停止壁纸' : '启动壁纸'}
          >
            <WallpaperIcon name={busy ? 'refresh' : running ? 'stop' : 'play'} size={15} />
          </button>
          <button type="button" className="wb-wallpaper-open" onClick={openTool}>
            打开壁纸
          </button>
        </div>
      </div>
    </section>
  )
}
