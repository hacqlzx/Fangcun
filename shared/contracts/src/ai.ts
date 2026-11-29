import { z } from 'zod'
import { defineService, defineTopic } from './communication'

/**
 * AI 服务契约：设置页维护多套配置，其中一套为「当前配置」。
 * 基座通过保留主题广播当前配置的脱敏快照，并通过 `ai.config` 服务给功能包
 * 提供「读取当前配置 + 代理对话」能力。API Key 只留在主进程与设置页载荷里。
 */

export const aiPresetIds = ['opencode-zen', 'opencode-go', 'custom'] as const
export type AiPresetId = (typeof aiPresetIds)[number]

export interface AiPresetMeta {
  readonly id: AiPresetId
  readonly label: string
  readonly description: string
  /** OpenAI 兼容的 Base URL；自定义预设由用户填写。 */
  readonly baseUrl: string
  /** 模型列表端点；Go / Zen 与对话端点不在同一层路径。 */
  readonly modelsUrl: string
  /** 订阅额度端点；只有 OpenCode Go 提供。 */
  readonly usageUrl: string | null
}

/**
 * OpenCode Go 与 Zen（OpenCode Console）共用同一把 API Key 与 OpenAI 兼容协议，
 * 只是 Base URL 不同：Go 走订阅额度，Zen 按量计费。
 */
export const aiPresetMeta: Record<AiPresetId, AiPresetMeta> = {
  'opencode-go': {
    id: 'opencode-go',
    label: 'OpenCode Go',
    description: '订阅制模型额度；与 Zen 共用 API Key，OpenAI 兼容协议，仅 Base URL 不同。',
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    modelsUrl: 'https://opencode.ai/inference/go/v1/models',
    usageUrl: 'https://opencode.ai/inference/go/v1/usage',
  },
  'opencode-zen': {
    id: 'opencode-zen',
    label: 'OpenCode Zen',
    description: '按量计费（OpenCode Console）；与 Go 共用 API Key 与协议，仅 Base URL 不同。',
    baseUrl: 'https://opencode.ai/inference/openai/v1',
    modelsUrl: 'https://opencode.ai/inference/v1/models',
    usageUrl: null,
  },
  custom: {
    id: 'custom',
    label: '自定义服务',
    description: '任意 OpenAI 兼容服务；填写 Base URL（通常以 /v1 结尾）与模型名。',
    baseUrl: '',
    modelsUrl: '',
    usageUrl: null,
  },
}

export const aiPresetList: readonly AiPresetMeta[] = aiPresetIds.map((id) => aiPresetMeta[id])

export const aiPresetSchema = z.enum(aiPresetIds)

/** 配置状态：未配置 / 待完善（缺模型或地址）/ 已保存未检测 / 检测通过 / 检测失败。 */
export const aiStatusSchema = z.enum(['unconfigured', 'incomplete', 'configured', 'ok', 'error'])
export type AiStatus = z.infer<typeof aiStatusSchema>

export const aiConfigDraftSchema = z.object({
  /** 空串表示新建；已有配置带 id。 */
  id: z.string().trim().max(64),
  preset: aiPresetSchema,
  /** 留空时按预设取名字。 */
  name: z.string().trim().max(60),
  baseUrl: z.string().trim().max(2048),
  /** 仅自定义预设使用；留空时按 `${baseUrl}/models` 推导。 */
  modelsUrl: z.string().trim().max(2048),
  apiKey: z.string().trim().max(4096),
  model: z.string().trim().max(200),
  /** 设置页检测 / 静默刷新拿到的模型列表，随保存一起落盘。 */
  models: z.array(z.string().trim().min(1).max(200)).max(500).optional(),
  modelsFetchedAt: z.string().trim().max(64).nullable().optional(),
})
export type AiConfigDraft = z.infer<typeof aiConfigDraftSchema>

/** 单套配置的脱敏状态：主题、服务与设置页列表共享，不含明文 Key。 */
export const aiConfigEntryStateSchema = z.object({
  id: z.string(),
  preset: aiPresetSchema,
  name: z.string(),
  baseUrl: z.string(),
  modelsUrl: z.string(),
  model: z.string(),
  hasApiKey: z.boolean(),
  keyMasked: z.string(),
  updatedAt: z.string().nullable(),
  status: aiStatusSchema,
  lastCheckedAt: z.string().nullable(),
  latencyMs: z.number().nullable(),
  error: z.string().nullable(),
})
export type AiConfigEntryState = z.infer<typeof aiConfigEntryStateSchema>

/**
 * 设置页编辑用的完整条目；明文 Key 只在主进程 ↔ 设置页之间传递。
 * 模型列表只给设置页做下拉与缓存，不进入主题 / 服务快照。
 */
export const aiConfigEntryViewSchema = aiConfigEntryStateSchema.extend({
  apiKey: z.string(),
  models: z.array(z.string()).max(500).default([]),
  modelsFetchedAt: z.string().nullable().default(null),
})
export type AiConfigEntryView = z.infer<typeof aiConfigEntryViewSchema>

/** 设置页读取的完整视图：多套配置 + 当前配置 id。 */
export const aiConfigViewSchema = z.object({
  configs: z.array(aiConfigEntryViewSchema),
  activeId: z.string().nullable(),
})
export type AiConfigView = z.infer<typeof aiConfigViewSchema>

/** 对外的当前配置快照：主题与服务只暴露当前这一套。 */
export const aiConfigSnapshotSchema = z.object({
  activeId: z.string().nullable(),
  active: aiConfigEntryStateSchema.nullable(),
})
export type AiConfigSnapshot = z.infer<typeof aiConfigSnapshotSchema>

