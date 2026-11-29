/** 手机画面的 Annex-B 解析与解码器 codec 字符串。 */

import type { PhoneCodec } from '@fangcun/contracts'

const START_CODE = [0, 0, 1]

export function concatBytes(first: Uint8Array, second: Uint8Array): Uint8Array {
  const out = new Uint8Array(first.length + second.length)
  out.set(first, 0)
  out.set(second, first.length)
  return out
}

function indexOfStartCode(data: Uint8Array, from: number): number {
  for (let index = from; index + 2 < data.length; index += 1) {
    if (
      data[index] === START_CODE[0] &&
      data[index + 1] === START_CODE[1] &&
      data[index + 2] === START_CODE[2]
    ) {
      return index
    }
  }
  return -1
}

/** 从 Annex-B 配置包里的 SPS 提取 profile/level，构造 VideoDecoder 需要的 codec 字符串。 */
export function avcCodecString(config: Uint8Array, fallback = 'avc1.42E01E'): string {
  let index = indexOfStartCode(config, 0)
  while (index >= 0) {
    const nalStart = index + 3
    const next = indexOfStartCode(config, nalStart)
    const header = config[nalStart]
    if (header !== undefined && (header & 0x1f) === 7 && nalStart + 3 < config.length) {
      const profile = config[nalStart + 1] ?? 0x42
      const constraints = config[nalStart + 2] ?? 0
      const level = config[nalStart + 3] ?? 0x1e
      return `avc1.${profile.toString(16).padStart(2, '0')}${constraints
        .toString(16)
        .padStart(2, '0')}${level.toString(16).padStart(2, '0')}`
    }
    index = next
  }
  return fallback
}

export function codecString(codec: PhoneCodec, config: Uint8Array | null): string {
  if (codec === 'h264') return config === null ? 'avc1.42E01E' : avcCodecString(config)
  if (codec === 'h265') return 'hev1.1.6.L93.B0'
  return 'av01.0.05M.08'
}

export interface QueuedFrame {
  readonly frame: VideoFrame
  readonly ptsUs: number
}
