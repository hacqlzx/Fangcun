import {
  type AiConfigDraft,
  type AiConfigEntryState,
  type AiConfigEntryView,
  type AiConfigSnapshot,
  type AiConfigView,
  type AiPresetId,
  type AiStatus,
  aiPresetIds,
  aiPresetMeta,
} from '@fangcun/contracts'

/**
 * AI 配置的纯函数层：多套配置、旧单配置迁移、预设端点、状态推导与脱敏。
 * 读写文件与网络请求分别在 runtime.ts / client.ts，便于单测不碰 Electron。
 */

/** AI 配置文件（位于 userData 根目录），内容为多套配置文档。 */
export const AI_CONFIG_FILE = 'ai.local.json'

/** 磁盘上的单套配置；字段用 PascalCase 与旧配置文件保持一致。 */
export interface StoredAiConfig {
  readonly Id: string
  readonly Preset: AiPresetId
  readonly Name: string
  readonly BaseUrl: string
  readonly ModelsUrl: string
  readonly ApiKey: string
  readonly Model: string
  /** 检测 / 静默刷新拿到的模型列表，只给设置页做下拉与缓存。 */
  readonly Models: readonly string[]
  readonly ModelsFetchedAt: string | null
  readonly UpdatedAt: string | null
}

/** 多套配置文档：Configs 与当前生效的 ActiveId。 */
export interface StoredAiDocument {
  readonly Configs: readonly StoredAiConfig[]
  readonly ActiveId: string | null
}

/** 第一版单配置文件的字段名，用于无痛迁移。 */
const LEGACY_FIELDS = ['Preset', 'BaseUrl', 'ModelsUrl', 'ApiKey', 'Model'] as const

/** 由预设与 Base URL 推导出的四个请求地址；自定义服务没有额度端点。 */
export interface AiEndpoints {
  readonly baseUrl: string
  readonly chatUrl: string
  readonly modelsUrl: string
  readonly usageUrl: string | null
}

/** 单套配置的运行时检测状态，不落盘。 */
export interface AiRuntimeInfo {
  readonly status: AiStatus
  readonly lastCheckedAt: string | null
  readonly latencyMs: number | null
  readonly error: string | null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, '')
}

/** 只接受 http(s) 绝对地址；去掉查询、锚点与末尾斜杠。 */
export function normalizeBaseUrl(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed === '') return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  url.search = ''
  url.hash = ''
  return stripTrailingSlashes(url.toString())
}

/**
 * 由预设与配置推导实际请求地址。
 * Go / Zen 的模型、对话、额度端点分属不同层级，不能只靠 Base URL 拼；
 * 自定义服务允许直接填到 /chat/completions，此时模型地址回退到同级的 /models。
 */
export function resolveEndpoints(
  preset: AiPresetId,
  baseUrl: string,
  modelsUrl: string,
): AiEndpoints {
  const meta = aiPresetMeta[preset]
  const base = stripTrailingSlashes((preset === 'custom' ? baseUrl : meta.baseUrl).trim())
  if (base === '') {
    return { baseUrl: '', chatUrl: '', modelsUrl: '', usageUrl: null }
  }
  const isChatEndpoint = /\/chat\/completions$/i.test(base)
  const chatUrl = isChatEndpoint ? base : `${base}/chat/completions`
  const derivedModels = isChatEndpoint
    ? base.replace(/\/chat\/completions$/i, '/models')
    : `${base}/models`
  const customModels = preset === 'custom' ? stripTrailingSlashes(modelsUrl.trim()) : ''
  return {
    baseUrl: base,
    chatUrl,
    modelsUrl:
      preset === 'custom' ? (customModels !== '' ? customModels : derivedModels) : meta.modelsUrl,
    usageUrl: preset === 'custom' ? null : meta.usageUrl,
  }
}

/** 模型列表去重、去空并限制长度，避免异常服务返回巨大的数组。 */
export function normalizeModels(raw: readonly unknown[]): string[] {
  const models: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const value = asString(item)
    if (value === '' || seen.has(value)) continue
    seen.add(value)
    models.push(value)
    if (models.length >= 500) break
  }
  return models
}

/** 新建一套使用默认预设（OpenCode Zen）的空配置。 */
export function createDefaultConfig(id: string): StoredAiConfig {
  const meta = aiPresetMeta['opencode-zen']
  return {
    Id: id,
    Preset: 'opencode-zen',
    Name: meta.label,
    BaseUrl: meta.baseUrl,
    ModelsUrl: meta.modelsUrl,
    ApiKey: '',
    Model: '',
    Models: [],
    ModelsFetchedAt: null,
    UpdatedAt: null,
  }
}

