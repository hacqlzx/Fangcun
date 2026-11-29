/**
 * 阅读器小窗管理：窗口随内容更新聚焦，关闭即销毁，不持有阅读会话。
 * 位置与尺寸由 popout-layout 的纯函数决定。
 */

import { join } from 'node:path'
import type { ReaderPopoutTheme } from '@fangcun/contracts'
import { BrowserWindow, screen } from 'electron'
import {
  READER_POPOUT_MIN_HEIGHT,
  READER_POPOUT_MIN_WIDTH,
  resolveReaderPopoutBounds,
} from './popout-layout'

export interface ReaderPopoutDeps {
  readonly preloadPath: string
  readonly rendererFile: string
  readonly devUrl: string | undefined
  readonly onOpenChanged: (open: boolean) => void
}

/** 单个阅读器小窗；关闭即销毁，不持有阅读会话本身。 */
export class ReaderPopoutManager {
  private window: BrowserWindow | null = null
  private disposing = false

  constructor(private readonly deps: ReaderPopoutDeps) {}

  isOpen(): boolean {
    return this.window !== null && !this.window.isDestroyed()
  }

  /** 已打开时聚焦并返回 true；内容更新由 reader:file-activated 广播负责。 */
  open(path: string, theme: ReaderPopoutTheme | undefined): boolean {
    if (this.isOpen()) {
      this.focus()
      return true
    }

    this.disposing = false
    const anchor = BrowserWindow.getFocusedWindow()
    const anchorBounds = anchor === null ? null : anchor.getBounds()
    const display =
      anchorBounds === null ? screen.getPrimaryDisplay() : screen.getDisplayMatching(anchorBounds)
    const bounds = resolveReaderPopoutBounds(display.workArea, anchorBounds)

    const window = new BrowserWindow({
      ...bounds,
      minWidth: READER_POPOUT_MIN_WIDTH,
      minHeight: READER_POPOUT_MIN_HEIGHT,
      frame: false,
      resizable: true,
      maximizable: true,
      minimizable: true,
      alwaysOnTop: true,
      skipTaskbar: false,
      show: false,
      backgroundColor: theme === 'dark' ? '#0a0a0a' : '#f4f5ef',
      title: '阅读器小窗',
      webPreferences: {
        preload: this.deps.preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    window.setMenuBarVisibility(false)
    window.setAlwaysOnTop(true)
    this.window = window

    window.once('ready-to-show', () => {
      if (!window.isDestroyed()) window.show()
    })
    window.on('close', (event) => {
      if (this.disposing) return
      event.preventDefault()
      this.close()
    })
    window.on('closed', () => {
      if (this.window === window) this.window = null
      this.deps.onOpenChanged(this.isOpen())
    })

    const query = new URLSearchParams({ path })
    if (theme !== undefined) query.set('theme', theme)
    if (this.deps.devUrl !== undefined) {
      void window.loadURL(`${this.deps.devUrl}/reader-window.html?${query.toString()}`)
    } else {
      void window.loadFile(this.deps.rendererFile, {
        query: theme === undefined ? { path } : { path, theme },
      })
    }

    this.deps.onOpenChanged(true)
    return true
  }

  focus(): void {
    const window = this.window
    if (window === null || window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }

  close(): void {
    const window = this.window
    if (window === null) return
    this.disposing = true
    this.window = null
    if (!window.isDestroyed()) window.destroy()
  }

  setAlwaysOnTop(on: boolean): boolean {
    const window = this.window
    if (window === null || window.isDestroyed()) return false
    window.setAlwaysOnTop(on)
    return window.isAlwaysOnTop()
  }

  dispose(): void {
    this.disposing = true
    const window = this.window
    this.window = null
    if (window !== null && !window.isDestroyed()) window.destroy()
  }
}

/** 和手机小窗一样，渲染文件从主进程 out/main 指向 out/renderer。 */
export function resolveReaderPopoutRenderer(dirname: string): string {
  return join(dirname, '../renderer/reader-window.html')
}
