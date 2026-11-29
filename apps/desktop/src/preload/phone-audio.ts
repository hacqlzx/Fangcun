import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'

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

/** 与 shared/contracts/src/phone.ts 的通道名保持一致。 */
const AUDIO_CONTROL = 'phone:audio-control'
const AUDIO_PACKET = 'phone:audio-packet'
const AUDIO_CLOCK = 'phone:audio-clock'

/** 隐藏音频窗口专用 preload：只暴露音频包订阅与播放时钟上报。 */
contextBridge.exposeInMainWorld('fangcunPhoneAudio', {
  onControl: (listener: (payload: AudioControlPayload) => void) => {
    const handler = (_event: IpcRendererEvent, payload: AudioControlPayload) => listener(payload)
    ipcRenderer.on(AUDIO_CONTROL, handler)
    return () => {
      ipcRenderer.removeListener(AUDIO_CONTROL, handler)
    }
  },
  onPacket: (listener: (payload: AudioPacketPayload) => void) => {
    const handler = (_event: IpcRendererEvent, payload: AudioPacketPayload) => listener(payload)
    ipcRenderer.on(AUDIO_PACKET, handler)
    return () => {
      ipcRenderer.removeListener(AUDIO_PACKET, handler)
    }
  },
  sendClock: (payload: AudioClockPayload) => {
    ipcRenderer.send(AUDIO_CLOCK, payload)
  },
})
