/**
 * scrcpy-server 启动参数：视频与音频拆成两个独立进程（对齐旧版双会话模型）。
 */

import type { PhoneVideoSettings } from '@fangcun/contracts'

/** 视频最长边上限：与旧版一致固定 1920，避免大屏设备编码过重。 */
export const MAX_VIDEO_SIZE = 1920

/** 一次 scrcpy 会话的标识：31 位随机数及其十六进制 socket 名。 */
export interface Scid {
  readonly value: number
  /** 服务端 socket 名：scrcpy_<8 位小写十六进制>。 */
  readonly hex: string
  readonly socketName: string
}

/** scrcpy 的 scid 是 31 位随机数；同一设备的多条会话必须互不相同。 */
export function newScid(random: () => number = Math.random): Scid {
  const value = Math.floor(random() * 0x7fffffff)
  const hex = value.toString(16).padStart(8, '0')
  return { value, hex, socketName: `scrcpy_${hex}` }
}

/** 视频会话：只有视频 + 控制，音频走独立会话（对齐旧版的双进程模型）。 */
export function videoServerOptions(settings: PhoneVideoSettings, scid: Scid): string[] {
  return [
    `scid=${scid.hex}`,
    'tunnel_forward=true',
    'video=true',
    'audio=false',
    'control=true',
    'log_level=info',
    'cleanup=false',
    'power_on=true',
    'send_dummy_byte=true',
    'send_device_meta=true',
    'send_frame_meta=true',
    'send_stream_meta=true',
    // 手机复制的内容自动同步到电脑剪贴板；电脑 → 手机仍是用户显式粘贴，
    // 避免把电脑上的敏感内容悄悄覆盖到手机剪贴板。
    'clipboard_autosync=true',
    // 投屏期间保持设备唤醒，避免自动休眠后画面停更。
    `stay_awake=${settings.keepAwake ? 'true' : 'false'}`,
    `max_size=${MAX_VIDEO_SIZE}`,
    `max_fps=${settings.maxFps}`,
    `video_bit_rate=${settings.videoBitRateMbps * 1_000_000}`,
    `video_codec=${settings.videoCodec}`,
  ]
}

/** 音频会话：无窗口、无控制通道，音源为设备输出。 */
export function audioServerOptions(scid: Scid): string[] {
  return [
    `scid=${scid.hex}`,
    'tunnel_forward=true',
    'video=false',
    'audio=true',
    'control=false',
    'log_level=info',
    'cleanup=false',
    'power_on=false',
    'send_dummy_byte=true',
    'send_device_meta=true',
    'send_frame_meta=true',
    'send_stream_meta=true',
    'audio_source=output',
    'audio_codec=opus',
    'audio_bit_rate=128000',
  ]
}
