/** 生图契约：OpenAI 兼容图片接口的配置、历史、通道与结果类型。 */

import { z } from 'zod'

/** 生图默认模型与参数范围；主进程与页面共用，避免两边各写一份。 */
export const IMAGEGEN_DEFAULT_MODEL = 'gpt-image-1'
export const IMAGEGEN_DEFAULT_SIZE = '1024x1024'
export const IMAGEGEN_MAX_COUNT = 10
export const IMAGEGEN_MAX_HISTORY = 60
export const IMAGEGEN_MAX_REFERENCES = 4

/** 生图通道：配置、历史、生成与图片打开。 */
export const imagegenChannels = {
  configGet: 'imagegen:config:get',
  configSave: 'imagegen:config:save',
  pickDirectory: 'imagegen:pick-directory',
  history: 'imagegen:history',
  generate: 'imagegen:generate',
  cancel: 'imagegen:cancel',
  remove: 'imagegen:remove',
  removeMany: 'imagegen:remove-many',
  openImage: 'imagegen:open-image',
  revealImage: 'imagegen:reveal-image',
  openDir: 'imagegen:open-dir',
  clipboard: 'imagegen:clipboard',
  referenceLoad: 'imagegen:reference-load',
} as const

/** 参考图：渲染层读取后以 base64 传给主进程，由主进程组 multipart。 */
export const imagegenReferenceSchema = z.object({
  name: z.string().trim().max(200),
  mime: z.string().trim().max(100),
  data: z.string().max(40_000_000),
})
export type ImagegenReference = z.infer<typeof imagegenReferenceSchema>

/** 页面设置：使用的 AI 配置、模型、尺寸、质量、张数与保存目录。 */
export const imagegenConfigSchema = z.object({
  /** 空串表示使用 AI 服务里的「当前」配置。 */
  aiConfigId: z.string().trim().max(64),
  model: z.string(),
  /** 空串表示不指定，交给服务端默认值。 */
  size: z.string(),
  /** 空串表示不指定；不同模型支持的质量档位不同。 */
  quality: z.string(),
  /** 是否请求透明背景；仅部分模型支持。 */
  background: z.boolean(),
  /** 手动改 W/H 时是否对齐到 16 的倍数。 */
  align16: z.boolean(),
  count: z.number().int().min(1).max(IMAGEGEN_MAX_COUNT),
  saveDir: z.string(),
  /** 最近使用过的提示词，只用于输入框下方的快捷回填。 */
  promptHistory: z.array(z.string()).max(20),
})
export type ImagegenConfig = z.infer<typeof imagegenConfigSchema>

/** 保存设置时只接收用户可编辑的字段，提示词历史由主进程维护。 */
export const imagegenConfigInputSchema = imagegenConfigSchema.pick({
  aiConfigId: true,
  model: true,
  size: true,
  quality: true,
  background: true,
  align16: true,
  count: true,
  saveDir: true,
})
export type ImagegenConfigInput = z.infer<typeof imagegenConfigInputSchema>

export const imagegenConfigSaveResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), config: imagegenConfigSchema }),
  z.object({ ok: z.literal(false), message: z.string() }),
])
export type ImagegenConfigSaveResult = z.infer<typeof imagegenConfigSaveResultSchema>

export const imagegenPickDirectorySchema = z.object({
  path: z.string().nullable(),
})

export const imagegenGenerateInputSchema = z.object({
  /** 使用哪套 AI 配置；空串表示当前配置。 */
  aiConfigId: z.string().trim().max(64),
  prompt: z.string().trim().min(1).max(32_000),
  model: z.string().trim().min(1).max(200),
  size: z.string().trim().max(32),
  quality: z.string().trim().max(32),
  background: z.boolean(),
  /** 仅用于历史复现：下次编辑尺寸时是否继续按 16 的倍数对齐。 */
  align16: z.boolean(),
  count: z.number().int().min(1).max(IMAGEGEN_MAX_COUNT),
  references: z.array(imagegenReferenceSchema).max(IMAGEGEN_MAX_REFERENCES),
})
export type ImagegenGenerateInput = z.infer<typeof imagegenGenerateInputSchema>

/** 历史图片只暴露协议地址；真实路径留在主进程，避免渲染层拼路径。 */
export const imagegenImageSchema = z.object({
  index: z.number().int().nonnegative(),
  url: z.string(),
})
export type ImagegenImage = z.infer<typeof imagegenImageSchema>

/** 历史里保存的参考图；图片文件随生成目录落盘，页面只拿协议地址。 */
export const imagegenGenerationReferenceSchema = z.object({
  index: z.number().int().nonnegative(),
  name: z.string(),
  mime: z.string(),
  url: z.string(),
})
export type ImagegenGenerationReference = z.infer<typeof imagegenGenerationReferenceSchema>

