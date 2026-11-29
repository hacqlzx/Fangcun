/** 服务器页的数值、时间与图表路径格式化。 */

export function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = value
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${index === 0 ? Math.round(size) : size.toFixed(1)} ${units[index]}`
}

export function formatRate(value: number | null): string {
  return value === null || !Number.isFinite(value) ? '—' : `${formatBytes(value)}/s`
}

export function formatGib(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  return (value / 1024 ** 3).toFixed(1)
}

export function formatTime(iso: string | null): string {
  if (iso === null) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatClock(timestamp: number | null): string {
  if (timestamp === null) return '—'
  const date = new Date(timestamp)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function formatUptime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  if (days > 0) return `${days} 天 ${hours} 小时`
  const minutes = Math.floor((seconds % 3600) / 60)
  return hours > 0 ? `${hours} 小时 ${minutes} 分` : `${minutes} 分`
}

export function percent(value: number | null): string {
  return value === null ? '—' : `${Math.round(value)}%`
}

export function formatLoad(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(2)
}

export function loadPaths(values: readonly number[], maxValue: number): string | null {
  if (values.length < 2) return null
  const width = 600
  const height = 58
  const scale = Math.max(0.05, maxValue)
  return values
    .map((value, index) => {
      const x = (index * width) / (values.length - 1)
      const y = height - (Math.min(scale, Math.max(0, value)) / scale) * (height - 8) - 4
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

export function barWidth(value: number | null): string {
  return `${value === null ? 0 : Math.min(100, Math.max(0, value))}%`
}

export function sparkPaths(values: readonly number[]): string | null {
  if (values.length < 2) return null
  const width = 260
  const height = 46
  return values
    .map((value, index) => {
      const x = (index * width) / (values.length - 1)
      const y = height - (Math.min(100, Math.max(0, value)) / 100) * (height - 8) - 4
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}
