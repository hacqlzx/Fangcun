/** 轻量 semver 校验：只实现 SDK 范围检查所需的少量比较器。 */

export type Semver = readonly [major: number, minor: number, patch: number]

/** 解析 `v1.2.3` 形式的版本号；格式不合法时返回 null。 */
export function parseSemver(value: string): Semver | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value.trim())
  if (match === null) return null
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  if (![major, minor, patch].every(Number.isFinite)) return null
  return [major, minor, patch]
}

function compare(left: Semver, right: Semver): number {
  for (let index = 0; index < 3; index += 1) {
    const l = left[index] ?? 0
    const r = right[index] ?? 0
    if (l !== r) return l < r ? -1 : 1
  }
  return 0
}

function satisfiesComparator(range: string, version: Semver): boolean {
  if (range === '*' || range === '') return true

  if (range.startsWith('^')) {
    const base = parseSemver(range.slice(1))
    if (base === null) return false
    if (compare(version, base) < 0) return false
    // ^0.x 只保证次版本；>=1 保证主版本。
    return base[0] === 0 ? version[0] === 0 && version[1] === base[1] : version[0] === base[0]
  }

  if (range.startsWith('~')) {
    const base = parseSemver(range.slice(1))
    if (base === null) return false
    return compare(version, base) >= 0 && version[0] === base[0] && version[1] === base[1]
  }

  const comparison = /^(>=|<=|>|<|=)?(.+)$/.exec(range)
  if (comparison === null) return false
  const operator = comparison[1] ?? '='
  const base = parseSemver(comparison[2] ?? '')
  if (base === null) return false
  const result = compare(version, base)
  if (operator === '>=') return result >= 0
  if (operator === '<=') return result <= 0
  if (operator === '>') return result > 0
  if (operator === '<') return result < 0
  return result === 0
}

/** 支持 `*`、`^1.0.0`、`~1.2.0`、`>=1.0.0` 与空格分隔的比较器。 */
export function satisfiesSdk(range: string, version: string): boolean {
  const parsed = parseSemver(version)
  if (parsed === null) return false
  const parts = range.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return true
  return parts.every((part) => satisfiesComparator(part, parsed))
}
