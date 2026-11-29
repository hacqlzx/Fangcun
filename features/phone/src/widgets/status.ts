/** 手机工作台卡的状态文案。 */

import type { PhoneDevice, PhoneSession, WidgetStatus } from '@fangcun/contracts'

/** 手机卡状态：优先显示投屏中，其次在线与待授权。 */
export function phoneStatus(
  devices: readonly PhoneDevice[],
  sessions: readonly PhoneSession[],
): WidgetStatus {
  const streaming = sessions.filter((session) => session.state === 'streaming').length
  if (streaming > 0) return { label: `${streaming} 台投屏中`, kind: 'good' }
  const ready = devices.filter((device) => device.isReady).length
  if (ready > 0) return { label: `${ready} 台在线`, kind: 'good' }
  if (devices.length > 0) return { label: '需要授权', kind: 'warn' }
  return { label: '未连接设备', kind: 'muted' }
}
