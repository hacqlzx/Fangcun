import { describe, expect, it } from 'vitest'
import { audioServerOptions, newScid, videoServerOptions } from '../options'
import {
  ACTION_DOWN,
  ANDROID_KEYCODE,
  AudioStreamParser,
  backOrScreenOnMessage,
  canInjectTextDirectly,
  DeviceMessageParser,
  getClipboardMessage,
  keycodeMessage,
  parseAudioCodecId,
  parsePacketHeader,
  parseSessionHeader,
  parseVideoCodecId,
  rotateDeviceMessage,
  scrollMessage,
  setClipboardMessage,
  setDisplayPowerMessage,
  textMessage,
  touchMessage,
  VideoStreamParser,
} from '../protocol'

function header(options: { ptsUs?: number; config?: boolean; key?: boolean; size: number }) {
  const buffer = Buffer.alloc(12)
  let value = BigInt(options.ptsUs ?? 0)
  if (options.config) value |= 1n << 62n
  if (options.key) value |= 1n << 61n
  buffer.writeBigUInt64BE(value, 0)
  buffer.writeUInt32BE(options.size, 8)
  return buffer
}

function sessionHeader(width: number, height: number) {
  const buffer = Buffer.alloc(12)
  buffer.writeInt32BE(0x80000000 | 0, 0)
  buffer.writeUInt32BE(width, 4)
  buffer.writeUInt32BE(height, 8)
  return buffer
}

function meta(name: string) {
  const buffer = Buffer.alloc(64)
  buffer.write(name, 0, 'utf8')
  return buffer
}

describe('parseVideoCodecId / parseAudioCodecId', () => {
  it('识别三种视频编码与音频编码；0 表示音频被禁用', () => {
    expect(parseVideoCodecId(0x68323634)).toBe('h264')
    expect(parseVideoCodecId(0x68323635)).toBe('h265')
    expect(parseVideoCodecId(0x00617631)).toBe('av1')
    expect(parseVideoCodecId(0x12345678)).toBeNull()
    expect(parseAudioCodecId(0x6f707573)).toBe('opus')
    expect(parseAudioCodecId(0)).toBe('disabled')
  })
})

describe('parsePacketHeader / parseSessionHeader', () => {
  it('解码 PTS 与三个标志位', () => {
    const parsed = parsePacketHeader(header({ ptsUs: 249197466462, key: true, size: 480 }))
    expect(parsed).toEqual({ ptsUs: 249197466462, key: true, config: false, size: 480 })
    const config = parsePacketHeader(header({ config: true, size: 32 }))
    expect(config.config).toBe(true)
    expect(config.ptsUs).toBe(0)
  })

  it('会话包携带宽高', () => {
    expect(parseSessionHeader(sessionHeader(1260, 1920))).toEqual({ width: 1260, height: 1920 })
  })
})

describe('VideoStreamParser', () => {
  it('按 dummy → 设备名 → codec → 会话包 → 数据包顺序解析，且允许任意切包', () => {
    const parser = new VideoStreamParser(true)
    const config = Buffer.from([0, 0, 0, 1, 0x67, 0x64, 0x00, 0x32])
    const key = Buffer.from([0, 0, 0, 1, 0x65, 0x88])
    const delta = Buffer.from([0, 0, 0, 1, 0x41, 0x9a])
    const stream = Buffer.concat([
      Buffer.from([0]),
      meta('DBY2-W00'),
      Buffer.from([0x68, 0x32, 0x36, 0x34]),
      sessionHeader(1260, 1920),
      header({ config: true, size: config.length }),
      config,
      header({ ptsUs: 1000, key: true, size: key.length }),
      key,
      header({ ptsUs: 2000, size: delta.length }),
      delta,
    ])

    const events = []
    for (let index = 0; index < stream.length; index += 5) {
      events.push(...parser.push(stream.subarray(index, index + 5)))
    }
    expect(events.map((event) => event.type)).toEqual([
      'meta',
      'codec',
      'session',
      'packet',
      'packet',
      'packet',
    ])
    expect(events[0]).toEqual({ type: 'meta', deviceName: 'DBY2-W00' })
    expect(events[1]).toEqual({ type: 'codec', codec: 'h264' })
    expect(events[2]).toEqual({ type: 'session', width: 1260, height: 1920 })
    const last = events[5]
    expect(last).toMatchObject({ type: 'packet', ptsUs: 2000, key: false, config: false })
    if (last?.type === 'packet') expect(Buffer.from(last.data)).toEqual(delta)
  })
})

describe('AudioStreamParser', () => {
  it('解析 opus 编码与音频包', () => {
    const parser = new AudioStreamParser(true)
    const packet = Buffer.from([0xfc, 0xff, 0xfe])
    const stream = Buffer.concat([
      Buffer.from([0]),
      meta('DBY2-W00'),
      Buffer.from('opus', 'latin1'),
      header({ ptsUs: 5000, size: packet.length }),
      packet,
    ])
    const events = parser.push(stream)
    expect(events.map((event) => event.type)).toEqual(['meta', 'codec', 'packet'])
    expect(events[1]).toEqual({ type: 'codec', codec: 'opus' })
  })

  it('codec=0 时报告音频被禁用而不是抛错', () => {
    const parser = new AudioStreamParser(true)
    const events = parser.push(
      Buffer.concat([Buffer.from([0]), meta('x'), Buffer.from([0, 0, 0, 0])]),
    )
    expect(events[1]).toEqual({ type: 'codec', codec: 'disabled' })
  })
})

