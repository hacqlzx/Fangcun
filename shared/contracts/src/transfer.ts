/**
 * 局域网快传契约：服务端状态、设备、队列、文本与设置。
 * 总线只广播脱敏摘要，二维码令牌与访问码不离开本机页面。
 */

import { z } from 'zod'
import { defineService, defineTopic } from './communication'

/** 局域网快传通道；主进程与渲染进程共用，避免字符串漂移。 */
export const transferChannels = {
  state: 'transfer:state',
  changed: 'transfer:changed',
  progress: 'transfer:progress',
  start: 'transfer:start',
  stop: 'transfer:stop',
  settingsGet: 'transfer:settings:get',
  settingsSave: 'transfer:settings:save',
  pickFiles: 'transfer:dialog:pick-files',
  pickDirectory: 'transfer:dialog:pick-directory',
  addPaths: 'transfer:files:add',
  removeFile: 'transfer:file:remove',
  clearCompleted: 'transfer:queue:clear-completed',
  cancel: 'transfer:transfer:cancel',
  sendText: 'transfer:text:send',
  setAddress: 'transfer:address:set',
  revealFile: 'transfer:file:reveal',
} as const

export const transferPhaseSchema = z.enum([
  'idle',
  'starting',
  'waiting',
  'active',
  'stopping',
  'error',
])
export type TransferPhase = z.infer<typeof transferPhaseSchema>

export const transferErrorCodeSchema = z.enum([
  'ALREADY_RUNNING',
  'NOT_RUNNING',
  'NO_LAN_ADDRESS',
  'SAVE_DIR_INVALID',
  'SAVE_DIR_NOT_WRITABLE',
  'DISK_FULL',
  'FILE_NOT_FOUND',
  'FILE_TOO_LARGE',
  'TEXT_TOO_LARGE',
  'TOO_MANY_TRANSFERS',
  'REQUEST_EXPIRED',
  'CANCELLED',
  'UNKNOWN',
])
export type TransferErrorCode = z.infer<typeof transferErrorCodeSchema>

export const transferErrorText: Record<TransferErrorCode, string> = {
  ALREADY_RUNNING: '快传已经在运行。',
  NOT_RUNNING: '快传还没有开启。',
  NO_LAN_ADDRESS: '没有找到可用的局域网地址，请先连接 Wi-Fi 或网线。',
  SAVE_DIR_INVALID: '保存目录不可用，请重新选择。',
  SAVE_DIR_NOT_WRITABLE: '保存目录无法写入，请检查权限或换一个目录。',
  DISK_FULL: '保存目录所在磁盘空间不足。',
  FILE_NOT_FOUND: '文件不存在或已被移走。',
  FILE_TOO_LARGE: '单个文件最大支持 4 GB。',
  TEXT_TOO_LARGE: '文本最长支持 32 KB。',
  TOO_MANY_TRANSFERS: '同时进行的传输过多，请稍后再试。',
  REQUEST_EXPIRED: '传输请求已过期，请重新发起。',
  CANCELLED: '已取消。',
  UNKNOWN: '操作未完成。',
}

export const transferErrorSchema = z.object({
  code: transferErrorCodeSchema,
  message: z.string(),
  detail: z.string().optional(),
})
export type TransferError = z.infer<typeof transferErrorSchema>

export const transferOkResultSchema = z.object({ ok: z.literal(true) })
export const transferErrorResultSchema = z.object({
  ok: z.literal(false),
  error: transferErrorSchema,
})

/** 成功结果 schema：把任意值包进 `{ ok: true, value }`。 */
export function transferValueResultSchema<T extends z.ZodType>(value: T) {
  return z.object({ ok: z.literal(true), value })
}

/** 组合成功 / 失败两种结果，生成快传通道统一的 outcome schema。 */
export function transferOutcomeSchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [transferValueResultSchema(value), transferErrorResultSchema])
}

export const transferVoidOutcomeSchema = z.discriminatedUnion('ok', [
  transferOkResultSchema,
  transferErrorResultSchema,
])

export type TransferVoidResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: TransferError }

export type TransferResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: TransferError }

/** 构造成功结果；无值时省略 value 字段。 */
export function transferOk(): { readonly ok: true }
export function transferOk<T>(value: T): { readonly ok: true; readonly value: T }
export function transferOk<T>(value?: T) {
  return value === undefined ? { ok: true as const } : { ok: true as const, value }
}

/** 构造失败结果：按错误码取用户文案，detail 只补充上下文。 */
export function transferFail(
  code: TransferErrorCode,
  detail?: string,
): { readonly ok: false; readonly error: TransferError } {
  return {
    ok: false,
    error: { code, message: transferErrorText[code], ...(detail === undefined ? {} : { detail }) },
  }
}

/** 与主进程限额保持一致；渲染层只读，不参与校验。 */
export const transferLimitValues = {
  maxFileBytes: 4 * 1024 * 1024 * 1024,
  maxChunkBytes: 16 * 1024 * 1024,
  maxTextBytes: 32 * 1024,
  maxUploads: 2,
  maxDownloads: 2,
  idleMinutes: 120,
} as const

