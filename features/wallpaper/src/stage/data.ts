/** 壁纸舞台的数据整理：歌词行选取、时间格式化与展示态字段。 */

import type {
  WallpaperLyricLine,
  WallpaperLyricsState,
  WallpaperSnapshot,
} from '@fangcun/contracts'
import { parseLrc } from '../shared/lrc'

export const DEFAULT_TITLE = '等一首歌'
export const DEFAULT_ARTIST = '音乐响起，故事继续'

/** 优先使用接口给出的逐字歌词；缺字时回退到 LRC 解析。 */
export function lyricLinesOf(snapshot: WallpaperSnapshot | null): WallpaperLyricLine[] {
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

/** 毫秒转 mm:ss；负数或非有限值显示 00:00。 */
export function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '00:00'
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export interface WallpaperStageData {
  readonly title: string
  readonly artist: string
  readonly album: string
  readonly coverUrl: string | null
  readonly lines: readonly WallpaperLyricLine[]
  readonly lyricsState: WallpaperLyricsState
  readonly activeIndex: number
  readonly positionMs: number
  readonly durationMs: number
}

/** 合并快照与歌词行为舞台展示数据，缺失的标题、歌手用默认文案占位。 */
export function stageDataOf(
  snapshot: WallpaperSnapshot | null,
  lines: readonly WallpaperLyricLine[],
  positionMs: number,
  activeIndex: number,
): WallpaperStageData {
  const track = snapshot?.track ?? null
  return {
    title: track?.title.trim() === '' || track?.title === undefined ? DEFAULT_TITLE : track.title,
    artist:
      track?.artist.trim() === '' || track?.artist === undefined ? DEFAULT_ARTIST : track.artist,
    album: track?.album ?? '',
    coverUrl: track?.coverUrl ?? null,
    lines,
    lyricsState: snapshot?.lyricsState ?? 'idle',
    activeIndex,
    positionMs,
    durationMs: snapshot?.durationMs ?? 0,
  }
}

/** 按歌词状态返回空态提示文案。 */
export function lyricsPlaceholder(state: WallpaperLyricsState): string {
  switch (state) {
    case 'loading':
      return '正在加载歌词…'
    case 'unavailable':
      return '这一刻，没有歌词'
    case 'error':
      return '歌词暂时不可用'
    default:
      return '此刻，让旋律说话'
  }
}
