/**
 * 密码箱契约：网站登录、服务器凭据与安全笔记的本地记录。
 * 数据以明文 JSON 保存在本机；导入支持 Google 密码箱 CSV 与通用 JSON / CSV。
 */

import { z } from 'zod'

/** 密码箱通道；主进程与渲染进程共用，避免字符串漂移。 */
export const vaultChannels = {
  status: 'vault:status',
  list: 'vault:list',
  get: 'vault:get',
  save: 'vault:save',
  remove: 'vault:delete',
  removeMany: 'vault:delete-many',
  copy: 'vault:copy',
  icon: 'vault:icon',
  generate: 'vault:generate',
  exportFile: 'vault:export',
  importPreview: 'vault:import:preview',
  importApply: 'vault:import:apply',
  openDataDir: 'vault:open-data-dir',
  restoreBackup: 'vault:restore-backup',
  clear: 'vault:clear',
  openUrl: 'vault:open-url',
} as const

export const vaultItemKindSchema = z.enum(['login', 'server', 'note'])
export type VaultItemKind = z.infer<typeof vaultItemKindSchema>

export const vaultProtocolSchema = z.enum(['ssh', 'rdp', 'smb', 'ftp', 'mysql', 'other'])
export type VaultProtocol = z.infer<typeof vaultProtocolSchema>

/** 界面展示用的类型与协议文案。 */
export const vaultKindLabels: Record<VaultItemKind, string> = {
  login: '网站',
  server: '服务器',
  note: '安全笔记',
}

export const vaultProtocolLabels: Record<VaultProtocol, string> = {
  ssh: 'SSH',
  rdp: 'RDP',
  smb: 'SMB',
  ftp: 'FTP',
  mysql: 'MySQL',
  other: '其他',
}

/** 端口留空时按协议取默认值；其他协议没有默认端口。 */
export const vaultProtocolDefaultPort: Record<VaultProtocol, number | null> = {
  ssh: 22,
  rdp: 3389,
  smb: 445,
  ftp: 21,
  mysql: 3306,
  other: null,
}

const titleSchema = z.string().trim().min(1).max(200)
const usernameSchema = z.string().trim().max(200)
const passwordSchema = z.string().max(512)
const urlSchema = z.string().trim().max(2048)
const hostSchema = z.string().trim().max(255)
const notesSchema = z.string().max(10_000)
const tagSchema = z.string().trim().min(1).max(32)

/** 新建 / 编辑条目时提交的字段。 */
export const vaultItemDraftSchema = z.object({
  kind: vaultItemKindSchema,
  title: titleSchema,
  username: usernameSchema,
  password: passwordSchema,
  url: urlSchema,
  host: hostSchema,
  port: z.number().int().min(1).max(65_535).nullable(),
  protocol: vaultProtocolSchema.nullable(),
  notes: notesSchema,
  tags: z.array(tagSchema).max(20),
  favorite: z.boolean(),
})
export type VaultItemDraft = z.infer<typeof vaultItemDraftSchema>

/** 完整条目：主进程返回给渲染层的详情。 */
export const vaultItemSchema = vaultItemDraftSchema.extend({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})
export type VaultItem = z.infer<typeof vaultItemSchema>

/** 列表摘要：不含密码；备注保留用于搜索。 */
export const vaultItemSummarySchema = z.object({
  id: z.string().min(1),
  kind: vaultItemKindSchema,
  title: titleSchema,
  username: usernameSchema,
  url: urlSchema,
  host: hostSchema,
  port: z.number().int().min(1).max(65_535).nullable(),
  protocol: vaultProtocolSchema.nullable(),
  tags: z.array(tagSchema).max(20),
  notes: notesSchema,
  favorite: z.boolean(),
  updatedAt: z.string().min(1),
})
export type VaultItemSummary = z.infer<typeof vaultItemSummarySchema>

/** 磁盘格式：沿用项目配置的 PascalCase，便于人工查看与备份。 */
export const vaultStoredItemSchema = z.object({
  Id: z.string().min(1),
  Kind: vaultItemKindSchema,
  Title: titleSchema,
  Username: usernameSchema,
  Password: passwordSchema,
  Url: urlSchema,
  Host: hostSchema,
  Port: z.number().int().min(1).max(65_535).nullable(),
  Protocol: vaultProtocolSchema.nullable(),
  Notes: notesSchema,
  Tags: z.array(tagSchema).max(20),
  Favorite: z.boolean(),
  CreatedAt: z.string().min(1),
  UpdatedAt: z.string().min(1),
})
export type VaultStoredItem = z.infer<typeof vaultStoredItemSchema>

