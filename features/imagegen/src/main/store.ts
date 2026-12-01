/** 生图配置与历史的纯函数层：磁盘格式归一、目录命名与协议地址生成。 */

import {
  IMAGEGEN_DEFAULT_MODEL,
  IMAGEGEN_DEFAULT_SIZE,
  IMAGEGEN_MAX_COUNT,
  IMAGEGEN_MAX_HISTORY,
  IMAGEGEN_MAX_REFERENCES,
  type ImagegenConfig,
  type ImagegenGeneration,
} from '@fangcun/contracts'

/** 生图设置与历史分别落盘，历史只存元数据，图片文件独立保存。 */
export const IMAGEGEN_CONFIG_FILE = 'imagegen.local.json'
export const IMAGEGEN_HISTORY_FILE = 'imagegen.history.json'

/** 磁盘上的设置；字段用 PascalCase 与其他功能配置文件保持一致。 */
export interface StoredImagegenConfig {
  /** 空串表示使用 AI 服务里的「当前」配置。 */
  readonly AiConfigId: string
  readonly Model: string
  readonly Size: string
  readonly Quality: string
  /** 是否请求透明背景；仅部分模型支持。 */
  readonly Background: boolean
  /** 手动改 W/H 时是否对齐到 16 的倍数。 */
  readonly Align16: boolean
  readonly Count: number
  readonly SaveDir: string
  readonly PromptHistory: readonly string[]
}

export interface StoredImageFile {
  readonly Path: string
  readonly Mime: string
}

/** 历史里的参考图：文件随本次生成目录保存，记录名称与磁盘位置。 */
export interface StoredReference {
  readonly Path: string
  readonly Mime: string
  readonly Name: string
}

export interface StoredGeneration {
  readonly Id: string
  readonly Prompt: string
  readonly RevisedPrompt: string | null
  readonly Model: string
  readonly Size: string
  readonly Quality: string
  readonly Background: boolean
  readonly Align16: boolean
  /** 用户请求的张数；Files 长度是服务端实际返回的张数。 */
  readonly RequestedCount: number
  readonly References: readonly StoredReference[]
  readonly Files: readonly StoredImageFile[]
  /** 服务端返回耗时；旧历史没有该字段时为 null。 */
  readonly LatencyMs: number | null
  readonly CreatedAt: string
}

export interface StoredHistory {
  readonly Items: readonly StoredGeneration[]
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function countOf(value: unknown): number {
  const count = typeof value === 'number' ? Math.trunc(value) : Number.NaN
  if (!Number.isFinite(count)) return 1
  return Math.min(Math.max(count, 1), IMAGEGEN_MAX_COUNT)
}

function normalizePrompts(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const prompts: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const prompt = asString(item)
    if (prompt === '' || seen.has(prompt)) continue
    seen.add(prompt)
    prompts.push(prompt)
    if (prompts.length >= 20) break
  }
  return prompts
}

/** 读取设置并容忍缺字段 / 损坏内容；文件不存在时用默认值。 */
export function parseConfig(raw: unknown, defaultSaveDir: string): StoredImagegenConfig {
  const record = asRecord(raw)
  if (record === null) {
    return {
      AiConfigId: '',
      Model: IMAGEGEN_DEFAULT_MODEL,
      Size: IMAGEGEN_DEFAULT_SIZE,
      Quality: '',
      Background: false,
      Align16: true,
      Count: 1,
      SaveDir: defaultSaveDir,
      PromptHistory: [],
    }
  }
  return {
    AiConfigId: asString(record.AiConfigId),
    Model: asString(record.Model) || IMAGEGEN_DEFAULT_MODEL,
    // Size / Quality 允许空串（表示不指定），只有字段类型不对时才回落默认。
    Size: typeof record.Size === 'string' ? asString(record.Size) : IMAGEGEN_DEFAULT_SIZE,
    Quality: typeof record.Quality === 'string' ? asString(record.Quality) : '',
    Background: record.Background === true,
    Align16: record.Align16 !== false,
    Count: countOf(record.Count),
    SaveDir: asString(record.SaveDir) || defaultSaveDir,
    PromptHistory: normalizePrompts(record.PromptHistory),
  }
}

function readFiles(raw: unknown): StoredImageFile[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const files: StoredImageFile[] = []
  for (const item of raw) {
    const record = asRecord(item)
    if (record === null) return null
    const path = asString(record.Path)
    if (path === '') return null
    const mime = asString(record.Mime)
    files.push({ Path: path, Mime: mime.startsWith('image/') ? mime : 'image/png' })
  }
  return files
}

/** 参考图是补充信息，损坏的单条跳过即可，不连累整条历史。 */
function readReferences(raw: unknown): StoredReference[] {
  if (!Array.isArray(raw)) return []
  const references: StoredReference[] = []
  for (const item of raw) {
    const record = asRecord(item)
    if (record === null) continue
    const path = asString(record.Path)
    if (path === '') continue
    const mime = asString(record.Mime)
    references.push({
      Path: path,
      Mime: mime.startsWith('image/') ? mime : 'image/png',
      Name: asString(record.Name) || `参考图 ${references.length + 1}`,
    })
    if (references.length >= IMAGEGEN_MAX_REFERENCES) break
  }
  return references
}

