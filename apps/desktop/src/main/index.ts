/**
 * Electron 主进程入口：窗口、托盘、单实例与退出清理。
 * 关闭窗口只收回托盘，真正退出前必须先释放内核会话。
 */

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { type AiRuntimeHandle, registerAiRuntime } from '@fangcun/ai'
import {
  appSettingsPatchSchema,
  appSettingsSchema,
  channels,
  type NavTarget,
  PRODUCT_NAME,
  productInfoSchema,
  windowControlSchema,
  windowMaximizedSchema,
} from '@fangcun/contracts'
import { handle } from '@fangcun/ipc/main'
import type { Kernel } from '@fangcun/kernel'
import { log, resolveResource, userDataDir } from '@fangcun/platform'
import {
  app,
  BrowserWindow,
  type IpcMainInvokeEvent,
  type NativeImage,
  protocol,
  screen,
  shell,
  type Tray,
} from 'electron'
import { IpcGateway } from './gateway'
import { createAppKernel } from './kernel'
import { readAppSettings, writeAppSettings } from './settings'
import { createTray } from './tray'
import { MAIN_WINDOW_MIN, mainWindowSize } from './window-bounds'

// F-37：Electron 的缓存、GPUCache 与单实例标记统一放到 %LOCALAPPDATA%\Fangcun\electron。
// 必须在 ready 与 requestSingleInstanceLock 之前设置；目录不存在时 setPath 会抛错。
const userData = userDataDir()
mkdirSync(userData, { recursive: true })
app.setPath('userData', userData)

app.setAppUserModelId('dev.fangcun.toolbox')

// 开发态把 app 挂到全局，便于主进程调试器里触发退出、检查窗口（打包后不暴露）。
if (!app.isPackaged) {
  ;(globalThis as { __fangcunApp?: unknown }).__fangcunApp = app
}

// 壁纸封面与生图结果走自定义协议（需在 ready 之前注册权限）。
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'fangcun-cover',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: 'fangcun-image',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

const isDev = !app.isPackaged

// 截图验证模式（仅开发态）：窗口放到屏幕外、不抢焦点、不进任务栏，
// 由 scripts/screenshot.mjs 驱动截图。验证时不打断正常使用，也不创建托盘图标。
const captureMode = isDev && process.env.FANGCUN_CAPTURE === '1'

let mainWindow: BrowserWindow | null = null
// 必须持有引用：Tray 被 GC 回收后图标会从通知区消失。
let tray: Tray | null = null
let quitting = false
let cleanupStarted = false
let kernel: Kernel | null = null
let gateway: IpcGateway | null = null
let aiRuntime: AiRuntimeHandle | null = null
// 截图模式专用：离屏渲染的最后一帧，供 scripts/screenshot.mjs 静默取图。
let captureFrame: NativeImage | null = null

/** 窗口可见性变化同步给需要「只在可见时轮询 / 只在页面内保留会话」的功能。 */
function attachFeatureWindow(window: BrowserWindow): void {
  const sync = () => {
    // 截图模式的窗口从不显示，但仍要按前台运行，否则轮询类功能会停摆。
    const active = captureMode || (window.isVisible() && !window.isMinimized())
    kernel?.setWindowActive(active)
  }
  window.on('show', sync)
  window.on('hide', sync)
  window.on('minimize', sync)
  window.on('restore', sync)
  window.on('closed', () => {
    kernel?.setWindowActive(false)
  })
  sync()
}

