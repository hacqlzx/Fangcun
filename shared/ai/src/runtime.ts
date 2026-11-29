/**
 * AI 配置运行时：多套配置的读写、检测编排、状态广播与对话代理。
 * 明文 Key 按用户选择落盘，广播与服务 `get` 只返回当前配置的遮罩状态。
 */

import { randomUUID } from 'node:crypto'
import {
  type AiChatRequest,
  type AiChatResponse,
  type AiCheck,
  type AiConfigDraft,
  type AiConfigSnapshot,
  type AiConfigView,
  type AiModelsResult,
  type AiMutationResult,
  type AiSaveResult,
  type AiTestReport,
  type AiUsageMeter,
  busError,
} from '@fangcun/contracts'
import { readConfig, writeConfig } from '@fangcun/platform'
import { chatCompletion, fetchModels, fetchUsage } from './client'
import {
  AI_CONFIG_FILE,
  type AiRuntimeInfo,
  buildStoredConfig,
  configsEqual,
  defaultInfo,
  normalizeModels,
  parseStoredDocument,
  resolveEndpoints,
  type StoredAiConfig,
  type StoredAiDocument,
  sameModelsSource,
  statusOf,
  toConfigView,
  toSnapshot,
  withModels,
} from './config'

const DETECT_PROMPT = '只回复 pong 这两个字母，不要解释。'
const SERVICE_CHAT_TIMEOUT_MS = 25_000