function readGeneration(raw: unknown): StoredGeneration | null {
  const record = asRecord(raw)
  if (record === null) return null
  const id = asString(record.Id)
  const prompt = asString(record.Prompt)
  const createdAt = asString(record.CreatedAt)
  const files = readFiles(record.Files)
  if (id === '' || prompt === '' || createdAt === '' || files === null) return null
  const revised = asString(record.RevisedPrompt)
  const latency =
    typeof record.LatencyMs === 'number' && record.LatencyMs >= 0 ? record.LatencyMs : null
  // 旧记录没有请求张数，按实际返回张数补上。
  const requestedCount =
    typeof record.RequestedCount === 'number' ? countOf(record.RequestedCount) : files.length
  return {
    Id: id,
    Prompt: prompt,
    RevisedPrompt: revised === '' ? null : revised,
    Model: asString(record.Model),
    Size: asString(record.Size),
    Quality: asString(record.Quality),
    Background: record.Background === true,
    Align16: record.Align16 !== false,
    RequestedCount: requestedCount,
    References: readReferences(record.References),
    Files: files,
    LatencyMs: latency,
    CreatedAt: createdAt,
  }
}

/** 历史按新到旧读取；损坏条目跳过，最多保留 IMAGEGEN_MAX_HISTORY 条。 */
export function parseHistory(raw: unknown): StoredHistory {
  const record = asRecord(raw)
  if (record === null || !Array.isArray(record.Items)) return { Items: [] }
  const items: StoredGeneration[] = []
  for (const entry of record.Items) {
    const item = readGeneration(entry)
    if (item === null) continue
    items.push(item)
    if (items.length >= IMAGEGEN_MAX_HISTORY) break
  }
  return { Items: items }
}

/** 合并用户可编辑字段；保存目录为空时回落到默认目录。 */
export function mergeConfig(
  current: StoredImagegenConfig,
  input: {
    readonly aiConfigId: string
    readonly model: string
    readonly size: string
    readonly quality: string
    readonly background: boolean
    readonly align16: boolean
    readonly count: number
    readonly saveDir: string
  },
  defaultSaveDir: string,
): StoredImagegenConfig {
  return {
    AiConfigId: input.aiConfigId.trim(),
    Model: input.model.trim() || current.Model || IMAGEGEN_DEFAULT_MODEL,
    Size: input.size.trim(),
    Quality: input.quality.trim(),
    Background: input.background,
    Align16: input.align16,
    Count: countOf(input.count),
    SaveDir: input.saveDir.trim() || defaultSaveDir,
    PromptHistory: current.PromptHistory,
  }
}

/** 把最近使用的提示词放到最前并去重，最多保留 20 条。 */
export function appendPrompt(history: readonly string[], prompt: string): string[] {
  const value = prompt.trim()
  if (value === '') return [...history]
  return [value, ...history.filter((item) => item !== value)].slice(0, 20)
}

/** 新生成排在最前；只保留元数据，磁盘上的图片文件不随历史裁剪删除。 */
export function appendGeneration(history: StoredHistory, item: StoredGeneration): StoredHistory {
  return { Items: [item, ...history.Items].slice(0, IMAGEGEN_MAX_HISTORY) }
}

/** 磁盘图片扩展名；未知类型按 png 处理。 */
export function extensionForMime(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/gif') return 'gif'
  if (mime === 'image/avif') return 'avif'
  return 'png'
}

/** 每次生成单独一个目录，方便在文件管理器里整组查看。 */
export function generationDirectoryName(now: Date, id: string): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `${stamp}-${time}-${id}`
}

/** 渲染层只能拿到协议地址；真实磁盘路径留在主进程。 */
export function imageUrl(id: string, index: number): string {
  return `fangcun-image://media/${encodeURIComponent(id)}/${index}`
}

/** 参考图与结果图分开走协议路径，避免和结果图索引混淆。 */
export function referenceUrl(id: string, index: number): string {
  return `fangcun-image://reference/${encodeURIComponent(id)}/${index}`
}

/** 磁盘设置 → 页面视图。 */
export function toConfig(config: StoredImagegenConfig): ImagegenConfig {
  return {
    aiConfigId: config.AiConfigId,
    model: config.Model,
    size: config.Size,
    quality: config.Quality,
    background: config.Background,
    align16: config.Align16,
    count: config.Count,
    saveDir: config.SaveDir,
    promptHistory: [...config.PromptHistory],
  }
}

/** 磁盘历史 → 页面视图，图片只暴露协议地址。 */
export function toGeneration(item: StoredGeneration): ImagegenGeneration {
  return {
    id: item.Id,
    prompt: item.Prompt,
    revisedPrompt: item.RevisedPrompt,
    model: item.Model,
    size: item.Size,
    quality: item.Quality,
    background: item.Background,
    align16: item.Align16,
    count: item.Files.length,
    requestedCount: item.RequestedCount,
    references: item.References.map((reference, index) => ({
      index,
      name: reference.Name,
      mime: reference.Mime,
      url: referenceUrl(item.Id, index),
    })),
    latencyMs: item.LatencyMs,
    createdAt: item.CreatedAt,
    images: item.Files.map((_, index) => ({ index, url: imageUrl(item.Id, index) })),
  }
}

/** 磁盘历史 → 页面视图列表。 */
export function toHistory(history: StoredHistory) {
  return { items: history.Items.map(toGeneration) }
}
