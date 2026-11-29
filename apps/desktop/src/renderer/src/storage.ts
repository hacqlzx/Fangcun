/**
 * 渲染层 localStorage 封装：收藏、最近打开、卡片密度与旧工具 id 迁移。
 * localStorage 在 file:// 下可能不可用，读写失败时静默降级到内存状态。
 */

import { type RecentTool, validRecent } from './workbench/recent'

const DENSITY_KEY = 'fangcun-density'
const FAVORITES_KEY = 'fangcun-favorites'
const RECENT_KEY = 'fangcun-recent'

/** localStorage 在 file:// 下可能不可用，读写一律吞掉异常。 */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

/** 序列化写入；失败只影响持久化，本次会话的内存状态仍然有效。 */
export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 忽略：本次会话仍然生效。
  }
}

export type Density = 'relaxed' | 'standard' | 'compact'

/** 设置页展示的卡片密度选项。 */
export const densities: ReadonlyArray<{ value: Density; label: string }> = [
  { value: 'relaxed', label: '舒展' },
  { value: 'standard', label: '标准' },
  { value: 'compact', label: '紧凑' },
]

/** 读取卡片密度；未知值回落到标准。 */
export function readDensity(): Density {
  const value = readJson<string>(DENSITY_KEY, 'standard')
  return value === 'relaxed' || value === 'compact' ? value : 'standard'
}

/** 把密度写到 <html> 的 dataset，并持久化用户选择。 */
export function applyDensity(density: Density): void {
  document.documentElement.dataset.density = density
  writeJson(DENSITY_KEY, density)
}

/** 旧目录里的 pi / files 统一映射到 servers；旧 Markdown 阅读器映射到 reader。 */
export function migrateToolId(id: string): string {
  if (id === 'pi' || id === 'files') return 'servers'
  return id === 'markdown' ? 'reader' : id
}

/** 读取收藏 id：迁移旧 id、去重，并过滤目录中已不存在的条目。 */
export function readFavorites(validIds: readonly string[]): string[] {
  const stored = readJson<unknown>(FAVORITES_KEY, [])
  if (!Array.isArray(stored)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of stored) {
    if (typeof value !== 'string') continue
    const id = migrateToolId(value)
    if (seen.has(id) || !validIds.includes(id)) continue
    seen.add(id)
    result.push(id)
  }
  return result
}

/** 持久化收藏 id 列表。 */
export function writeFavorites(favorites: readonly string[]): void {
  writeJson(FAVORITES_KEY, favorites)
}

/** 读取最近打开记录：迁移旧 id 后交给 validRecent 校验与截断。 */
export function readRecent(validIds: readonly string[]): RecentTool[] {
  const stored = readJson<unknown>(RECENT_KEY, [])
  if (!Array.isArray(stored)) return []
  const migrated = stored.map((item) => {
    if (typeof item !== 'object' || item === null) return item
    const record = item as Record<string, unknown>
    return typeof record.id === 'string' ? { ...record, id: migrateToolId(record.id) } : item
  })
  return validRecent(migrated, validIds)
}

/** 持久化最近打开记录。 */
export function writeRecent(recent: readonly RecentTool[]): void {
  writeJson(RECENT_KEY, recent)
}
