/**
 * 音乐壁纸装配：SMTC sidecar、QQ 歌词解析、桌面挂载与快照推送。
 * WorkerW 挂载失败时降级为底层桌面窗口，功能仍可用。
 */

import { join } from 'node:path'
import {
  type WallpaperDisplayMode,
  type WallpaperPreferences,
  type WallpaperSnapshot,
  wallpaperChannels,
  wallpaperCommandResultSchema,
  wallpaperLatestSchema,
  wallpaperPreferencesPatchSchema,
  wallpaperPreferencesSchema,
  wallpaperRuntimeStatusSchema,
  wallpaperSnapshotSchema,
  wallpaperStateSchema,
} from '@fangcun/contracts'
import { emit, handle } from '@fangcun/ipc/main'
import { logDir, readConfig, writeConfig } from '@fangcun/platform'
import { BrowserWindow, nativeTheme, protocol, screen, shell } from 'electron'
import { createQqLyricsResolver } from './lyrics'
import { type DesktopAttachMode, NativeHelper, resolveHelperPath } from './native'
import { fetchCover } from './qq'
import { WallpaperService, type WallpaperWindowController } from './service'
import { startSmtcSidecar } from './smtc'

const coverCache = new Map<string, Buffer>()

const PREFERENCES_FILE = 'wallpaper.local.json'
const DEFAULT_PREFERENCES: WallpaperPreferences = { autoStart: false, displayMode: 'all' }

/** 读取壁纸偏好；文件缺失或内容损坏时回到默认值。 */
async function readPreferences(): Promise<WallpaperPreferences> {
  const raw = await readConfig<unknown>(PREFERENCES_FILE, null)
  const parsed = wallpaperPreferencesSchema.safeParse(raw)
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES
}