/** 新建只含一套默认配置的文档，并把它设为当前。 */
export function createDefaultDocument(id: string): StoredAiDocument {
  return { Configs: [createDefaultConfig(id)], ActiveId: id }
}

/** 名称去重：重名自动加序号，避免多套配置在列表里难以区分。 */
export function uniqueConfigName(
  base: string,
  configs: readonly StoredAiConfig[],
  excludeId?: string,
): string {
  const candidate = base.trim() === '' ? aiPresetMeta['opencode-zen'].label : base.trim()
  const names = new Set(
    configs.filter((config) => config.Id !== excludeId).map((config) => config.Name),
  )
  if (!names.has(candidate)) return candidate
  let index = 2
  while (names.has(`${candidate} ${index}`)) index += 1
  return `${candidate} ${index}`
}

export type BuildConfigResult =
  | { readonly ok: true; readonly config: StoredAiConfig }
  | { readonly ok: false; readonly message: string }

/** 把设置页提交的草稿归一成落盘配置；预设的 Base URL 不允许被表单覆盖。 */
export function buildStoredConfig(
  draft: AiConfigDraft,
  id: string,
  updatedAt: string | null,
  existing: readonly StoredAiConfig[],
): BuildConfigResult {
  const meta = aiPresetMeta[draft.preset]
  let baseUrl = meta.baseUrl
  let modelsUrl = meta.modelsUrl

  if (draft.preset === 'custom') {
    const normalized = normalizeBaseUrl(draft.baseUrl)
    if (normalized === null) {
      return { ok: false, message: '请填写有效的 Base URL（http:// 或 https:// 开头）。' }
    }
    baseUrl = normalized
    if (draft.modelsUrl.trim() === '') {
      modelsUrl = ''
    } else {
      const normalizedModels = normalizeBaseUrl(draft.modelsUrl)
      if (normalizedModels === null) {
        return { ok: false, message: '模型列表地址不是有效 URL。' }
      }
      modelsUrl = normalizedModels
    }
  }

  const baseName = draft.name === '' ? meta.label : draft.name
  return {
    ok: true,
    config: {
      Id: id,
      Preset: draft.preset,
      Name: uniqueConfigName(baseName, existing, id),
      BaseUrl: baseUrl,
      ModelsUrl: modelsUrl,
      ApiKey: draft.apiKey,
      Model: draft.model,
      Models: [],
      ModelsFetchedAt: null,
      UpdatedAt: updatedAt,
    },
  }
}

function parseEntry(record: Record<string, unknown>, idFactory: () => string): StoredAiConfig {
  const presetValue = asString(record.Preset)
  const preset = (aiPresetIds as readonly string[]).includes(presetValue)
    ? (presetValue as AiPresetId)
    : 'opencode-zen'
  const meta = aiPresetMeta[preset]
  const custom = preset === 'custom'
  const baseUrl = custom ? (normalizeBaseUrl(asString(record.BaseUrl)) ?? '') : meta.baseUrl
  const modelsUrl = custom ? (normalizeBaseUrl(asString(record.ModelsUrl)) ?? '') : meta.modelsUrl
  const updatedAt = asString(record.UpdatedAt)
  const id = asString(record.Id) === '' ? idFactory() : asString(record.Id)
  const modelsFetchedAt = asString(record.ModelsFetchedAt)
  return {
    Id: id,
    Preset: preset,
    Name: asString(record.Name) === '' ? meta.label : asString(record.Name),
    BaseUrl: baseUrl,
    ModelsUrl: modelsUrl,
    ApiKey: asString(record.ApiKey),
    Model: asString(record.Model),
    Models: Array.isArray(record.Models) ? normalizeModels(record.Models) : [],
    ModelsFetchedAt: modelsFetchedAt === '' ? null : modelsFetchedAt,
    UpdatedAt: updatedAt === '' ? null : updatedAt,
  }
}

/** 解析磁盘文档的结果；migrated 表示需要回写新格式。 */
export interface ParsedDocument {
  readonly document: StoredAiDocument
  readonly migrated: boolean
}

/**
 * 读取磁盘 JSON：新格式是 `{ Configs, ActiveId }`，旧格式是单套
 * `{ Preset, BaseUrl, ApiKey, ... }`；两者都归一成多配置文档。
 */
