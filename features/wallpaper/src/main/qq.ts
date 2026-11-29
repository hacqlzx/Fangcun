/**
 * QQ 音乐上游访问：搜索、曲目匹配、逐行 LRC、逐字 QRC 密文与封面。
 * 所有响应都做结构校验与大小上限；业务码非 0 视为上游异常。
 */

import type { WallpaperTrack } from '@fangcun/contracts'

const USER_AGENT = 'Mozilla/5.0 QQWallpaper/0.1.0'
const REFERER = 'https://y.qq.com/'
const DEFAULT_TIMEOUT_MS = 12_000
const MAX_COVER_BYTES = 4 * 1024 * 1024
const MAX_LYRIC_BYTES = 2 * 1024 * 1024

export type QqErrorCode = 'upstream' | 'timeout' | 'invalid-payload'

/** QQ 上游错误：code 区分上游失败、超时与响应格式不合法。 */
export class QqError extends Error {
  readonly code: QqErrorCode

  constructor(code: QqErrorCode, message: string) {
    super(message)
    this.name = 'QqError'
    this.code = code
  }
}

export interface QqCandidate {
  readonly songMid: string
  readonly songId: number | null
  readonly title: string
  readonly artist: string
  readonly album: string
  readonly albumMid: string | null
  readonly durationMs: number | null
}

export interface QqClientOptions {
  readonly fetchImpl?: typeof fetch
  readonly timeoutMs?: number
}

interface JsonRecord {
  readonly [key: string]: unknown
}

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

async function request(
  url: string,
  options: QqClientOptions,
  init: RequestInit = {},
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? fetch
  try {
    const response = await fetchImpl(url, {
      ...init,
      headers: {
        'User-Agent': USER_AGENT,
        Referer: REFERER,
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    })
    if (!response.ok) throw new QqError('upstream', `HTTP ${response.status}`)
    return response
  } catch (error) {
    if (error instanceof QqError) throw error
    const name = (error as { name?: string } | null)?.name
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new QqError('timeout', 'QQ 请求超时')
    }
    throw new QqError('upstream', error instanceof Error ? error.message : 'QQ 请求失败')
  }
}

async function requestJson(
  url: string,
  options: QqClientOptions,
  init?: RequestInit,
): Promise<JsonRecord> {
  const response = await request(url, options, init)
  const parsed = asRecord(JSON.parse(await response.text()))
  if (parsed === null) throw new QqError('invalid-payload', 'QQ 响应不是对象')
  return parsed
}

/** 搜索候选歌曲；业务码非 0 视为上游异常。 */
export async function searchSongs(
  keyword: string,
  options: QqClientOptions = {},
): Promise<QqCandidate[]> {
  const params = new URLSearchParams({
    format: 'json',
    n: '10',
    p: '1',
    cr: '1',
    g_tk: '5381',
    t: '0',
    w: keyword,
  })
  const json = await requestJson(
    `https://c.y.qq.com/soso/fcgi-bin/client_search_cp?${params.toString()}`,
    options,
  )
  if (asNumber(json.code) !== 0) {
    throw new QqError('upstream', `QQ search business code ${String(json.code)}`)
  }
  const list = asArray(asRecord(asRecord(json.data)?.song)?.list)
  const candidates: QqCandidate[] = []
  for (const item of list) {
    const record = asRecord(item)
    if (record === null) continue
    const songMid = asString(record.songmid)
    const title = asString(record.songname)
    if (songMid === '' || title === '') continue
    const artists = asArray(record.singer)
      .map((singer) => asString(asRecord(singer)?.name))
      .filter((name) => name !== '')
    const interval = asNumber(record.interval)
    candidates.push({
      songMid,
      songId: asNumber(record.songid),
      title,
      artist: artists.join(' / '),
      album: asString(record.albumname),
      albumMid: asString(record.albummid) === '' ? null : asString(record.albummid),
      durationMs: interval === null ? null : interval * 1000,
    })
  }
  return candidates
}

function normalize(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*([()])\s*/g, '$1')
    .toLowerCase()
}

/** 歌手集合归一化：按 / & 、 ; 等分隔后排序，顺序与写法不影响匹配。 */
function artistKey(value: string): string {
  return normalize(value)
    .split(/\s*[/&、;,，；]\s*/)
    .filter((part) => part !== '')
    .sort()
    .join('|')
}

/**
 * 曲目匹配（对齐旧版 Select）：标题与歌手集合必须精确一致；
 * 专辑非空时要求专辑一致，否则要求时长 ±2 s；同分并列视为歧义。
 */
