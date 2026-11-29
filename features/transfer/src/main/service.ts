/**
 * 快传服务：会话生命周期、设置、电脑端队列、进度节流与总线状态。
 * HTTP 细节在 TransferServer，这里只负责编排与对外契约。
 */

import { promises as fs } from 'node:fs'
import { hostname, networkInterfaces } from 'node:os'
import { basename, join } from 'node:path'
import {
  type FeatureMainContext,
  type TransferError,
  type TransferPhase,
  type TransferProgress,
  type TransferResult,
  type TransferSettings,
  type TransferState,
  type TransferStatus,
  type TransferText,
  type TransferVoidResult,
  transferErrorText,
  transferFail,
  transferLimitValues,
  transferOk,
  transferStatusTopic,
} from '@fangcun/contracts'
import { BrowserWindow, dialog, type OpenDialogOptions, shell } from 'electron'
import { SessionAuth } from './auth'
import { ensureDirWritable } from './fs-utils'
import { type LanAddress, pickLanAddresses, sanitizeFileName } from './paths'
import { TransferServer } from './server'
import { TransferSettingsStore } from './settings'

export interface TransferServiceHooks {
  readonly onStateChanged: (revision: number) => void
  readonly onProgress: (progress: TransferProgress) => void
}

export interface TransferServiceOptions {
  readonly context: FeatureMainContext
  readonly hooks: TransferServiceHooks
}

interface SpeedTracker {
  lastBytes: number
  lastAt: number
  lastEmit: number
  speed: number
}

/** 快传服务：会话生命周期、设置、电脑端队列与总线状态。 */
export class TransferService {
  private readonly settingsStore: TransferSettingsStore
  private settings: TransferSettings = { saveDir: '' }
  private phase: TransferPhase = 'idle'
  private server: TransferServer | null = null
  private addresses: readonly LanAddress[] = []
  private selectedAddress: string | null = null
  private error: TransferError | null = null
  private revision = 0
  private startedAt = 0
  private lastActivityAt = 0
  private readonly timers: NodeJS.Timeout[] = []
  private readonly speed = new Map<string, SpeedTracker>()

  constructor(private readonly options: TransferServiceOptions) {
    this.settingsStore = new TransferSettingsStore(
      join(options.context.dataDir, 'transfer.local.json'),
    )
  }

  async init(): Promise<void> {
    this.settings = await this.settingsStore.load()
  }

  getState(): TransferState {
    const session = this.server?.session
    return {
      revision: this.revision,
      phase: this.phase,
      server: this.server?.info ?? null,
      addresses: [...this.addresses],
      selectedAddress: this.selectedAddress,
      devices: session?.snapshotDevices() ?? [],
      queue: session?.snapshotQueue() ?? [],
      texts: session?.snapshotTexts() ?? [],
      limits: { ...transferLimitValues },
      settings: this.settings,
      error: this.error,
    }
  }

  getStatus(): TransferStatus {
    const session = this.server?.session
    return {
      phase: this.phase,
      running: this.server !== null,
      url: this.server?.info?.url ?? null,
      deviceCount: session?.deviceCount() ?? 0,
      activeTransfers: session?.activeTransferCount() ?? 0,
    }
  }

  getSettings(): TransferSettings {
    return this.settings
  }

