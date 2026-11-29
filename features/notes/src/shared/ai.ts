/** 笔记 AI 辅助：配置提示、对话裁剪、文档解析与状态胶囊。 */

import {
  type AiChatMessage,
  type AiConfigSnapshot,
  type AiStatus,
  aiPresetMeta,
  type ServiceAvailability,
} from '@fangcun/contracts'

export type AiIndicatorTone = 'ok' | 'warn' | 'bad' | 'muted'

export interface AiIndicator {
  readonly tone: AiIndicatorTone
  readonly value: string
  readonly detail: string
}

export type AiSummaryStatus = 'loading' | 'done' | 'error'

export interface AiSummaryState {
  readonly title: string
  readonly status: AiSummaryStatus
  readonly content: string
  readonly error: string
  readonly model: string
  readonly truncated: boolean
}

export interface GeneratedDocument {
  readonly title: string
  readonly body: string
}

const aiStatusLabels: Record<AiStatus, string> = {
  unconfigured: '未配置',
  incomplete: '配置未完成',
  configured: '已保存，尚未检测',
  ok: '检测通过',
  error: '检测失败',
}

/** 写作对话的系统提示。 */
export const aiChatSystemPrompt =
  '你是方寸笔记的 AI 写作助手，负责把用户的想法直接写成可保存的笔记。如果用户明确要求生成文档，且主题已经足够清楚，就直接输出完整文档，不要为了确认而反复追问。只有主题、读者或结构确实不清楚时，才用最多两个问题澄清；当用户说“你决定”“都可以”时立即生成，不要再问。文档第一行必须是一级标题（# 标题），正文使用 Markdown（小标题、列表、表格等），不要输出解释、前后缀或代码围栏。不要编造用户没有提供的事实。'

/** 要求模型把对话整理成完整文档的指令。 */
export const aiGenerateDocumentPrompt =
  '请根据以上对话，直接生成一篇完整的中文文档。第一行用一级标题（# 标题）作为文档标题，正文使用 Markdown（小标题、列表、表格等），不要输出任何解释、前后缀或代码围栏，只输出文档本身。'

/** 把 AI 配置状态翻译成可操作的提示；配置可用时返回 null。 */
export function aiConfigProblem(
  serviceStatus: ServiceAvailability,
  snapshot: AiConfigSnapshot | null,
  readError: string | null,
): string | null {
  if (serviceStatus === 'unavailable') {
    return '基座的 AI 配置服务不可用，请完整重启应用后再试。'
  }
  if (snapshot === null) {
    return readError === null ? 'AI 配置还在读取中，请稍后再试。' : `AI 配置读取失败：${readError}`
  }
  const active = snapshot.active
  if (active === null) {
    return '还没有可用的 AI 配置。请到「设置 → AI 服务」添加并启用一套配置。'
  }
  if (active.status === 'incomplete' || active.status === 'unconfigured') {
    return '当前 AI 配置还不完整，请到「设置 → AI 服务」补全后重试。'
  }
  if (active.model.trim() === '') {
    return '当前 AI 配置还没有选择模型，请到设置里选择模型后重试。'
  }
  return null
}

/** 截取最近 12 条、总量 16,000 字的对话，控制请求体积。 */
export function chatHistoryForRequest(messages: readonly AiChatMessage[]): AiChatMessage[] {
  const result: AiChatMessage[] = []
  let characters = 0
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message === undefined) continue
    if (result.length >= 12) break
    const content = message.content.slice(0, 6_000)
    if (result.length > 0 && characters + content.length > 16_000) break
    result.unshift({ role: message.role, content })
    characters += content.length
  }
  return result
}

