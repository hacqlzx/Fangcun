/**
 * LRC 歌词解析与查询：多时间戳、offset、署名过滤与逐字填充计算。
 * 纯函数，不依赖网络与 Electron。
 */

import type { WallpaperLyricLine, WallpaperWord } from '@fangcun/contracts'

const MAX_OFFSET_MS = 600_000

const SIGNATURE_PATTERN =
  /^(作词|作曲|编曲|制作人|演唱|原唱|和声|监制|录音|混音|母带|出品|词|曲|lyrics?|lyricist|composer|writer|arranger|producer|singer)\s*[:：]/i

/** 「作词 / 作曲 / 编曲 …」这类署名行不进入歌词。 */
export function isSignatureLine(text: string): boolean {
  return SIGNATURE_PATTERN.test(text.trim())
}

function parseTimestampTag(
  minutes: string,
  seconds: string,
  fraction: string | undefined,
): number | null {
  const mm = Number.parseInt(minutes, 10)
  const ss = Number.parseInt(seconds, 10)
  if (!Number.isFinite(mm) || !Number.isFinite(ss) || ss > 59) return null
  let ms = 0
  if (fraction !== undefined) {
    const digits = fraction.padEnd(3, '0').slice(0, 3)
    ms = Number.parseInt(digits, 10)
    if (!Number.isFinite(ms)) return null
  }
  return mm * 60_000 + ss * 1000 + ms
}

const TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

/**
 * LRC 解析：支持多时间戳、`[offset:]`、同时间戳合并为 `" / "`；
 * 丢弃无时间标签行、空白行、署名行与「歌名 - 歌手」标题行。
 */
export function parseLrc(
  text: string,
  meta: { readonly title?: string; readonly artist?: string } = {},
): WallpaperLyricLine[] {
  const offsetMatch = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(text)
  const rawOffset = offsetMatch?.[1] === undefined ? 0 : Number.parseInt(offsetMatch[1], 10)
  const offset = Number.isFinite(rawOffset) && Math.abs(rawOffset) <= MAX_OFFSET_MS ? rawOffset : 0

  const byTime = new Map<number, string>()
  const titleLine = meta.title === undefined ? null : `${meta.title} - ${meta.artist ?? ''}`.trim()
  const titleOnly = meta.title?.trim() ?? null

  for (const rawLine of text.split(/\r?\n/)) {
    TAG.lastIndex = 0
    const timestamps: Array<number | null> = []
    let cursor = 0
    for (;;) {
      TAG.lastIndex = cursor
      const match = TAG.exec(rawLine)
      if (match === null) break
      if (match.index !== cursor) break
      timestamps.push(parseTimestampTag(match[1] ?? '', match[2] ?? '', match[3]))
      cursor = match.index + match[0].length
    }
    if (timestamps.length === 0) continue

    const content = rawLine.slice(cursor).trim()
    if (content === '') continue
    if (content.startsWith('[offset:')) continue
    if (isSignatureLine(content)) continue
    if (titleLine !== null && (content === titleLine || content === titleOnly)) continue

    for (const timestamp of timestamps) {
      if (timestamp === null) continue
      const time = Math.max(0, timestamp + offset)
      const existing = byTime.get(time)
      byTime.set(time, existing === undefined ? content : `${existing} / ${content}`)
    }
  }

  const lines = [...byTime.entries()]
    .map(([timeMs, content]) => ({ timeMs, durationMs: 0, text: content, words: [] }))
    .sort((left, right) => left.timeMs - right.timeMs)

  return lines.map((line, index) => {
    const next = lines[index + 1]
    const duration = next === undefined ? 0 : Math.max(0, next.timeMs - line.timeMs)
    return { ...line, durationMs: duration }
  })
}

/** 过滤署名行与「歌名 - 歌手」标题行（QRC/LRC 共用）。 */
export function filterLyricLines(
  lines: readonly WallpaperLyricLine[],
  meta: { readonly title?: string; readonly artist?: string },
): WallpaperLyricLine[] {
  const title = meta.title?.trim().toLowerCase() ?? ''
  const artist = meta.artist?.trim().toLowerCase() ?? ''
  return lines.filter((line) => {
    const text = line.text.trim()
    if (text === '' || isSignatureLine(text)) return false
    const lower = text.toLowerCase()
    if (title !== '' && lower === title) return false
    if (title !== '' && artist !== '' && lower === `${title} - ${artist}`) return false
    if (title !== '' && lower.startsWith(`${title} - `)) return false
    return true
  })
}

/** 逐字歌词整体有效才采用；否则回退到行歌词。 */
export function mergeLyricLines(
  lrcLines: readonly WallpaperLyricLine[],
  wordLines: readonly WallpaperLyricLine[] | null,
): WallpaperLyricLine[] {
  if (wordLines !== null) {
    const usable = wordLines.filter((line) => line.words.length > 0 && line.text.trim() !== '')
    if (usable.length > 0) return [...usable].sort((left, right) => left.timeMs - right.timeMs)
  }
  return [...lrcLines]
}

/** 二分查找当前行，返回 -1 表示还没到第一行。 */
export function findLineIndex(lines: readonly WallpaperLyricLine[], positionMs: number): number {
  let low = 0
  let high = lines.length - 1
  let result = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    const line = lines[middle]
    if (line === undefined) break
    if (line.timeMs <= positionMs) {
      result = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return result
}

/** 逐字填充比例：当前字线性插值，0–1。 */
export function wordFillRatio(positionMs: number, word: WallpaperWord): number {
  if (word.durationMs <= 0) return positionMs >= word.startMs ? 1 : 0
  const ratio = (positionMs - word.startMs) / word.durationMs
  return Math.min(1, Math.max(0, ratio))
}

/** 当前行的可读上下文：当前行 + 前后最多 3 行。 */
export function contextWindow(
  lines: readonly WallpaperLyricLine[],
  index: number,
  radius = 3,
): Array<{ line: WallpaperLyricLine; index: number; offset: number }> {
  if (index < 0) return []
  const start = Math.max(0, index - radius)
  const end = Math.min(lines.length - 1, index + radius)
  const result: Array<{ line: WallpaperLyricLine; index: number; offset: number }> = []
  for (let cursor = start; cursor <= end; cursor += 1) {
    const line = lines[cursor]
    if (line === undefined) continue
    result.push({ line, index: cursor, offset: cursor - index })
  }
  return result
}
