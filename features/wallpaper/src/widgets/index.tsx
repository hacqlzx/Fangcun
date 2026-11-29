/** 音乐壁纸工作台卡：曲目、歌词与进度展示，并可直接启动 / 停止壁纸。 */

import type { FeatureWidgetContext } from '@fangcun/contracts'
import { Button, WidgetFoot, WidgetHead, WidgetLink } from '@fangcun/ui'
import { WallpaperIcon } from '../ui/icons'
import { currentLyric, formatTrackTime, wallpaperHint, wallpaperStatus } from './format'
import { useWallpaperOverview } from './use-wallpaper-overview'
import './widgets.css'

function CoverArt() {
  return (
    <svg
      className="wb-cover-art"
      viewBox="0 0 600 340"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="wbCoverSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d2923" />
          <stop offset=".58" stopColor="#2c5245" />
          <stop offset="1" stopColor="#8ba07b" />
        </linearGradient>
      </defs>
      <rect width="600" height="340" fill="url(#wbCoverSky)" />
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
export function WallpaperWidget({ tool, openTool }: FeatureWidgetContext) {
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

  return (
    <section className={`wb-card wb-wallpaper palette-${tool.palette}`}>
      <WidgetHead
        tone={tool.tone}
        icon={<WallpaperIcon name="disc" />}
        title={tool.name}
        subtitle="QQ 音乐 · 桌面歌词"
        status={status}
      />

      <div className={running ? 'wb-cover' : 'wb-cover is-off'}>
        <CoverArt />
        <div className="wb-cover-type">
          <strong>{track?.title ?? '桌面歌词'}</strong>
          <span>
            {track === null
              ? state === null
                ? '正在读取壁纸状态'
                : running
                  ? '等待 QQ 音乐播放'
                  : '壁纸未启动'
              : `${track.artist}${track.album === '' ? '' : ` · ${track.album}`}`}
          </span>
        </div>
      </div>

      <div className="wb-wallpaper-body">
        <div className="wb-np-row">
          <div className="wb-np-copy">
            <div className="wb-np-title">{track?.title ?? '桌面歌词'}</div>
            <div className="wb-np-meta">
              {track === null
                ? running
                  ? '等待 QQ 音乐播放'
                  : '壁纸未启动'
                : `${track.artist} · ${state?.paused === true ? '已暂停' : '播放中'}`}
            </div>
          </div>
          {snapshot?.wordLyrics === null || snapshot?.wordLyrics === undefined ? null : (
            <span className="wb-np-badge">LRC</span>
          )}
        </div>
        <p className="wb-lyric">
          <WallpaperIcon name="disc" />
          <span>{lyric}</span>
        </p>
        {track !== null && duration > 0 ? (
          <div className="wb-progress">
            <div className="wb-progress-bar">
              <i style={{ width: `${progress}%` }} />
            </div>
            <span>
              {formatTrackTime(position)} / {formatTrackTime(duration)}
            </span>
          </div>
        ) : null}
        {error !== null ? <p className="wb-wallpaper-error">{error}</p> : null}
      </div>

      <WidgetFoot note={running ? '桌面歌词已同步' : '启动后显示歌曲与歌词'}>
        <Button
          variant={running ? 'secondary' : 'primary'}
          className="wb-wallpaper-btn"
          onClick={toggle}
          disabled={busy || state === null}
        >
          {busy ? '处理中…' : running ? '停止壁纸' : '启动壁纸'}
        </Button>
        <WidgetLink label="打开壁纸" onClick={openTool} />
      </WidgetFoot>
    </section>
  )
}
