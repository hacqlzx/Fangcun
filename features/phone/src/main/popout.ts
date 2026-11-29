/**
 * 投屏小窗管理：每台设备最多一个窗口，关闭先走「收回」回调而不是直接销毁会话。
 * 首帧 / 旋转后按视频宽高比调整窗口，并夹紧到所在显示器工作区。
 */

import { join } from 'node:path'
import type { PhoneVideoSize } from '@fangcun/contracts'
import { BrowserWindow, screen } from 'electron'
import {
  fitPopoutContent,
  initialPopoutContent,
  POPOUT_CHROME_HEIGHT,
  POPOUT_CHROME_WIDTH,
  POPOUT_DEFAULT_HEIGHT,
  POPOUT_DEFAULT_WIDTH,
  POPOUT_MIN_HEIGHT,
  POPOUT_MIN_WIDTH,
} from './popout-layout'

export interface PopoutDeps {
  readonly preloadPath: string
  readonly rendererFile: string
  readonly devUrl: string | undefined
  readonly isQuitting: () => boolean
  /** 关闭按钮 / Alt+F4：收回工具页而不是销毁会话。 */
  readonly onDock: (serial: string) => void
  readonly onClosed: (serial: string) => void
}

interface PopoutEntry {
  readonly window: BrowserWindow
  disposing: boolean
  /** 当前视频宽高比：用于判断竖 / 横屏切换，切换时回到该方向的初始尺寸。 */
  videoRatio: number | null
}

/** 每台设备最多一个小窗；关闭一律先走「收回」回调。 */
export class PopoutManager {
  private readonly windows = new Map<string, PopoutEntry>()

  constructor(private readonly deps: PopoutDeps) {}

  has(serial: string): boolean {
    const entry = this.windows.get(serial)
    return entry !== undefined && !entry.window.isDestroyed()
  }

  open(serial: string, title: string, videoSize: PhoneVideoSize | null = null): boolean {
    const existing = this.windows.get(serial)
    if (existing !== undefined && !existing.window.isDestroyed()) return false

    const ratio =
      videoSize !== null && videoSize.width > 0 && videoSize.height > 0
        ? videoSize.width / videoSize.height
        : null
    const initial =
      ratio === null ? null : initialPopoutContent(ratio, screen.getPrimaryDisplay().workArea)
    const window = new BrowserWindow({
      width: initial === null ? POPOUT_DEFAULT_WIDTH : initial.width + POPOUT_CHROME_WIDTH,
      height: initial === null ? POPOUT_DEFAULT_HEIGHT : initial.height + POPOUT_CHROME_HEIGHT,
      minWidth: POPOUT_MIN_WIDTH,
      minHeight: POPOUT_MIN_HEIGHT,
      frame: false,
      resizable: true,
      maximizable: true,
      minimizable: true,
      alwaysOnTop: true,
      skipTaskbar: false,
      show: false,
      backgroundColor: '#0b0d0e',
      title,
      webPreferences: {
        preload: this.deps.preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    window.setMenuBarVisibility(false)
    window.setAlwaysOnTop(true)
    if (ratio !== null) {
      window.setAspectRatio(ratio, {
        width: POPOUT_CHROME_WIDTH,
        height: POPOUT_CHROME_HEIGHT,
      })
    }
    const entry: PopoutEntry = { window, disposing: false, videoRatio: ratio }
    this.windows.set(serial, entry)
    this.placeAtOffset(window)

    window.once('ready-to-show', () => {
      if (!window.isDestroyed()) window.show()
    })
    window.on('close', (event) => {
      if (entry.disposing || this.deps.isQuitting()) return
      event.preventDefault()
      this.deps.onDock(serial)
    })
    window.on('closed', () => {
      if (this.windows.get(serial) === entry) this.windows.delete(serial)
      this.deps.onClosed(serial)
    })

    const query = `serial=${encodeURIComponent(serial)}&title=${encodeURIComponent(title)}`
    if (this.deps.devUrl !== undefined) {
      void window.loadURL(`${this.deps.devUrl}/mirror.html?${query}`)
    } else {
      void window.loadFile(this.deps.rendererFile, { query: { serial, title } })
    }
    return true
  }

  focus(serial: string): void {
    const entry = this.windows.get(serial)
    if (entry === undefined) return
    if (entry.window.isMinimized()) entry.window.restore()
    entry.window.show()
    entry.window.focus()
  }

  close(serial: string): void {
    const entry = this.windows.get(serial)
    if (entry === undefined) return
    entry.disposing = true
    this.windows.delete(serial)
    if (!entry.window.isDestroyed()) entry.window.destroy()
  }

  setAlwaysOnTop(serial: string, on: boolean): boolean {
    const entry = this.windows.get(serial)
    if (entry === undefined) return false
    entry.window.setAlwaysOnTop(on)
    return entry.window.isAlwaysOnTop()
  }

  /** 首帧 / 旋转后按视频宽高比调整外形，并夹紧到当前显示器工作区。 */
  setVideoAspect(serial: string, width: number, height: number): void {
    const entry = this.windows.get(serial)
    if (entry === undefined || entry.window.isDestroyed()) return
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
    const window = entry.window
    const ratio = width / height
    const bounds = window.getBounds()
    const work = screen.getDisplayMatching(bounds).workArea
    // 竖 / 横屏切换时回到该方向的初始尺寸，避免沿用另一方向的窄边缩成小窗口。
    const wasPortrait = entry.videoRatio !== null && entry.videoRatio <= 1
    const isPortrait = ratio <= 1
    const rotated = entry.videoRatio !== null && wasPortrait !== isPortrait
    const content = rotated
      ? initialPopoutContent(ratio, work)
      : fitPopoutContent(
          ratio,
          Math.max(POPOUT_MIN_WIDTH, bounds.width) - POPOUT_CHROME_WIDTH,
          Math.max(POPOUT_MIN_HEIGHT, bounds.height) - POPOUT_CHROME_HEIGHT,
          work,
        )
    entry.videoRatio = ratio
    const targetWidth = content.width + POPOUT_CHROME_WIDTH
    const targetHeight = content.height + POPOUT_CHROME_HEIGHT
    const x = Math.min(Math.max(bounds.x, work.x), work.x + work.width - targetWidth)
    const y = Math.min(Math.max(bounds.y, work.y), work.y + work.height - targetHeight)
    window.setBounds({
      x: Math.round(x),
      y: Math.round(y),
      width: targetWidth,
      height: targetHeight,
    })
    // extraSize 把标题栏与内边距排除在外，拖动缩放时画面区仍保持视频比例。
    window.setAspectRatio(ratio, {
      width: POPOUT_CHROME_WIDTH,
      height: POPOUT_CHROME_HEIGHT,
    })
  }

  dispose(): void {
    for (const [serial, entry] of this.windows) {
      entry.disposing = true
      this.windows.delete(serial)
      if (!entry.window.isDestroyed()) entry.window.destroy()
    }
  }

  /** 多设备小窗错位摆放，避免完全重叠。 */
  private placeAtOffset(window: BrowserWindow): void {
    const count = this.windows.size
    if (count <= 1) return
    const offset = 28 * (count - 1)
    const bounds = window.getBounds()
    window.setBounds({ ...bounds, x: bounds.x + offset, y: bounds.y + offset })
  }
}

/** 小窗渲染文件路径：从主进程 out/main 指向 out/renderer。 */
export function resolveMirrorRenderer(dirname: string): string {
  return join(dirname, '../renderer/mirror.html')
}
