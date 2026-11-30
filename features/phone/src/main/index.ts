/**
 * 手机控制主进程装配：adb 发现、投屏与音频会话、文件推送、小窗、快捷操作与诊断。
 * 渲染侧输入走单向通道，其余命令都经契约 schema 校验。
 */

import { join } from 'node:path'
import {
  phoneAlwaysOnTopInputSchema,
  phoneAudioInputSchema,
  phoneChannels,
  phoneClockSchema,
  phoneClosePopoutInputSchema,
  phoneDevicesSchema,
  phoneDiagnosticsSchema,
  phoneInputMessageSchema,
  phoneKeyInputSchema,
  phoneListDevicesInputSchema,
  phoneOutcomeSchema,
  phonePushFilesInputSchema,
  phonePushFilesResultSchema,
  phoneRuntimeStatusSchema,
  phoneSerialInputSchema,
  phoneSessionsSchema,
  phoneSettingsInputSchema,
  phoneStartAllResultSchema,
  phoneStartResultSchema,
  phoneVideoSettingsSchema,
  phoneViewerAttachSchema,
  phoneViewerStateSchema,
  phoneVoidOutcomeSchema,
  phoneWifiConnectInputSchema,
  phoneWifiConnectResultSchema,
} from '@fangcun/contracts'
import { handle } from '@fangcun/ipc/main'
import { BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import { PhoneAudioBridge } from './audio-bridge'
import { PhoneService } from './service'

export interface PhoneFeatureHooks {
  readonly showMainWindow?: () => void
  readonly navigateToPhone?: () => void
  readonly isQuitting?: () => boolean
}

/** 功能包生命周期句柄：卸载时结束全部会话与隐藏窗口。 */
export interface PhoneFeatureHandle {
  dispose(): Promise<void>
  /** 主窗显隐：隐藏到托盘时结束内嵌会话（小窗继续）。 */
  setWindowActive(active: boolean): void
}

/**
 * 注册手机控制：adb 设备发现、内嵌投屏（scrcpy-server + WebCodecs）、
 * 独立音频会话、小窗、快捷操作与诊断。
 */
export async function registerPhoneFeature(
  hooks: PhoneFeatureHooks = {},
): Promise<PhoneFeatureHandle> {
  const devUrl = process.env.ELECTRON_RENDERER_URL
  const audioBridge = new PhoneAudioBridge(() => {
    const window = new BrowserWindow({
      show: false,
      width: 2,
      height: 2,
      skipTaskbar: true,
      backgroundColor: '#000000',
      webPreferences: {
        preload: join(__dirname, '../preload/phone-audio.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required',
      },
    })
    window.setMenuBarVisibility(false)
    if (devUrl !== undefined) void window.loadURL(`${devUrl}/phone-audio.html`)
    else void window.loadFile(join(__dirname, '../renderer/phone-audio.html'))
    return window
  })

  const service = new PhoneService({
    audioSink: {
      start: (serial) => audioBridge.start(serial),
      stop: (serial) => audioBridge.stop(serial),
      packet: (serial, ptsUs, data) => audioBridge.packet(serial, ptsUs, data),
    },
    popoutPaths: {
      preloadPath: join(__dirname, '../preload/mirror.js'),
      rendererFile: join(__dirname, '../renderer/mirror.html'),
      devUrl,
    },
    ...(hooks.showMainWindow === undefined ? {} : { showMainWindow: hooks.showMainWindow }),
    ...(hooks.navigateToPhone === undefined ? {} : { navigateToPhone: hooks.navigateToPhone }),
    ...(hooks.isQuitting === undefined ? {} : { isQuitting: hooks.isQuitting }),
  })

  handle(phoneChannels.runtimeStatus, phoneRuntimeStatusSchema, () => service.getRuntime())

  handle(phoneChannels.sessions, phoneSessionsSchema, () => service.getSessions())

  handle(
    phoneChannels.listDevices,
    phoneListDevicesInputSchema,
    phoneOutcomeSchema(phoneDevicesSchema),
    (request) => service.listDevices(request.forceRefresh === true),
  )

  handle(
    phoneChannels.connectWifi,
    phoneWifiConnectInputSchema,
    phoneOutcomeSchema(phoneWifiConnectResultSchema),
    ({ address }) => service.connectWifi(address),
  )

  handle(
    phoneChannels.getSettings,
    phoneSerialInputSchema,
    phoneOutcomeSchema(phoneVideoSettingsSchema),
    ({ serial }) => service.getSettings(serial),
  )

  handle(
    phoneChannels.saveSettings,
    phoneSettingsInputSchema,
    phoneOutcomeSchema(phoneVideoSettingsSchema),
    ({ serial, settings }) => service.saveSettings(serial, settings),
  )

  handle(
    phoneChannels.applyQuality,
    phoneSettingsInputSchema,
    phoneOutcomeSchema(phoneVideoSettingsSchema),
    ({ serial, settings }) => service.applyQuality(serial, settings),
  )

  handle(
    phoneChannels.start,
    phoneSerialInputSchema,
    phoneOutcomeSchema(phoneStartResultSchema),
    ({ serial }) => service.start(serial),
  )

  handle(phoneChannels.stop, phoneSerialInputSchema, phoneVoidOutcomeSchema, ({ serial }) =>
    service.stop(serial),
  )

  handle(phoneChannels.startAll, phoneOutcomeSchema(phoneStartAllResultSchema), () =>
    service.startAll(),
  )

  handle(phoneChannels.stopAll, phoneVoidOutcomeSchema, () => service.stopAll())

  handle(
    phoneChannels.setAudio,
    phoneAudioInputSchema,
    phoneVoidOutcomeSchema,
    ({ serial, enabled }) => service.setAudio(serial, enabled),
  )

  handle(phoneChannels.sendKey, phoneKeyInputSchema, phoneVoidOutcomeSchema, ({ serial, key }) =>
    service.sendKey(serial, key),
  )

  handle(phoneChannels.rotate, phoneSerialInputSchema, phoneVoidOutcomeSchema, ({ serial }) =>
    service.rotate(serial),
  )

  handle(
    phoneChannels.pushFiles,
    phonePushFilesInputSchema,
    phoneOutcomeSchema(phonePushFilesResultSchema),
    ({ serial, paths }) => service.pushFiles(serial, paths),
  )

  handle(
    phoneChannels.toggleScreenPower,
    phoneSerialInputSchema,
    phoneOutcomeSchema(z.object({ off: z.boolean() })),
    ({ serial }) => service.toggleScreenPower(serial),
  )

  handle(
    phoneChannels.openDiagnostics,
    phoneSerialInputSchema,
    phoneVoidOutcomeSchema,
    ({ serial }) => service.openDiagnostics(serial),
  )

  handle(phoneChannels.diagnose, phoneOutcomeSchema(phoneDiagnosticsSchema), () =>
    service.diagnose(),
  )

  handle(phoneChannels.restartAdb, phoneVoidOutcomeSchema, () => service.restartAdb())

  handle(phoneChannels.openPopout, phoneSerialInputSchema, phoneVoidOutcomeSchema, ({ serial }) =>
    service.openPopout(serial),
  )

  handle(
    phoneChannels.closePopout,
    phoneClosePopoutInputSchema,
    phoneVoidOutcomeSchema,
    ({ serial, dock }) => service.closePopout(serial, dock !== false),
  )

  handle(phoneChannels.popoutAll, phoneVoidOutcomeSchema, () => service.popoutAll())

  handle(phoneChannels.setAlwaysOnTop, phoneAlwaysOnTopInputSchema, z.boolean(), ({ serial, on }) =>
    service.setAlwaysOnTop(serial, on),
  )

  handle(
    phoneChannels.viewerAttach,
    phoneViewerAttachSchema,
    phoneViewerStateSchema,
    ({ serial, kind }, event) => service.viewerAttach(serial, kind, event.sender),
  )

  handle(
    phoneChannels.viewerDetach,
    phoneViewerAttachSchema,
    phoneVoidOutcomeSchema,
    ({ serial, kind }, event) => {
      service.viewerDetach(serial, kind, event.sender)
      return { ok: true as const }
    },
  )

  const onInput = (event: Electron.IpcMainEvent, payload: unknown) => {
    void event
    const parsed = phoneInputMessageSchema.safeParse(payload)
    if (!parsed.success) return
    void service.sendInput(parsed.data.serial, parsed.data.input)
  }
  ipcMain.on(phoneChannels.input, onInput)

  const onClock = (_event: Electron.IpcMainEvent, payload: unknown) => {
    const parsed = phoneClockSchema.safeParse(payload)
    if (!parsed.success) return
    service.forwardClock(parsed.data)
  }
  ipcMain.on(phoneChannels.audioClock, onClock)

  return {
    dispose: async () => {
      ipcMain.removeListener(phoneChannels.input, onInput)
      ipcMain.removeListener(phoneChannels.audioClock, onClock)
      await service.dispose()
      audioBridge.dispose()
    },
    setWindowActive: (active) => service.setWindowActive(active),
  }
}
