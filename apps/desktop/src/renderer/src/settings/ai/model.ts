/** AI 设置面板的表单模型、状态文案与格式化函数。 */

import {
  type AiConfigDraft,
  type AiConfigEntryView,
  type AiConfigPurpose,
  type AiConfigView,
  type AiPresetId,
  type AiStatus,
  type AiUsageMeter,
  aiPresetMeta,
} from '@fangcun/contracts'

export type StatusKind = 'good' | 'warn' | 'bad' | 'muted'

export interface AiFormState {
  readonly id: string
  readonly name: string
  readonly preset: AiPresetId
  readonly purpose: AiConfigPurpose
  readonly baseUrl: string
  readonly modelsUrl: string
  readonly apiKey: string
  readonly model: string
}

export const statusLabels: Record<AiStatus, string> = {
  unconfigured: '未配置',
  incomplete: '待完善',
  configured: '已保存 · 未检测',
  ok: '连接正常',
  error: '检测失败',
}

export const statusKinds: Record<AiStatus, StatusKind> = {
  unconfigured: 'muted',
  incomplete: 'warn',
  configured: 'muted',
  ok: 'good',
  error: 'bad',
}

export function newForm(name: string): AiFormState {
  return {
    id: '',
    name,
    preset: 'custom',
    purpose: 'chat',
    baseUrl: '',
    modelsUrl: '',
    apiKey: '',
    model: '',
  }
}

export function formFromEntry(entry: AiConfigEntryView): AiFormState {
  return {
    id: entry.id,
    name: entry.name,
    preset: entry.preset,
    purpose: entry.purpose,
    baseUrl: entry.baseUrl,
    modelsUrl: entry.modelsUrl,
    apiKey: entry.apiKey,
    model: entry.model,
  }
}

export function draftOf(
  form: AiFormState,
  models?: readonly string[],
  modelsFetchedAt?: string | null,
): AiConfigDraft {
  return {
    id: form.id,
    preset: form.preset,
    purpose: form.purpose,
    name: form.name,
    baseUrl: form.baseUrl,
    modelsUrl: form.modelsUrl,
    apiKey: form.apiKey,
    model: form.model,
    ...(models === undefined ? {} : { models: [...models] }),
    ...(models === undefined ? {} : { modelsFetchedAt: modelsFetchedAt ?? null }),
  }
}

/** 重名时自动加序号，避免多套配置难以区分。 */
export function suggestedName(view: AiConfigView | null, preset: AiPresetId): string {
  const base = aiPresetMeta[preset].label
  const names = new Set(view?.configs.map((config) => config.name) ?? [])
  if (!names.has(base)) return base
  let index = 2
  while (names.has(`${base} ${index}`)) index += 1
  return `${base} ${index}`
}

export function formMatchesEntry(form: AiFormState, entry: AiConfigEntryView): boolean {
  return (
    form.id === entry.id &&
    form.name === entry.name &&
    form.preset === entry.preset &&
    form.purpose === entry.purpose &&
    form.baseUrl === entry.baseUrl &&
    form.modelsUrl === entry.modelsUrl &&
    form.apiKey === entry.apiKey &&
    form.model === entry.model
  )
}

export function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (text.includes('No handler registered')) {
    return '主进程尚未加载 AI 配置。开发态请完整重启 pnpm dev；打包版请重启应用。'
  }
  return text
}

export function formatTime(value: string | null): string {
  if (value === null || value === '') return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function headerStatus(
  loading: boolean,
  loadError: string | null,
  testing: boolean,
  entry: AiConfigEntryView | null,
): { kind: StatusKind; label: string } {
  if (loading) return { kind: 'muted', label: '读取中' }
  if (loadError !== null) return { kind: 'bad', label: '读取失败' }
  if (testing) return { kind: 'warn', label: '检测中' }
  if (entry === null) return { kind: 'muted', label: '新配置' }
  return { kind: statusKinds[entry.status], label: statusLabels[entry.status] }
}

export function meterTone(meter: AiUsageMeter): 'good' | 'warn' | 'bad' {
  if (meter.status === 'rate-limited') return 'bad'
  if (meter.percent === null) return 'good'
  return meter.percent >= 90 ? 'bad' : meter.percent >= 70 ? 'warn' : 'good'
}
