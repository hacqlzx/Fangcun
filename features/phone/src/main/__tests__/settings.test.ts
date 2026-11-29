import type { PhoneVideoSettings } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VIDEO_SETTINGS,
  deviceKey,
  deviceSettingsPath,
  globalSettingsPath,
  loadVideoSettings,
  PhoneSettingsError,
  parseVideoSettings,
  saveVideoSettings,
  type VideoSettingsIo,
  validateVideoSettings,
} from '../settings'

function createIo(files: Record<string, unknown> = {}): VideoSettingsIo & {
  files: Map<string, unknown>
  failWrites: boolean
} {
  const state = {
    files: new Map<string, unknown>(Object.entries(files)),
    failWrites: false,
    async read(path: string) {
      return state.files.has(path) ? state.files.get(path) : null
    },
    async write(path: string, value: unknown) {
      if (state.failWrites) throw new Error('disk full')
      state.files.set(path, value)
    },
  }
  return state
}

const custom: PhoneVideoSettings = {
  maxFps: 30,
  videoBitRateMbps: 16,
  videoCodec: 'h265',
  turnScreenOff: true,
  keepAwake: true,
}

describe('deviceKey', () => {
  it('SHA256 大写十六进制，不含非法路径字符，不同序列号不同目录', () => {
    expect(deviceKey('87GY:G')).toMatch(/^[0-9A-F]{64}$/)
    expect(deviceKey('a')).not.toBe(deviceKey('b'))
    expect(deviceSettingsPath('192.168.1.2:5555')).toContain('/devices/')
    expect(deviceSettingsPath('192.168.1.2:5555')).not.toContain(':5555')
  })
})

describe('validateVideoSettings', () => {
  it('默认值合法；边界 0 FPS / 50 Mbps 合法', () => {
    expect(validateVideoSettings(DEFAULT_VIDEO_SETTINGS)).toEqual(DEFAULT_VIDEO_SETTINGS)
    expect(validateVideoSettings({ ...DEFAULT_VIDEO_SETTINGS, maxFps: 0 }).maxFps).toBe(0)
    expect(
      validateVideoSettings({ ...DEFAULT_VIDEO_SETTINGS, videoBitRateMbps: 50 }).videoBitRateMbps,
    ).toBe(50)
  })

  it('越界与非法编码被拒', () => {
    expect(() => validateVideoSettings({ ...DEFAULT_VIDEO_SETTINGS, maxFps: 121 })).toThrow(
      PhoneSettingsError,
    )
    expect(() => validateVideoSettings({ ...DEFAULT_VIDEO_SETTINGS, maxFps: -1 })).toThrow()
    expect(() =>
      validateVideoSettings({ ...DEFAULT_VIDEO_SETTINGS, videoBitRateMbps: 0 }),
    ).toThrow()
    expect(() =>
      validateVideoSettings({ ...DEFAULT_VIDEO_SETTINGS, videoBitRateMbps: 51 }),
    ).toThrow()
    expect(() =>
      validateVideoSettings({ ...DEFAULT_VIDEO_SETTINGS, videoCodec: 'vp9' as never }),
    ).toThrow()
  })
})

describe('parseVideoSettings（旧文件容错）', () => {
  it('旧 PascalCase 文件可读', () => {
    expect(
      parseVideoSettings({
        MaxFps: 30,
        VideoBitRateMbps: 16,
        VideoCodec: 'h265',
        TurnScreenOff: true,
        KeepAwake: true,
      }),
    ).toEqual(custom)
  })

  it('旧文件没有 KeepAwake 时默认不保持唤醒', () => {
    expect(parseVideoSettings({ MaxFps: 30, VideoBitRateMbps: 16 })).toEqual({
      maxFps: 30,
      videoBitRateMbps: 16,
      videoCodec: 'h264',
      turnScreenOff: false,
      keepAwake: false,
    })
  })

  it('缺 VideoCodec 时保留帧率/码率并采用 H.264', () => {
    expect(parseVideoSettings({ MaxFps: 45, VideoBitRateMbps: 12 })).toEqual({
      maxFps: 45,
      videoBitRateMbps: 12,
      videoCodec: 'h264',
      turnScreenOff: false,
      keepAwake: false,
    })
  })

  it('未知编码、越界值、非对象一律视为无效', () => {
    expect(parseVideoSettings({ MaxFps: 60, VideoBitRateMbps: 8, VideoCodec: 'vp9' })).toBeNull()
    expect(parseVideoSettings({ MaxFps: 200, VideoBitRateMbps: 8 })).toBeNull()
    expect(parseVideoSettings(null)).toBeNull()
    expect(parseVideoSettings('nope')).toBeNull()
  })
})

describe('loadVideoSettings / saveVideoSettings', () => {
  it('回退链：设备文件 → 全局文件 → 默认值', async () => {
    const serial = '87GY'
    const empty = createIo()
    expect(await loadVideoSettings(empty, serial)).toEqual(DEFAULT_VIDEO_SETTINGS)

    const globalOnly = createIo({ [globalSettingsPath()]: { MaxFps: 30, VideoBitRateMbps: 4 } })
    expect((await loadVideoSettings(globalOnly, serial)).maxFps).toBe(30)

    const both = createIo({
      [globalSettingsPath()]: { MaxFps: 30, VideoBitRateMbps: 4 },
      [deviceSettingsPath(serial)]: { MaxFps: 90, VideoBitRateMbps: 20, VideoCodec: 'h264' },
    })
    expect((await loadVideoSettings(both, serial)).maxFps).toBe(90)
  })

  it('设备文件损坏时回退全局文件', async () => {
    const serial = '87GY'
    const io = createIo({
      [globalSettingsPath()]: { MaxFps: 24, VideoBitRateMbps: 5 },
      [deviceSettingsPath(serial)]: { MaxFps: 'bad' },
    })
    expect((await loadVideoSettings(io, serial)).maxFps).toBe(24)
  })

  it('保存先校验再写设备文件，保留上次有效值', async () => {
    const serial = '87GY'
    const io = createIo()
    await saveVideoSettings(io, serial, custom)
    expect(io.files.get(deviceSettingsPath(serial))).toEqual(custom)

    await expect(saveVideoSettings(io, serial, { ...custom, maxFps: 300 })).rejects.toThrow(
      PhoneSettingsError,
    )
    expect(io.files.get(deviceSettingsPath(serial))).toEqual(custom)
  })

  it('写入失败给出「无法保存画质设置」文案', async () => {
    const io = createIo()
    io.failWrites = true
    await expect(saveVideoSettings(io, '87GY', custom)).rejects.toThrow('无法保存画质设置')
  })
})
