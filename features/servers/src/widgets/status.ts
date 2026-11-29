/** 服务器工作台卡的状态与容量文案。 */

import type { ServersState, ServersStatus, WidgetStatus } from '@fangcun/contracts'

/** 服务器卡状态：未配置、读取失败、已连接、已读取与采样中的优先级。 */
export function serversStatus(
  state: ServersState | null,
  status: ServersStatus | null,
  profileCount: number,
): WidgetStatus {
  if (profileCount === 0) return { label: '还没有服务器', kind: 'muted' }
  if (status?.state === 'error') return { label: '状态读取失败', kind: 'warn' }
  if (state?.connected === true) return { label: '已连接', kind: 'good' }
  if (status?.state === 'ready') return { label: '状态已读取', kind: 'good' }
  if (status?.state === 'sampling') return { label: '采样中', kind: 'muted' }
  return { label: `${profileCount} 台服务器`, kind: 'muted' }
}

/** GiB 数值文案，保留一位小数；空值不伪造 0。 */
export function formatGib(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—'
  return (bytes / 1024 ** 3).toFixed(1)
}

/** 百分比文案；空值显示破折号。 */
export function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${Math.round(value)}%`
}

/** 进度条宽度：夹在 0–100 之间，空值按 0 处理。 */
export function barWidth(value: number | null | undefined): string {
  const width = value === null || value === undefined ? 0 : Math.min(100, Math.max(0, value))
  return `${width}%`
}

/** 网络速率文案，按 B/s、KB/s、MB/s 自动换单位。 */
export function formatRate(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  if (value < 1024) return `${Math.round(value)} B/s`
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB/s`
  return `${(value / 1024 ** 2).toFixed(1)} MB/s`
}
