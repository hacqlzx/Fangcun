/**
 * 歌词解析编排：QQ 搜索 → 曲目匹配 → 逐行 LRC → 逐字 QRC。
 * 逐字失败不阻塞行歌词，封面统一走自定义协议。
 */

import type { WallpaperLyricLine, WallpaperTrack } from '@fangcun/contracts'
import { filterLyricLines, mergeLyricLines, parseLrc } from '../shared/lrc'
import { fetchLyric, fetchQrc, searchSongs, selectCandidate, trackSearchKeyword } from './qq'
import { decodeAndParseQrc } from './qrc'

export interface ResolvedLyrics {
  readonly lyrics: string
  readonly wordLyrics: WallpaperLyricLine[] | null
  readonly lyricsState: 'ready' | 'unavailable' | 'error'
  readonly songMid: string | null
  readonly coverUrl: string | null
}

export interface LyricsResolver {
  resolve(track: WallpaperTrack, durationMs: number): Promise<ResolvedLyrics>
}

/** 封面统一走自定义协议，由主进程抓取 QQ 封面并缓存。 */
export function coverUrlFor(albumMid: string | null): string | null {
  return albumMid === null || albumMid === '' ? null : `fangcun-cover://media/${albumMid}.jpg`
}

const empty: ResolvedLyrics = {
  lyrics: '',
  wordLyrics: null,
  lyricsState: 'unavailable',
  songMid: null,
  coverUrl: null,
}

/** 生产用的歌词解析：搜索 → 匹配 → 逐行 LRC → 逐字 QRC（失败不阻塞行歌词）。 */
export function createQqLyricsResolver(): LyricsResolver {
  return {
    async resolve(track, durationMs): Promise<ResolvedLyrics> {
      let matched: ReturnType<typeof selectCandidate> = null
      try {
        const candidates = await searchSongs(trackSearchKeyword(track))
        matched = selectCandidate(candidates, {
          title: track.title,
          artist: track.artist,
          ...(track.album === '' ? {} : { album: track.album }),
          ...(durationMs > 0 ? { durationMs } : {}),
        })
      } catch {
        return { ...empty, lyricsState: 'error' }
      }
      if (matched === null) return empty

      const resolvedTrack: WallpaperTrack = {
        ...track,
        songMid: matched.songMid,
        coverUrl: coverUrlFor(matched.albumMid),
      }
      void resolvedTrack

      let lyricText: string | null = null
      try {
        lyricText = await fetchLyric(matched.songMid)
      } catch {
        return {
          ...empty,
          lyricsState: 'error',
          songMid: matched.songMid,
          coverUrl: coverUrlFor(matched.albumMid),
        }
      }

      let wordLyrics: WallpaperLyricLine[] | null = null
      try {
        const qrc = await fetchQrc(matched.songMid, matched.songId)
        if (qrc !== null) wordLyrics = decodeAndParseQrc(qrc.hex)
      } catch {
        // 逐字失败不影响行歌词。
      }

      const lrcLines =
        lyricText === null ? [] : parseLrc(lyricText, { title: track.title, artist: track.artist })
      const merged = mergeLyricLines(
        filterLyricLines(lrcLines, { title: track.title, artist: track.artist }),
        wordLyrics === null
          ? null
          : filterLyricLines(wordLyrics, { title: track.title, artist: track.artist }),
      )

      if (merged.length === 0) {
        return {
          ...empty,
          lyrics: lyricText ?? '',
          songMid: matched.songMid,
          coverUrl: coverUrlFor(matched.albumMid),
        }
      }

      return {
        lyrics: lyricText ?? '',
        wordLyrics: merged,
        lyricsState: 'ready',
        songMid: matched.songMid,
        coverUrl: coverUrlFor(matched.albumMid),
      }
    },
  }
}
