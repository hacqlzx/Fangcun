import type { AiChatMessage, AiPresetId, AiUsageMeter } from '@fangcun/contracts'
import type { AiEndpoints } from './config'

/**
 * OpenCode / OpenAI 兼容请求层：模型列表、对话与 Go 订阅额度。
 * 只依赖 fetch 与纯解析函数，单测可以直接调用解析与错误文案。
 */

const USER_AGENT = 'fangcun/0.1.0 (desktop)'
const DEFAULT_MODELS_TIMEOUT_MS = 15_000
const DEFAULT_CHAT_TIMEOUT_MS = 30_000
const DEFAULT_USAGE_TIMEOUT_MS = 10_000

export type AiJsonResult<T> =
  | { readonly ok: true; readonly data: T; readonly ms: number }
  | {
      readonly ok: false
      readonly status: number | null
      readonly message: string
      readonly ms: number
    }

export interface AiCallOptions {
  readonly apiKey: string
  readonly preset: AiPresetId
  readonly signal?: AbortSignal | undefined
  readonly timeoutMs?: number | undefined
}

export interface AiChatCallRequest {
  readonly model: string
  readonly messages: readonly AiChatMessage[]
  readonly temperature?: number | undefined
  /** 仅检测使用；部分推理模型会拒绝 max_tokens，失败时会自动重试。 */
  readonly maxTokens?: number | undefined
  readonly sessionId?: string | undefined
}

export interface AiChatCallResult {
  readonly content: string
  /** 推理模型的思考内容（DeepSeek 的 reasoning_content 等）；只用于诊断空回复。 */
  readonly reasoning: string
  readonly finishReason: string | null
  readonly model: string
  readonly usage: {
    readonly promptTokens: number | null
    readonly completionTokens: number | null
  } | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function truncate(value: string, limit = 240): string {
  const compact = value.replace(/\s+/g, ' ').trim()
  return compact.length <= limit ? compact : `${compact.slice(0, limit)}…`
}

function headers(
  apiKey: string,
  preset: AiPresetId,
  sessionId?: string,
  json = false,
): Record<string, string> {
  const result: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
  }
  if (json) result['Content-Type'] = 'application/json'
  // OpenCode Go 文档要求客户端带稳定会话 id，用于路由与 prompt 缓存。
  if (preset !== 'custom' && sessionId !== undefined && sessionId !== '') {
    result['x-opencode-session'] = sessionId
  }
  return result
}

function errorDetail(body: string): string {
  if (body.trim() === '') return ''
  try {
    const parsed: unknown = JSON.parse(body)
    if (isRecord(parsed)) {
      const nested = isRecord(parsed.error) ? parsed.error : null
      const message =
        (nested !== null && typeof nested.message === 'string' && nested.message) ||
        (typeof parsed.message === 'string' && parsed.message) ||
        ''
      if (message !== '') return truncate(message)
    }
  } catch {
    // 非 JSON 错误体直接截断原文。
  }
  return truncate(body)
}

/** HTTP 状态 → 可行动的中文提示；保留服务端 message 供排查。 */
export function describeHttpError(status: number, body: string): string {
  let base: string
  if (status === 401) base = 'API Key 无效或已过期'
  else if (status === 403) base = '没有权限使用该服务'
  else if (status === 404) base = '接口地址不存在，请检查 Base URL'
  else if (status === 408) base = '请求超时'
  else if (status === 429) base = '请求过于频繁或额度已用尽'
  else if (status >= 500) base = '服务端错误'
  else base = '请求失败'
  const detail = errorDetail(body)
  return detail === '' ? `${base}（HTTP ${status}）` : `${base}（HTTP ${status}）：${detail}`
}

