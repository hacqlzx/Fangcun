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

export type LogTone = 'normal' | 'warn' | 'error'

export interface ParsedLogLine {
  /** journalctl short-iso 或传统 syslog 的时间戳；没有时识别为 null。 */
  readonly time: string | null
  readonly text: string
  readonly tone: LogTone
}

const LOG_TIME =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?|[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\s+(.*)$/s
/** 高价值日志判定：错误与警告类关键词；与行着色共用同一套规则。 */
const LOG_ERROR =
  /\b(?:error|err|fail(?:ed|ure|ing|s)?|fatal|panic|crit(?:ical)?|denied|refused|timeout|exception|segfault|oom|killed|unreachable)\b/i
const LOG_WARN = /\bwarn(?:ing)?\b/i

/** 把一行日志拆成时间戳与正文，并按关键词给出提醒 / 错误色。 */
export function parseLogLine(line: string): ParsedLogLine {
  const match = LOG_TIME.exec(line)
  const time = match?.[1] ?? null
  const text = match?.[2] ?? line
  const tone: LogTone = LOG_ERROR.test(text) ? 'error' : LOG_WARN.test(text) ? 'warn' : 'normal'
  return { time, text, tone }
}

/** 日志时间范围（分钟）；0 表示不过滤。 */
export type LogTimeRange = 0 | 1 | 5 | 15 | 60 | 1440

const ISO_TIME_PARTS =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?/
const SYSLOG_TIME_PARTS = /^([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})/
const MONTH_INDEX: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
}

function localTime(
  year: number,
  month: number,
  day: number,
  hour: string,
  minute: string,
  second: string,
): number {
  return new Date(year, month, day, Number(hour), Number(minute), Number(second)).getTime()
}

/**
 * 日志行时间戳转毫秒：ISO 按自带时区解析；syslog 不带年份，
 * 按本机时区就近到当前年，跨年查看 12 月底的日志时回退一年。
 */
export function logTimestamp(line: string, now = Date.now()): number | null {
  const iso = ISO_TIME_PARTS.exec(line)
  if (iso !== null) {
    const [, year, month, day, hour, minute, second, zone] = iso
    if (
      year === undefined ||
      month === undefined ||
      day === undefined ||
      hour === undefined ||
      minute === undefined ||
      second === undefined
    ) {
      return null
    }
    if (zone === undefined) {
      return localTime(Number(year), Number(month) - 1, Number(day), hour, minute, second)
    }
    const normalized =
      zone === 'Z' ? 'Z' : zone.length === 5 ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone
    const parsed = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}${normalized}`)
    return Number.isNaN(parsed) ? null : parsed
  }

  const syslog = SYSLOG_TIME_PARTS.exec(line)
  if (syslog === null) return null
  const [, monthName, day, hour, minute, second] = syslog
  const month = monthName === undefined ? undefined : MONTH_INDEX[monthName]
  if (
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined ||
    second === undefined
  ) {
    return null
  }
  const year = new Date(now).getFullYear()
  const time = localTime(year, month, Number(day), hour, minute, second)
  return time > now + 86_400_000
    ? localTime(year - 1, month, Number(day), hour, minute, second)
    : time
}

/** 日志过滤条件：关键词、最近时间范围与只看高价值行（警告 / 错误）。 */
export interface LogFilters {
  readonly keyword: string
  readonly rangeMinutes: LogTimeRange
  readonly importantOnly: boolean
}

/** 按关键词、时间范围与级别过滤日志行；时间基准取列表里最新的一条。 */
export function filterLogLines(
  lines: readonly string[],
  filters: LogFilters,
  now = Date.now(),
): readonly string[] {
  const needle = filters.keyword.trim().toLowerCase()
  const { rangeMinutes, importantOnly } = filters
  if (needle === '' && rangeMinutes === 0 && !importantOnly) return lines

  let anchor: number | null = null
  if (rangeMinutes > 0) {
    for (const line of lines) {
      const time = logTimestamp(line, now)
      if (time !== null && (anchor === null || time > anchor)) anchor = time
    }
  }
  const since = anchor === null ? null : anchor - rangeMinutes * 60_000

  return lines.filter((line) => {
    if (needle !== '' && !line.toLowerCase().includes(needle)) return false
    if (importantOnly && parseLogLine(line).tone === 'normal') return false
    if (since === null) return true
    const time = logTimestamp(line, now)
    return time !== null && time >= since
  })
}