/** 自定义封面协议：壁纸窗用 angcun-cover://media/<albumMid>.jpg，由主进程抓取并缓存。 */
function registerCoverProtocol(): void {
  protocol.handle('fangcun-cover', async (request) => {
    try {
      const albumMid = new URL(request.url).pathname.replace(/^\//, '').replace(/\.jpg$/, '')
      if (albumMid === '') return new Response('', { status: 404 })
      let cover = coverCache.get(albumMid)
      if (cover === undefined) {
        const fetched = await fetchCover(albumMid)
        if (fetched === null) return new Response('', { status: 404 })
        cover = fetched
        if (coverCache.size >= 50) {
          const oldest = coverCache.keys().next().value
          if (oldest !== undefined) coverCache.delete(oldest)
        }
        coverCache.set(albumMid, cover)
      }
      const body = cover.buffer.slice(
        cover.byteOffset,
        cover.byteOffset + cover.byteLength,
      ) as ArrayBuffer
      return new Response(body, {
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' },
      })
    } catch {
      return new Response('', { status: 502 })
    }
  })
}

/** Win32 窗口句柄：Electron 以小端指针返回，统一转成 number 传给 helper。 */
function nativeHandle(window: BrowserWindow): number {
  return Number(window.getNativeWindowHandle().readBigUInt64LE(0))
}

class WallpaperWindow implements WallpaperWindowController {
  private readonly windows = new Map<number, BrowserWindow>()
  private readonly modes = new Map<number, DesktopAttachMode>()
  private snapshot: WallpaperSnapshot | null = null
  private displayMode: WallpaperDisplayMode = 'all'
  /** 壁纸会话是否开启；副屏模式下可能暂时没有窗口，不能用窗口数判断。 */
  private active = false

  constructor(
    private readonly helper: NativeHelper | null,
    initialMode: WallpaperDisplayMode = 'all',
  ) {
    this.displayMode = initialMode
  }

  /** 切换主屏 / 副屏 / 全部屏幕；壁纸运行时立即按新范围增删窗口。 */
  async setDisplayMode(mode: WallpaperDisplayMode): Promise<void> {
    if (this.displayMode === mode) return
    this.displayMode = mode
    if (this.active) await this.syncWindows()
  }

  async attach(): Promise<void> {
    this.active = true
    await this.syncWindows()
  }

  /** 每块屏幕一个窗口，避免整块虚拟桌面被拉成一张壁纸。 */
  private targetDisplays(): Electron.Display[] {
    const all = screen.getAllDisplays()
    const primary = screen.getPrimaryDisplay()
    switch (this.displayMode) {
      case 'primary':
        return [primary]
      case 'secondary':
        return all.filter((display) => display.id !== primary.id)
      default:
        return all
    }
  }

  /** 对齐窗口集合：保留目标内的屏幕，新增新屏幕，移除多余屏幕。 */
  private async syncWindows(): Promise<void> {
    const targets = this.targetDisplays()
    const targetIds = new Set(targets.map((display) => display.id))
    for (const id of [...this.windows.keys()]) {
      if (!targetIds.has(id)) this.destroyWindow(id)
    }
    for (const display of targets) {
      const existing = this.windows.get(display.id)
      if (existing === undefined || existing.isDestroyed()) {
        this.windows.delete(display.id)
        this.modes.delete(display.id)
        await this.createWindow(display)
        continue
      }
      this.repositionWindow(display, existing)
    }
  }

  private async createWindow(display: Electron.Display): Promise<void> {
    const bounds = display.bounds
    const window = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      show: false,
      hasShadow: false,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e1112' : '#eef1ef',
      webPreferences: {
        preload: join(__dirname, '../preload/wallpaper.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    window.setMenuBarVisibility(false)
    window.setIgnoreMouseEvents(true)
    window.setSkipTaskbar(true)
    window.setAlwaysOnTop(false)

    this.windows.set(display.id, window)
    this.modes.set(display.id, 'desktop-window')
    window.on('closed', () => {
      if (this.windows.get(display.id) !== window) return
      this.windows.delete(display.id)
      this.modes.delete(display.id)
    })

    const devUrl = process.env.ELECTRON_RENDERER_URL
    const demoQuery = process.env.FCAN_WALLPAPER_DEMO === '1'
    const loading =
      devUrl === undefined
        ? window.loadFile(join(__dirname, '../renderer/wallpaper.html'), {
            query: demoQuery ? { demo: '1' } : {},
          })
        : window.loadURL(`${devUrl}/wallpaper.html${demoQuery ? '?demo=1' : ''}`)

    await loading
    if (window.isDestroyed()) return
    window.showInactive()
    this.sendLatest(window)
    await this.attachNative(display, window)
  }

  /** 把单块屏幕的窗口挂到桌面层；失败时保留普通桌面窗口并记录模式。 */
  private async attachNative(display: Electron.Display, window: BrowserWindow): Promise<void> {
    if (this.helper === null) return
    const rect = screen.dipToScreenRect(window, display.bounds)
    const result = await this.helper.attach(nativeHandle(window), rect)
    if (window.isDestroyed()) return
    if (result.ok) {
      this.modes.set(display.id, 'workerw')
      window.setSkipTaskbar(true)
      return
    }
    console.warn('[wallpaper] WorkerW 挂载失败，降级为底层桌面窗口：', result.detail ?? result.mode)
  }

  /** 屏幕矩形变化时同步窗口位置；已挂到 WorkerW 的窗口交给 helper 重新定位。 */
  private repositionWindow(display: Electron.Display, window: BrowserWindow): void {
    window.setBounds(display.bounds)
    if (this.helper === null || this.modes.get(display.id) !== 'workerw') return
    const rect = screen.dipToScreenRect(window, display.bounds)
    void this.helper.attach(nativeHandle(window), rect).then((result) => {
      if (!result.ok) console.warn('[wallpaper] 重新布局失败：', result.detail ?? result.mode)
    })
  }

  private destroyWindow(id: number): void {
    const window = this.windows.get(id)
    const workerw = this.modes.get(id) === 'workerw'
    this.windows.delete(id)
    this.modes.delete(id)
    if (window === undefined || window.isDestroyed()) return
    if (workerw && this.helper !== null) void this.helper.detach(nativeHandle(window))
    window.destroy()
  }

  detach(): void {
    this.active = false
    for (const id of [...this.windows.keys()]) this.destroyWindow(id)
  }

  isAttached(): boolean {
    return [...this.windows.values()].some((window) => !window.isDestroyed())
  }

  attachMode(): DesktopAttachMode {
    if (!this.isAttached()) return 'none'
    return [...this.modes.values()].includes('workerw') ? 'workerw' : 'desktop-window'
  }

  /** 显示器增减或缩放变化时重新对齐窗口集合。 */
  handleDisplayChange(): void {
    if (!this.active) return
    void this.syncWindows()
  }

  broadcast(snapshot: WallpaperSnapshot): void {
    this.snapshot = snapshot
    for (const window of this.windows.values()) this.sendLatest(window)
  }

  private sendLatest(window: BrowserWindow): void {
    if (this.snapshot === null || window.isDestroyed()) return
    window.webContents.send(wallpaperChannels.snapshot, this.snapshot)
  }
}

export interface WallpaperFeatureHandle {
  dispose(): void
}

/** 注册音乐壁纸：SMTC sidecar 消费、QQ 歌词编排、壁纸窗口与快照推送。 */
export async function registerWallpaperFeature(): Promise<WallpaperFeatureHandle> {
  registerCoverProtocol()
  const helperPath = resolveHelperPath()
  const helper = helperPath === null ? null : new NativeHelper(helperPath)
  helper?.start()
  const preferences = await readPreferences()
  const windowController = new WallpaperWindow(helper, preferences.displayMode)
  const service = new WallpaperService({
    startSmtc: (onSessions, onError) => startSmtcSidecar(onSessions, onError),
    resolver: createQqLyricsResolver(),
    window: windowController,
    displays: () => {
      const all = screen.getAllDisplays()
      return { count: all.length, hasSecondary: all.length > 1 }
    },
    theme: () => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'),
    onSnapshot: (snapshot) => {
      windowController.broadcast(snapshot)
      emit(wallpaperChannels.snapshot, wallpaperSnapshotSchema, snapshot)
    },
  })

  handle(wallpaperChannels.runtimeStatus, wallpaperRuntimeStatusSchema, () =>
    service.getRuntimeStatus(),
  )
  handle(wallpaperChannels.state, wallpaperStateSchema, () => service.getState())
  handle(wallpaperChannels.latest, wallpaperLatestSchema, () => service.getSnapshot())
  handle(wallpaperChannels.start, wallpaperCommandResultSchema, () => service.start())
  handle(wallpaperChannels.stop, wallpaperCommandResultSchema, () => service.stop())
  handle(wallpaperChannels.reattach, wallpaperCommandResultSchema, () => service.reattach())
  handle(wallpaperChannels.preferences, wallpaperPreferencesSchema, () => readPreferences())
  handle(
    wallpaperChannels.setPreferences,
    wallpaperPreferencesPatchSchema,
    wallpaperPreferencesSchema,
    async (patch) => {
      const current = await readPreferences()
      const next = {
        autoStart: patch.autoStart ?? current.autoStart,
        displayMode: patch.displayMode ?? current.displayMode,
      }
      await writeConfig(PREFERENCES_FILE, next)
      await windowController.setDisplayMode(next.displayMode)
      return next
    },
  )
  handle(wallpaperChannels.openDiagnostics, wallpaperCommandResultSchema, async () => {
    const error = await shell.openPath(logDir())
    return error === '' ? { ok: true, message: '已打开日志目录' } : { ok: false, message: error }
  })

  // 截图验证会读写隔离配置；壁纸窗是真实系统窗口，不能因为历史偏好被拉起。
  if (preferences.autoStart && process.env.FANGCUN_CAPTURE !== '1') {
    void service.start().catch((error) => {
      console.error('[wallpaper] 自动开启失败', error)
    })
  }

  const relayout = () => windowController.handleDisplayChange()
  screen.on('display-metrics-changed', relayout)
  screen.on('display-added', relayout)
  screen.on('display-removed', relayout)

  return {
    dispose: () => {
      screen.removeListener('display-metrics-changed', relayout)
      screen.removeListener('display-added', relayout)
      screen.removeListener('display-removed', relayout)
      service.stop()
      windowController.detach()
      helper?.dispose()
    },
  }
}