export function selectCandidate(
  candidates: readonly QqCandidate[],
  track: {
    readonly title: string
    readonly artist: string
    readonly album?: string
    readonly durationMs?: number
  },
): QqCandidate | null {
  const title = normalize(track.title)
  const artist = artistKey(track.artist)
  const album = track.album ?? ''
  const albumKey = album === '' ? '' : normalize(album)
  const duration = track.durationMs ?? 0

  const eligible = candidates
    .filter(
      (candidate) =>
        normalize(candidate.title) === title &&
        artistKey(candidate.artist) === artist &&
        candidate.songMid !== '',
    )
    .filter((candidate) => {
      if (albumKey !== '') return normalize(candidate.album) === albumKey
      return (
        duration > 0 &&
        candidate.durationMs !== null &&
        Math.abs(candidate.durationMs - duration) <= 2000
      )
    })

  const deduped = new Map<string, QqCandidate>()
  for (const candidate of eligible) {
    if (!deduped.has(candidate.songMid)) deduped.set(candidate.songMid, candidate)
  }

  const scored = [...deduped.values()].map((candidate) => ({
    candidate,
    score:
      (albumKey === '' ? 0 : 100) +
      (duration > 0 &&
      candidate.durationMs !== null &&
      Math.abs(candidate.durationMs - duration) <= 2000
        ? 20
        : 0),
  }))
  scored.sort((left, right) => right.score - left.score)

  const best = scored[0]
  if (best === undefined) return null
  const second = scored[1]
  if (second !== undefined && second.score === best.score) return null
  return best.candidate
}

/** 逐行歌词：业务码非 0 视为上游异常；空歌词返回 null。 */
export async function fetchLyric(
  songMid: string,
  options: QqClientOptions = {},
): Promise<string | null> {
  const params = new URLSearchParams({
    format: 'json',
    nobase64: '1',
    g_tk: '5381',
    loginUin: '0',
    hostUin: '0',
    inCharset: 'utf8',
    outCharset: 'utf-8',
    notice: '0',
    platform: 'yqq',
    needNewCode: '0',
    songmid: songMid,
  })
  const response = await request(
    `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?${params.toString()}`,
    options,
  )
  const text = await response.text()
  if (text.length > MAX_LYRIC_BYTES) throw new QqError('invalid-payload', '歌词响应超限')
  let json: JsonRecord
  try {
    const parsed = asRecord(JSON.parse(text))
    if (parsed === null) return null
    json = parsed
  } catch {
    throw new QqError('invalid-payload', '歌词响应不是 JSON')
  }
  if (asNumber(json.code) !== 0) {
    throw new QqError('upstream', `QQ lyric business code ${String(json.code)}`)
  }
  const lyric = asString(json.lyric)
  return lyric.trim() === '' ? null : lyric
}

/** 逐字歌词：取 QRC 十六进制密文；songID 与匹配结果不一致时放弃。 */
export async function fetchQrc(
  songMid: string,
  songId: number | null,
  options: QqClientOptions = {},
): Promise<{ hex: string; songId: number | null } | null> {
  const body = {
    comm: { ct: 24, cv: 0 },
    req: {
      module: 'music.musichallSong.PlayLyricInfo',
      method: 'GetPlayLyricInfo',
      param: {
        songMid,
        songId: songId ?? 0,
        crypt: 1,
        lrc_t: 0,
        qrc: 1,
        qrc_t: 0,
        roma: 0,
        trans: 0,
        type: 1,
      },
    },
  }
  const json = await requestJson('https://u.y.qq.com/cgi-bin/musicu.fcg', options, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const req = asRecord(json.req)
  if (req === null || asNumber(req.code) !== 0) return null
  const data = asRecord(req.data)
  if (data === null) return null
  if (asNumber(data.qrc) !== 1) return null
  const responseSongId = asNumber(data.songID) ?? asNumber(data.songId)
  if (songId !== null && responseSongId !== null && responseSongId !== songId) return null
  const hex = asString(data.lyric)
  return hex === '' ? null : { hex, songId: responseSongId }
}

/** 封面：校验 JPEG 魔数与 4 MB 上限。 */
export async function fetchCover(
  albumMid: string,
  options: QqClientOptions = {},
): Promise<Buffer | null> {
  if (albumMid === '') return null
  const response = await request(
    `https://y.gtimg.cn/music/photo_new/T002R800x800M000${albumMid}.jpg`,
    options,
  )
  const data = Buffer.from(await response.arrayBuffer())
  if (data.byteLength > MAX_COVER_BYTES) throw new QqError('invalid-payload', '封面超过 4 MB')
  if (data[0] !== 0xff || data[1] !== 0xd8) return null
  return data
}

/** 搜索关键词：标题 + 歌手，与旧版保持一致。 */
export function trackSearchKeyword(track: Pick<WallpaperTrack, 'title' | 'artist'>): string {
  return `${track.title} ${track.artist}`.trim()
}