  async start(): Promise<TransferResult<TransferState>> {
    if (this.phase === 'starting' || this.phase === 'waiting' || this.phase === 'active') {
      return transferOk(this.getState())
    }
    this.error = null
    this.phase = 'starting'
    this.bump()

    const addresses = pickLanAddresses(networkInterfaces())
    if (addresses.length === 0) {
      return this.failStart('NO_LAN_ADDRESS')
    }
    this.addresses = addresses
    this.selectedAddress = addresses[0]?.address ?? null

    if (!(await ensureDirWritable(this.settings.saveDir))) {
      return this.failStart('SAVE_DIR_NOT_WRITABLE')
    }

    this.startedAt = Date.now()
    this.lastActivityAt = this.startedAt
    const auth = new SessionAuth()
    const server = new TransferServer({
      auth,
      addresses: () => this.addresses,
      selectedAddress: () => this.selectedAddress,
      saveDir: () => this.settings.saveDir,
      deviceName: hostname() || '这台电脑',
      limits: { ...transferLimitValues },
      startedAt: this.startedAt,
      expiresAt: () => this.lastActivityAt + transferLimitValues.idleMinutes * 60_000,
      hooks: {
        onActivity: () => {
          this.lastActivityAt = Date.now()
        },
        onStateChanged: () => {
          this.syncPhase()
          this.bump()
        },
        onProgress: (id, transferred, total) => this.handleProgress(id, transferred, total),
        onError: (message, detail) => this.options.context.log.error(message, detail),
      },
    })

    try {
      await server.start()
    } catch (error) {
      this.phase = 'error'
      const failure: TransferError = {
        code: 'UNKNOWN',
        message: transferErrorText.UNKNOWN,
        detail: error instanceof Error ? error.message : String(error),
      }
      this.error = failure
      this.bump()
      return { ok: false, error: failure }
    }

    this.server = server
    this.phase = 'waiting'
    this.timers.push(
      setInterval(() => {
        if (this.server === null) return
        const idleMs = transferLimitValues.idleMinutes * 60_000
        if (
          Date.now() - this.lastActivityAt >= idleMs &&
          this.server.session.activeTransferCount() === 0
        ) {
          void this.stop('idle')
        }
      }, 60_000),
      setInterval(() => this.refreshAddresses(), 10_000),
    )
    for (const timer of this.timers) timer.unref()
    this.bump()
    return transferOk(this.getState())
  }

  async stop(reason: 'stopped' | 'idle' | 'replaced' = 'stopped'): Promise<TransferVoidResult> {
    if (this.phase === 'idle' || this.phase === 'stopping') return transferOk()
    this.phase = 'stopping'
    this.bump()
    for (const timer of this.timers) clearInterval(timer)
    this.timers.length = 0
    const server = this.server
    this.server = null
    if (server !== null) await server.stop(reason)
    this.speed.clear()
    this.phase = 'idle'
    this.error = null
    this.bump()
    return transferOk()
  }

  async setAddress(address: string): Promise<TransferResult<TransferState>> {
    if (!this.addresses.some((item) => item.address === address)) {
      return transferFail('NO_LAN_ADDRESS')
    }
    this.selectedAddress = address
    this.bump()
    return transferOk(this.getState())
  }

  async addFiles(paths: readonly string[]): Promise<TransferResult<TransferState>> {
    if (this.server === null) return transferFail('NOT_RUNNING')
    let added = 0
    for (const path of paths.slice(0, 200)) {
      try {
        const stat = await fs.stat(path)
        if (!stat.isFile()) continue
        if (stat.size > transferLimitValues.maxFileBytes) {
          return transferFail('FILE_TOO_LARGE', basename(path))
        }
        await this.server.addDownloadFile(
          path,
          sanitizeFileName(basename(path)),
          stat.size,
          stat.mtimeMs,
        )
        added += 1
      } catch {
        // 单个文件不存在 / 无权限时跳过，最后没有有效文件再报错。
      }
    }
    if (added === 0) return transferFail('FILE_NOT_FOUND')
    this.lastActivityAt = Date.now()
    return transferOk(this.getState())
  }

  removeFile(id: string): TransferVoidResult {
    if (this.server === null) return transferFail('NOT_RUNNING')
    this.server.removeDownloadFile(id)
    this.lastActivityAt = Date.now()
    return transferOk()
  }

  clearCompleted(): TransferVoidResult {
    if (this.server === null) return transferFail('NOT_RUNNING')
    this.server.session.clearCompleted()
    this.server.session.bump()
    this.bump()
    return transferOk()
  }

  async cancelTransfer(id: string): Promise<TransferVoidResult> {
    if (this.server === null) return transferFail('NOT_RUNNING')
    await this.server.cancelTransfer(id)
    return transferOk()
  }

  async sendText(text: string): Promise<TransferResult<TransferText>> {
    if (this.server === null) return transferFail('NOT_RUNNING')
    const trimmed = text.trim()
    if (trimmed === '') return transferFail('UNKNOWN', '文本不能为空')
    if (Buffer.byteLength(trimmed, 'utf8') > transferLimitValues.maxTextBytes) {
      return transferFail('TEXT_TOO_LARGE')
    }
    const item = await this.server.sendText(trimmed)
    this.lastActivityAt = Date.now()
    return transferOk(item)
  }

  async saveSettings(input: TransferSettings): Promise<TransferResult<TransferSettings>> {
    const result = await this.settingsStore.save(input)
    if (!result.ok) return result
    this.settings = result.value
    this.bump()
    return transferOk(this.settings)
  }