async function requestJson<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<AiJsonResult<T>> {
  const startedAt = Date.now()
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const forwardAbort = () => controller.abort()
  if (signal?.aborted === true) controller.abort()
  else signal?.addEventListener('abort', forwardAbort, { once: true })

  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const text = await response.text()
    const ms = Date.now() - startedAt
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: describeHttpError(response.status, text),
        ms,
      }
    }
    if (text.trim() === '') {
      return { ok: false, status: response.status, message: '服务返回了空响应', ms }
    }
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      return { ok: false, status: response.status, message: '服务返回的不是 JSON', ms }
    }
    return { ok: true, data: data as T, ms }
  } catch (error) {
    const ms = Date.now() - startedAt
    if (timedOut) {
      return { ok: false, status: null, message: `请求超时（${timeoutMs} ms）`, ms }
    }
    if (signal?.aborted === true) {
      return { ok: false, status: null, message: '请求已取消', ms }
    }
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, status: null, message: `网络请求失败：${message}`, ms }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }
}

/** 兼容 `{ data: [...] }`、`{ models: [...] }` 与裸数组，去重后按返回顺序保留。 */
export function parseModelsPayload(payload: unknown): string[] {
  const ids = new Set<string>()
  const collect = (value: unknown): void => {
    if (typeof value === 'string') {
      const id = value.trim()
      if (id !== '') ids.add(id)
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) collect(item)
      return
    }
    if (!isRecord(value)) return
    const candidate = [value.id, value.ID, value.name, value.model].find(
      (item): item is string => typeof item === 'string' && item.trim() !== '',
    )
    if (candidate !== undefined) ids.add(candidate.trim())
  }

  if (Array.isArray(payload)) {
    collect(payload)
  } else if (isRecord(payload)) {
    if (Array.isArray(payload.data)) collect(payload.data)
    else if (Array.isArray(payload.models)) collect(payload.models)
    else if (Array.isArray(payload.items)) collect(payload.items)
  }
  return [...ids]
}

/** 解析 OpenAI 兼容的 choices[0]；兼容字符串 / 数组内容与推理字段。 */
export function parseChatPayload(payload: unknown, fallbackModel: string): AiChatCallResult {
  const record = isRecord(payload) ? payload : {}
  const model =
    typeof record.model === 'string' && record.model.trim() !== '' ? record.model : fallbackModel
  const choices = Array.isArray(record.choices) ? record.choices : []
  const first = isRecord(choices[0]) ? choices[0] : null
  const message = first !== null && isRecord(first.message) ? first.message : null
  const rawContent = message?.content
  let content = ''
  if (typeof rawContent === 'string') {
    content = rawContent
  } else if (Array.isArray(rawContent)) {
    content = rawContent
      .map((part) => {
        if (typeof part === 'string') return part
        return isRecord(part) && typeof part.text === 'string' ? part.text : ''
      })
      .join('')
  } else if (first !== null && typeof first.text === 'string') {
    content = first.text
  }

  const rawReasoning =
    message?.reasoning_content ??
    message?.reasoningContent ??
    message?.reasoning ??
    first?.reasoning_content ??
    first?.reasoning
  let reasoning = ''
  if (typeof rawReasoning === 'string') {
    reasoning = rawReasoning
  } else if (Array.isArray(rawReasoning)) {
    reasoning = rawReasoning
      .map((part) => {
        if (typeof part === 'string') return part
        return isRecord(part) && typeof part.text === 'string' ? part.text : ''
      })
      .join('')
  }

  const finishReason =
    first !== null && typeof first.finish_reason === 'string' ? first.finish_reason : null

  const usageRecord = isRecord(record.usage) ? record.usage : null
  return {
    content,
    reasoning,
    finishReason,
    model,
    usage:
      usageRecord === null
        ? null
        : {
            promptTokens: numberOrNull(usageRecord.prompt_tokens ?? usageRecord.promptTokens),
            completionTokens: numberOrNull(
              usageRecord.completion_tokens ?? usageRecord.completionTokens,
            ),
          },
  }
}

