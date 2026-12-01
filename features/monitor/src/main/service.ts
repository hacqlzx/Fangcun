/**
 * 系统监控服务：采样调度、设置持久化与悬浮窗生命周期。
 * 页面按可见性轮询快照；悬浮窗开启时由主进程按采样间隔主动推送。
 */

import type { MonitorSample, MonitorSettings } from '@fangcun/contracts'
import {
  monitorChannels,
  monitorDefaultSettings,
  monitorSampleSchema,
  monitorSettingsSchema,
} from '@fangcun/contracts'
import { emit } from '@fangcun/ipc/main'
import { log, readConfigAt, writeConfigAt } from '@fangcun/platform'
import { NodeSampler } from './fallback'
import { HelperSampler } from './helper'
import { MonitorHistory } from './history'
import { type MonitorOverlayPaths, MonitorOverlayWindow } from './overlay'
import { loadMonitorSettings, type MonitorSettingsIo, saveMonitorSettings } from './settings'

export interface MonitorServiceOptions {
  readonly io?: MonitorSettingsIo
  readonly overlayPaths?: MonitorOverlayPaths
}

type SampleResult =
  | { readonly ok: true; readonly value: MonitorSample }
  | {
      readonly ok: false
      readonly error: {
        readonly code: 'SAMPLING_FAILED' | 'TIMEOUT'
        readonly message: string
        readonly detail?: string
      }
    }

const DEFAULT_IO: MonitorSettingsIo = {
  read: (path) => readConfigAt<unknown>(path, undefined),
  write: (path, value) => writeConfigAt(path, value),
}

/** 采样缓存窗口：页面与悬浮窗相近的轮询复用同一份快照，避免重复读计数器。 */
const MIN_CACHE_MS = 400
const MAX_CACHE_MS = 1000

export class MonitorService {
  private readonly io: MonitorSettingsIo
  private readonly helper = new HelperSampler()
  private readonly node = new NodeSampler()
  private readonly history = new MonitorHistory()
  private readonly overlay: MonitorOverlayWindow | null
  private settings: MonitorSettings
  private sample: MonitorSample | null = null
  private sampleAt = 0
  private inFlight: Promise<MonitorSample> | null = null
  private timer: NodeJS.Timeout | null = null
  private positionTimer: NodeJS.Timeout | null = null
  private helperWarned = false

  constructor(options: MonitorServiceOptions = {}) {
    this.io = options.io ?? DEFAULT_IO
    this.overlay =
      options.overlayPaths === undefined
        ? null
        : new MonitorOverlayWindow(options.overlayPaths, {
            onMoved: (position) => this.saveOverlayPosition(position),
            onClosed: () => {
              // 非服务主动关闭（例如用户用系统方式关掉）时同步设置。
              this.settings = { ...this.settings, overlayEnabled: false }
              this.stopTimer()
              this.emitSettings()
              void this.persist()
            },
          })
    this.settings = { ...monitorDefaultSettings }
  }

  async init(): Promise<void> {
    try {
      this.settings = await loadMonitorSettings(this.io)
    } catch (error) {
      log('monitor', '读取设置失败，使用默认值', { error: String(error) })
    }
    this.history.setRetention(this.settings.historyHours)
    await this.history.load()
    if (this.settings.overlayEnabled) {
      this.overlay?.open(this.settings.overlayPosition, this.settings)
      this.startTimer()
    }
  }

  getSettings(): MonitorSettings {
    return this.settings
  }

  async snapshot(): Promise<SampleResult> {
    try {
      return { ok: true, value: await this.collect() }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      log('monitor', '采样失败', { error: detail })
      return {
        ok: false,
        error: { code: 'SAMPLING_FAILED', message: '无法读取系统状态，请稍后重试。', detail },
      }
    }
  }

