/** 系统监控显示格式：字节、速率、占用率、运行时长与时间轴。 */

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

/** 字节数按 1024 进位，保留一位小数；0 显示 0 B。 */
export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit === 0 ? 0 : digits)} ${BYTE_UNITS[unit]}`
}

/** 网络 / 磁盘速率。 */
export function formatRate(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`
}

/** 容量统一用 GB，方便不同盘位对比。 */
export function formatGb(bytes: number): string {
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
}

/** 占用率：整数百分比；缺失显示 --。 */
export function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? '--' : `${Math.round(value)}%`
}

/** 已用 / 总量（GB），例如 9.8 / 32 GB。 */
export function formatUsedOfTotal(usedBytes: number, totalBytes: number): string {
  const used = usedBytes / 1024 / 1024 / 1024
  const total = totalBytes / 1024 / 1024 / 1024
  return `${used.toFixed(1)} / ${total.toFixed(0)} GB`
}

/** 两个数相除的百分比；总量为 0 时返回 0。 */
export function percentOf(used: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(100, Math.max(0, (used / total) * 100))
}

/** 运行时长：不足一小时显示分钟，超过一天显示天 + 小时。 */
export function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  return `${minutes} 分`
}

/** 图表横轴：本地时间 HH:mm。 */
export function formatClock(at: number): string {
  return new Date(at).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** 占用率分级：60% 以下正常，85% 以下偏高，其余告警。 */
export function toneOf(value: number | null | undefined): 'normal' | 'warn' | 'bad' {
  if (value === null || value === undefined) return 'normal'
  if (value >= 85) return 'bad'
  if (value >= 60) return 'warn'
  return 'normal'
}