describe('控制消息序列化（对齐 scrcpy 单测字节布局）', () => {
  it('注入按键：14 字节', () => {
    const message = keycodeMessage(ACTION_DOWN, ANDROID_KEYCODE.home, 5, 0x41)
    expect(message.toString('hex')).toBe('0000000000030000000500000041')
  })

  it('注入文本：类型 + 长度 + UTF-8', () => {
    const message = textMessage('方寸')
    expect(message[0]).toBe(1)
    expect(message.readUInt32BE(1)).toBe(6)
    expect(message.subarray(5).toString('utf8')).toBe('方寸')
  })

  it('触摸：位置、屏幕尺寸、压力、按钮', () => {
    const message = touchMessage({ action: 0, x: 100, y: 200, width: 1080, height: 1920 })
    expect(message).toHaveLength(32)
    expect(message[0]).toBe(2)
    expect(message[1]).toBe(0)
    expect(message.readBigUInt64BE(2)).toBe(2n ** 64n - 1n)
    expect(message.readInt32BE(10)).toBe(100)
    expect(message.readInt32BE(14)).toBe(200)
    expect(message.readUInt16BE(18)).toBe(1080)
    expect(message.readUInt16BE(20)).toBe(1920)
    expect(message.readUInt16BE(22)).toBe(0xffff)
    expect(message.readUInt32BE(24)).toBe(1)
  })

  it('滚轮：16 / -16 映射到 i16 端点', () => {
    const message = scrollMessage({ x: 260, y: 1026, width: 1080, height: 1920, dx: 16, dy: -16 })
    expect(message).toHaveLength(21)
    expect(message.readInt16BE(13)).toBe(0x7fff)
    expect(message.readInt16BE(15)).toBe(-0x8000)
    expect(message.readUInt32BE(17)).toBe(0)
  })

  it('返回/电源/剪贴板', () => {
    expect(backOrScreenOnMessage(1).toString('hex')).toBe('0401')
    expect(setDisplayPowerMessage(false).toString('hex')).toBe('0a00')
    expect(getClipboardMessage().toString('hex')).toBe('0801')
    const clipboard = setClipboardMessage(0x0102030405060708n, 'hi', true)
    expect(clipboard.subarray(0, 10).toString('hex')).toBe('09010203040506070801')
    expect(clipboard.readUInt32BE(10)).toBe(2)
    expect(clipboard.subarray(14).toString()).toBe('hi')
    expect(rotateDeviceMessage().toString('hex')).toBe('0b')
  })

  it('设备剪贴板回执：跨包拼接，类型 0 与类型 1 都能解析', () => {
    const clipboard = Buffer.alloc(13 + 2)
    clipboard.writeUInt8(0, 0)
    clipboard.writeBigUInt64BE(9n, 1)
    clipboard.writeUInt32BE(2, 9)
    clipboard.write('hi', 13, 'utf8')
    const ack = Buffer.alloc(9)
    ack.writeUInt8(1, 0)
    ack.writeBigUInt64BE(3n, 1)

    const parser = new DeviceMessageParser()
    expect(parser.push(clipboard.subarray(0, 7))).toEqual([])
    expect(parser.push(Buffer.concat([clipboard.subarray(7), ack]))).toEqual([
      { type: 'clipboard', sequence: 9n, text: 'hi' },
      { type: 'clipboard-ack', sequence: 3n },
    ])
  })

  it('设备消息：未知类型直接报错，交给调用方停止解析', () => {
    const parser = new DeviceMessageParser()
    expect(() => parser.push(Buffer.from([0x7f]))).toThrow('未知的控制消息类型')
  })
})

describe('服务端参数', () => {
  it('scid 为 8 位小写十六进制，socket 名带 scrcpy_ 前缀', () => {
    const scid = newScid(() => 0.5)
    expect(scid.hex).toMatch(/^[0-9a-f]{8}$/)
    expect(scid.socketName).toBe(`scrcpy_${scid.hex}`)
  })

  it('视频参数包含画质，音频独立', () => {
    const scid = newScid(() => 0.25)
    const settings = {
      maxFps: 30,
      videoBitRateMbps: 16,
      videoCodec: 'h265' as const,
      turnScreenOff: false,
      keepAwake: false,
    }
    const video = videoServerOptions(settings, scid)
    expect(video).toContain(`scid=${scid.hex}`)
    expect(video).toContain('max_size=1920')
    expect(video).toContain('max_fps=30')
    expect(video).toContain('video_bit_rate=16000000')
    expect(video).toContain('video_codec=h265')
    expect(video).toContain('audio=false')
    expect(video).toContain('control=true')
    expect(video).toContain('stay_awake=false')
    // 手机剪贴板变化要推到电脑，电脑 → 手机仍是显式粘贴。
    expect(video).toContain('clipboard_autosync=true')

    // 保持唤醒只影响视频会话参数。
    expect(videoServerOptions({ ...settings, keepAwake: true }, scid)).toContain('stay_awake=true')

    const audio = audioServerOptions(scid)
    expect(audio).toContain('video=false')
    expect(audio).toContain('audio=true')
    expect(audio).toContain('control=false')
    expect(audio).toContain('audio_source=output')
    expect(audio).toContain('audio_codec=opus')
  })

  it('ASCII 文本可直注，中文/emoji 需要走剪贴板', () => {
    expect(canInjectTextDirectly('hello world 123')).toBe(true)
    expect(canInjectTextDirectly('a\tb\nc')).toBe(true)
    expect(canInjectTextDirectly('你好')).toBe(false)
    expect(canInjectTextDirectly('hello😀')).toBe(false)
  })
})
