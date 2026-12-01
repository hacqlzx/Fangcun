/**
 * 系统监控契约：实时采样快照、采样设置与悬浮窗状态。
 * 采样由主进程完成，渲染层只读快照；原生 helper 缺省时由 Node 降级采集。
 */

import { z } from 'zod'

/** 系统监控通道；主进程与渲染进程共用，避免字符串漂移。 */
export const monitorChannels = {
  snapshot: 'monitor:snapshot',
  sample: 'monitor:sample',
  getSettings: 'monitor:get-settings',
  saveSettings: 'monitor:save-settings',
  settingsChanged: 'monitor:settings-changed',
  setOverlay: 'monitor:set-overlay',
  resetOverlayPosition: 'monitor:reset-overlay-position',
  history: 'monitor:history',
  clearHistory: 'monitor:clear-history',
} as const

export const monitorCpuSchema = z.object({
  /** 总占用率，0–100。 */
  usage: z.number().min(0).max(100),
  /** 每个逻辑核心的占用率；helper 不可用时为空数组。 */
  perCore: z.array(z.number().min(0).max(100)),
  cores: z.number().int().positive(),
  /** 基础频率（GHz），读不到时为 null。 */
  speedGhz: z.number().positive().nullable(),
})
export type MonitorCpu = z.infer<typeof monitorCpuSchema>

export const monitorMemorySchema = z.object({
  usedBytes: z.number().int().nonnegative(),
  totalBytes: z.number().int().nonnegative(),
  availableBytes: z.number().int().nonnegative(),
})
export type MonitorMemory = z.infer<typeof monitorMemorySchema>

export const monitorGpuSchema = z.object({
  name: z.string().nullable(),
  /** 3D 引擎占用率；驱动不提供时 null。 */
  usage: z.number().min(0).max(100).nullable(),
  memoryUsedBytes: z.number().int().nonnegative().nullable(),
  memoryTotalBytes: z.number().int().nonnegative().nullable(),
  /** 温度需要显卡厂商 SDK，首版不采集。 */
  temperatureC: z.number().nullable(),
})
export type MonitorGpu = z.infer<typeof monitorGpuSchema>

export const monitorDiskSchema = z.object({
  name: z.string(),
  label: z.string(),
  totalBytes: z.number().int().nonnegative(),
  freeBytes: z.number().int().nonnegative(),
  format: z.string(),
})
export type MonitorDisk = z.infer<typeof monitorDiskSchema>

export const monitorDiskIoSchema = z.object({
  readBytesPerSec: z.number().nonnegative(),
  writeBytesPerSec: z.number().nonnegative(),
})
export type MonitorDiskIo = z.infer<typeof monitorDiskIoSchema>

export const monitorNetworkSchema = z.object({
  name: z.string(),
  ipv4: z.string().nullable(),
  downBytesPerSec: z.number().nonnegative(),
  upBytesPerSec: z.number().nonnegative(),
})
export type MonitorNetwork = z.infer<typeof monitorNetworkSchema>

export const monitorSystemSchema = z.object({
  os: z.string(),
  hostname: z.string(),
  uptimeSec: z.number().int().nonnegative(),
})
export type MonitorSystem = z.infer<typeof monitorSystemSchema>

export const monitorProcessSchema = z.object({
  pid: z.number().int().nonnegative(),
  name: z.string(),
  cpu: z.number().min(0).max(100),
  memoryBytes: z.number().int().nonnegative(),
  gpu: z.number().min(0).max(100).nullable(),
  fps: z.number().nonnegative().nullable(),
})
export type MonitorProcess = z.infer<typeof monitorProcessSchema>

export const monitorForegroundSchema = z.object({
  pid: z.number().int().nonnegative(),
  name: z.string(),
  fps: z.number().nonnegative().nullable(),
})
export type MonitorForeground = z.infer<typeof monitorForegroundSchema>

export const monitorCapabilitiesSchema = z.object({
  gpu: z.boolean(),
  gpuMemory: z.boolean(),
  temperature: z.boolean(),
  fps: z.boolean(),
  diskIo: z.boolean(),
  process: z.boolean(),
})
export type MonitorCapabilities = z.infer<typeof monitorCapabilitiesSchema>

