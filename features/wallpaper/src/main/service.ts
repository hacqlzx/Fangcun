/**
 * 壁纸媒体服务：消费 SMTC 样本 → 稳定判定 → 解析歌词 → 1 Hz 推送快照。
 * 窗口挂载与 sidecar 都由宿主注入，服务本身不直接创建 Electron 窗口。
 */

import { randomUUID } from 'node:crypto'
import type {
  WallpaperCommandResult,
  WallpaperLyricsState,
  WallpaperPlayback,
  WallpaperRuntimeStatus,
  WallpaperSnapshot,
  WallpaperState,
  WallpaperTrack,
} from '@fangcun/contracts'
import { acceptSnapshot } from '../shared/timeline'
import type { LyricsResolver, ResolvedLyrics } from './lyrics'
import type { DesktopAttachMode } from './native'
import { pickQqSession, type SmtcSession } from './smtc'

export interface WallpaperWindowController {
  attach(): Promise<void>
  detach(): void
  isAttached(): boolean
  attachMode(): DesktopAttachMode
}

export interface WallpaperServiceOptions {
  readonly startSmtc?: (
    onSessions: (sessions: SmtcSession[]) => void,
    onError: (message: string) => void,
  ) => Promise<{ stop(): void } | { stop(): void }>
  readonly resolver?: LyricsResolver
  readonly window?: WallpaperWindowController
  readonly displays?: () => { count: number; hasSecondary: boolean }
  readonly theme?: () => 'light' | 'dark' | null
  readonly onSnapshot?: (snapshot: WallpaperSnapshot) => void
  readonly now?: () => number
  readonly setIntervalImpl?: (handler: () => void, ms: number) => ReturnType<typeof setInterval>
  readonly clearIntervalImpl?: (handle: ReturnType<typeof setInterval>) => void
}

const HEARTBEAT_MS = 1000
const STABLE_SAMPLES = 2

interface LyricsHolder {
  state: WallpaperLyricsState
  lyrics: string
  lines: WallpaperSnapshot['wordLyrics']
  songMid: string | null
  coverUrl: string | null
}

/**
 * 壁纸媒体服务：消费 SMTC 样本 → 稳定判定 → 解析歌词 → 1 Hz 推送快照；
 * 负责壁纸窗口的挂载/停止（窗口本身由宿主注入）。
 */
export class WallpaperService {
  private readonly options: WallpaperServiceOptions
  private running = false
  private attached = false
  private instanceId = randomUUID()
  private sequence = 0
  private generation = 0
  private sidecar: { stop(): void } | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private currentTrack: WallpaperTrack | null = null
  private currentKey = ''
  private pendingKey = ''
  private pendingCount = 0
  private sample: SmtcSession | null = null
  private anchor: { positionMs: number; atMono: number } | null = null
  private lyrics: LyricsHolder = {
    state: 'idle',
    lyrics: '',
    lines: null,
    songMid: null,
    coverUrl: null,
  }
  private resolveToken = 0
  private lastErrorMessage: string | null = null
  private lastSnapshot: WallpaperSnapshot | null = null

  constructor(options: WallpaperServiceOptions = {}) {
    this.options = options
  }

  getRuntimeStatus(): WallpaperRuntimeStatus {
    const mediaSource = this.options.startSmtc === undefined ? 'none' : 'smtc'
    const windowMode = this.options.window?.attachMode() ?? 'none'
    const displays = this.options.displays?.() ?? { count: 1, hasSecondary: false }
    return {
      mediaSource,
      attachSupported: true,
      attachMode:
        windowMode === 'workerw' ? 'workerw' : windowMode === 'none' ? 'none' : 'desktop-window',
      displayCount: displays.count,
      hasSecondary: displays.hasSecondary,
      ...(this.lastErrorMessage === null ? {} : { reason: this.lastErrorMessage }),
    }
  }

  getSnapshot(): WallpaperSnapshot | null {
    return this.lastSnapshot
  }

  getState(): WallpaperState {
    return {
      running: this.running,
      attached: this.attached,
      paused: this.sample?.playback === 'paused',
      playback: this.playback(),
      lyricsState: this.lyrics.state,
      theme: this.theme(),
      updatedAt: this.sample === null ? null : new Date().toISOString(),
      layoutRevision: 'lyrics-context-readable-v2',
    }
  }

  async start(): Promise<WallpaperCommandResult> {
    if (this.running) return { ok: true, message: '' }
    this.running = true
    this.sequence = 0
    this.instanceId = randomUUID()

    if (this.options.window !== undefined) {
      try {
        await this.options.window.attach()
        this.attached = this.options.window.isAttached()
      } catch (error) {
        this.lastErrorMessage = error instanceof Error ? error.message : '壁纸窗口挂载失败'
      }
    }

    if (this.options.startSmtc !== undefined) {
      this.sidecar = await this.options.startSmtc(
        (sessions) => this.handleSessions(sessions),
        (message) => {
          this.lastErrorMessage = message
        },
      )
    }

    const setIntervalImpl = this.options.setIntervalImpl ?? setInterval
    this.timer = (setIntervalImpl ?? setInterval)(() => this.tick(), HEARTBEAT_MS) as ReturnType<
      typeof setInterval
    >
    this.tick()
    return { ok: true, message: '壁纸已启动' }
  }

