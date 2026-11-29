/** 音乐壁纸工作台卡的状态与时间文案。 */

import type { WallpaperSnapshot, WallpaperState, WidgetStatus } from '@fangcun/contracts'

/** 壁纸卡状态：未启动、已暂停、未挂载与显示中。 */
export function wallpaperStatus(state: WallpaperState | null): WidgetStatus {
  if (state === null || !state.running) return { label: '未启动', kind: 'muted' }
  if (state.paused) return { label: '已暂停', kind: 'warn' }
  if (!state.attached) return { label: '未挂载', kind: 'warn' }
  return { label: '显示中', kind: 'good' }
}

/** 播放时间格式化为 m:ss，负数按 0 处理。 */
export function formatTrackTime(milliseconds: number): string {
  const total = Math.max(0, Math.round(milliseconds / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** 当前歌词行（逐字歌词的时间线），没有可显示行时返回 null。 */
export function currentLyric(snapshot: WallpaperSnapshot | null): string | null {
  const lines = snapshot?.wordLyrics
  if (lines === null || lines === undefined) return null
  for (const line of lines) {
    if (
      snapshot !== null &&
      snapshot.positionMs >= line.timeMs &&
      snapshot.positionMs < line.timeMs + Math.max(line.durationMs, 1)
    ) {
      return line.text
    }
  }
  return null
}

/** 壁纸卡歌词位提示：未启动 / 等歌 / 匹配中 / 当前播放到的歌词行。 */
export function wallpaperHint(
  state: WallpaperState | null,
  snapshot: WallpaperSnapshot | null,
): string {
  if (state === null || !state.running) return '启动后，在 QQ 音乐播放一首歌。'
  if (snapshot === null || snapshot.track === null) return '等待 QQ 音乐播放歌曲。'
  if (snapshot.lyricsState === 'loading') return '匹配歌词中'
  if (snapshot.lyricsState === 'error') return '歌词加载失败'
  if (snapshot.lyricsState === 'unavailable') return '暂无歌词'
  return currentLyric(snapshot) ?? '此处暂无歌词'
}