export const imagegenGenerationSchema = z.object({
  id: z.string(),
  prompt: z.string(),
  revisedPrompt: z.string().nullable(),
  model: z.string(),
  size: z.string(),
  quality: z.string(),
  /** 本次是否请求透明背景。 */
  background: z.boolean(),
  /** 修改 W/H 时是否按 16 的倍数对齐；复用参数时一并恢复。 */
  align16: z.boolean(),
  /** 服务端实际返回的张数。 */
  count: z.number().int().nonnegative(),
  /** 用户请求的张数；服务端少返回时与 count 不同。 */
  requestedCount: z.number().int().positive(),
  /** 本次使用的参考图；旧记录没有该字段时为空数组。 */
  references: z.array(imagegenGenerationReferenceSchema),
  /** 服务端返回耗时；旧历史没有该字段时为 null。 */
  latencyMs: z.number().nonnegative().nullable(),
  createdAt: z.string(),
  images: z.array(imagegenImageSchema),
})
export type ImagegenGeneration = z.infer<typeof imagegenGenerationSchema>

export const imagegenHistorySchema = z.object({
  items: z.array(imagegenGenerationSchema),
})
export type ImagegenHistory = z.infer<typeof imagegenHistorySchema>

export const imagegenErrorCodeSchema = z.enum([
  'AI_UNCONFIGURED',
  'BUSY',
  'CANCELLED',
  'TIMEOUT',
  'REQUEST_FAILED',
  'SAVE_FAILED',
  'NOT_FOUND',
  'OPEN_FAILED',
  'UNKNOWN',
])
export type ImagegenErrorCode = z.infer<typeof imagegenErrorCodeSchema>

export const imagegenErrorText: Record<ImagegenErrorCode, string> = {
  AI_UNCONFIGURED: '还没有可用的 AI 服务，请到「设置 → AI 服务」添加一套 OpenAI 兼容配置。',
  BUSY: '上一张还在生成，请稍候或先取消。',
  CANCELLED: '已取消本次生成。',
  TIMEOUT: '生成超时，请稍后重试或换一个更快的模型。',
  REQUEST_FAILED: '生成失败，请检查模型名、接口地址与账户额度。',
  SAVE_FAILED: '图片已生成，但保存到本地失败，请检查保存目录权限。',
  NOT_FOUND: '图片不存在，可能已被移动或删除。',
  OPEN_FAILED: '无法打开图片。',
  UNKNOWN: '操作未完成。',
}

export const imagegenErrorSchema = z.object({
  code: imagegenErrorCodeSchema,
  message: z.string(),
})
export type ImagegenError = z.infer<typeof imagegenErrorSchema>

/** 构造失败结果：默认使用错误码文案，调用方可补充服务端返回的细节。 */
export function imagegenFail(
  code: ImagegenErrorCode,
  message: string = imagegenErrorText[code],
): { readonly ok: false; readonly error: ImagegenError } {
  return { ok: false, error: { code, message } }
}

/** 构造成功结果；无值时省略 value 字段。 */
export function imagegenOk(): { readonly ok: true }
export function imagegenOk<T>(value: T): { readonly ok: true; readonly value: T }
export function imagegenOk<T>(value?: T) {
  return value === undefined ? { ok: true as const } : { ok: true as const, value }
}

export type ImagegenVoidResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: ImagegenError }

/** 组合成功 / 失败两种结果，生成生图通道统一的 outcome schema。 */
export function imagegenOutcomeSchema<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), value }),
    z.object({ ok: z.literal(false), error: imagegenErrorSchema }),
  ])
}

export const imagegenVoidOutcomeSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: imagegenErrorSchema }),
])

export const imagegenGenerateValueSchema = z.object({
  item: imagegenGenerationSchema,
  history: imagegenHistorySchema,
  config: imagegenConfigSchema,
})

export const imagegenIdInputSchema = z.object({
  id: z.string().min(1).max(64),
})

export const imagegenRemoveManyInputSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(100),
})

/** 剪贴板图片：主进程读取后以 PNG base64 返回，不落盘。 */
export const imagegenClipboardSchema = z.object({
  image: imagegenReferenceSchema.nullable(),
})

/** 读取历史参考图：复用参数时按需把文件转回 base64。 */
export const imagegenReferenceLoadSchema = z.object({
  image: imagegenReferenceSchema.nullable(),
})

export const imagegenImageInputSchema = z.object({
  id: z.string().min(1).max(64),
  index: z.number().int().nonnegative().max(31),
})
