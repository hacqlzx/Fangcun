/** 动态壁纸契约：QQ 音乐快照、壁纸运行状态与壁纸窗 preload 桥。 */

import { z } from 'zod'

export const wallpaperChannels = {
  state: 'wallpaper:get-state',
  start: 'wallpaper:start',
  stop: 'wallpaper:stop',
  reattach: 'wallpaper:reattach',
  openDiagnostics: 'wallpaper:open-diagnostics',
  snapshot: 'wallpaper:snapshot',
  latest: 'wallpaper:latest',
  runtimeStatus: 'wallpaper:runtime-status',
  preferences: 'wallpaper:get-preferences',
  setPreferences: 'wallpaper:set-preferences',
} as const

export const wallpaperErrorCodeSchema = z.enum([
  'not-running',
  'attach-failed',
  'desktop-not-found',
  'external-process',
  'timeout',
  'upstream',
  'invalid-payload',
  'no-match',
  'cancelled',
  'unsupported',
])
export type WallpaperErrorCode = z.infer<typeof wallpaperErrorCodeSchema>

export const wallpaperErrorText: Record<WallpaperErrorCode, string> = {
  'not-running': '壁纸尚未启动。',
  'attach-failed': '壁纸挂载失败，请重试。',
  'desktop-not-found': '未找到桌面窗口，无法挂载壁纸。',
  'external-process': '旧版壁纸进程仍在运行，请先退出。',
  timeout: '请求超时，请稍后重试。',
  upstream: 'QQ 音乐接口返回异常。',
  'invalid-payload': '接口数据格式不正确。',
  'no-match': '没有匹配到歌曲。',
  cancelled: '已取消',
  unsupported: '当前环境不支持该能力。',
}

export const wallpaperPlaybackSchema = z.enum(['playing', 'paused', 'stopped'])
export type WallpaperPlayback = z.infer<typeof wallpaperPlaybackSchema>
export const wallpaperLyricsStateSchema = z.enum([
  'idle',
  'loading',
  'ready',
  'unavailable',
  'error',
])
export type WallpaperLyricsState = z.infer<typeof wallpaperLyricsStateSchema>
export const wallpaperThemeSchema = z.enum(['light', 'dark'])

export const wallpaperTrackSchema = z.object({
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  songMid: z.string().nullable(),
  coverUrl: z.string().nullable(),
})
export type WallpaperTrack = z.infer<typeof wallpaperTrackSchema>

export const wallpaperWordSchema = z.object({
  text: z.string(),
  startMs: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
})
export type WallpaperWord = z.infer<typeof wallpaperWordSchema>

export const wallpaperLyricLineSchema = z.object({
  timeMs: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  text: z.string(),
  words: z.array(wallpaperWordSchema),
})
export type WallpaperLyricLine = z.infer<typeof wallpaperLyricLineSchema>

export const wallpaperSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  instanceId: z.string(),
  sequence: z.number().int().nonnegative(),
  trackGeneration: z.number().int().nonnegative(),
  sourceAppId: z.literal('Tencent.QQMusic'),
  sampledAt: z.string(),
  playbackStatus: wallpaperPlaybackSchema,
  positionMs: z.number().nonnegative(),
  durationMs: z.number().nonnegative(),
  playbackRate: z.number().positive(),
  timelineReady: z.boolean(),
  track: wallpaperTrackSchema.nullable(),
  lyricsState: wallpaperLyricsStateSchema,
  lyrics: z.string(),
  wordLyrics: z.array(wallpaperLyricLineSchema).nullable(),
  systemTheme: wallpaperThemeSchema.nullable(),
})
export type WallpaperSnapshot = z.infer<typeof wallpaperSnapshotSchema>

export const wallpaperStateSchema = z.object({
  running: z.boolean(),
  attached: z.boolean(),
  paused: z.boolean(),
  playback: wallpaperPlaybackSchema,
  lyricsState: wallpaperLyricsStateSchema,
  theme: wallpaperThemeSchema.nullable(),
  updatedAt: z.string().nullable(),
  layoutRevision: z.string(),
})
export type WallpaperState = z.infer<typeof wallpaperStateSchema>

export const wallpaperRuntimeStatusSchema = z.object({
  mediaSource: z.enum(['smtc', 'none']),
  attachSupported: z.boolean(),
  attachMode: z.enum(['workerw', 'desktop-window', 'none']),
  /** 当前显示器数量；副屏模式按「除主屏外的所有屏幕」处理。 */
  displayCount: z.number().int().nonnegative(),
  hasSecondary: z.boolean(),
  reason: z.string().optional(),
})
export type WallpaperRuntimeStatus = z.infer<typeof wallpaperRuntimeStatusSchema>

export const wallpaperCommandResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
})
export type WallpaperCommandResult = z.infer<typeof wallpaperCommandResultSchema>

export const wallpaperVoidInputSchema = z.object({})

export const wallpaperLatestSchema = wallpaperSnapshotSchema.nullable()

/** 壁纸展示屏幕：主屏、副屏或多屏分别展示（每块屏幕各自完整渲染一份）。 */
export const wallpaperDisplayModeSchema = z.enum(['primary', 'secondary', 'all'])
export type WallpaperDisplayMode = z.infer<typeof wallpaperDisplayModeSchema>

/** 壁纸偏好：只决定启动方寸时是否自动挂载，不表示当前运行状态。 */
export const wallpaperPreferencesSchema = z.object({
  autoStart: z.boolean(),
  displayMode: wallpaperDisplayModeSchema.default('all'),
})
export type WallpaperPreferences = z.infer<typeof wallpaperPreferencesSchema>

/** 更新只提交变更字段，避免覆盖其他偏好；这里不能用 `.partial()`，否则默认值会混进补丁。 */
export const wallpaperPreferencesPatchSchema = z.object({
  autoStart: z.boolean().optional(),
  displayMode: wallpaperDisplayModeSchema.optional(),
})
export type WallpaperPreferencesPatch = z.infer<typeof wallpaperPreferencesPatchSchema>

/** 壁纸窗 preload 暴露的最小桥：只接收快照，不提供 IPC 出口。 */
export interface WallpaperBridge {
  onSnapshot(listener: (snapshot: WallpaperSnapshot) => void): () => void
}