/** 从 AI 回复中拆出一级标题与正文；没有标题时使用默认标题。 */
export function parseGeneratedDocument(markdown: string): GeneratedDocument {
  let text = markdown.trim()
  const fenced = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i.exec(text)
  if (fenced?.[1] !== undefined) text = fenced[1].trim()
  const lines = text.split(/\r?\n/)
  let start = 0
  let title = 'AI 生成文档'
  const headingIndex = lines.slice(0, 4).findIndex((line) => /^#\s+\S/.test(line.trim()))
  if (headingIndex >= 0) {
    const heading = /^#\s+(.+?)\s*$/.exec(lines[headingIndex]?.trim() ?? '')
    if (heading?.[1] !== undefined) {
      title = heading[1].replace(/[*_`]/g, '').trim().slice(0, 80) || title
      start = headingIndex + 1
    }
  }
  while (start < lines.length && (lines[start] ?? '').trim() === '') start += 1
  return { title, body: lines.slice(start).join('\n').trim() }
}

/** AI 回复是否已经是一篇完整文档，而不是普通对话。 */
export function looksLikeGeneratedDocument(markdown: string): boolean {
  const text = markdown.trim()
  if (text.length < 80) return false
  const outsideFences = text.replace(/```[\s\S]*?```/g, '')
  return /^#\s+\S/m.test(outsideFences)
}

/** 用户是否明确要求生成一篇文档 / 笔记。 */
export function wantsDocumentNote(content: string): boolean {
  const compact = content.replace(/\s+/g, '')
  return /(生成|新建|写|起草|整理|创建|制定|做|输出|列)(一份|一个|一篇|一次|份|个|篇|张)?[^。！？!?]{0,20}(文档|笔记|计划|方案|报告|纪要|清单|周报|PRD|需求)/i.test(
    compact,
  )
}

/** 文档消息的纯文本摘要，用于对话里的文档卡。 */
export function previewGeneratedDocument(markdown: string): string {
  const { body } = parseGeneratedDocument(markdown)
  const text = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/[*_`>#]/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .slice(0, 3)
    .join(' · ')
  return text.slice(0, 160)
}

/** 生成页头 AI 状态胶囊的文案与颜色。 */
export function aiIndicatorOf(
  serviceStatus: ServiceAvailability,
  snapshot: AiConfigSnapshot | null,
  readError: string | null,
): AiIndicator {
  if (serviceStatus === 'unavailable') {
    return {
      tone: 'bad',
      value: '服务不可用',
      detail: '基座的 AI 配置服务不可用。请确认主进程已启动，或重启应用后再试。',
    }
  }

  if (snapshot !== null) {
    const active = snapshot.active
    if (active !== null) {
      const preset = aiPresetMeta[active.preset]
      const name = active.name.trim() || preset.label
      const model = active.model.trim()
      const detail = [
        name === preset.label ? name : `${name} · ${preset.label}`,
        `模型：${model || '未选择'}`,
        `状态：${aiStatusLabels[active.status]}`,
        active.baseUrl.trim() === '' ? '' : `接口：${active.baseUrl}`,
        active.error ?? '',
        readError ?? '',
      ]
        .filter((line) => line !== '')
        .join('\n')

      if (active.status === 'ok') {
        return { tone: 'ok', value: model || name, detail }
      }
      if (active.status === 'error') {
        return { tone: 'bad', value: '连接异常', detail }
      }
      if (active.status === 'unconfigured') {
        return { tone: 'warn', value: '未配置', detail }
      }
      if (active.status === 'incomplete') {
        return { tone: 'warn', value: '配置未完成', detail }
      }
      return { tone: 'muted', value: model || '已保存', detail }
    }

    return {
      tone: 'warn',
      value: '未配置',
      detail: '还没有可用的 AI 配置。请到「设置 → AI 服务」添加一套配置。',
    }
  }

  if (readError !== null) {
    return {
      tone: 'bad',
      value: '读取失败',
      detail: `读取设置页的 AI 配置失败：${readError}`,
    }
  }

  return {
    tone: 'muted',
    value: '读取中…',
    detail: '正在读取设置页的 AI 配置。',
  }
}