  stop(): WallpaperCommandResult {
    if (!this.running) return { ok: false, message: '壁纸尚未启动。' }
    this.running = false
    this.sidecar?.stop()
    this.sidecar = null
    if (this.timer !== null) (this.options.clearIntervalImpl ?? clearInterval)(this.timer)
    this.timer = null
    this.options.window?.detach()
    this.attached = false
    this.sample = null
    this.currentTrack = null
    this.currentKey = ''
    this.pendingKey = ''
    this.pendingCount = 0
    this.anchor = null
    this.lyrics = { state: 'idle', lyrics: '', lines: null, songMid: null, coverUrl: null }
    this.resolveToken += 1
    this.publish()
    return { ok: true, message: '壁纸已停止' }
  }

  async reattach(): Promise<WallpaperCommandResult> {
    if (!this.running || this.options.window === undefined) {
      return { ok: false, message: '壁纸尚未启动。' }
    }
    this.options.window.detach()
    this.attached = false
    try {
      await this.options.window.attach()
      this.attached = this.options.window.isAttached()
      this.tick()
      return { ok: true, message: '已重新挂载壁纸' }
    } catch (error) {
      const message = error instanceof Error ? error.message : '壁纸挂载失败'
      this.lastErrorMessage = message
      return { ok: false, message }
    }
  }

  /** 接收一轮 SMTC 采样；同一曲目连续两次稳定后才触发歌词解析。 */
  handleSessions(sessions: readonly SmtcSession[]): void {
    const session = pickQqSession(sessions)
    if (session === null || session.title.trim() === '') {
      this.sample = null
      this.anchor = null
      if (this.currentTrack !== null) {
        this.currentTrack = null
        this.currentKey = ''
        this.lyrics = { state: 'idle', lyrics: '', lines: null, songMid: null, coverUrl: null }
        this.resolveToken += 1
        this.publish()
      }
      return
    }

    this.sample = session
    this.anchor = { positionMs: session.positionMs, atMono: this.now() }

    const key = `${session.title}\n${session.artist}\n${session.album}`
    if (key === this.currentKey) {
      this.publish()
      return
    }

    if (key === this.pendingKey) this.pendingCount += 1
    else {
      this.pendingKey = key
      this.pendingCount = 1
    }
    if (this.pendingCount < STABLE_SAMPLES) return

    this.currentKey = key
    this.pendingKey = ''
    this.pendingCount = 0
    this.generation += 1
    const track: WallpaperTrack = {
      title: session.title,
      artist: session.artist,
      album: session.album,
      songMid: null,
      coverUrl: null,
    }
    this.currentTrack = track
    this.lyrics = { state: 'loading', lyrics: '', lines: null, songMid: null, coverUrl: null }
    this.publish()
    void this.resolveLyrics(track, session.durationMs, this.generation)
  }

  tick(): void {
    if (!this.running) return
    this.publish()
  }

  private async resolveLyrics(
    track: WallpaperTrack,
    durationMs: number,
    generation: number,
  ): Promise<void> {
    if (this.options.resolver === undefined) {
      this.lyrics = { state: 'unavailable', lyrics: '', lines: null, songMid: null, coverUrl: null }
      this.publish()
      return
    }
    const token = ++this.resolveToken
    let resolved: ResolvedLyrics
    try {
      resolved = await this.options.resolver.resolve(track, durationMs)
    } catch {
      if (token !== this.resolveToken || generation !== this.generation) return
      this.lyrics = { state: 'error', lyrics: '', lines: null, songMid: null, coverUrl: null }
      this.publish()
      return
    }
    if (token !== this.resolveToken || generation !== this.generation) return

    this.lyrics = {
      state: resolved.lyricsState,
      lyrics: resolved.lyrics,
      lines: resolved.wordLyrics,
      songMid: resolved.songMid,
      coverUrl: resolved.coverUrl,
    }
    this.publish()
  }

  private playback(): WallpaperPlayback {
    return this.sample?.playback ?? 'stopped'
  }

  private theme(): 'light' | 'dark' | null {
    return this.options.theme?.() ?? null
  }

  private now(): number {
    return this.options.now?.() ?? performance.now()
  }

  private position(): number {
    if (this.sample === null) return 0
    const duration = this.sample.durationMs
    if (this.sample.playback !== 'playing' || this.anchor === null) {
      return Math.min(Math.max(0, this.sample.positionMs), Math.max(duration, 0))
    }
    const elapsed = Math.max(0, this.now() - this.anchor.atMono)
    const position = this.anchor.positionMs + elapsed
    return Math.min(duration > 0 ? duration : Number.POSITIVE_INFINITY, Math.max(0, position))
  }

  /** 生成并推送一帧快照；序列号严格递增，渲染侧据此丢弃乱序帧。 */
  publish(): void {
    this.sequence += 1
    const snapshot: WallpaperSnapshot = {
      schemaVersion: 1,
      instanceId: this.instanceId,
      sequence: this.sequence,
      trackGeneration: this.generation,
      sourceAppId: 'Tencent.QQMusic',
      sampledAt: new Date().toISOString(),
      playbackStatus: this.playback(),
      positionMs: this.position(),
      durationMs: this.sample?.durationMs ?? 0,
      playbackRate: 1,
      timelineReady: (this.sample?.durationMs ?? 0) > 0,
      track:
        this.currentTrack === null
          ? null
          : {
              ...this.currentTrack,
              songMid: this.lyrics.songMid,
              coverUrl: this.lyrics.coverUrl,
            },
      lyricsState: this.lyrics.state,
      lyrics: this.lyrics.lyrics,
      wordLyrics: this.lyrics.lines,
      systemTheme: this.theme(),
    }
    if (!acceptSnapshot(null, snapshot)) return
    this.options.onSnapshot?.(snapshot)
  }
}