  async pickFiles(): Promise<TransferResult<{ paths: string[] }>> {
    const window = BrowserWindow.getFocusedWindow()
    const options: OpenDialogOptions = {
      title: '选择要发送到手机的文件',
      properties: ['openFile', 'multiSelections'],
    }
    const result =
      window === null
        ? await dialog.showOpenDialog(options)
        : await dialog.showOpenDialog(window, options)
    return transferOk({ paths: result.canceled ? [] : result.filePaths })
  }

  async pickDirectory(): Promise<TransferResult<{ paths: string[] }>> {
    const window = BrowserWindow.getFocusedWindow()
    const options: OpenDialogOptions = {
      title: '选择快传保存目录',
      properties: ['openDirectory', 'createDirectory'],
    }
    const result =
      window === null
        ? await dialog.showOpenDialog(options)
        : await dialog.showOpenDialog(window, options)
    return transferOk({ paths: result.canceled ? [] : result.filePaths.slice(0, 1) })
  }

  revealFile(id: string): TransferVoidResult {
    const item = this.server?.session.getQueueItem(id)
    if (item?.savedPath === undefined) return transferFail('FILE_NOT_FOUND')
    shell.showItemInFolder(item.savedPath)
    return transferOk()
  }

  async dispose(): Promise<void> {
    for (const timer of this.timers) clearInterval(timer)
    this.timers.length = 0
    const server = this.server
    this.server = null
    if (server !== null) await server.stop('stopped')
    this.speed.clear()
  }

  private failStart(
    code: 'NO_LAN_ADDRESS' | 'SAVE_DIR_NOT_WRITABLE',
  ): TransferResult<TransferState> {
    this.phase = 'error'
    const failure = transferFail(code).error
    this.error = failure
    this.bump()
    return { ok: false, error: failure }
  }

  private syncPhase(): void {
    if (this.server === null) return
    const devices = this.server.session.deviceCount()
    const active = this.server.session.activeTransferCount()
    if (this.phase === 'waiting' && (devices > 0 || active > 0)) {
      this.phase = 'active'
    } else if (this.phase === 'active' && devices === 0 && active === 0) {
      this.phase = 'waiting'
    }
  }

  private refreshAddresses(): void {
    const next = pickLanAddresses(networkInterfaces())
    if (sameAddresses(this.addresses, next)) return
    this.addresses = next
    if (!next.some((item) => item.address === this.selectedAddress)) {
      this.selectedAddress = next[0]?.address ?? null
    }
    this.error = next.length === 0 ? transferFail('NO_LAN_ADDRESS').error : null
    this.bump()
  }
  private handleProgress(id: string, transferred: number, total: number): void {
    const now = Date.now()
    let tracker = this.speed.get(id)
    if (tracker === undefined) {
      tracker = { lastBytes: transferred, lastAt: now, lastEmit: 0, speed: 0 }
      this.speed.set(id, tracker)
    }
    const elapsed = (now - tracker.lastAt) / 1000
    const delta = transferred - tracker.lastBytes
    if (elapsed > 0.05 && delta >= 0) {
      const instant = delta / elapsed
      tracker.speed = tracker.speed === 0 ? instant : tracker.speed * 0.7 + instant * 0.3
      tracker.lastBytes = transferred
      tracker.lastAt = now
    }
    if (now - tracker.lastEmit < 250 && transferred < total) return
    tracker.lastEmit = now
    const eta = tracker.speed > 0 ? Math.max(0, (total - transferred) / tracker.speed) : null
    this.options.hooks.onProgress({
      id,
      transferred,
      total,
      bytesPerSecond: Math.round(tracker.speed),
      etaSeconds: eta === null ? null : Math.round(eta),
    })
    if (transferred >= total) this.speed.delete(id)
  }

  private bump(): void {
    this.revision += 1
    this.options.hooks.onStateChanged(this.revision)
    this.options.context.bus.publish(transferStatusTopic, this.getStatus(), { retain: true })
  }
}

function sameAddresses(left: readonly LanAddress[], right: readonly LanAddress[]): boolean {
  if (left.length !== right.length) return false
  return left.every((item, index) => {
    const other = right[index]
    return (
      other !== undefined &&
      item.address === other.address &&
      item.interfaceName === other.interfaceName &&
      item.prefixLength === other.prefixLength
    )
  })
}
