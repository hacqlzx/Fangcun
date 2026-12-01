/**
 * 服务器管理契约：连接配置、SFTP 文件操作、传输与只读状态采集。
 * 密码与私钥口令只走主进程与 safeStorage，渲染进程只看到「是否已保存」；
 * 私钥只传本机文件路径，文件内容由主进程读取。
 */

import { z } from 'zod'
import { defineService, defineTopic } from './communication'

/** 服务器通道。渲染进程不接触密码，只拿「已保存/未保存」标志。 */
export const serversChannels = {
  profilesList: 'servers:profiles:list',
  profileSave: 'servers:profile:save',
  profileDelete: 'servers:profile:delete',
  connect: 'servers:connect',
  disconnect: 'servers:disconnect',
  setActive: 'servers:set-active',
  list: 'servers:list',
  capacity: 'servers:capacity',
  mkdir: 'servers:mkdir',
  upload: 'servers:upload',
  download: 'servers:download',
  preview: 'servers:preview',
  cancel: 'servers:cancel',
  state: 'servers:state',
  pickUpload: 'servers:dialog:pick-upload',
  pickPrivateKey: 'servers:dialog:pick-private-key',
  pickSaveTarget: 'servers:dialog:pick-save-target',
  transferProgress: 'servers:transfer-progress',
  transferState: 'servers:transfer-state',
  connectionState: 'servers:connection-state',
  statusGet: 'servers:status:get',
  statusRefresh: 'servers:status:refresh',
  statusSetActive: 'servers:status:set-active',
  statusChanged: 'servers:status-changed',
  logFetch: 'servers:log:fetch',
} as const

export const serversErrorCodeSchema = z.enum([
  'AUTH_FAILED',
  'HOST_KEY_MISMATCH',
  'CONNECTION_LOST',
  'TIMEOUT',
  'PERMISSION_DENIED',
  'NOT_FOUND',
  'ALREADY_EXISTS',
  'PATH_INVALID',
  'SYMLINK_REJECTED',
  'NOT_REGULAR_FILE',
  'NOT_TEXT',
  'TOO_LARGE',
  'CANCELLED',
  'NOT_CONNECTED',
  'CONFIG_READ_FAILED',
  'CONFIG_WRITE_FAILED',
  'CONFIG_INVALID',
  'LAST_PROFILE_REQUIRED',
  'PRIVATE_KEY_REQUIRED',
  'PRIVATE_KEY_READ_FAILED',
  'PRIVATE_KEY_INVALID',
  'PRIVATE_KEY_PASSPHRASE_REQUIRED',
  'UNKNOWN',
])
export type ServersErrorCode = z.infer<typeof serversErrorCodeSchema>

export const serversErrorText: Record<ServersErrorCode, string> = {
  AUTH_FAILED: '用户名或密码错误',
  HOST_KEY_MISMATCH: 'SSH 主机指纹不匹配，连接已拒绝。',
  CONNECTION_LOST: '连接已断开，请检查网络',
  TIMEOUT: '连接超时，请检查地址和网络',
  PERMISSION_DENIED: '没有访问权限',
  NOT_FOUND: '文件或目录不存在',
  ALREADY_EXISTS: '同名文件或文件夹已存在。',
  PATH_INVALID: '请选择存储根目录内的路径。',
  SYMLINK_REJECTED: '存储路径不能经过符号链接或普通文件。',
  NOT_REGULAR_FILE: '请选择普通文件进行下载。',
  NOT_TEXT: '无法识别为文本文件，请下载后用对应应用打开。',
  TOO_LARGE: '文本预览最多支持 1 MiB，请下载后查看。',
  CANCELLED: '已取消',
  NOT_CONNECTED: '请先连接服务器。',
  CONFIG_READ_FAILED: '未能读取本机连接配置，请重新填写。',
  CONFIG_WRITE_FAILED: '无法保存本机连接配置，请重试。',
  CONFIG_INVALID: '存储配置格式无法识别。',
  LAST_PROFILE_REQUIRED: '至少保留一个连接配置，请先新建再删除。',
  PRIVATE_KEY_REQUIRED: '请选择私钥文件。',
  PRIVATE_KEY_READ_FAILED: '无法读取私钥文件，请重新选择。',
  PRIVATE_KEY_INVALID: '私钥格式无法识别，请选择 OpenSSH 或 PEM 私钥。',
  PRIVATE_KEY_PASSPHRASE_REQUIRED: '私钥已加密，请输入私钥口令。',
  UNKNOWN: '操作未完成。',
}

