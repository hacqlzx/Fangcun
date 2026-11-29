/**
 * 服务器状态采集与轮询：概览可见时每 5 秒采样，失败按退避重试。
 * 只负责只读状态；SFTP 文件会话与连接管理仍由 ServersService 持有。
 */

import {
  type ServersMetricSnapshot,
  type ServersStatus,
  type ServersStatusState,
  serversErrorText,
} from '@fangcun/contracts'
import { log } from '@fangcun/platform'
import { codeOf } from './errors'
import type { OpenedSession } from './session'
import type { StoredProfile } from './settings'
import {
  type DiskUsage,
  isExecUnavailable,
  parseStatus,
  type RawStatus,
  STATUS_COMMANDS,
  type StatusBaseline,
  type StatusKey,
} from './status'

const STATUS_INTERVAL_MS = 5000
const STATUS_BASE_BACKOFF_MS = 5000
const STATUS_MAX_BACKOFF_MS = 30_000

export interface StatusMonitorOptions {
  readonly getProfile: (serverId: string) => StoredProfile | undefined
  readonly getLastProfileId: () => string | null
  readonly openSession: (profile: StoredProfile) => Promise<OpenedSession>
  readonly publish: (status: ServersStatus) => void
}

function fatalStatusError(code: ReturnType<typeof codeOf>): boolean {
  return (
    code === 'AUTH_FAILED' ||
    code === 'HOST_KEY_MISMATCH' ||
    code === 'CONFIG_INVALID' ||
    code === 'CONFIG_READ_FAILED'
  )
}

export class StatusMonitor {
  private serverId: string | null = null
  private overviewActive = false
  private windowActive = true
  private statusSession: OpenedSession | null = null
  private statusSessionServerId: string | null = null
  private statusState: ServersStatusState = 'idle'
  private statusSnapshot: ServersMetricSnapshot | null = null
  private statusCollectedAt: number | null = null
  private statusMessage: string | null = null
  private statusBusy = false
  private statusFailures = 0
  private statusBaseline: StatusBaseline | null = null
  private statusTimer: ReturnType<typeof setTimeout> | null = null
  private statusController: AbortController | null = null
  private statusGeneration = 0

  constructor(private readonly options: StatusMonitorOptions) {}

  getServerId(): string | null {
    return this.serverId
  }

  /** 切换服务器并清空上一台的采样；init 时可以只换 id 不重置。 */
  setServerId(serverId: string | null, reset = true): void {
    this.serverId = serverId
    if (reset) this.reset()
  }

  /** 当前服务器不变时也重置；用于保存配置或重新连接同一台服务器。 */
  adoptProfile(serverId: string): void {
    if (this.serverId === null || this.serverId === serverId) {
      this.serverId = serverId
      this.reset()
    }
  }

  switchServer(serverId: string | null): void {
    if (this.serverId === serverId) return
    this.serverId = serverId
    this.reset()
  }

  getStatus(serverId: string | null = null): ServersStatus {
    const target = serverId ?? this.serverId
    const matches = target !== null && target === this.serverId
    return {
      serverId: target ?? '',
      state: matches ? this.statusState : 'idle',
      snapshot: matches ? this.statusSnapshot : null,
      collectedAt: matches ? this.statusCollectedAt : null,
      message: matches ? this.statusMessage : null,
    }
  }

  setOverviewActive(serverId: string | null, active: boolean): void {
    const target = serverId ?? this.options.getLastProfileId()
    if (target !== this.serverId) {
      this.serverId = target
      this.reset()
    }
    this.overviewActive = active
    this.sync()
  }

  setWindowActive(active: boolean): void {
    if (this.windowActive === active) return
    this.windowActive = active
    this.sync()
  }

  refresh(serverId: string | null = null): void {
    const target = serverId ?? this.serverId ?? this.options.getLastProfileId()
    if (target !== this.serverId) {
      this.serverId = target
      this.reset()
    }
    this.statusFailures = 0
    this.clearTimer()
    if (this.shouldPoll) this.schedule(0)
  }

  sync(): void {
    if (this.shouldPoll) {
      if (this.statusTimer === null && !this.statusBusy) this.schedule(0)
      return
    }
    this.clearTimer()
    this.statusController?.abort()
    this.statusController = null
    this.closeSession()
  }

  publish(): void {
    if (this.serverId === null) return
    this.options.publish(this.getStatus(this.serverId))
  }

  reset(): void {
    this.statusGeneration += 1
    this.clearTimer()
    this.statusController?.abort()
    this.statusController = null
    this.closeSession()
    this.statusState = 'idle'
    this.statusSnapshot = null
    this.statusCollectedAt = null
    this.statusMessage = null
    this.statusFailures = 0
    this.statusBaseline = null
    this.statusBusy = false
    this.publish()
    this.sync()
  }

  dispose(): void {
    this.clearTimer()
    this.statusController?.abort()
    this.statusController = null
    this.closeSession()
  }