export const vaultStoredDocumentSchema = z.object({
  Version: z.literal(1),
  Items: z.array(vaultStoredItemSchema),
  UpdatedAt: z.string(),
})
export type VaultStoredDocument = z.infer<typeof vaultStoredDocumentSchema>

export const vaultErrorCodeSchema = z.enum([
  'FILE_UNREADABLE',
  'FILE_INVALID',
  'WRITE_FAILED',
  'ITEM_NOT_FOUND',
  'TITLE_REQUIRED',
  'HOST_REQUIRED',
  'INVALID_URL',
  'INVALID_PORT',
  'IMPORT_INVALID',
  'IMPORT_EMPTY',
  'IMPORT_UNRECOGNIZED',
  'IMPORT_TOKEN_INVALID',
  'EXPORT_FAILED',
  'DIALOG_CANCELLED',
  'CLIPBOARD_FAILED',
  'BACKUP_NOT_FOUND',
  'BACKUP_INVALID',
  'OPEN_FAILED',
  'UNKNOWN',
])
export type VaultErrorCode = z.infer<typeof vaultErrorCodeSchema>

export const vaultErrorText: Record<VaultErrorCode, string> = {
  FILE_UNREADABLE: '密码库文件无法读取，请检查文件权限。',
  FILE_INVALID: '密码库文件格式不正确，已停止写入以免覆盖原文件。',
  WRITE_FAILED: '写入密码库失败，请稍后重试。',
  ITEM_NOT_FOUND: '条目不存在，可能已被删除。',
  TITLE_REQUIRED: '名称不能为空。',
  HOST_REQUIRED: '服务器地址不能为空。',
  INVALID_URL: '网址只支持 http / https。',
  INVALID_PORT: '端口必须是 1–65535 之间的整数。',
  IMPORT_INVALID: '导入文件格式不正确。',
  IMPORT_EMPTY: '导入文件里没有可导入的条目。',
  IMPORT_UNRECOGNIZED: '无法识别文件格式，请选择 Google 密码箱 CSV 或本工具导出的 JSON / CSV。',
  IMPORT_TOKEN_INVALID: '导入预览已失效，请重新选择文件。',
  EXPORT_FAILED: '导出失败，请稍后重试。',
  DIALOG_CANCELLED: '已取消。',
  CLIPBOARD_FAILED: '写入剪贴板失败。',
  BACKUP_NOT_FOUND: '没有找到可用的备份。',
  BACKUP_INVALID: '备份文件也无法读取。',
  OPEN_FAILED: '无法打开目标。',
  UNKNOWN: '操作未完成，请稍后重试。',
}

export const vaultErrorSchema = z.object({
  code: vaultErrorCodeSchema,
  message: z.string(),
  detail: z.string().optional(),
})
export type VaultError = z.infer<typeof vaultErrorSchema>

/** 构造失败结果；文案按错误码取，detail 只补充上下文。 */
export function vaultErrorResult(
  code: VaultErrorCode,
  detail?: string,
): { readonly ok: false; readonly error: VaultError } {
  return {
    ok: false,
    error: { code, message: vaultErrorText[code], ...(detail === undefined ? {} : { detail }) },
  }
}

export const vaultStatusSchema = z.object({
  itemCount: z.number().int().nonnegative(),
  updatedAt: z.string(),
  path: z.string(),
})
export type VaultStatus = z.infer<typeof vaultStatusSchema>

export const vaultListResultSchema = z.object({ items: z.array(vaultItemSummarySchema) })
export type VaultListResult = z.infer<typeof vaultListResultSchema>

export const vaultGetInputSchema = z.object({ id: z.string().min(1) })
export const vaultGetResultSchema = z.object({ item: vaultItemSchema })
export type VaultGetResult = z.infer<typeof vaultGetResultSchema>

export const vaultSaveInputSchema = z.object({
  id: z.string().min(1).nullable(),
  item: vaultItemDraftSchema,
})
export type VaultSaveInput = z.infer<typeof vaultSaveInputSchema>

export const vaultSaveResultSchema = z.object({ item: vaultItemSchema })

export const vaultDeleteManyInputSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
})
export const vaultDeleteManyResultSchema = z.object({
  deleted: z.number().int().nonnegative(),
  updatedAt: z.string(),
})
export type VaultDeleteManyResult = z.infer<typeof vaultDeleteManyResultSchema>

export const vaultCopyFieldSchema = z.enum(['username', 'password', 'host', 'command'])
export type VaultCopyField = z.infer<typeof vaultCopyFieldSchema>

export const vaultCopyInputSchema = z.object({
  id: z.string().min(1),
  field: vaultCopyFieldSchema,
})
export const vaultCopyResultSchema = z.object({ ok: z.literal(true) })

