/** 文档内查找：匹配偏移计算、DOM Range 收集与高亮。 */

export interface TextMatch {
  readonly start: number
  readonly end: number
}

/** 单次查找最多返回的匹配数，避免大文档里「的」这类词把渲染拖慢。 */
export const FIND_MATCH_LIMIT = 500

const HIGHLIGHT_ALL = 'reader-find'
const HIGHLIGHT_CURRENT = 'reader-find-current'

function collect(text: string, needle: string, limit: number): TextMatch[] {
  const matches: TextMatch[] = []
  let index = text.indexOf(needle)
  while (index !== -1 && matches.length < limit) {
    matches.push({ start: index, end: index + needle.length })
    index = text.indexOf(needle, index + Math.max(needle.length, 1))
  }
  return matches
}

/**
 * 在单段文本里找不重叠的匹配，默认忽略大小写。
 * 少数 Unicode 字符转小写会改变长度（偏移会错位），这类文本退回区分大小写。
 */
export function findTextMatches(
  text: string,
  query: string,
  limit = FIND_MATCH_LIMIT,
): TextMatch[] {
  if (query === '') return []
  const haystack = text.toLowerCase()
  const needle = query.toLowerCase()
  if (haystack.length !== text.length || needle.length !== query.length) {
    return collect(text, query, limit)
  }
  return collect(haystack, needle, limit)
}

export interface DocumentMatches {
  readonly ranges: readonly Range[]
  readonly truncated: boolean
}

/** 收集文档内所有匹配的 Range；脚本、样式与表单控件不参与查找。 */
export function collectDocumentRanges(root: HTMLElement, query: string): DocumentMatches {
  const ranges: Range[] = []
  if (query === '') return { ranges, truncated: false }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (parent === null) return NodeFilter.FILTER_REJECT
      if (parent.closest('script, style, textarea, input, select')) {
        return NodeFilter.FILTER_REJECT
      }
      return (node as Text).data.trim() === '' ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    },
  })

  let truncated = false
  let node = walker.nextNode() as Text | null
  while (node !== null) {
    const remaining = FIND_MATCH_LIMIT - ranges.length
    if (remaining <= 0) {
      truncated = true
      break
    }

    const matches = findTextMatches(node.data, query, remaining + 1)
    if (matches.length > remaining) truncated = true
    for (const match of matches.slice(0, remaining)) {
      const range = document.createRange()
      range.setStart(node, match.start)
      range.setEnd(node, match.end)
      ranges.push(range)
    }
    if (truncated) break

    node = walker.nextNode() as Text | null
  }

  return { ranges, truncated }
}

/** 用 CSS Custom Highlight API 标出全部匹配与当前匹配；不改动正文 DOM。 */
export function applyFindHighlights(ranges: readonly Range[], current: number): void {
  if (typeof CSS === 'undefined' || CSS.highlights === undefined) return

  if (ranges.length === 0) {
    clearFindHighlights()
    return
  }

  CSS.highlights.set(HIGHLIGHT_ALL, new Highlight(...ranges))
  const active = ranges[current]
  if (active === undefined) CSS.highlights.delete(HIGHLIGHT_CURRENT)
  else CSS.highlights.set(HIGHLIGHT_CURRENT, new Highlight(active))
}

/** 清空查找高亮；浏览器不支持 CSS Custom Highlight API 时静默跳过。 */
export function clearFindHighlights(): void {
  if (typeof CSS === 'undefined' || CSS.highlights === undefined) return
  CSS.highlights.delete(HIGHLIGHT_ALL)
  CSS.highlights.delete(HIGHLIGHT_CURRENT)
}

/** 把当前匹配滚到可视区中间；已经完整可见时不动，避免阅读位置抖动。 */
export function scrollRangeIntoView(range: Range, container: HTMLElement): void {
  const rect = range.getBoundingClientRect()
  const box = container.getBoundingClientRect()
  const margin = 48
  if (rect.top >= box.top + margin && rect.bottom <= box.bottom - margin) return
  container.scrollTop += rect.top - box.top - box.height / 2 + rect.height / 2
}