  async saveSettings(next: MonitorSettings): Promise<MonitorSettings> {
    // 悬浮窗位置由窗口拖动实时维护；页面草稿可能停留在打开抽屉时的旧值。
    const merged: MonitorSettings = { ...next, overlayPosition: this.settings.overlayPosition }
    const saved = await saveMonitorSettings(this.io, merged)
    const previous = this.settings
    const overlayChanged = saved.overlayEnabled !== previous.overlayEnabled
    this.settings = saved
    if (saved.historyHours !== previous.historyHours) this.history.setRetention(saved.historyHours)
    if (saved.collectProcesses !== previous.collectProcesses) this.sampleAt = 0
    if (saved.overlayEnabled) {
      if (overlayChanged || !this.overlay?.isOpen) {
        this.overlay?.open(saved.overlayPosition, saved)
      } else {
        this.overlay?.sendSettings(saved)
      }
      this.startTimer()
    } else {
      this.stopTimer()
      this.overlay?.close()
    }
    this.emitSettings()
    return saved
  }

  setOverlay(enabled: boolean): void {
    void this.saveSettings({ ...this.settings, overlayEnabled: enabled }).catch(
      (error: unknown) => {
        log('monitor', '切换悬浮窗失败', { error: String(error) })
      },
    )
  }

  getHistory() {
    return { points: this.history.list() }
  }

  async clearHistory(): Promise<void> {
    await this.history.clear()
  }

  resetOverlayPosition(): void {
    const position = this.overlay?.resetPosition() ?? null
    this.settings = {
      ...this.settings,
      overlayPosition: position,
    }
    void this.persist()
  }

  dispose(): void {
    this.stopTimer()
    if (this.positionTimer !== null) clearTimeout(this.positionTimer)
    this.overlay?.close()
    this.helper.dispose()
  }

  private async persist(): Promise<void> {
    try {
      await saveMonitorSettings(this.io, this.settings)
    } catch (error) {
      log('monitor', '保存设置失败', { error: String(error) })
    }
  }

  private emitSettings(): void {
    emit(monitorChannels.settingsChanged, monitorSettingsSchema, this.settings)
  }

  private startTimer(): void {
    this.stopTimer()
    this.timer = setInterval(() => {
      void this.collect()
        .then((sample) => this.overlay?.push(sample))
        .catch((error: unknown) => log('monitor', '推送采样失败', { error: String(error) }))
    }, this.settings.intervalMs)
  }

  private stopTimer(): void {
    if (this.timer === null) return
    clearInterval(this.timer)
    this.timer = null
  }

  private collect(): Promise<MonitorSample> {
    const now = Date.now()
    const cacheMs = Math.max(MIN_CACHE_MS, Math.min(MAX_CACHE_MS, this.settings.intervalMs / 2))
    if (this.sample !== null && now - this.sampleAt < cacheMs) return Promise.resolve(this.sample)
    if (this.inFlight !== null) return this.inFlight
    const task = (async () => {
      const helperSample = await this.helper.sample(this.settings.collectProcesses)
      if (helperSample !== null) {
        const parsed = monitorSampleSchema.safeParse({ ...helperSample, source: 'helper' })
        if (parsed.success) return parsed.data
      } else if (this.helper.available && !this.helperWarned) {
        this.helperWarned = true
        log('monitor', 'helper 未返回有效数据，改用 Node 采样')
      }
      return this.node.sample()
    })()
      .then((sample) => {
        this.sample = sample
        this.sampleAt = Date.now()
        this.history.append(sample)
        return sample
      })
      .finally(() => {
        this.inFlight = null
      })
    this.inFlight = task
    return task
  }

  /** 拖动悬浮窗时高频触发；防抖后再写设置，避免运行中频繁落盘。 */
  private saveOverlayPosition(position: { x: number; y: number }): void {
    const current = this.settings.overlayPosition
    if (current !== null && current.x === position.x && current.y === position.y) return
    this.settings = { ...this.settings, overlayPosition: position }
    if (this.positionTimer !== null) clearTimeout(this.positionTimer)
    this.positionTimer = setTimeout(() => {
      this.positionTimer = null
      void this.persist()
    }, 400)
  }
}