export const serversErrorSchema = z.object({
  code: serversErrorCodeSchema,
  message: z.string(),
  detail: z.string().optional(),
})
export type ServersError = z.infer<typeof serversErrorSchema>

export const serversOkResultSchema = z.object({ ok: z.literal(true) })
export const serversErrorResultSchema = z.object({
  ok: z.literal(false),
  error: serversErrorSchema,
})

/** 成功结果 schema：把任意值包进 `{ ok: true, value }`。 */
export function serversValueResultSchema<T extends z.ZodType>(value: T) {
  return z.object({ ok: z.literal(true), value })
}

/** 组合成功 / 失败两种结果，生成服务器通道统一的 outcome schema。 */
export function serversOutcomeSchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [serversValueResultSchema(value), serversErrorResultSchema])
}

export const serversVoidOutcomeSchema = z.discriminatedUnion('ok', [
  serversOkResultSchema,
  serversErrorResultSchema,
])

export type ServersVoidResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: ServersError }

export type ServersResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ServersError }

/** 构造成功结果；无值时省略 value 字段。 */
export function serversOk(): { readonly ok: true }
export function serversOk<T>(value: T): { readonly ok: true; readonly value: T }
export function serversOk<T>(value?: T) {
  return value === undefined ? { ok: true as const } : { ok: true as const, value }
}

/** 构造失败结果：按错误码取用户文案，detail 只补充上下文。 */
export function serversFail(
  code: ServersErrorCode,
  detail?: string,
): {
  readonly ok: false
  readonly error: ServersError
} {
  return {
    ok: false,
    error: { code, message: serversErrorText[code], ...(detail === undefined ? {} : { detail }) },
  }
}

/** 认证方式：缺省视为密码，兼容旧配置。 */
export const serversAuthMethodSchema = z.enum(['password', 'privateKey'])
export type ServersAuthMethod = z.infer<typeof serversAuthMethodSchema>

/** 连接参数；指纹固定为 `SHA256:<base64>`，与旧配置一致。 */
export const serversConnectionSchema = z.object({
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  username: z.string().min(1),
  rootPath: z.string().min(1),
  hostKeyFingerprint: z.string().startsWith('SHA256:'),
  /** 缺省为密码登录。 */
  authMethod: serversAuthMethodSchema.optional(),
  /** 本机私钥文件路径；仅私钥登录使用，渲染层只传路径不传内容。 */
  privateKeyPath: z.string().optional(),
})
export type ServersConnection = z.infer<typeof serversConnectionSchema>

export const serversProfileSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  connection: serversConnectionSchema,
  /** 新方案下可用的 safeStorage 密文（能解出明文）。 */
  hasSavedPassword: z.boolean(),
  /** 私钥登录时保存的 safeStorage 口令密文（能解出明文）。 */
  hasSavedPassphrase: z.boolean(),
  /** 旧版 DPAPI 密文：无法在新版本解密，需要重输一次。 */
  hasLegacyPassword: z.boolean(),
  /** 概览是否执行只读状态采集；关闭后只看连接信息与文件。 */
  statusEnabled: z.boolean(),
})
export type ServersProfileSummary = z.infer<typeof serversProfileSummarySchema>

export const serversProfilesViewSchema = z.object({
  profiles: z.array(serversProfileSummarySchema),
  lastProfileId: z.string().nullable(),
  /** 旧单连接格式已自动迁移，尚未写回。 */
  migrated: z.boolean(),
})
export type ServersProfilesView = z.infer<typeof serversProfilesViewSchema>

export const serversConnectionEntrySchema = z.object({
  /** 已建立 SFTP 会话的服务器配置 id。 */
  serverId: z.string(),
  /** 该会话的文件根目录，用于切换回来时恢复页头文案。 */
  rootLabel: z.string(),
})
export type ServersConnectionEntry = z.infer<typeof serversConnectionEntrySchema>

/** 当前活动服务器 + 所有保持连接的服务器；切换服务器不再隐式断开其他连接。 */
export const serversStateSchema = z.object({
  connected: z.boolean(),
  rootLabel: z.string().nullable(),
  /** 当前选中的服务器；临时连接或尚未选择时为 null。 */
  activeServerId: z.string().nullable().optional(),
  /** 后台仍保持的 SFTP 会话（可多台）。 */
  connections: z.array(serversConnectionEntrySchema).optional(),
})
export type ServersState = z.infer<typeof serversStateSchema>

