/**
 * 悬浮监控窗：无边框、透明、始终置顶、不抢焦点，默认落在主屏左上角。
 * 窗口只渲染，数据由主进程按采样间隔推送；位置变化回写给设置。
 */

import type { MonitorOverlayPosition, MonitorSample, MonitorSettings } from '@fangcun/contracts'
import { monitorChannels } from '@fangcun/contracts'
import { BrowserWindow, screen } from 'electron'

export interface MonitorOverlayPaths {
  readonly preloadPath: string
  readonly rendererFile: string
  readonly devUrl: string | undefined
}

export interface MonitorOverlayCallbacks {
  readonly onMoved: (position: MonitorOverlayPosition) => void
  /** 用户通过窗口快捷键等方式关闭时回调，服务层据此同步设置。 */
  readonly onClosed: () => void
}

const MARGIN = 16
const NORMAL_SIZE = { width: 456, height: 112 }
const COMPACT_SIZE = { width: 250, height: 112 }

function sizeOf(settings: MonitorSettings): { width: number; height: number } {
  const base = settings.overlayCompact ? COMPACT_SIZE : NORMAL_SIZE
  const scale = settings.overlayFontScale
  // 背景卡片的水平和垂直留白不同，分别补足窗口尺寸。
  const hasBackground = settings.overlayBackground !== 'none'
  const widthPadding = hasBackground ? Math.round(24 * scale) : 0
  const heightPadding = hasBackground ? Math.round(20 * scale) : 0
  return {
    width: Math.round(base.width * scale) + widthPadding,
    height: Math.round(base.height * scale) + heightPadding,
  }
}

/** 悬浮窗必须完整落在所在显示器的工作区内，拖到边缘会贴边停住。 */
function clampPosition(
  position: MonitorOverlayPosition,
  size: { width: number; height: number },
): MonitorOverlayPosition {
  const display = screen.getDisplayMatching({
    x: position.x,
    y: position.y,
    width: size.width,
    height: size.height,
  })
  const area = display.workArea
  const maxX = Math.max(area.x, area.x + area.width - size.width)
  const maxY = Math.max(area.y, area.y + area.height - size.height)
  return {
    x: Math.min(Math.max(position.x, area.x), maxX),
    y: Math.min(Math.max(position.y, area.y), maxY),
  }
}

/** 悬浮窗生命周期与消息推送；关闭后对象仍可再次 open。 */
export class MonitorOverlayWindow {
  private window: BrowserWindow | null = null
  private closing = false

  constructor(
    private readonly paths: MonitorOverlayPaths,
    private readonly callbacks: MonitorOverlayCallbacks,
  ) {}

  get isOpen(): boolean {
    return this.window !== null && !this.window.isDestroyed()
  }

  open(position: MonitorOverlayPosition | null, settings: MonitorSettings): void {
    if (this.isOpen) return
    const size = sizeOf(settings)
    const area = screen.getPrimaryDisplay().workArea
    const initial = position ?? { x: area.x + MARGIN, y: area.y + MARGIN }
    const { x, y } = clampPosition(initial, size)
    const window = new BrowserWindow({
      x,
      y,
      width: size.width,
      height: size.height,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: this.paths.preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    })
    this.window = window
    this.closing = false
    window.setAlwaysOnTop(true, 'screen-saver')
    // 锁定后鼠标点击穿透到游戏；只能在设置里解锁。
    window.setIgnoreMouseEvents(settings.overlayLocked, { forward: true })
    window.setMenuBarVisibility(false)
    window.on('moved', () => {
      if (window.isDestroyed()) return
      const bounds = window.getBounds()
      const clamped = clampPosition(bounds, bounds)
      if (clamped.x !== bounds.x || clamped.y !== bounds.y) {
        window.setPosition(clamped.x, clamped.y)
      }
      this.callbacks.onMoved(clamped)
    })
    window.on('closed', () => {
      this.window = null
      if (!this.closing) this.callbacks.onClosed()
    })
    window.once('ready-to-show', () => {
      if (window.isDestroyed()) return
      this.sendSettings(settings)
      // 离屏截图模式下不显示窗口，由脚本直接 capturePage。
      if (process.env.FANGCUN_CAPTURE !== '1') window.showInactive()
    })
    if (this.paths.devUrl !== undefined) {
      void window.loadURL(`${this.paths.devUrl}/monitor-overlay.html`)
    } else {
      void window.loadFile(this.paths.rendererFile)
    }
  }

  close(): void {
    const window = this.window
    if (window === null) return
    this.closing = true
    this.window = null
    if (!window.isDestroyed()) window.close()
  }

  push(sample: MonitorSample): void {
    const window = this.window
    if (window === null || window.isDestroyed()) return
    window.webContents.send(monitorChannels.sample, sample)
  }

  sendSettings(settings: MonitorSettings): void {
    const window = this.window
    if (window === null || window.isDestroyed()) return
    window.setIgnoreMouseEvents(settings.overlayLocked, { forward: true })
    window.webContents.send(monitorChannels.settingsChanged, settings)
    const size = sizeOf(settings)
    const bounds = window.getBounds()
    if (bounds.width !== size.width || bounds.height !== size.height) {
      const position = clampPosition(bounds, size)
      window.setBounds({ ...position, ...size })
    }
  }

  /** 复位到主屏左上角，并把新位置交给设置保存。 */
  resetPosition(): MonitorOverlayPosition {
    const area = screen.getPrimaryDisplay().workArea
    const position = { x: area.x + MARGIN, y: area.y + MARGIN }
    const window = this.window
    if (window !== null && !window.isDestroyed()) window.setPosition(position.x, position.y)
    return position
  }
}
