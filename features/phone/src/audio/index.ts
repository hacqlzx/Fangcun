/**
 * 手机音频隐藏窗口：把主进程转发的 Opus 包解码播放，
 * 并每 100ms 回传播放时钟供画面窗口做音画对齐。
 */

interface AudioControlPayload {
  readonly serial: string
  readonly action: 'start' | 'stop'
}

interface AudioPacketPayload {
  readonly kind: 'packet'
  readonly serial: string
  readonly ptsUs: number
  readonly data: Uint8Array
}

interface AudioClockPayload {
  readonly serial: string
  readonly ptsUs: number
  readonly atMs: number
}

interface PhoneAudioApi {
  readonly onControl: (listener: (payload: AudioControlPayload) => void) => () => void
  readonly onPacket: (listener: (payload: AudioPacketPayload) => void) => () => void
  readonly sendClock: (payload: AudioClockPayload) => void
}

declare global {
  interface Window {
    readonly fangcunPhoneAudio: PhoneAudioApi
  }
}

const api = window.fangcunPhoneAudio

/**
 * 每台设备一个独立播放器（独立 Opus 解码 + AudioContext），
 * 播放位置按包时间戳调度，并每 100ms 把「播放到哪一帧」上报主进程，
 * 供画面窗口做音画对齐。
 */
class AudioPlayer {
  private readonly context: AudioContext
  private readonly decoder: AudioDecoder
  private readonly gain: GainNode
  private anchor: { ptsUs: number; ctxTime: number } | null = null
  private stopped = false
  private readonly timer: number

  constructor(private readonly serial: string) {
    this.context = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
    this.gain = this.context.createGain()
    this.gain.gain.value = 1
    this.gain.connect(this.context.destination)
    this.decoder = new AudioDecoder({
      output: (data) => this.onData(data),
      error: (error) => console.warn('[phone-audio] 解码失败', error.message),
    })
    this.decoder.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2 })
    void this.context.resume()
    this.timer = window.setInterval(() => this.reportClock(), 100)
  }

  decode(ptsUs: number, data: Uint8Array): void {
    if (this.stopped) return
    try {
      this.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: ptsUs, data }))
    } catch {
      // 单个损坏包不影响后续播放。
    }
  }

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    window.clearInterval(this.timer)
    try {
      this.decoder.close()
    } catch {
      // 已经关闭。
    }
    this.gain.disconnect()
    void this.context.close()
  }

  private onData(data: AudioData): void {
    try {
      if (this.stopped) return
      const frames = data.numberOfFrames
      const channels = data.numberOfChannels
      const buffer = this.context.createBuffer(channels, frames, data.sampleRate)
      for (let channel = 0; channel < channels; channel += 1) {
        const samples = new Float32Array(frames)
        data.copyTo(samples, { planeIndex: channel, format: 'f32-planar' })
        buffer.copyToChannel(samples, channel)
      }
      const when = this.scheduleTime(data.timestamp)
      const source = this.context.createBufferSource()
      source.buffer = buffer
      source.connect(this.gain)
      source.start(when)
    } finally {
      data.close()
    }
  }

  /** PTS → AudioContext 时间；落后或断流时重设锚点，最多跳过一个包。 */
  private scheduleTime(ptsUs: number): number {
    const now = this.context.currentTime
    if (this.anchor === null) {
      this.anchor = { ptsUs, ctxTime: now + 0.06 }
      return this.anchor.ctxTime
    }
    let when = this.anchor.ctxTime + (ptsUs - this.anchor.ptsUs) / 1_000_000
    if (when < now + 0.008) {
      this.anchor = { ptsUs, ctxTime: now + 0.05 }
      when = this.anchor.ctxTime
    }
    return when
  }

  private reportClock(): void {
    if (this.stopped || this.anchor === null) return
    const now = this.context.currentTime
    if (now < this.anchor.ctxTime) {
      api.sendClock({
        serial: this.serial,
        ptsUs: this.anchor.ptsUs,
        atMs: Date.now() + (this.anchor.ctxTime - now) * 1000,
      })
      return
    }
    api.sendClock({
      serial: this.serial,
      ptsUs: this.anchor.ptsUs + (now - this.anchor.ctxTime) * 1_000_000,
      atMs: Date.now(),
    })
  }
}

const players = new Map<string, AudioPlayer>()

api.onControl(({ serial, action }) => {
  if (action === 'start') {
    if (!players.has(serial)) players.set(serial, new AudioPlayer(serial))
    return
  }
  players.get(serial)?.stop()
  players.delete(serial)
})

api.onPacket(({ serial, ptsUs, data }) => {
  players.get(serial)?.decode(ptsUs, data)
})

export {}
