/** 快传页的容量、速度、时间与状态文案。 */

import type { TransferQueueItem } from '@fangcun/contracts'

export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '—'
  if (value < 1024) return `${value} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = value / 1024
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size >= 100 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}`
}

export function formatSpeed(value: number): string {
  return value > 0 ? `${formatBytes(value)}/s` : '—'
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return ''
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} 秒`
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes} 分 ${String(rest).padStart(2, '0')} 秒`
}

export function formatCode(code: string): string {
  return code.replace(/^(\d{3})(\d{3})$/, '$1 $2')
}

export function statusLabel(item: TransferQueueItem): string {
  if (item.status === 'waiting') return '等待'
  if (item.status === 'transferring') return item.direction === 'upload' ? '接收中' : '发送中'
  if (item.status === 'done') return item.direction === 'upload' ? '已保存' : '已完成'
  if (item.status === 'failed') return '失败'
  return '已取消'
}

export function formatRelative(value: number): string {
  const minutes = Math.floor(Math.max(0, Date.now() - value) / 60_000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  return `${Math.floor(minutes / 60)} 小时前`
}

/** 聊天时间：今天只显示时分，更早的补上月日。 */
export function formatTime(value: number): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  if (date.toDateString() === new Date().toDateString()) return clock
  return `${date.getMonth() + 1}/${date.getDate()} ${clock}`
}
