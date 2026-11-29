import { describe, expect, it } from 'vitest'
import { parseLrc } from '../../shared/lrc'
import { fetchLyric, fetchQrc, searchSongs } from '../qq'
import { decodeAndParseQrc } from '../qrc'

/**
 * 真实 QQ 接口验收：只在 FCAN_QQ_LIVE=1 时运行。
 * 同时用真实 QRC 密文验证「标准 TDEA 等价于旧版自定义 3DES」这一 P0 假设。
 */
const enabled = process.env.FCAN_QQ_LIVE === '1'

describe.skipIf(!enabled)('真实 QQ 接口（FCAN_QQ_LIVE）', () => {
  it('搜索命中 → 逐行歌词可解析', async () => {
    const candidates = await searchSongs('晴天 周杰伦')
    expect(candidates.length).toBeGreaterThan(0)

    const selected =
      candidates.find((item) => item.title === '晴天' && item.artist.includes('周杰伦')) ?? null
    expect(selected).not.toBeNull()
    if (selected === null) return

    const lyric = await fetchLyric(selected.songMid)
    expect(lyric).not.toBeNull()
    const lines = parseLrc(lyric ?? '', { title: '晴天', artist: '周杰伦' })
    expect(lines.length).toBeGreaterThan(0)
    expect(lines[0]?.timeMs).toBeGreaterThanOrEqual(0)
  }, 60_000)

  it('逐字歌词：QRC 解密成功且解析出逐字时间轴（验证 3DES 实现）', async () => {
    const candidates = await searchSongs('晴天 周杰伦')
    const selected =
      candidates.find((item) => item.title === '晴天' && item.artist.includes('周杰伦')) ?? null
    expect(selected).not.toBeNull()
    if (selected === null) return

    const qrc = await fetchQrc(selected.songMid, selected.songId)
    expect(qrc).not.toBeNull()
    if (qrc === null) return

    const lines = decodeAndParseQrc(qrc.hex)
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.some((line) => line.words.length > 0)).toBe(true)
    console.log(`[live] QRC ${lines.length} 行，首行「${lines[0]?.text ?? ''}」`)
  }, 60_000)
})
