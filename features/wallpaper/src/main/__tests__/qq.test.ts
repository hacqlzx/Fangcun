import { describe, expect, it } from 'vitest'
import {
  fetchCover,
  fetchLyric,
  fetchQrc,
  type QqCandidate,
  QqError,
  searchSongs,
  selectCandidate,
} from '../qq'

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

interface Captured {
  url: string
  init: RequestInit | undefined
}

function fakeFetch(payload: unknown, captured: Captured[] = []): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(input), init })
    return jsonResponse(payload)
  }) as typeof fetch
}

const candidate = (overrides: Partial<QqCandidate> = {}): QqCandidate => ({
  songMid: '0039MnYb0qxYhV',
  songId: 123456,
  title: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  albumMid: '000MkMni19ClKG',
  durationMs: 269_000,
  ...overrides,
})

describe('searchSongs', () => {
  it('解析候选并带 QQ 头与搜索参数', async () => {
    const captured: Captured[] = []
    const fetchImpl = fakeFetch(
      {
        code: 0,
        data: {
          song: {
            list: [
              {
                songmid: '0039MnYb0qxYhV',
                songid: 123456,
                songname: '晴天',
                singer: [{ name: '周杰伦' }],
                albumname: '叶惠美',
                albummid: '000MkMni19ClKG',
                interval: 269,
              },
            ],
          },
        },
      },
      captured,
    )

    const candidates = await searchSongs('晴天 周杰伦', { fetchImpl })
    expect(candidates).toEqual([candidate()])

    const request = captured[0]
    expect(request?.url).toContain('client_search_cp')
    expect(new URL(request?.url ?? '').searchParams.get('w')).toBe('晴天 周杰伦')
    const headers = request?.init?.headers as Record<string, string>
    expect(headers.Referer).toBe('https://y.qq.com/')
    expect(headers['User-Agent']).toContain('QQWallpaper')
  })

  it('业务码非 0 抛上游异常', async () => {
    const fetchImpl = fakeFetch({ code: -1 })
    await expect(searchSongs('晴天', { fetchImpl })).rejects.toMatchObject({ code: 'upstream' })
  })
})

describe('selectCandidate', () => {
  it('标题精确 + 歌手匹配 + 时长容差内命中', () => {
    expect(
      selectCandidate([candidate()], { title: '晴天', artist: '周杰伦', durationMs: 270_000 }),
    ).toEqual(candidate())
  })

  it('歌手集合与顺序无关，但不允许「包含」式匹配', () => {
    const reversed = candidate({ artist: '袁咏琳 / 周杰伦' })
    expect(
      selectCandidate([reversed], {
        title: '晴天',
        artist: '周杰伦 / 袁咏琳',
        durationMs: 269_000,
      }),
    ).toEqual(reversed)
    expect(selectCandidate([reversed], { title: '晴天', artist: '周杰伦' })).toBeNull()
  })

  it('标题或歌手不符返回 null', () => {
    expect(selectCandidate([candidate()], { title: '晴天', artist: '陈奕迅' })).toBeNull()
    expect(selectCandidate([candidate()], { title: '夜曲', artist: '周杰伦' })).toBeNull()
  })

  it('同分并列视为歧义，宁可不显示', () => {
    const first = candidate({ songMid: 'a' })
    const second = candidate({ songMid: 'b' })
    expect(selectCandidate([first, second], { title: '晴天', artist: '周杰伦' })).toBeNull()
  })

  it('无专辑时按时长 ±2 s 过滤；有专辑时按专辑过滤', () => {
    expect(
      selectCandidate([candidate({ durationMs: 1000 })], {
        title: '晴天',
        artist: '周杰伦',
        durationMs: 269_000,
      }),
    ).toBeNull()
    expect(
      selectCandidate([candidate({ durationMs: 1000, album: '叶惠美' })], {
        title: '晴天',
        artist: '周杰伦',
        album: '叶惠美',
        durationMs: 269_000,
      }),
    ).not.toBeNull()
  })
})

describe('fetchLyric / fetchQrc / fetchCover', () => {
  it('歌词成功返回原始文本；业务码非 0 抛上游异常', async () => {
    const ok = fakeFetch({ code: 0, lyric: '[00:01.00]晴天\n[00:02.00]故事' })
    await expect(fetchLyric('mid', { fetchImpl: ok })).resolves.toContain('故事')

    const broken = fakeFetch({ code: -1310 })
    await expect(fetchLyric('mid', { fetchImpl: broken })).rejects.toBeInstanceOf(QqError)
  })

  it('逐字歌词返回 hex；songID 不一致或 qrc=0 放弃', async () => {
    const ok = fakeFetch({ req: { code: 0, data: { qrc: 1, songID: 123, lyric: 'aabb' } } })
    await expect(fetchQrc('mid', 123, { fetchImpl: ok })).resolves.toEqual({
      hex: 'aabb',
      songId: 123,
    })

    const mismatch = fakeFetch({ req: { code: 0, data: { qrc: 1, songID: 999, lyric: 'aabb' } } })
    await expect(fetchQrc('mid', 123, { fetchImpl: mismatch })).resolves.toBeNull()

    const noQrc = fakeFetch({ req: { code: 0, data: { qrc: 0, lyric: 'aabb' } } })
    await expect(fetchQrc('mid', 123, { fetchImpl: noQrc })).resolves.toBeNull()
  })

  it('封面校验 JPEG 魔数', async () => {
    const fetchImpl = (async () =>
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))) as typeof fetch
    const cover = await fetchCover('albumMid', { fetchImpl })
    expect(cover?.[0]).toBe(0xff)
    expect(cover?.[1]).toBe(0xd8)

    const notJpeg = (async () => new Response(new Uint8Array([1, 2, 3]))) as typeof fetch
    await expect(fetchCover('albumMid', { fetchImpl: notJpeg })).resolves.toBeNull()
  })
})
