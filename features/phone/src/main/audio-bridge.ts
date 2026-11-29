/**
 * 隐藏音频窗口的薄桥：解码与播放都在渲染进程完成，主进程只转发音频包。
 * 窗口在第一次需要声音时创建，未就绪的控制消息最多缓存 10 条。
 */

import { phoneChannels } from '@fangcun/contracts'
import type { BrowserWindow } from 'electron'

/**
 * 隐藏音频窗口的薄桥：解码与播放都在渲染进程里完成，
 * 主进程只负责把音频包送过去。窗口在第一次需要声音时才创建。
 */
export class PhoneAudioBridge {
  private window: BrowserWindow | null = null
  private ready = false
  private pendingControls: Array<() => void> = []

  constructor(private readonly createWindow: () => BrowserWindow) {}

  start(serial: string): void {
    this.sendControl({ serial, action: 'start' })
  }

  stop(serial: string): void {
    this.sendControl({ serial, action: 'stop' })
  }

  packet(serial: string, ptsUs: number, data: Uint8Array): void {
    if (!this.ready) return
    const window = this.window
    if (window === null || window.isDestroyed()) return
    window.webContents.send(phoneChannels.audioPacket, { kind: 'packet', serial, ptsUs, data })
  }

  dispose(): void {
    this.pendingControls = []
    const window = this.window
    this.window = null
    this.ready = false
    if (window !== null && !window.isDestroyed()) window.destroy()
  }

  private sendControl(payload: { serial: string; action: 'start' | 'stop' }): void {
    this.ensure()
    const send = () => {
      const window = this.window
      if (window === null || window.isDestroyed()) return
      window.webContents.send(phoneChannels.audioControl, payload)
    }
    if (this.ready) send()
    else if (this.pendingControls.length < 10) this.pendingControls.push(send)
  }

  private ensure(): void {
    if (this.window !== null && !this.window.isDestroyed()) return
    const window = this.createWindow()
    this.window = window
    this.ready = false
    window.webContents.on('did-finish-load', () => {
      this.ready = true
      const pending = this.pendingControls
      this.pendingControls = []
      for (const send of pending) send()
    })
    window.on('closed', () => {
      if (this.window === window) {
        this.window = null
        this.ready = false
      }
    })
  }
}
