/** 阅读器契约：目录树、Markdown / 文本 / PDF 文档、相对资源与独立小窗的通道及结果类型。 */

import { z } from 'zod'

/** 阅读器通道：目录树、Markdown 读取、相对资源、外链与独立小窗。 */
export const readerChannels = {
  state: 'reader:state',
  openFolder: 'reader:open-folder',
  openFolderPath: 'reader:open-folder-path',
  openFile: 'reader:open-file',
  list: 'reader:list',
  read: 'reader:read',
  readLink: 'reader:read-link',
  toggleTask: 'reader:toggle-task',
  resource: 'reader:resource',
  openExternal: 'reader:open-external',
  changed: 'reader:changed',
  fileActivated: 'reader:file-activated',
  popoutOpen: 'reader:open-popout',
  popoutClose: 'reader:close-popout',
  popoutState: 'reader:popout-state',
  popoutSetAlwaysOnTop: 'reader:set-popout-always-on-top',
  popoutChanged: 'reader:popout-changed',
} as const

export const readerErrorCodeSchema = z.enum([
  'NO_FOLDER',
  'PATH_INVALID',
  'NOT_FOUND',
  'NOT_DIRECTORY',
  'NOT_MARKDOWN',
  'NOT_TEXT',
  'NOT_REGULAR_FILE',
  'UNSUPPORTED_FILE',
  'NOT_TASK',
  'CONTENT_CHANGED',
  'TOO_LARGE',
  'UNSUPPORTED',
  'READ_FAILED',
  'WRITE_FAILED',
  'UNKNOWN',
])
export type ReaderErrorCode = z.infer<typeof readerErrorCodeSchema>

export const readerErrorText: Record<ReaderErrorCode, string> = {
  NO_FOLDER: '请先打开一个文件夹。',
  PATH_INVALID: '请选择已打开文件夹内的路径。',
  NOT_FOUND: '文件或文件夹不存在。',
  NOT_DIRECTORY: '请选择文件夹。',
  NOT_MARKDOWN: '目前只支持 Markdown 文件。',
  NOT_TEXT: '这个文件不是可读文本。',
  NOT_REGULAR_FILE: '请选择普通文件。',
  UNSUPPORTED_FILE: '暂不支持这个文件类型。',
  NOT_TASK: '这一行不是待办项。',
  CONTENT_CHANGED: '文件内容已变化，请刷新后再勾选。',
  TOO_LARGE: '文件过大，暂时无法在阅读器中打开。',
  UNSUPPORTED: '暂不支持这个操作。',
  READ_FAILED: '读取文件失败。',
  WRITE_FAILED: '写入文件失败。',
  UNKNOWN: '操作未完成。',
}

export const readerErrorSchema = z.object({
  code: readerErrorCodeSchema,
  message: z.string(),
  detail: z.string().optional(),
})
export type ReaderError = z.infer<typeof readerErrorSchema>

export const readerOkResultSchema = z.object({ ok: z.literal(true) })
export const readerErrorResultSchema = z.object({
  ok: z.literal(false),
  error: readerErrorSchema,
})

/** 成功结果 schema：把任意值包进 `{ ok: true, value }`。 */
export function readerValueResultSchema<T extends z.ZodType>(value: T) {
  return z.object({ ok: z.literal(true), value })
}

/** 组合成功 / 失败两种结果，生成阅读器通道统一的 outcome schema。 */
export function readerOutcomeSchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [readerValueResultSchema(value), readerErrorResultSchema])
}

export const readerVoidOutcomeSchema = z.discriminatedUnion('ok', [
  readerOkResultSchema,
  readerErrorResultSchema,
])

export type ReaderVoidResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: ReaderError }

export type ReaderResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ReaderError }

/** 构造成功结果；无值时省略 value 字段。 */
export function readerOk(): { readonly ok: true }
export function readerOk<T>(value: T): { readonly ok: true; readonly value: T }
export function readerOk<T>(value?: T) {
  return value === undefined ? { ok: true as const } : { ok: true as const, value }
}

/** 构造失败结果：按错误码取用户文案，detail 只补充上下文。 */
export function readerFail(
  code: ReaderErrorCode,
  detail?: string,
): {
  readonly ok: false
  readonly error: ReaderError
} {
  return {
    ok: false as const,
    error: {
      code,
      message: readerErrorText[code],
      ...(detail === undefined ? {} : { detail }),
    },
  }
}

