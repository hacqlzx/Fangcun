/** 工作台「最近打开」：纯数据与时间文案，方便复用和单测。 */

export interface RecentTool {
  readonly id: string
  readonly at: number
}

export const RECENT_LIMIT = 6

function isRecentTool(value: unknown): value is RecentTool {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.at === 'number' &&
    Number.isFinite(record.at) &&
    record.at > 0
  )
}

/** 过滤无效 id、重复记录并按时间倒序，最多保留 RECENT_LIMIT 条。 */
export function validRecent(value: unknown, validIds: readonly string[]): RecentTool[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: RecentTool[] = []
  for (const item of value) {
    if (!isRecentTool(item) || seen.has(item.id) || !validIds.includes(item.id)) continue
    seen.add(item.id)
    result.push({ id: item.id, at: item.at })
    if (result.length >= RECENT_LIMIT) break
  }
  return result.sort((left, right) => right.at - left.at)
}

/** 记录一次打开：去重后置于最前，超出上限截断。 */
export function pushRecent(
  current: readonly RecentTool[],
  id: string,
  at = Date.now(),
): RecentTool[] {
  return [{ id, at }, ...current.filter((item) => item.id !== id)].slice(0, RECENT_LIMIT)
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** 首页最近打开的相对时间：刚刚 / N 分钟前 / 今天 HH:mm / M 月 D 日。 */
export function recentTimeText(at: number, now = Date.now()): string {
  const diff = Math.max(0, now - at)
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  const date = new Date(at)
  const today = new Date(now)
  if (date.toDateString() === today.toDateString()) {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  }
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`
}