/** Go 额度：rolling / weekly / monthly 三个计量器。 */
export function parseUsagePayload(payload: unknown): AiUsageMeter[] {
  const root = isRecord(payload) ? payload : {}
  const usage = isRecord(root.usage) ? root.usage : root
  const meters: AiUsageMeter[] = []
  const definitions = [
    { id: 'rolling', label: '5 小时' },
    { id: 'weekly', label: '每周' },
    { id: 'monthly', label: '每月' },
  ] as const
  for (const definition of definitions) {
    const raw = usage[definition.id]
    const meter = isRecord(raw) ? raw : null
    if (meter === null) continue
    meters.push({
      id: definition.id,
      label: definition.label,
      percent: numberOrNull(meter.percent),
      status: typeof meter.status === 'string' ? meter.status : '',
      resetsAt: typeof meter.resetsAt === 'string' ? meter.resetsAt : null,
    })
  }
  return meters
}

/** 拉取模型列表；地址为空或列表为空都按失败返回，交给调用方提示。 */
export function fetchModels(
  endpoints: AiEndpoints,
  options: AiCallOptions,
): Promise<AiJsonResult<string[]>> {
  if (endpoints.modelsUrl === '') {
    return Promise.resolve({
      ok: false,
      status: null,
      message: '没有可用的模型列表地址',
      ms: 0,
    })
  }
  return requestJson<unknown>(
    endpoints.modelsUrl,
    { method: 'GET', headers: headers(options.apiKey, options.preset) },
    options.timeoutMs ?? DEFAULT_MODELS_TIMEOUT_MS,
    options.signal,
  ).then((result) => {
    if (!result.ok) return result
    const models = parseModelsPayload(result.data)
    if (models.length === 0) {
      return {
        ok: false as const,
        status: null,
        message: '模型列表为空或格式无法识别',
        ms: result.ms,
      }
    }
    return { ok: true as const, data: models, ms: result.ms }
  })
}

async function postChat(
  endpoints: AiEndpoints,
  options: AiCallOptions,
  request: AiChatCallRequest,
  includeMaxTokens: boolean,
): Promise<AiJsonResult<AiChatCallResult>> {
  if (endpoints.chatUrl === '') {
    return { ok: false, status: null, message: '没有可用的对话地址', ms: 0 }
  }
  const body: Record<string, unknown> = {
    model: request.model,
    messages: request.messages,
    stream: false,
  }
  if (request.temperature !== undefined) body.temperature = request.temperature
  if (includeMaxTokens && request.maxTokens !== undefined) body.max_tokens = request.maxTokens

  const result = await requestJson<unknown>(
    endpoints.chatUrl,
    {
      method: 'POST',
      headers: headers(options.apiKey, options.preset, request.sessionId, true),
      body: JSON.stringify(body),
    },
    options.timeoutMs ?? DEFAULT_CHAT_TIMEOUT_MS,
    options.signal,
  )
  if (!result.ok) return result
  return {
    ok: true,
    data: parseChatPayload(result.data, request.model),
    ms: result.ms,
  }
}

/** 对话请求；带 max_tokens 被 400 拒绝时去掉它重试一次。 */
export async function chatCompletion(
  endpoints: AiEndpoints,
  options: AiCallOptions,
  request: AiChatCallRequest,
): Promise<AiJsonResult<AiChatCallResult>> {
  const first = await postChat(endpoints, options, request, true)
  if (
    first.ok ||
    request.maxTokens === undefined ||
    first.status !== 400 ||
    !/max_tokens/i.test(first.message)
  ) {
    return first
  }
  return postChat(endpoints, options, request, false)
}

/** 拉取 Go 订阅额度；不支持额度查询的服务直接返回失败而非抛错。 */
export function fetchUsage(
  endpoints: AiEndpoints,
  options: AiCallOptions,
): Promise<AiJsonResult<AiUsageMeter[]>> {
  if (endpoints.usageUrl === null) {
    return Promise.resolve({
      ok: false,
      status: null,
      message: '该服务不提供额度查询',
      ms: 0,
    })
  }
  return requestJson<unknown>(
    endpoints.usageUrl,
    { method: 'GET', headers: headers(options.apiKey, options.preset) },
    options.timeoutMs ?? DEFAULT_USAGE_TIMEOUT_MS,
    options.signal,
  ).then((result) => {
    if (!result.ok) return result
    return { ok: true as const, data: parseUsagePayload(result.data), ms: result.ms }
  })
}