/** 服务器连接状态：保留最新值，工作台据此显示「已连接」入口。 */
export const serversConnectionTopic = defineTopic({
  name: 'servers.connection.changed',
  schema: serversStateSchema,
  retain: true,
})

export const serversProfileSaveInputSchema = z.object({
  profileId: z.string().nullable(),
  name: z.string().optional(),
  connection: serversConnectionSchema,
  password: z.string().optional(),
  /** 私钥口令；未加密私钥留空。 */
  passphrase: z.string().optional(),
  rememberPassword: z.boolean(),
  statusEnabled: z.boolean().default(true),
})
export type ServersProfileSaveInput = z.infer<typeof serversProfileSaveInputSchema>

export const serversProfileDeleteInputSchema = z.object({ profileId: z.string() })

export const serversConnectInputSchema = z.object({
  profileId: z.string().nullable(),
  connection: serversConnectionSchema.optional(),
  password: z.string().optional(),
  passphrase: z.string().optional(),
})
export type ServersConnectInput = z.infer<typeof serversConnectInputSchema>

/** 切换当前查看的服务器：只改活动会话，不关闭其他已建立的连接。 */
export const serversSetActiveInputSchema = z.object({ serverId: z.string().nullable() })
export type ServersSetActiveInput = z.infer<typeof serversSetActiveInputSchema>

export const serversConnectResultSchema = z.object({
  rootLabel: z.string(),
  capacity: z
    .object({ totalBytes: z.number().nonnegative(), availableBytes: z.number().nonnegative() })
    .nullable(),
})

export const serversEntrySchema = z.object({
  name: z.string().min(1),
  /** 相对路径，`""` 表示存储根。 */
  path: z.string(),
  isDirectory: z.boolean(),
  isSymbolicLink: z.boolean(),
  isRegularFile: z.boolean(),
  size: z.number().int().nonnegative(),
  modifiedIso: z.string().nullable(),
})
export type ServersEntry = z.infer<typeof serversEntrySchema>

export const serversListInputSchema = z.object({ path: z.string() })
export const serversListResultSchema = z.object({
  path: z.string(),
  entries: z.array(serversEntrySchema),
})

export const serversCapacitySchema = z
  .object({ totalBytes: z.number().nonnegative(), availableBytes: z.number().nonnegative() })
  .nullable()

export const serversMkdirInputSchema = z.object({ parent: z.string(), name: z.string() })
export const serversUploadInputSchema = z.object({
  localPaths: z.array(z.string().min(1)).min(1),
  remoteDirectory: z.string(),
})
export const serversUploadResultSchema = z.object({
  uploaded: z.number().int().nonnegative(),
  failedAt: z
    .object({
      name: z.string(),
      error: serversErrorSchema,
    })
    .nullable(),
})
export const serversDownloadInputSchema = z.object({
  entryPath: z.string(),
  localPath: z.string().min(1),
})
export const serversDownloadResultSchema = z.object({ localPath: z.string() })
export const serversPreviewInputSchema = z.object({ path: z.string() })
export const serversPreviewResultSchema = z.object({
  content: z.string(),
  encodingName: z.string(),
  byteCount: z.number().int().nonnegative(),
})
export type ServersPreviewResult = z.infer<typeof serversPreviewResultSchema>
export const serversCancelInputSchema = z.object({ operationId: z.string() })
export const serversPickUploadSchema = z.object({ multi: z.boolean() })
export const serversPickUploadResultSchema = z.object({ paths: z.array(z.string()) })
export const serversPickPrivateKeySchema = z.object({})
export const serversPickPrivateKeyResultSchema = z.object({ path: z.string().nullable() })
export const serversPickSaveInputSchema = z.object({ suggestedName: z.string() })
export const serversPickSaveResultSchema = z.object({ path: z.string().nullable() })

export const serversTransferProgressSchema = z.object({
  operationId: z.string(),
  name: z.string(),
  completed: z.number().nonnegative(),
  total: z.number().nonnegative(),
  kind: z.enum(['upload', 'download']),
})
export type ServersTransferProgress = z.infer<typeof serversTransferProgressSchema>

export const serversTransferStateSchema = z.object({
  operationId: z.string(),
  phase: z.enum(['preparing', 'transferring', 'publishing', 'done', 'cancelled', 'failed']),
})

export const serversConnectionStateSchema = z.object({
  state: z.enum(['connected', 'connecting', 'disconnected']),
  reason: z.string().optional(),
})