  private get shouldPoll(): boolean {
    // 工作台只读保留状态，不为显示卡片自动建立连接；概览可见时才轮询。
    if (!this.overviewActive) return false
    if (!this.windowActive) return false
    if (this.serverId === null) return false
    const profile = this.options.getProfile(this.serverId)
    return profile !== undefined && profile.StatusEnabled !== false
  }

  private schedule(delayMs: number): void {
    if (this.statusTimer !== null || !this.shouldPoll) return
    this.statusTimer = setTimeout(() => {
      this.statusTimer = null
      void this.tick()
    }, delayMs)
  }

  private clearTimer(): void {
    if (this.statusTimer === null) return
    clearTimeout(this.statusTimer)
    this.statusTimer = null
  }

  private async tick(): Promise<void> {
    if (!this.shouldPoll || this.statusBusy) return
    const serverId = this.serverId
    if (serverId === null) return
    const profile = this.options.getProfile(serverId)
    if (profile === undefined || profile.StatusEnabled === false) return

    const generation = this.statusGeneration
    this.statusBusy = true
    this.statusState = this.statusSnapshot === null ? 'sampling' : this.statusState
    this.publish()

    const controller = new AbortController()
    this.statusController = controller
    let nextDelay: number | null = STATUS_INTERVAL_MS
    let keepSession = true

    try {
      const session = await this.ensureSession(profile)
      if (this.statusGeneration !== generation) return

      const entries: Array<readonly [StatusKey, string]> = []
      // 命令串行执行：只占一个 exec 通道，避免触发服务器 MaxSessions 限制。
      for (const key of Object.keys(STATUS_COMMANDS) as StatusKey[]) {
        const output = await session.exec(STATUS_COMMANDS[key], {
          timeoutMs: 8000,
          maxBytes: 256 * 1024,
          signal: controller.signal,
        })
        entries.push([key, output] as const)
      }
      if (this.statusGeneration !== generation) return

      const raw = Object.fromEntries(entries) as RawStatus
      const capacity = await session.fs.statvfs(profile.Connection.RootPath)
      const disk: DiskUsage | null =
        capacity === null || capacity.totalBytes <= 0
          ? null
          : {
              usedBytes: Math.max(0, capacity.totalBytes - capacity.availableBytes),
              totalBytes: capacity.totalBytes,
              percent:
                ((capacity.totalBytes - capacity.availableBytes) / capacity.totalBytes) * 100,
            }

      const parsed = parseStatus(raw, disk, this.statusBaseline)
      if (parsed === null) {
        keepSession = false
        this.statusState = 'unavailable'
        this.statusMessage = '该服务器不支持状态采集（需要 Linux 与 /proc）。'
        this.statusFailures = 0
        nextDelay = null
      } else {
        this.statusBaseline = parsed.baseline
        this.statusSnapshot = parsed.snapshot
        this.statusCollectedAt = Date.now()
        this.statusState = parsed.sampling ? 'sampling' : 'ready'
        this.statusMessage = null
        this.statusFailures = 0
      }
    } catch (error) {
      if (this.statusGeneration !== generation) return
      if (controller.signal.aborted) return
      const code = codeOf(error)
      log('servers', '状态采集失败', {
        serverId,
        code,
        detail: error instanceof Error ? error.message : String(error),
      })
      if (isExecUnavailable(error)) {
        // 只开 SFTP 的账号：不把它当成网络错误反复重试，直接降级为仅文件。
        this.statusState = 'unavailable'
        this.statusMessage =
          '服务器拒绝了状态采集通道（常见于只开 SFTP 的账号）；文件功能仍可使用。'
        this.statusFailures = 0
        nextDelay = null
      } else {
        this.statusState = 'error'
        this.statusMessage = serversErrorText[code]
        this.statusFailures += 1
        nextDelay = fatalStatusError(code) ? null : this.backoff(this.statusFailures)
      }
      // 任何失败都丢弃复用连接，下次重试重新建连，避免卡在坏会话上。
      keepSession = false
    } finally {
      if (this.statusController === controller) this.statusController = null
      this.statusBusy = false
      if (!keepSession) this.closeSession()
      if (this.statusGeneration === generation) {
        this.publish()
        if (nextDelay !== null) this.schedule(nextDelay)
      }
    }
  }

  private backoff(failures: number): number {
    const exponent = Math.min(Math.max(failures - 1, 0), 3)
    return Math.min(STATUS_MAX_BACKOFF_MS, STATUS_BASE_BACKOFF_MS * 2 ** exponent)
  }

  private async ensureSession(profile: StoredProfile): Promise<OpenedSession> {
    if (this.statusSession !== null && this.statusSessionServerId === profile.Id) {
      return this.statusSession
    }
    this.closeSession()
    const session = await this.options.openSession(profile)
    this.statusSession = session
    this.statusSessionServerId = profile.Id
    return session
  }

  private closeSession(): void {
    this.statusSession?.close()
    this.statusSession = null
    this.statusSessionServerId = null
  }
}