export const transferLimitsSchema = z.object({
  maxFileBytes: z.number().int().positive(),
  maxChunkBytes: z.number().int().positive(),
  maxTextBytes: z.number().int().positive(),
  maxUploads: z.number().int().positive(),
  maxDownloads: z.number().int().positive(),
  idleMinutes: z.number().int().positive(),
})
export type TransferLimits = z.infer<typeof transferLimitsSchema>

export const transferAddressSchema = z.object({
  address: z.string().min(1),
  interfaceName: z.string(),
  label: z.string(),
  preferred: z.boolean(),
})
export type TransferAddress = z.infer<typeof transferAddressSchema>

export const transferServerSchema = z.object({
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  url: z.string().min(1),
  qrUrl: z.string().min(1),
  accessCode: z.string().regex(/^\d{6}$/),
  startedAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
})
export type TransferServer = z.infer<typeof transferServerSchema>

export const transferDeviceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  address: z.string().min(1),
  connectedAt: z.number().int().nonnegative(),
  lastSeenAt: z.number().int().nonnegative(),
})
export type TransferDevice = z.infer<typeof transferDeviceSchema>

export const transferDirectionSchema = z.enum(['upload', 'download'])
export type TransferDirection = z.infer<typeof transferDirectionSchema>

export const transferItemStatusSchema = z.enum([
  'waiting',
  'transferring',
  'done',
  'failed',
  'cancelled',
])
export type TransferItemStatus = z.infer<typeof transferItemStatusSchema>

export const transferQueueItemSchema = z.object({
  id: z.string().min(1),
  direction: transferDirectionSchema,
  name: z.string().min(1),
  size: z.number().int().nonnegative(),
  transferred: z.number().int().nonnegative(),
  status: transferItemStatusSchema,
  deviceId: z.string().optional(),
  savedPath: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.number().int().nonnegative().optional(),
  startedAt: z.number().int().nonnegative().optional(),
  finishedAt: z.number().int().nonnegative().optional(),
})
export type TransferQueueItem = z.infer<typeof transferQueueItemSchema>

export const transferTextSchema = z.object({
  id: z.string().min(1),
  direction: z.enum(['to-phone', 'to-pc']),
  text: z.string(),
  at: z.number().int().nonnegative(),
  deviceId: z.string().optional(),
})
export type TransferText = z.infer<typeof transferTextSchema>

export const transferSettingsSchema = z.object({
  saveDir: z.string().min(1),
})
export type TransferSettings = z.infer<typeof transferSettingsSchema>

export const transferStateSchema = z.object({
  revision: z.number().int().nonnegative(),
  phase: transferPhaseSchema,
  server: transferServerSchema.nullable(),
  addresses: z.array(transferAddressSchema),
  selectedAddress: z.string().nullable(),
  devices: z.array(transferDeviceSchema),
  queue: z.array(transferQueueItemSchema),
  texts: z.array(transferTextSchema),
  limits: transferLimitsSchema,
  settings: transferSettingsSchema,
  error: transferErrorSchema.nullable(),
})
export type TransferState = z.infer<typeof transferStateSchema>

export const transferProgressSchema = z.object({
  id: z.string().min(1),
  transferred: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  bytesPerSecond: z.number().nonnegative(),
  etaSeconds: z.number().nonnegative().nullable(),
})
export type TransferProgress = z.infer<typeof transferProgressSchema>

export const transferRevisionSchema = z.object({
  revision: z.number().int().nonnegative(),
})
export type TransferRevision = z.infer<typeof transferRevisionSchema>

export const transferPickedFilesSchema = z.object({
  paths: z.array(z.string().min(1)),
})
export type TransferPickedFiles = z.infer<typeof transferPickedFilesSchema>

export const transferAddPathsInputSchema = z.object({
  paths: z.array(z.string().min(1)).min(1).max(200),
})
export type TransferAddPathsInput = z.infer<typeof transferAddPathsInputSchema>

export const transferFileIdInputSchema = z.object({
  id: z.string().min(1),
})
export type TransferFileIdInput = z.infer<typeof transferFileIdInputSchema>

export const transferTextInputSchema = z.object({
  text: z
    .string()
    .min(1)
    .max(32 * 1024),
})
export type TransferTextInput = z.infer<typeof transferTextInputSchema>

export const transferAddressInputSchema = z.object({
  address: z.string().min(1),
})
export type TransferAddressInput = z.infer<typeof transferAddressInputSchema>

/** 总线只放脱敏状态：不带二维码令牌、访问码、文件名。 */
export const transferStatusSchema = z.object({
  phase: transferPhaseSchema,
  running: z.boolean(),
  url: z.string().nullable(),
  deviceCount: z.number().int().nonnegative(),
  activeTransfers: z.number().int().nonnegative(),
})
export type TransferStatus = z.infer<typeof transferStatusSchema>

export const transferStatusTopic = defineTopic({
  name: 'transfer.status.changed',
  schema: transferStatusSchema,
  retain: true,
})

export const transferStatusService = defineService({
  name: 'transfer.status',
  version: 1,
  methods: {
    get: {
      request: z.object({}),
      response: transferStatusSchema,
    },
  },
})