function createMainWindow(): BrowserWindow {
  // 设计基准 1440×900：默认展示完整 12 列工作台；小屏按工作区留白收敛。
  const size = mainWindowSize(screen.getPrimaryDisplay().workAreaSize)
  const window = new BrowserWindow({
    width: size.width,
    height: size.height,
    minWidth: MAIN_WINDOW_MIN.width,
    minHeight: MAIN_WINDOW_MIN.height,
    // 截图模式从不显示窗口，用离屏渲染持续出帧。
    center: !captureMode,
    show: false,
    backgroundColor: '#f4f5ef',
    title: PRODUCT_NAME,
    // 开发态窗口不会自动继承打包 exe 的图标，显式指向品牌 ico，
    // 否则任务栏与 Alt+Tab 显示的是 Electron 默认图标。
    icon: resolveResource('branding', 'fangcun.ico'),
    // 无边框窗口：最小化 / 最大化 / 关闭由渲染进程自绘，系统按钮不再出现。
    frame: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // 隐藏窗口会被当成后台页面节流，截图会拿到旧帧。
      backgroundThrottling: !captureMode,
      // 离屏渲染：窗口不显示也能持续产出新帧，交互后的画面不会停在旧帧。
      offscreen: captureMode,
    },
  })

  if (captureMode) {
    window.webContents.setFrameRate(30)
    window.webContents.on('paint', (_event, _dirty, image) => {
      captureFrame = image
    })
    ;(globalThis as { __fangcunCaptureFrame?: () => string | null }).__fangcunCaptureFrame = () =>
      captureFrame === null ? null : captureFrame.toPNG().toString('base64')
  }

  // 最大化状态可能由系统手势触发（双击标题栏、Win+↑），统一回传一份。
  const notifyMaximized = () => {
    if (!window.webContents.isDestroyed()) {
      window.webContents.send(channels.windowMaximizedChanged, window.isMaximized())
    }
  }
  window.on('maximize', notifyMaximized)
  window.on('unmaximize', notifyMaximized)

  // 关闭按钮只收回托盘；真正退出走托盘菜单或 before-quit。
  window.on('close', (event) => {
    log('app', 'main close', { quitting })
    if (quitting) return
    event.preventDefault()
    window.hide()
    console.log('[window] 已收回托盘')
  })

  window.on('show', () => log('app', 'main show'))
  window.on('hide', () => log('app', 'main hide'))

  window.on('closed', () => {
    log('app', 'main closed')
    mainWindow = null
  })

  window.once('ready-to-show', () => {
    // 截图模式从不显示窗口，画面由 webContents.capturePage() 直接取。
    if (!captureMode) window.show()
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (isDev && devUrl) {
    void window.loadURL(devUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow = window
  attachFeatureWindow(window)
  gateway?.watch(window.webContents)
  return window
}

/** 唤起主窗：已存在就恢复并聚焦，被销毁则重建。 */
function showMainWindow(): void {
  // 截图模式的窗口是离屏渲染的，显示会破坏「全程不出现」的约定。
  if (captureMode) return
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

/** 唤起主窗并切到指定页面；窗口刚重建时等渲染进程加载完再发。 */
function navigateTo(target: NavTarget): void {
  showMainWindow()
  const window = mainWindow
  if (window === null || window.isDestroyed()) return
  const send = () => {
    if (!window.webContents.isDestroyed()) {
      window.webContents.send(channels.navigate, target)
    }
  }
  if (window.webContents.isLoading()) window.webContents.once('did-finish-load', send)
  else send()
}

function quitApp(): void {
  quitting = true
  app.quit()
}

// 单实例：拿不到锁就直接退出，把后续唤起交给已运行的实例。
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    log('app', 'second-instance，唤起已有窗口')
    showMainWindow()
  })

  void app.whenReady().then(async () => {
    handle(channels.product, productInfoSchema, () => ({
      version: app.getVersion(),
      electron: process.versions.electron,
      platform: process.platform,
    }))

    handle(channels.appSettings, appSettingsSchema, () => readAppSettings())
    handle(channels.appSettingsUpdate, appSettingsPatchSchema, appSettingsSchema, (patch) => {
      const current = readAppSettings()
      return writeAppSettings({ launchAtLogin: patch.launchAtLogin ?? current.launchAtLogin })
    })

    const senderWindow = (event: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(event.sender)

    handle(channels.windowMinimize, windowControlSchema, (event) => {
      senderWindow(event)?.minimize()
    })

    handle(channels.windowToggleMaximize, windowMaximizedSchema, (event) => {
      const window = senderWindow(event)
      if (!window) return false
      const next = !window.isMaximized()
      if (next) window.maximize()
      else window.unmaximize()
      return next
    })

    handle(channels.windowClose, windowControlSchema, (event) => {
      senderWindow(event)?.close()
    })

    kernel = createAppKernel({
      showMainWindow,
      navigate: navigateTo,
      isQuitting: () => quitting,
    })
    gateway = new IpcGateway({ kernel, logger: log })
    gateway.install()
    if (mainWindow !== null && !mainWindow.isDestroyed()) {
      gateway.watch(mainWindow.webContents)
    }
    try {
      aiRuntime = await registerAiRuntime(kernel)
    } catch (error) {
      log('ai', 'AI 配置初始化失败', {
        message: error instanceof Error ? error.message : String(error),
      })
    }
    await kernel.start()

    createMainWindow()
    if (!captureMode) {
      tray = createTray({ onOpen: showMainWindow, onNavigate: navigateTo, onQuit: quitApp })
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
      else showMainWindow()
    })
  })

  app.on('before-quit', (event) => {
    if (cleanupStarted) {
      quitting = true
      return
    }
    event.preventDefault()
    cleanupStarted = true
    quitting = true
    log('app', 'before-quit，开始清理会话')
    const activeKernel = kernel
    const activeGateway = gateway
    const activeAi = aiRuntime
    void (async () => {
      try {
        activeAi?.dispose()
        await Promise.race([
          activeKernel?.dispose() ?? Promise.resolve(),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ])
      } catch (error) {
        console.error('[app] 退出清理失败', error)
      }
      activeGateway?.dispose()
      app.quit()
    })()
  })

  // 托盘图标在进程退出前显式移除，避免通知区残留到下次启动。
  app.on('will-quit', () => {
    log('app', 'will-quit')
    gateway?.dispose()
    gateway = null
    tray?.destroy()
    tray = null
  })

  // 托盘常驻：关掉窗口不等于退出应用。
  app.on('window-all-closed', () => {
    log('app', 'window-all-closed', { quitting })
    if (quitting) app.quit()
  })
}