export function parseStoredDocument(raw: unknown, idFactory: () => string): ParsedDocument {
  const record = asRecord(raw)
  if (record === null) {
    return { document: createDefaultDocument(idFactory()), migrated: false }
  }

  if (Array.isArray(record.Configs)) {
    const configs: StoredAiConfig[] = []
    let migrated = false
    for (const item of record.Configs) {
      const entry = asRecord(item)
      if (entry === null) {
        migrated = true
        continue
      }
      if (asString(entry.Id) === '') migrated = true
      configs.push(parseEntry(entry, idFactory))
    }
    const rawActive = typeof record.ActiveId === 'string' ? record.ActiveId : null
    const active =
      rawActive !== null && configs.some((config) => config.Id === rawActive)
        ? rawActive
        : (configs[0]?.Id ?? null)
    if (active !== rawActive) migrated = true
    return { document: { Configs: configs, ActiveId: active }, migrated }
  }

  const legacy = LEGACY_FIELDS.some((field) => field in record)
  if (legacy) {
    const config = parseEntry(record, idFactory)
    return { document: { Configs: [config], ActiveId: config.Id }, migrated: true }
  }

  return { document: createDefaultDocument(idFactory()), migrated: false }
}

/** 未配置 / 待完善（缺模型、缺地址）/ 已保存待检测；检测结果由运行时另行覆盖。 */
export function statusOf(config: StoredAiConfig): AiStatus {
  if (config.ApiKey === '') return 'unconfigured'
  if (config.BaseUrl === '' || config.Model === '') return 'incomplete'
  return 'configured'
}

/** 主题与服务只给遮罩后的 Key；16 位以内全部遮掉，避免短 Key 暴露过多。 */
export function maskSecret(secret: string): string {
  if (secret === '') return ''
  if (secret.length <= 16) return '••••••'
  return `${secret.slice(0, 4)}…${secret.slice(-4)}`
}

/** 判断这次检测针对的是否就是已保存配置（不看 Name / UpdatedAt）。 */
export function configsEqual(left: StoredAiConfig, right: StoredAiConfig): boolean {
  return (
    left.Id === right.Id &&
    left.Preset === right.Preset &&
    left.BaseUrl === right.BaseUrl &&
    left.ModelsUrl === right.ModelsUrl &&
    left.ApiKey === right.ApiKey &&
    left.Model === right.Model
  )
}

/** 模型列表只跟端点、Key 有关；换服务商或地址后旧缓存必须丢弃。 */
export function sameModelsSource(left: StoredAiConfig, right: StoredAiConfig): boolean {
  return (
    left.Preset === right.Preset &&
    left.BaseUrl === right.BaseUrl &&
    left.ModelsUrl === right.ModelsUrl &&
    left.ApiKey === right.ApiKey
  )
}

/** 替换配置的模型缓存，其余字段保持不变。 */
export function withModels(
  config: StoredAiConfig,
  models: readonly string[],
  fetchedAt: string | null,
): StoredAiConfig {
  return { ...config, Models: [...models], ModelsFetchedAt: fetchedAt }
}

/** 尚未检测过的初始运行时信息。 */
export function defaultInfo(status: AiStatus): AiRuntimeInfo {
  return { status, lastCheckedAt: null, latencyMs: null, error: null }
}

/** 转成主题广播 / 摘要用的脱敏条目状态。 */
export function toEntryState(config: StoredAiConfig, info: AiRuntimeInfo): AiConfigEntryState {
  return {
    id: config.Id,
    preset: config.Preset,
    name: config.Name,
    baseUrl: config.BaseUrl,
    modelsUrl: config.ModelsUrl,
    model: config.Model,
    hasApiKey: config.ApiKey !== '',
    keyMasked: maskSecret(config.ApiKey),
    updatedAt: config.UpdatedAt,
    status: info.status,
    lastCheckedAt: info.lastCheckedAt,
    latencyMs: info.latencyMs,
    error: info.error,
  }
}

/** 设置页用的完整条目：额外包含明文 Key 与模型缓存。 */
export function toEntryView(config: StoredAiConfig, info: AiRuntimeInfo): AiConfigEntryView {
  return {
    ...toEntryState(config, info),
    apiKey: config.ApiKey,
    models: [...config.Models],
    modelsFetchedAt: config.ModelsFetchedAt,
  }
}

/** 汇总全部配置为设置页视图。 */
export function toConfigView(
  document: StoredAiDocument,
  infos: ReadonlyMap<string, AiRuntimeInfo>,
): AiConfigView {
  return {
    configs: document.Configs.map((config) =>
      toEntryView(config, infos.get(config.Id) ?? defaultInfo(statusOf(config))),
    ),
    activeId: document.ActiveId,
  }
}

/** 只取当前配置生成广播快照。 */
export function toSnapshot(
  document: StoredAiDocument,
  infos: ReadonlyMap<string, AiRuntimeInfo>,
): AiConfigSnapshot {
  const active =
    document.ActiveId === null
      ? undefined
      : document.Configs.find((config) => config.Id === document.ActiveId)
  return {
    activeId: document.ActiveId,
    active:
      active === undefined
        ? null
        : toEntryState(active, infos.get(active.Id) ?? defaultInfo(statusOf(active))),
  }
}
