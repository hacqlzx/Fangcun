/** 音乐壁纸页：启动/停止壁纸、播放状态与歌词预览。 */

import './styles.css'
import {
  type WallpaperDisplayMode,
  type WallpaperPreferences,
  type WallpaperRuntimeStatus,
  type WallpaperSnapshot,
  type WallpaperState,
  wallpaperChannels,
  wallpaperCommandResultSchema,
  wallpaperLatestSchema,
  wallpaperPreferencesPatchSchema,
  wallpaperPreferencesSchema,
  wallpaperRuntimeStatusSchema,
  wallpaperSnapshotSchema,
  wallpaperStateSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { Button, IconButton, MenuItem, MenuSeparator, Segmented, Tag } from '@fangcun/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { findLineIndex } from '../shared/lrc'
import { positionAt } from '../shared/timeline'
import { WallpaperCover, WallpaperLyrics } from '../stage'
import { formatTime, lyricLinesOf, stageDataOf } from '../stage/data'
import { WallpaperIcon } from './icons'

type Message = { readonly text: string; readonly kind: 'info' | 'error' } | null

const initialWallpaperState: WallpaperState = {
  running: false,
  attached: false,
  paused: false,
  playback: 'stopped',
  lyricsState: 'idle',
  theme: null,
  updatedAt: null,
  layoutRevision: 'lyrics-context-readable-v2',
}

const DISPLAY_MODE_OPTIONS: ReadonlyArray<{ value: WallpaperDisplayMode; label: string }> = [
  { value: 'primary', label: '主屏' },
  { value: 'secondary', label: '副屏' },
  { value: 'all', label: '分别展示' },
]

function lyricsLabel(state: WallpaperState): string {
  switch (state.lyricsState) {
    case 'ready':
      return '歌词已就绪'
    case 'loading':
      return '匹配歌词中'
    case 'unavailable':
      return '暂无歌词'
    case 'error':
      return '歌词加载失败'
    default:
      return '无曲目'
  }
}

/** 音乐壁纸：原有唱片样式、启动/停止/重新挂载与桌面预览。 */
export function WallpaperPage() {
  const [state, setState] = useState<WallpaperState>(initialWallpaperState)
  const [runtime, setRuntime] = useState<WallpaperRuntimeStatus | null>(null)
  const [preferences, setPreferences] = useState<WallpaperPreferences | null>(null)
  const [snapshot, setSnapshot] = useState<WallpaperSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [message, setMessage] = useState<Message>(null)
  const [, setTick] = useState(0)
  const anchorRef = useRef<{ snapshot: WallpaperSnapshot; at: number } | null>(null)
  const messageTimer = useRef<number | null>(null)

  const showMessage = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setMessage({ text, kind })
    if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    messageTimer.current = window.setTimeout(() => setMessage(null), kind === 'error' ? 5000 : 3000)
  }, [])

  useEffect(
    () => () => {
      if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    },
    [],
  )

  const refresh = useCallback(async () => {
    const [nextState, latest, nextRuntime, nextPreferences] = await Promise.all([
      call(wallpaperChannels.state, { response: wallpaperStateSchema }),
      call(wallpaperChannels.latest, { response: wallpaperLatestSchema }),
      call(wallpaperChannels.runtimeStatus, { response: wallpaperRuntimeStatusSchema }),
      call(wallpaperChannels.preferences, { response: wallpaperPreferencesSchema }),
    ])
    setState(nextState)
    setRuntime(nextRuntime)
    setPreferences(nextPreferences)
    if (latest !== null) {
      setSnapshot(latest)
      anchorRef.current = { snapshot: latest, at: performance.now() }
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    return listen(wallpaperChannels.snapshot, wallpaperSnapshotSchema, (next) => {
      setSnapshot(next)
      anchorRef.current = { snapshot: next, at: performance.now() }
      setState((current) => ({
        ...current,
        running: true,
        paused: next.playbackStatus === 'paused',
        playback: next.playbackStatus,
        lyricsState: next.lyricsState,
        theme: next.systemTheme,
      }))
    })
  }, [])

  const playing = state.playback === 'playing'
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

  useEffect(() => {
    if (!moreOpen) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-wp-pop]') !== null) return
      if (target.closest('[data-wp-pop-trigger]') !== null) return
      setMoreOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [moreOpen])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && moreOpen) setMoreOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [moreOpen])

  const runCommand = async (
    channel:
      | typeof wallpaperChannels.start
      | typeof wallpaperChannels.stop
      | typeof wallpaperChannels.reattach,
  ) => {
    setBusy(true)
    const result = await call(channel, { response: wallpaperCommandResultSchema })
    setBusy(false)
    if (!result.ok) {
      showMessage(result.message, 'error')
      return
    }
    if (result.message !== '') showMessage(result.message, 'info')
    await refresh()
  }

  const changeDisplayMode = async (mode: WallpaperDisplayMode) => {
    if (preferences !== null && preferences.displayMode === mode) return
    setBusy(true)
    try {
      const next = await call(
        wallpaperChannels.setPreferences,
        { request: wallpaperPreferencesPatchSchema, response: wallpaperPreferencesSchema },
        { displayMode: mode },
      )
      setPreferences(next)
      if (state.running) await refresh()
      showMessage('显示屏幕已更新')
    } catch {
      showMessage('更新显示屏幕失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  const openDiagnostics = async () => {
    setMoreOpen(false)
    const result = await call(wallpaperChannels.openDiagnostics, {
      response: wallpaperCommandResultSchema,
    })
    if (!result.ok) showMessage(result.message, 'error')
    else showMessage(result.message)
  }

  const showStatus = () => {
    setMoreOpen(false)
    if (!state.running) {
      showMessage('壁纸未启动 · QQ 音乐尚未读取')
      return
    }
    showMessage(
      `SMTC 已连接 · ${state.attached ? '桌面已挂载' : '桌面未挂载'} · ${lyricsLabel(state)}`,
    )
  }

  const lines = useMemo(() => lyricLinesOf(snapshot), [snapshot])
  const position =
    snapshot === null || anchorRef.current === null
      ? 0
      : positionAt(
          snapshot,
          anchorRef.current.at,
          playing ? performance.now() : anchorRef.current.at,
        )
  const activeIndex = snapshot?.timelineReady === true ? findLineIndex(lines, position) : -1
  const data = stageDataOf(snapshot, lines, position, activeIndex)
  const phase: 'idle' | 'waiting' | 'playing' = !state.running
    ? 'idle'
    : snapshot?.track === null || snapshot?.track === undefined
      ? 'waiting'
      : 'playing'
  const paused = phase === 'playing' && state.playback === 'paused'

  const duration = snapshot?.durationMs ?? 0
  const percent = duration > 0 ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0

  // 单屏环境没有「副屏」可选；已保存的副屏偏好临时显示为主屏，屏幕接回后仍按原偏好生效。
  const secondaryAvailable = runtime === null || runtime.hasSecondary
  const displayOptions = DISPLAY_MODE_OPTIONS.filter(
    (option) => option.value !== 'secondary' || secondaryAvailable,
  )
  const displayMode =
    preferences?.displayMode === 'secondary' && !secondaryAvailable
      ? 'primary'
      : (preferences?.displayMode ?? 'all')

  const barTitle =
    phase === 'idle' ? '壁纸未启动' : phase === 'waiting' ? '等待 QQ 音乐播放' : data.title
  const barMeta =
    phase === 'idle'
      ? '选好样式后启动'
      : phase === 'waiting'
        ? '壁纸已在桌面运行'
        : data.album === ''
          ? data.artist
          : `${data.artist} · ${data.album}`

  return (
    <section className="wallpaper-page" aria-label="音乐壁纸">
      {runtime?.mediaSource === 'none' ? (
        <div className="wp-banner">
          <strong>无法读取 QQ 音乐</strong>
          <span>请重启方寸后再试。</span>
          {runtime.reason ? (
            <details>
              <summary>查看原因</summary>
              <p>{runtime.reason}</p>
            </details>
          ) : null}
        </div>
      ) : null}

      <div className="wp-bar">
        <div className="wp-np">
          <span
            className={phase === 'idle' || phase === 'waiting' ? 'wp-cover is-idle' : 'wp-cover'}
          >
            <WallpaperCover src={snapshot?.track?.coverUrl ?? null} />
            {phase === 'idle' || phase === 'waiting' ? (
              <span className="wp-cover-idle">
                <WallpaperIcon name="disc" size={18} />
              </span>
            ) : null}
          </span>
          <span className="wp-copy">
            <span className="wp-title">{barTitle}</span>
            <span className="wp-meta">{barMeta}</span>
          </span>
        </div>

        {phase === 'playing' ? (
          <div className="wp-progress" aria-hidden="true">
            <div className="wp-progress-bar">
              <i style={{ width: `${percent.toFixed(2)}%` }} />
            </div>
            <div className="wp-times">
              <span>{formatTime(position)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>
        ) : null}

        <span className="wp-bar-div" aria-hidden="true" />

        <div className="wp-chips">
          {phase === 'idle' ? (
            <>
              <Tag dot>未启动</Tag>
              <Tag>桌面未挂载</Tag>
            </>
          ) : (
            <>
              {phase === 'waiting' || paused ? (
                <Tag tone="warn" dot>
                  {phase === 'waiting' ? '运行中 · 等待播放' : '已暂停'}
                </Tag>
              ) : (
                <Tag tone="good" dot live>
                  播放中
                </Tag>
              )}
              <Tag>{state.attached ? '桌面已挂载' : '桌面未挂载'}</Tag>
              <Tag>{state.lyricsState === 'ready' ? '歌词已就绪' : '等待歌词'}</Tag>
            </>
          )}
        </div>

        <div className="wp-actions">
          {phase !== 'idle' ? (
            <div className="wp-act-run">
              <Button
                variant="ghost"
                onClick={() => void runCommand(wallpaperChannels.reattach)}
                disabled={busy || !state.running}
              >
                <WallpaperIcon name="refresh" size={15} />
                <span>恢复显示</span>
              </Button>
              <Button
                variant="danger"
                onClick={() => void runCommand(wallpaperChannels.stop)}
                disabled={busy}
              >
                <WallpaperIcon name="stop" size={15} />
                <span>停止壁纸</span>
              </Button>
            </div>
          ) : null}
          <IconButton
            label="更多操作"
            size="lg"
            aria-expanded={moreOpen}
            data-wp-pop-trigger
            onClick={() => setMoreOpen((current) => !current)}
          >
            <WallpaperIcon name="more" size={17} />
          </IconButton>
        </div>
      </div>

      <WallpaperLyrics
        data={data}
        phase={phase}
        busy={busy}
        onStart={() => void runCommand(wallpaperChannels.start)}
      />

      <div className="wp-style-strip">
        <div className="wp-style-head">
          <strong>壁纸样式</strong>
          <span>当前版本</span>
        </div>
        <div className="wp-style-single">
          <span className="wp-style-single-ico">
            <WallpaperIcon name="disc" size={20} />
          </span>
          <span className="wp-style-single-copy">
            <strong>原有唱片</strong>
            <em>唱片、封面、上下文歌词与逐字填充</em>
          </span>
          <span className="wp-style-badge">正在使用</span>
          <WallpaperIcon name="check" size={14} />
        </div>
        <div className="wp-screen">
          <span className="wp-screen-label">显示屏幕</span>
          <Segmented
            ariaLabel="显示屏幕"
            options={displayOptions}
            value={displayMode}
            onChange={(mode) => void changeDisplayMode(mode)}
            disabled={busy || preferences === null}
          />
        </div>
        <span className="wp-style-note">更多样式待设计</span>
      </div>

      <div className="wp-pop" role="menu" aria-label="更多操作" data-open={moreOpen} data-wp-pop>
        <MenuItem
          role="menuitem"
          icon={<WallpaperIcon name="refresh" size={15} />}
          onClick={() => {
            setMoreOpen(false)
            void runCommand(wallpaperChannels.reattach)
          }}
          disabled={!state.running || busy}
        >
          重新挂载
        </MenuItem>
        <MenuItem
          role="menuitem"
          icon={<WallpaperIcon name="log" size={15} />}
          onClick={() => void openDiagnostics()}
        >
          打开诊断日志
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          role="menuitem"
          icon={<WallpaperIcon name="info" size={15} />}
          onClick={showStatus}
        >
          运行状态
        </MenuItem>
      </div>

      {message !== null ? (
        <div role="status" className={message.kind === 'error' ? 'wp-toast is-error' : 'wp-toast'}>
          <WallpaperIcon name={message.kind === 'error' ? 'info' : 'check'} size={14} />
          <span>{message.text}</span>
        </div>
      ) : null}
    </section>
  )
}