/** 阅读器支持的文档格式：Markdown、纯文本与 PDF。 */
export const readerFormatSchema = z.enum(['markdown', 'text', 'pdf'])
export type ReaderFormat = z.infer<typeof readerFormatSchema>

export const readerEntryKindSchema = z.enum(['directory', 'file'])
export type ReaderEntryKind = z.infer<typeof readerEntryKindSchema>

/** 目录条目：文件夹没有格式，文件带可判断的文档格式。 */
export const readerEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  relativePath: z.string(),
  kind: readerEntryKindSchema,
  format: readerFormatSchema.nullable(),
  size: z.number().int().nonnegative(),
  mtime: z.number().int().nonnegative(),
})
export type ReaderEntry = z.infer<typeof readerEntrySchema>

export const readerTreeSchema = z.object({
  rootPath: z.string(),
  rootName: z.string(),
  path: z.string(),
  relativePath: z.string(),
  entries: z.array(readerEntrySchema),
})
export type ReaderTree = z.infer<typeof readerTreeSchema>

/** Markdown / 纯文本文档：正文已解码为字符串，encoding 供文本页展示。 */
export const readerFileSchema = z.object({
  path: z.string(),
  relativePath: z.string(),
  name: z.string(),
  format: z.enum(['markdown', 'text']),
  encoding: z.string(),
  content: z.string(),
  size: z.number().int().nonnegative(),
  mtime: z.number().int().nonnegative(),
})
export type ReaderFile = z.infer<typeof readerFileSchema>

/** PDF 文档：原样传二进制，由渲染侧的 pdf.js 解析与分页。 */
export const readerPdfSchema = z.object({
  path: z.string(),
  relativePath: z.string(),
  name: z.string(),
  format: z.literal('pdf'),
  data: z.instanceof(Uint8Array),
  size: z.number().int().nonnegative(),
  mtime: z.number().int().nonnegative(),
})
export type ReaderPdf = z.infer<typeof readerPdfSchema>

/** 阅读器当前文档：Markdown / 文本走字符串正文，PDF 走二进制。 */
export const readerDocumentSchema = z.discriminatedUnion('format', [
  readerFileSchema,
  readerPdfSchema,
])
export type ReaderDocument = z.infer<typeof readerDocumentSchema>

export const readerOpenResultSchema = z.object({
  rootPath: z.string(),
  rootName: z.string(),
  file: readerDocumentSchema.nullable(),
  tree: readerTreeSchema,
})
export type ReaderOpenResult = z.infer<typeof readerOpenResultSchema>

export const readerStateSchema = z
  .object({
    rootPath: z.string(),
    rootName: z.string(),
  })
  .nullable()
export type ReaderState = z.infer<typeof readerStateSchema>

export const readerChangedSchema = z.object({ rootPath: z.string() })
export type ReaderChanged = z.infer<typeof readerChangedSchema>

export const readerResourceSchema = z.object({
  mime: z.string(),
  dataUrl: z.string(),
})
export type ReaderResource = z.infer<typeof readerResourceSchema>

export const readerListInputSchema = z.object({ path: z.string().min(1) })
export const readerReadInputSchema = z.object({ path: z.string().min(1) })
export const readerReadLinkInputSchema = z.object({
  documentPath: z.string().min(1),
  href: z.string().min(1),
})
/** 任务勾选写回：line 是 1 起的源文件行号，current 是渲染时看到的状态。 */
export const readerToggleTaskInputSchema = z.object({
  path: z.string().min(1),
  line: z.number().int().min(1),
  current: z.boolean(),
})
export type ReaderToggleTaskInput = z.infer<typeof readerToggleTaskInputSchema>
export const readerResourceInputSchema = z.object({
  documentPath: z.string().min(1),
  resourcePath: z.string().min(1),
})
export const readerOpenExternalInputSchema = z.object({ url: z.string().min(1) })

export const readerPopoutThemeSchema = z.enum(['light', 'dark'])
export type ReaderPopoutTheme = z.infer<typeof readerPopoutThemeSchema>

export const readerPopoutInputSchema = z.object({
  path: z.string().min(1),
  theme: readerPopoutThemeSchema.optional(),
})
export type ReaderPopoutInput = z.infer<typeof readerPopoutInputSchema>

export const readerPopoutStateSchema = z.boolean()
export const readerPopoutAlwaysOnTopInputSchema = z.object({ on: z.boolean() })
export const readerPopoutChangedSchema = z.object({ open: z.boolean() })
export const readerFileActivatedSchema = z.object({ document: readerDocumentSchema })
export type ReaderFileActivated = z.infer<typeof readerFileActivatedSchema>
