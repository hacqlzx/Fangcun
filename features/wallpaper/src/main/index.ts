/**
 * 音乐壁纸装配：SMTC sidecar、QQ 歌词解析、桌面挂载与快照推送。
 * WorkerW 挂载失败时降级为底层桌面窗口，功能仍可用。
 */

import { join } from 'node:path'
import {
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
const DEFAULT_PREFERENCES: WallpaperPreferences = { autoStart: false }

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

/** 多显示器合集的 DIP 边界；无 helper 时也能铺满整个虚拟桌面。 */
function virtualBounds(): Electron.Rectangle {
  const displays = screen.getAllDisplays()
  const left = Math.min(...displays.map((display) => display.bounds.x))
  const top = Math.min(...displays.map((display) => display.bounds.y))
  const right = Math.max(...displays.map((display) => display.bounds.x + display.bounds.width))
  const bottom = Math.max(...displays.map((display) => display.bounds.y + display.bounds.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

class WallpaperWindow implements WallpaperWindowController {
  private window: BrowserWindow | null = null
  private snapshot: WallpaperSnapshot | null = null
  private mode: DesktopAttachMode = 'none'

  constructor(private readonly helper: NativeHelper | null) {}

  async attach(): Promise<void> {
    if (this.window !== null && !this.window.isDestroyed()) {
      this.window.showInactive()
      this.sendLatest()
      return
    }

    const display = virtualBounds()
    const window = new BrowserWindow({
      x: display.x,
      y: display.y,
      width: display.width,
      height: display.height,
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

    const devUrl = process.env.ELECTRON_RENDERER_URL
    const demoQuery = process.env.FCAN_WALLPAPER_DEMO === '1'
    const loading =
      devUrl === undefined
        ? window.loadFile(join(__dirname, '../renderer/wallpaper.html'), {
            query: demoQuery ? { demo: '1' } : {},
          })
        : window.loadURL(`${devUrl}/wallpaper.html${demoQuery ? '?demo=1' : ''}`)

    this.window = window
    this.mode = 'desktop-window'
    window.on('closed', () => {
      if (this.window === window) {
        this.window = null
        this.mode = 'none'
      }
    })

    await loading
    window.showInactive()
    this.sendLatest()

    if (this.helper !== null) {
      const handleBuffer = window.getNativeWindowHandle()
      const hwnd = handleBuffer.readBigUInt64LE(0)
      const result = await this.helper.attach(Number(hwnd))
      if (result.ok) {
        this.mode = 'workerw'
        // 挂到桌面层后隐藏任务栏入口、保持不可聚焦；位置与 z 序由 helper 负责。
        window.setSkipTaskbar(true)
      } else {
        console.warn(
          '[wallpaper] WorkerW 挂载失败，降级为底层桌面窗口：',
          result.detail ?? result.mode,
        )
      }
    }
  }

  detach(): void {
    if (this.helper !== null && this.mode === 'workerw') {
      void this.helper.detach()
    }
    this.mode = 'none'
    if (this.window !== null && !this.window.isDestroyed()) this.window.destroy()
    this.window = null
  }

  isAttached(): boolean {
    return this.window !== null && !this.window.isDestroyed()
  }

  attachMode(): DesktopAttachMode {
    return this.mode
  }

  /** 显示器/分辨率/缩放变化时重新适配；WorkerW 由 helper 重挂，降级窗口直接贴合主屏。 */
  handleDisplayChange(): void {
    if (this.window === null || this.window.isDestroyed()) return
    if (this.helper !== null && this.mode === 'workerw') {
      void this.helper.relayout().then((result) => {
        if (!result.ok) console.warn('[wallpaper] 重新挂载失败：', result.detail ?? result.mode)
      })
      return
    }
    const display = virtualBounds()
    this.window.setBounds(display)
  }

  broadcast(snapshot: WallpaperSnapshot): void {
    this.snapshot = snapshot
    this.sendLatest()
  }

  private sendLatest(): void {
    if (this.snapshot === null) return
    if (this.window === null || this.window.isDestroyed()) return
    this.window.webContents.send(wallpaperChannels.snapshot, this.snapshot)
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
  const windowController = new WallpaperWindow(helper)
  const service = new WallpaperService({
    startSmtc: (onSessions, onError) => startSmtcSidecar(onSessions, onError),
    resolver: createQqLyricsResolver(),
    window: windowController,
    theme: () => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'),
    onSnapshot: (snapshot) => {
      windowController.broadcast(snapshot)
      emit(wallpaperChannels.snapshot, wallpaperSnapshotSchema, snapshot)
    },
  })
  const preferences = await readPreferences()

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
      const next = { autoStart: patch.autoStart ?? current.autoStart }
      await writeConfig(PREFERENCES_FILE, next)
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
