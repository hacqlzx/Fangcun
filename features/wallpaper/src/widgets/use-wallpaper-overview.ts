/** 音乐壁纸工作台卡的数据：状态、最近快照与启动 / 停止命令。 */

import {
  type WallpaperSnapshot,
  type WallpaperState,
  wallpaperChannels,
  wallpaperCommandResultSchema,
  wallpaperLatestSchema,
  wallpaperSnapshotSchema,
  wallpaperStateSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { useCallback, useEffect, useState } from 'react'

export interface WallpaperOverview {
  readonly state: WallpaperState | null
  readonly snapshot: WallpaperSnapshot | null
  readonly busy: boolean
  readonly error: string | null
  readonly refresh: () => void
  readonly toggle: () => void
}

const REFRESH_INTERVAL = 15_000

/** 订阅壁纸状态与快照；卡片卸载时自动停止轮询。 */
export function useWallpaperOverview(active = true): WallpaperOverview {
  const [state, setState] = useState<WallpaperState | null>(null)
  const [snapshot, setSnapshot] = useState<WallpaperSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!active) return
    try {
      const [nextState, latest] = await Promise.all([
        call(wallpaperChannels.state, { response: wallpaperStateSchema }),
        call(wallpaperChannels.latest, { response: wallpaperLatestSchema }),
      ])
      setState(nextState)
      if (latest !== null) setSnapshot(latest)
    } catch {
      // 静默：壁纸未启动或功能未注册时保留上一条状态。
    }
  }, [active])

  const refresh = useCallback(() => {
    if (!active) return
    void load()
  }, [active, load])

  useEffect(() => {
    if (!active) return
    void load()
    const offSnapshot = listen(wallpaperChannels.snapshot, wallpaperSnapshotSchema, (next) => {
      setSnapshot(next)
      setState((current) =>
        current === null
          ? {
              running: true,
              attached: true,
              paused: next.playbackStatus === 'paused',
              playback: next.playbackStatus,
              lyricsState: next.lyricsState,
              theme: next.systemTheme,
              updatedAt: null,
              layoutRevision: 'workbench',
            }
          : {
              ...current,
              running: true,
              paused: next.playbackStatus === 'paused',
              playback: next.playbackStatus,
              lyricsState: next.lyricsState,
              theme: next.systemTheme,
            },
      )
    })
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, REFRESH_INTERVAL)
    return () => {
      offSnapshot()
      window.clearInterval(timer)
    }
  }, [active, load])

  const toggle = useCallback(() => {
    if (!active || busy) return
    const running = state?.running ?? false
    const channel = running ? wallpaperChannels.stop : wallpaperChannels.start
    setBusy(true)
    setError(null)
    void call(channel, { response: wallpaperCommandResultSchema })
      .then((result) => {
        if (!result.ok) setError(result.message)
        return load()
      })
      .catch(() => setError('壁纸操作失败，请重试。'))
      .finally(() => setBusy(false))
  }, [active, busy, load, state?.running])

  return { state, snapshot, busy, error, refresh, toggle }
}