export const aiSaveResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    view: aiConfigViewSchema,
    savedId: z.string(),
  }),
  z.object({ ok: z.literal(false), message: z.string() }),
])
export type AiSaveResult = z.infer<typeof aiSaveResultSchema>

export const aiConfigIdInputSchema = z.object({
  id: z.string().trim().min(1).max(64),
})
export type AiConfigIdInput = z.infer<typeof aiConfigIdInputSchema>

/** 删除 / 切换当前配置这类不需要额外载荷的变更结果。 */
export const aiMutationResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), view: aiConfigViewSchema }),
  z.object({ ok: z.literal(false), message: z.string() }),
])
export type AiMutationResult = z.infer<typeof aiMutationResultSchema>

export const aiCheckSchema = z.object({
  id: z.enum(['models', 'chat', 'usage']),
  label: z.string(),
  ok: z.boolean(),
  ms: z.number().nonnegative(),
  detail: z.string(),
})
export type AiCheck = z.infer<typeof aiCheckSchema>

export const aiUsageMeterSchema = z.object({
  id: z.enum(['rolling', 'weekly', 'monthly']),
  label: z.string(),
  percent: z.number().min(0).max(100).nullable(),
  status: z.string(),
  resetsAt: z.string().nullable(),
})
export type AiUsageMeter = z.infer<typeof aiUsageMeterSchema>

export const aiTestReportSchema = z.object({
  ok: z.boolean(),
  /** 检测的是否就是已保存的配置；未保存的检测结果不会广播给其他模块。 */
  saved: z.boolean(),
  checkedAt: z.string(),
  preset: aiPresetSchema,
  baseUrl: z.string(),
  model: z.string(),
  checks: z.array(aiCheckSchema),
  models: z.array(z.string()),
  usage: z.array(aiUsageMeterSchema),
  latencyMs: z.number().nullable(),
  message: z.string(),
})
export type AiTestReport = z.infer<typeof aiTestReportSchema>

/** 模型缓存超过 24 小时就在下次打开设置页时静默更新。 */
export const aiModelCacheTtlMs = 24 * 60 * 60 * 1000

/** 模型缓存是否已过期：时间缺失或无法解析都按过期处理，触发下次静默刷新。 */
export function isModelCacheStale(fetchedAt: string | null, now: number = Date.now()): boolean {
  if (fetchedAt === null || fetchedAt.trim() === '') return true
  const timestamp = Date.parse(fetchedAt)
  if (Number.isNaN(timestamp)) return true
  return now - timestamp >= aiModelCacheTtlMs
}

/** 只刷新模型列表；失败时返回旧缓存，不影响已保存的检测状态。 */
export const aiModelsResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    id: z.string(),
    models: z.array(z.string()).max(500),
    fetchedAt: z.string(),
  }),
  z.object({
    ok: z.literal(false),
    id: z.string(),
    models: z.array(z.string()).max(500),
    fetchedAt: z.string().nullable(),
    message: z.string(),
  }),
])
export type AiModelsResult = z.infer<typeof aiModelsResultSchema>

export const aiChannels = {
  configGet: 'fangcun:ai:config:get',
  configSave: 'fangcun:ai:config:save',
  configTest: 'fangcun:ai:config:test',
  configModels: 'fangcun:ai:config:models',
  configDelete: 'fangcun:ai:config:delete',
  configActivate: 'fangcun:ai:config:activate',
} as const

export const aiChatMessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant']),
  content: z.string().min(1).max(24_000),
})
export type AiChatMessage = z.infer<typeof aiChatMessageSchema>

export const aiChatRequestSchema = z.object({
  /** 指定某套已保存配置；留空时用当前配置。 */
  configId: z.string().trim().max(64).optional(),
  /** 留空时用配置里的默认模型。 */
  model: z.string().trim().max(200).optional(),
  messages: z.array(aiChatMessageSchema).min(1).max(50),
  temperature: z.number().min(0).max(2).optional(),
  /** OpenCode 用稳定会话 id 做路由与缓存；同一段对话尽量复用。 */
  sessionId: z.string().trim().max(120).optional(),
})
export type AiChatRequest = z.infer<typeof aiChatRequestSchema>

export const aiChatResponseSchema = z.object({
  content: z.string(),
  model: z.string(),
  latencyMs: z.number(),
  usage: z
    .object({
      promptTokens: z.number().nullable(),
      completionTokens: z.number().nullable(),
    })
    .nullable(),
})
export type AiChatResponse = z.infer<typeof aiChatResponseSchema>

/**
 * 功能包消费 `ai.config`：`get` 读当前配置脱敏快照，`chat` 由主进程代理调用，
 * Key 不出主进程。对话可能超过服务默认 5s 超时，调用方把 `timeoutMs` 调到 30_000。
 */
export const aiConfigService = defineService({
  name: 'ai.config',
  version: 1,
  methods: {
    get: {
      request: z.object({}),
      response: aiConfigSnapshotSchema,
    },
    chat: {
      request: aiChatRequestSchema,
      response: aiChatResponseSchema,
    },
  },
})

/** 保留事件：当前配置保存、检测完成、切换或删除时给所有模块补发最新快照。 */
export const aiConfigChangedTopic = defineTopic({
  name: 'ai.config.changed',
  schema: aiConfigSnapshotSchema,
  retain: true,
})
