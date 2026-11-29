import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseSmtcLine, pickQqSession, type SmtcSession, writeSmtcScript } from '../smtc'

const session = (overrides: Partial<SmtcSession> = {}): SmtcSession => ({
  appId: 'Tencent.QQMusic',
  title: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  playback: 'playing',
  positionMs: 10_000,
  durationMs: 269_000,
  ...overrides,
})

describe('parseSmtcLine', () => {
  it('解析 sidecar 的 JSONL，映射播放状态', () => {
    const line = JSON.stringify({
      sessions: [
        session(),
        session({ appId: 'Chrome', title: 'Tab', playback: 'paused' }),
        session({ appId: 'X', playback: 'whatever' as never }),
      ],
      at: '2026-11-25T12:00:00Z',
    })
    const sessions = parseSmtcLine(line)
    expect(sessions).toHaveLength(3)
    expect(sessions?.[0]?.playback).toBe('playing')
    expect(sessions?.[1]?.playback).toBe('paused')
    expect(sessions?.[2]?.playback).toBe('stopped')
  })

  it('噪声行、非 JSON、空行返回 null', () => {
    expect(parseSmtcLine('')).toBeNull()
    expect(parseSmtcLine('PS C:\\> warning')).toBeNull()
    expect(parseSmtcLine('{bad json')).toBeNull()
    expect(parseSmtcLine('{"other":1}')).toEqual([])
  })

  it('缺失字段用安全默认值', () => {
    const [parsed] = parseSmtcLine('{"sessions":[{"appId":"Tencent.QQMusic"}]}') ?? []
    expect(parsed).toEqual({
      appId: 'Tencent.QQMusic',
      title: '',
      artist: '',
      album: '',
      playback: 'stopped',
      positionMs: 0,
      durationMs: 0,
    })
  })
})

describe('writeSmtcScript', () => {
  it('脚本以 UTF-8 BOM 写入，Windows PowerShell 才能正确解析中文注释', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'fangcun-smtc-test-'))
    try {
      const path = await writeSmtcScript(directory)
      const raw = await readFile(path)
      expect(raw[0]).toBe(0xef)
      expect(raw[1]).toBe(0xbb)
      expect(raw[2]).toBe(0xbf)
      const text = raw.subarray(3).toString('utf8')
      expect(text).toContain('[Console]::OutputEncoding')
      expect(text).toContain('GlobalSystemMediaTransportControlsSessionManager')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})

describe('pickQqSession', () => {
  it('只保留 QQ 音乐会话', () => {
    expect(pickQqSession([session({ appId: 'Chrome' }), session()])?.title).toBe('晴天')
    expect(pickQqSession([session({ appId: 'Chrome' })])).toBeNull()
  })
})