/** 只读状态采集：首次采样建立 CPU / 网络差分基线，第二次起才有百分比与速率。 */
export const serversStatusStateSchema = z.enum([
  'idle',
  'sampling',
  'ready',
  'unavailable',
  'error',
])
export type ServersStatusState = z.infer<typeof serversStatusStateSchema>

export const serversMetricSnapshotSchema = z.object({
  cpuPercent: z.number().min(0).max(100).nullable(),
  memoryUsedBytes: z.number().nonnegative().nullable(),
  memoryTotalBytes: z.number().nonnegative().nullable(),
  memoryPercent: z.number().min(0).max(100).nullable(),
  diskUsedBytes: z.number().nonnegative().nullable(),
  diskTotalBytes: z.number().nonnegative().nullable(),
  diskPercent: z.number().min(0).max(100).nullable(),
  uptimeSeconds: z.number().nonnegative().nullable(),
  netRxBytesPerSecond: z.number().nonnegative().nullable(),
  netTxBytesPerSecond: z.number().nonnegative().nullable(),
  osName: z.string(),
  kernel: z.string(),
  cores: z.number().int().nonnegative().nullable(),
  processes: z.number().int().nonnegative().nullable(),
  users: z.number().int().nonnegative().nullable(),
})
export type ServersMetricSnapshot = z.infer<typeof serversMetricSnapshotSchema>

export const serversStatusSchema = z.object({
  serverId: z.string(),
  state: serversStatusStateSchema,
  snapshot: serversMetricSnapshotSchema.nullable(),
  /** 最近一次成功采样的墙钟时间（Date.now()），失败时保留上一份快照。 */
  collectedAt: z.number().int().nullable(),
  /** 面向用户的失败说明；成功时为 null。 */
  message: z.string().nullable(),
})
export type ServersStatus = z.infer<typeof serversStatusSchema>

/** 单服务器状态：保留最新值，概览与工作台共用。 */
export const serversStatusTopic = defineTopic({
  name: 'servers.status.changed',
  schema: serversStatusSchema,
  retain: true,
})

export const serversStatusGetInputSchema = z.object({ serverId: z.string().nullable() })
export const serversStatusSetActiveInputSchema = z.object({
  serverId: z.string().nullable(),
  active: z.boolean(),
})
export const serversStatusRefreshInputSchema = z.object({
  serverId: z.string().nullable(),
})

/** 日志来源：系统 / 内核 / SSH 认证；主进程按固定命令白名单读取，不拼接用户输入。 */
export const serversLogSourceSchema = z.enum(['system', 'kernel', 'auth'])
export type ServersLogSource = z.infer<typeof serversLogSourceSchema>

/** 每次读取的行数；只允许固定档位，主进程据此拼命令，避免任意输入。 */
export const serversLogLineLimitSchema = z.union([
  z.literal(100),
  z.literal(300),
  z.literal(500),
  z.literal(1000),
])
export type ServersLogLineLimit = z.infer<typeof serversLogLineLimitSchema>

export const serversLogInputSchema = z.object({
  source: serversLogSourceSchema,
  lines: serversLogLineLimitSchema.default(300),
})

export const serversLogResultSchema = z.object({
  source: serversLogSourceSchema,
  lines: z.array(z.string()),
  /** 远端输出超过行数上限时只保留末尾部分。 */
  truncated: z.boolean(),
  /** 成功读取的墙钟时间（Date.now()）。 */
  fetchedAt: z.number().int(),
})
export type ServersLogResult = z.infer<typeof serversLogResultSchema>

/** 工作台摘要：每台服务器的连接、容量与最近状态，不触发额外连接。 */
export const serversSummaryEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  host: z.string(),
  connected: z.boolean(),
  rootLabel: z.string().nullable(),
  capacity: serversCapacitySchema,
  status: serversStatusSchema.nullable(),
})
export type ServersSummaryEntry = z.infer<typeof serversSummaryEntrySchema>

export const serversSummarySchema = z.object({
  activeServerId: z.string().nullable(),
  servers: z.array(serversSummaryEntrySchema),
})
export type ServersSummary = z.infer<typeof serversSummarySchema>

export const serversStateService = defineService({
  name: 'servers.state',
  version: 1,
  methods: {
    get: {
      request: z.object({}),
      response: serversSummarySchema,
    },
    refresh: {
      request: z.object({ serverId: z.string().nullable() }),
      response: serversVoidOutcomeSchema,
    },
    setOverviewActive: {
      request: z.object({ serverId: z.string().nullable(), active: z.boolean() }),
      response: serversVoidOutcomeSchema,
    },
  },
})