function newId(): string {
  return randomUUID().replace(/-/g, '')
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function shorten(value: string, limit = 80): string {
  const compact = value.replace(/\s+/g, ' ').trim()
  return compact.length <= limit ? compact : `${compact.slice(0, limit)}…`
}

function describeUsage(meters: readonly AiUsageMeter[]): string {
  if (meters.length === 0) return '未返回额度信息'
  return meters
    .map((meter) =>
      meter.percent === null
        ? `${meter.label} ${meter.status || '未知'}`
        : `${meter.label} ${meter.percent}%`,
    )
    .join(' · ')
}

/**
 * 保存时决定模型缓存：表单带了检测结果就用表单；否则沿用同端点、同 Key 的旧缓存。
 * 端点一旦变化，旧列表必然失效，直接清空。
 */
function modelsForSave(
  draft: AiConfigDraft,
  existing: StoredAiConfig | undefined,
  config: StoredAiConfig,
): { models: readonly string[]; fetchedAt: string | null } {
  if (draft.models !== undefined) {
    return {
      models: normalizeModels(draft.models),
      fetchedAt: draft.modelsFetchedAt ?? null,
    }
  }
  if (existing === undefined || !sameModelsSource(existing, config)) {
    return { models: [], fetchedAt: null }
  }
  return { models: existing.Models, fetchedAt: existing.ModelsFetchedAt }
}

/** 运行时依赖注入：广播、日志与时钟，便于单测替换。 */
export interface AiRuntimeOptions {
  readonly publish: (snapshot: AiConfigSnapshot) => void
  readonly logger?: (message: string, detail?: unknown) => void
  readonly now?: () => Date
}

/**
 * AI 配置运行时：负责多套配置的读写、检测编排、状态广播与对话代理。
 * 明文 Key 按用户选择落盘；广播与服务 `get` 只返回当前配置的遮罩状态。
 */
export class AiRuntime {
  private document: StoredAiDocument
  private readonly infos: Map<string, AiRuntimeInfo>

  private readonly publish: (snapshot: AiConfigSnapshot) => void
  private readonly logger: (message: string, detail?: unknown) => void
  private readonly now: () => Date
  /** 未显式传 sessionId 的功能包共用一个稳定会话，便于 OpenCode 做缓存与路由。 */
  private readonly defaultSessionId = `fangcun-${randomUUID()}`

  constructor(
    document: StoredAiDocument,
    infos: Map<string, AiRuntimeInfo>,
    options: AiRuntimeOptions,
  ) {
    const activeId =
      document.ActiveId !== null &&
      document.Configs.some((config) => config.Id === document.ActiveId)
        ? document.ActiveId
        : (document.Configs[0]?.Id ?? null)
    this.document = { Configs: document.Configs, ActiveId: activeId }
    this.infos = infos
    this.publish = options.publish
    this.logger = options.logger ?? (() => undefined)
    this.now = options.now ?? (() => new Date())
  }

  /** 读取磁盘配置并完成旧单配置迁移；迁移写盘失败只记日志。 */
  static async load(options: AiRuntimeOptions): Promise<AiRuntime> {
    const raw = await readConfig<unknown>(AI_CONFIG_FILE, null)
    const { document, migrated } = parseStoredDocument(raw, newId)
    const infos = new Map<string, AiRuntimeInfo>()
    for (const config of document.Configs) {
      infos.set(config.Id, defaultInfo(statusOf(config)))
    }
    if (migrated) {
      try {
        await writeConfig(AI_CONFIG_FILE, document)
      } catch (error) {
        options.logger?.('AI 旧配置迁移写入失败', { message: messageOf(error) })
      }
    }
    return new AiRuntime(document, infos, options)
  }

  private activeConfig(): StoredAiConfig | undefined {
    return this.document.ActiveId === null
      ? undefined
      : this.document.Configs.find((config) => config.Id === this.document.ActiveId)
  }

  private configById(id: string): StoredAiConfig | undefined {
    return this.document.Configs.find((config) => config.Id === id)
  }

  /** 设置页视图包含明文 Key，只走固定 IPC，不进入总线。 */
  view(): AiConfigView {
    return toConfigView(this.document, this.infos)
  }

  /** 广播快照只含当前配置的脱敏状态。 */
  snapshot(): AiConfigSnapshot {
    return toSnapshot(this.document, this.infos)
  }

  /** 启动时补发一次保留状态，晚订阅的模块也能拿到当前配置。 */
  announce(): void {
    this.publish(this.snapshot())
  }

  private publishIfActive(id: string): void {
    if (this.document.ActiveId === id) this.publish(this.snapshot())
  }

  private async persist(next: StoredAiDocument): Promise<string | null> {
    try {
      await writeConfig(AI_CONFIG_FILE, next)
      return null
    } catch (error) {
      const message = messageOf(error)
      this.logger('AI 配置写入失败', { message })
      return `保存失败：${message}`
    }
  }

  /** 保存草稿并处理模型缓存；只有新建且完整的配置才自动设为当前。 */
  async save(draft: AiConfigDraft): Promise<AiSaveResult> {
    const now = this.now().toISOString()
    const existing =
      draft.id === '' ? undefined : this.document.Configs.find((config) => config.Id === draft.id)
    const id = existing?.Id ?? newId()
    const built = buildStoredConfig(draft, id, now, this.document.Configs)
    if (!built.ok) return { ok: false, message: built.message }

    const cached = modelsForSave(draft, existing, built.config)
    const config = withModels(built.config, cached.models, cached.fetchedAt)
    const configs =
      existing === undefined
        ? [...this.document.Configs, config]
        : this.document.Configs.map((item) => (item.Id === id ? config : item))
    // 新建配置：完整（Key + 模型）才自动设为当前，避免新空配置把正在用的配置顶掉；
    // 如果当前还没有任何配置，则即使不完整也先占位。编辑旧配置不改变当前选择。
    const canActivateNew = statusOf(config) === 'configured'
    let activeId = this.document.ActiveId
    if (existing === undefined && (activeId === null || canActivateNew)) {
      activeId = id
    }
    const next: StoredAiDocument = { Configs: configs, ActiveId: activeId }

    const failure = await this.persist(next)
    if (failure !== null) return { ok: false, message: failure }

    this.document = next
    this.infos.set(id, defaultInfo(statusOf(config)))
    this.publish(this.snapshot())
    return { ok: true, view: this.view(), savedId: id }
  }

  async activate(id: string): Promise<AiMutationResult> {
    if (this.configById(id) === undefined) {
      return { ok: false, message: '配置不存在，可能已被删除。' }
    }
    if (this.document.ActiveId === id) {
      return { ok: true, view: this.view() }
    }
    const next: StoredAiDocument = { Configs: this.document.Configs, ActiveId: id }
    const failure = await this.persist(next)
    if (failure !== null) return { ok: false, message: failure }
    this.document = next
    this.publish(this.snapshot())
    return { ok: true, view: this.view() }
  }

  async delete(id: string): Promise<AiMutationResult> {
    if (this.configById(id) === undefined) {
      return { ok: false, message: '配置不存在，可能已被删除。' }
    }
    const configs = this.document.Configs.filter((config) => config.Id !== id)
    const activeId =
      this.document.ActiveId === id ? (configs[0]?.Id ?? null) : this.document.ActiveId
    const next: StoredAiDocument = { Configs: configs, ActiveId: activeId }
    const failure = await this.persist(next)
    if (failure !== null) return { ok: false, message: failure }
    this.document = next
    this.infos.delete(id)
    this.publish(this.snapshot())
    return { ok: true, view: this.view() }
  }

  /**
   * 把检测到的模型列表补进已保存配置。只有端点与 Key 都没变时才写入，
   * 避免把未保存草稿的列表缓存到另一套配置上。
   */
  private async cacheModels(
    config: StoredAiConfig,
    models: readonly string[],
    fetchedAt: string | null,
  ): Promise<boolean> {
    if (models.length === 0 || fetchedAt === null) return false
    const current = this.configById(config.Id)
    if (current === undefined || !sameModelsSource(current, config)) return false
    const next: StoredAiDocument = {
      Configs: this.document.Configs.map((item) =>
        item.Id === current.Id ? withModels(item, models, fetchedAt) : item,
      ),
      ActiveId: this.document.ActiveId,
    }
    const failure = await this.persist(next)
    if (failure !== null) return false
    this.document = next
    return true
  }

  /** 只刷新模型列表；失败时保留旧缓存，不回写检测状态，也不广播快照。 */
  async refreshModels(id: string): Promise<AiModelsResult> {
    const config = this.configById(id)
    if (config === undefined) {
      return {
        ok: false,
        id,
        models: [],
        fetchedAt: null,
        message: '配置不存在，可能已被删除。',
      }
    }
    if (config.ApiKey === '') {
      return {
        ok: false,
        id,
        models: [...config.Models],
        fetchedAt: config.ModelsFetchedAt,
        message: '请先填写 API Key',
      }
    }

    const endpoints = resolveEndpoints(config.Preset, config.BaseUrl, config.ModelsUrl)
    const result = await fetchModels(endpoints, {
      apiKey: config.ApiKey,
      preset: config.Preset,
    })
    if (!result.ok) {
      return {
        ok: false,
        id,
        models: [...config.Models],
        fetchedAt: config.ModelsFetchedAt,
        message: result.message,
      }
    }

    const models = normalizeModels(result.data)
    if (models.length === 0) {
      return {
        ok: false,
        id,
        models: [...config.Models],
        fetchedAt: config.ModelsFetchedAt,
        message: '服务未返回模型列表',
      }
    }

    // 请求期间如果用户保存了新的端点或 Key，旧列表不再可信。
    const current = this.configById(id)
    if (current === undefined || !sameModelsSource(current, config)) {
      return {
        ok: false,
        id,
        models: current === undefined ? [] : [...current.Models],
        fetchedAt: current?.ModelsFetchedAt ?? null,
        message: '配置在刷新期间已变更，请重新获取。',
      }
    }

    const fetchedAt = this.now().toISOString()
    const next: StoredAiDocument = {
      Configs: this.document.Configs.map((item) =>
        item.Id === id ? withModels(item, models, fetchedAt) : item,
      ),
      ActiveId: this.document.ActiveId,
    }
    const failure = await this.persist(next)
    if (failure !== null) {
      return {
        ok: false,
        id,
        models: [...current.Models],
        fetchedAt: current.ModelsFetchedAt,
        message: failure,
      }
    }
    this.document = next
    return { ok: true, id, models, fetchedAt }
  }

  /**
   * 依次检测模型列表、对话与（Go）订阅额度。
   * 只有对话成功才算整体通过；模型列表缺失不会阻止自定义中转站使用。
   * 只有检测的是已保存配置时才更新状态；非当前配置只更新设置页数据，不广播。
   */
  async test(draft: AiConfigDraft): Promise<AiTestReport> {
    const checkedAt = this.now().toISOString()
    const existing = draft.id === '' ? undefined : this.configById(draft.id)
    const built = buildStoredConfig(
      draft,
      existing?.Id ?? draft.id,
      checkedAt,
      this.document.Configs,
    )
    if (!built.ok) {
      return {
        ok: false,
        saved: false,
        checkedAt,
        preset: draft.preset,
        baseUrl: draft.baseUrl,
        model: draft.model,
        checks: [{ id: 'chat', label: '配置检查', ok: false, ms: 0, detail: built.message }],
        models: [],
        usage: [],
        latencyMs: null,
        message: built.message,
      }
    }

    const config = built.config
    if (config.ApiKey === '') {
      const message = '请先填写 API Key'
      return {
        ok: false,
        saved: false,
        checkedAt,
        preset: config.Preset,
        baseUrl: config.BaseUrl,
        model: config.Model,
        checks: [{ id: 'models', label: '配置检查', ok: false, ms: 0, detail: message }],
        models: [],
        usage: [],
        latencyMs: null,
        message,
      }
    }

    const endpoints = resolveEndpoints(config.Preset, config.BaseUrl, config.ModelsUrl)
    const options = { apiKey: config.ApiKey, preset: config.Preset }
    const checks: AiCheck[] = []

    const modelsResult = await fetchModels(endpoints, options)
    const models = modelsResult.ok ? normalizeModels(modelsResult.data) : []
    const modelsFetchedAt = modelsResult.ok && models.length > 0 ? this.now().toISOString() : null
    if (modelsFetchedAt !== null) {
      await this.cacheModels(config, models, modelsFetchedAt)
    }
    checks.push({
      id: 'models',
      label: '模型列表',
      ok: modelsResult.ok,
      ms: modelsResult.ms,
      detail: modelsResult.ok ? `获取到 ${models.length} 个模型` : modelsResult.message,
    })

    const model = config.Model === '' ? (models[0] ?? '') : config.Model
    let chatOk = false
    let latencyMs: number | null = null
    let chatDetail = ''
    if (model === '') {
      chatDetail = '没有可用模型，请先获取模型列表或手动填写模型名'
      checks.push({ id: 'chat', label: '对话请求', ok: false, ms: 0, detail: chatDetail })
    } else {
      // 检测不设 max_tokens：deepseek 等推理模型会把小额输出额度全用在思考上，
      // HTTP 200 但最终 content 为空；提示只要求回 pong，不设上限的成本也很低。
      const chat = await chatCompletion(endpoints, options, {
        model,
        messages: [{ role: 'user', content: DETECT_PROMPT }],
        sessionId: `fangcun-detect-${randomUUID()}`,
      })
      latencyMs = chat.ms
      if (chat.ok) {
        const content = chat.data.content.trim()
        const reasoning = chat.data.reasoning.trim()
        const finish = chat.data.finishReason ?? '未知'
        if (content !== '') {
          chatOk = true
          chatDetail = `返回「${shorten(content)}」`
        } else if (reasoning !== '') {
          chatDetail = `模型只返回了推理内容，未给出最终答复（finish_reason: ${finish}）`
        } else {
          chatDetail = `服务返回了空内容（finish_reason: ${finish}）`
        }
      } else {
        chatDetail = chat.message
      }
      checks.push({ id: 'chat', label: '对话请求', ok: chatOk, ms: chat.ms, detail: chatDetail })
    }

    const usage: AiUsageMeter[] = []
    if (endpoints.usageUrl !== null) {
      const usageResult = await fetchUsage(endpoints, options)
      if (usageResult.ok) {
        usage.push(...usageResult.data)
        checks.push({
          id: 'usage',
          label: '订阅额度',
          ok: true,
          ms: usageResult.ms,
          detail: describeUsage(usageResult.data),
        })
      } else {
        checks.push({
          id: 'usage',
          label: '订阅额度',
          ok: false,
          ms: usageResult.ms,
          detail: usageResult.message,
        })
      }
    }

    const ok = chatOk
    const message = ok
      ? `连接正常 · ${model} · ${latencyMs ?? 0} ms`
      : chatDetail === ''
        ? '连接失败'
        : `连接失败：${chatDetail}`
    const saved = existing !== undefined && configsEqual(config, existing) && config.Model !== ''

    if (saved) {
      this.infos.set(config.Id, {
        status: ok ? 'ok' : 'error',
        lastCheckedAt: checkedAt,
        latencyMs,
        error: ok ? null : message,
      })
      this.publishIfActive(config.Id)
    }

    return {
      ok,
      saved,
      checkedAt,
      preset: config.Preset,
      baseUrl: config.BaseUrl,
      model,
      checks,
      models,
      usage,
      latencyMs,
      message,
    }
  }

  /** 给功能包的对话代理；Key 与端点解析都留在主进程。 */
  async chat(request: AiChatRequest, signal: AbortSignal): Promise<AiChatResponse> {
    const config =
      request.configId === undefined || request.configId === ''
        ? this.activeConfig()
        : this.configById(request.configId)
    if (config === undefined) {
      throw busError('service_unavailable', 'AI 服务未配置：请先在设置页保存一套配置')
    }
    if (config.ApiKey === '') {
      throw busError('service_unavailable', 'AI 服务未配置：请先在设置页填写 API Key')
    }
    const model = (request.model ?? config.Model).trim()
    if (model === '') {
      throw busError('service_unavailable', 'AI 服务未选择默认模型')
    }
    const endpoints = resolveEndpoints(config.Preset, config.BaseUrl, config.ModelsUrl)
    const result = await chatCompletion(
      endpoints,
      {
        apiKey: config.ApiKey,
        preset: config.Preset,
        signal,
        timeoutMs: SERVICE_CHAT_TIMEOUT_MS,
      },
      {
        model,
        messages: request.messages,
        ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
        sessionId: request.sessionId ?? this.defaultSessionId,
      },
    )
    if (!result.ok) throw busError('provider_error', result.message)
    return {
      content: result.data.content,
      model: result.data.model,
      latencyMs: result.ms,
      usage: result.data.usage,
    }
  }
}
