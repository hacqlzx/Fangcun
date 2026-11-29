/** 收藏页手机状态：与工作台卡片共用轮询与文案。 */

import type { WidgetStatus } from '@fangcun/contracts'
import { phoneStatus } from './status'
import { usePhoneOverview } from './use-phone-overview'

export function useWidgetStatus(active: boolean): WidgetStatus | null {
  const { devices, sessions, failed } = usePhoneOverview(active)
  if (!active) return null
  return failed ? { label: '读取失败', kind: 'warn' } : phoneStatus(devices, sessions)
}