export const monitorSampleSchema = z.object({
  at: z.number().int().nonnegative(),
  /** helper 采集，或 Node 降级（只有 CPU / 内存）。 */
  source: z.enum(['helper', 'node']),
  cpu: monitorCpuSchema,
  memory: monitorMemorySchema,
  gpu: monitorGpuSchema,
  disks: z.array(monitorDiskSchema),
  diskIo: monitorDiskIoSchema.nullable(),
  network: monitorNetworkSchema.nullable(),
  system: monitorSystemSchema,
  processes: z.array(monitorProcessSchema),
  processCount: z.number().int().nonnegative(),
  foreground: monitorForegroundSchema.nullable(),
  /** 前台进程帧率；没有前台帧率时取最活跃进程。 */
  fps: z.number().nonnegative().nullable(),
  /** 最近 10 秒平均帧率。 */
  fpsAvg: z.number().nonnegative().nullable(),
  /** 最近 60 秒 low 帧（5% 分位）。 */
  fpsLow: z.number().nonnegative().nullable(),
  fpsSource: z.string().nullable(),
  capabilities: monitorCapabilitiesSchema,
})
export type MonitorSample = z.infer<typeof monitorSampleSchema>

export const monitorOverlayStatsSchema = z.object({
  fps: z.boolean(),
  cpu: z.boolean(),
  gpu: z.boolean(),
  memory: z.boolean(),
  network: z.boolean(),
  disk: z.boolean(),
})
export type MonitorOverlayStats = z.infer<typeof monitorOverlayStatsSchema>

export const monitorOverlayPositionSchema = z.object({
  x: z.number().int(),
  y: z.number().int(),
})
export type MonitorOverlayPosition = z.infer<typeof monitorOverlayPositionSchema>

/** 悬浮窗默认值：左上角、细条布局、显示帧率与三项占用。 */
export const monitorDefaultOverlayStats: MonitorOverlayStats = {
  fps: true,
  cpu: true,
  gpu: true,
  memory: true,
  network: true,
  disk: true,
}

export const monitorSettingsSchema = z.object({
  /** 界面样式版本：旧配置加载时据此迁移默认配色。 */
  styleVersion: z.number().int().default(4),
  intervalMs: z.number().int().min(500).max(10000).default(2000),
  overlayEnabled: z.boolean().default(false),
  overlayCompact: z.boolean().default(false),
  /** 锁定后位置固定、鼠标点击穿透到游戏；只能在设置里解锁。 */
  overlayLocked: z.boolean().default(false),
  /** 悬浮窗背景：透明 / 淡色 / 深色，默认透明以适配游戏画面。 */
  overlayBackground: z.enum(['none', 'soft', 'dark']).default('none'),
  /** 标签配色：彩色（CPU 青 / GPU 绿 / RAM 蓝）或统一白色。 */
  overlayLabels: z.enum(['color', 'mono']).default('color'),
  /** 悬浮窗数值颜色（十六进制），默认白色以保持透明背景上的可读性。 */
  overlayValueColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#f2f6f4'),
  /** 悬浮窗字号倍率，0.8–1.5；窗口尺寸同步缩放。 */
  overlayFontScale: z.number().min(0.8).max(1.5).default(1),
  overlayStats: monitorOverlayStatsSchema.default(monitorDefaultOverlayStats),
  overlayPosition: monitorOverlayPositionSchema.nullable().default(null),
  /** 是否采集进程排行；关闭后进程列表为空，采样开销更低。 */
  collectProcesses: z.boolean().default(true),
  /** 趋势记录保留时长（小时）。 */
  historyHours: z.union([z.literal(1), z.literal(6), z.literal(24)]).default(24),
})
export type MonitorSettings = z.infer<typeof monitorSettingsSchema>

export const monitorDefaultSettings: MonitorSettings = monitorSettingsSchema.parse({})

export const monitorSettingsInputSchema = z.object({ settings: monitorSettingsSchema })
export const monitorSetOverlayInputSchema = z.object({ enabled: z.boolean() })
/** 趋势记录点：主进程保留最近 24 小时，页面打开时一次取回。 */
export const monitorHistoryPointSchema = z.object({
  at: z.number().int().nonnegative(),
  cpu: z.number().min(0).max(100),
  memory: z.number().min(0).max(100),
  gpu: z.number().min(0).max(100).nullable(),
  down: z.number().nonnegative(),
  up: z.number().nonnegative(),
})
export type MonitorHistoryPoint = z.infer<typeof monitorHistoryPointSchema>

export const monitorHistorySchema = z.object({ points: z.array(monitorHistoryPointSchema) })

export const monitorSampleOutcomeSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), value: monitorSampleSchema }),
  z.object({
    ok: z.literal(false),
    error: z.object({
      code: z.enum(['SAMPLING_FAILED', 'TIMEOUT']),
      message: z.string(),
      detail: z.string().optional(),
    }),
  }),
])

export const monitorVoidResultSchema = z.object({ ok: z.literal(true) })
