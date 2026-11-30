/** AI 配置到生图页的可用性判断：生图页只使用「生图」用途的配置。 */

import type {
  AiConfigEntryState,
  AiConfigList,
  AiConfigListEntry,
  ServiceAvailability,
} from '@fangcun/contracts'

export type AiGateTone = 'ok' | 'loading' | 'warn' | 'bad'

export interface AiGate {
  readonly blocking: boolean
  readonly tone: AiGateTone
  readonly message: string
}

/**
 * 找到生图要用的配置：优先上次保存的、仍存在的生图配置，否则用第一套生图配置。
 * 生图配置不参与全局「当前」切换，后续在设置页提供「生图组切换当前」。
 */
export function imageEntryOf(
  list: AiConfigList | null,
  preferredId: string,
): AiConfigListEntry | null {
  if (list === null) return null
  const preferred = list.configs.find(
    (entry) => entry.purpose === 'image' && entry.id === preferredId,
  )
  return preferred ?? list.configs.find((entry) => entry.purpose === 'image') ?? null
}

/** 判断能否发起生图；只展示阻塞原因，配置正常时不占用顶部空间。 */
export function imageGateOf(
  serviceStatus: ServiceAvailability,
  list: AiConfigList | null,
  entry: AiConfigEntryState | AiConfigListEntry | null,
  readError: string | null,
): AiGate {
  if (serviceStatus === 'unavailable') {
    return {
      blocking: true,
      tone: 'bad',
      message: '基座 AI 服务不可用，请完整重启应用后再试。',
    }
  }
  if (list === null) {
    return readError === null
      ? { blocking: true, tone: 'loading', message: '正在读取 AI 配置…' }
      : { blocking: true, tone: 'bad', message: `AI 配置读取失败：${readError}` }
  }
  if (entry === null) {
    return {
      blocking: true,
      tone: 'warn',
      message: '还没有生图配置。请到「设置 → AI 服务」新建一套用途为「生图」的配置。',
    }
  }
  if (entry.status === 'unconfigured' || entry.status === 'incomplete') {
    return {
      blocking: true,
      tone: 'warn',
      message: '这套生图配置还不完整，请到「设置 → AI 服务」补全 API Key 与 Base URL。',
    }
  }
  return { blocking: false, tone: 'ok', message: '' }
}