export const vaultIconInputSchema = z.object({ url: z.string().min(1).max(2048) })
export const vaultIconResultSchema = z.object({ dataUrl: z.string().nullable() })
export type VaultIconResult = z.infer<typeof vaultIconResultSchema>

export const vaultGenerateInputSchema = z.object({
  length: z.number().int().min(12).max(64),
  upper: z.boolean(),
  lower: z.boolean(),
  digits: z.boolean(),
  symbols: z.boolean(),
  avoidAmbiguous: z.boolean(),
})
export type VaultGenerateInput = z.infer<typeof vaultGenerateInputSchema>
export const vaultGenerateResultSchema = z.object({ password: z.string().min(1) })

export const vaultExportFormatSchema = z.enum(['json', 'csv'])
export type VaultExportFormat = z.infer<typeof vaultExportFormatSchema>
export const vaultExportInputSchema = z.object({ format: vaultExportFormatSchema })
export const vaultExportResultSchema = z.object({ path: z.string().min(1) })

export const vaultImportSourceSchema = z.enum(['google-csv', 'csv', 'json'])
export type VaultImportSource = z.infer<typeof vaultImportSourceSchema>
export const vaultImportPreviewInputSchema = z.object({ source: vaultImportSourceSchema })

export const vaultImportSampleSchema = z.object({
  title: z.string(),
  kind: vaultItemKindSchema,
  username: z.string(),
  url: z.string(),
  host: z.string(),
  port: z.number().int().nullable(),
})
export type VaultImportSample = z.infer<typeof vaultImportSampleSchema>

export const vaultImportPreviewSchema = z.object({
  token: z.string().min(1),
  fileName: z.string().min(1),
  source: vaultImportSourceSchema,
  total: z.number().int().nonnegative(),
  importable: z.number().int().nonnegative(),
  duplicates: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  sample: z.array(vaultImportSampleSchema),
})
export type VaultImportPreview = z.infer<typeof vaultImportPreviewSchema>

export const vaultImportApplyInputSchema = z.object({
  token: z.string().min(1),
  skipDuplicates: z.boolean(),
})
export const vaultImportResultSchema = z.object({
  imported: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
})
export type VaultImportResult = z.infer<typeof vaultImportResultSchema>

export const vaultOpenUrlInputSchema = z.object({ url: z.string().min(1).max(2048) })

/** 统一成功 / 失败结果；UI 不用自己解析异常。 */
function outcome<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), value }),
    z.object({ ok: z.literal(false), error: vaultErrorSchema }),
  ])
}

export const vaultStatusOutcomeSchema = outcome(vaultStatusSchema)
export type VaultStatusOutcome = z.infer<typeof vaultStatusOutcomeSchema>

export const vaultListOutcomeSchema = outcome(vaultListResultSchema)
export type VaultListOutcome = z.infer<typeof vaultListOutcomeSchema>

export const vaultGetOutcomeSchema = outcome(vaultGetResultSchema)
export type VaultGetOutcome = z.infer<typeof vaultGetOutcomeSchema>

export const vaultSaveOutcomeSchema = outcome(vaultSaveResultSchema)
export type VaultSaveOutcome = z.infer<typeof vaultSaveOutcomeSchema>

export const vaultDeleteManyOutcomeSchema = outcome(vaultDeleteManyResultSchema)
export type VaultDeleteManyOutcome = z.infer<typeof vaultDeleteManyOutcomeSchema>

export const vaultCopyOutcomeSchema = outcome(vaultCopyResultSchema)
export type VaultCopyOutcome = z.infer<typeof vaultCopyOutcomeSchema>

export const vaultGenerateOutcomeSchema = outcome(vaultGenerateResultSchema)
export type VaultGenerateOutcome = z.infer<typeof vaultGenerateOutcomeSchema>

export const vaultExportOutcomeSchema = outcome(vaultExportResultSchema)
export type VaultExportOutcome = z.infer<typeof vaultExportOutcomeSchema>

export const vaultImportPreviewOutcomeSchema = outcome(vaultImportPreviewSchema)
export type VaultImportPreviewOutcome = z.infer<typeof vaultImportPreviewOutcomeSchema>

export const vaultImportApplyOutcomeSchema = outcome(vaultImportResultSchema)
export type VaultImportApplyOutcome = z.infer<typeof vaultImportApplyOutcomeSchema>

export const vaultVoidOutcomeSchema = outcome(z.object({ ok: z.literal(true) }))
export type VaultVoidOutcome = z.infer<typeof vaultVoidOutcomeSchema>
