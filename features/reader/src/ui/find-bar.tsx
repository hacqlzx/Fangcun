/** 文档内查找条：快捷键开关、匹配计数与上下跳转；只处理当前 DOM 正文。 */

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import {
  applyFindHighlights,
  clearFindHighlights,
  collectDocumentRanges,
  scrollRangeIntoView,
} from './find'
import { FindCard, useFindHotkey } from './find-card'

interface FindBarProps {
  /** 只在这棵文档子树里查找。 */
  readonly contentRef: RefObject<HTMLElement | null>
  readonly scrollRef: RefObject<HTMLElement | null>
  /** 文档变化键（路径 + mtime）：变化后在当前查询下重新搜索。 */
  readonly contentKey: string
}

/** 文档内查找条：Ctrl+F 打开，Enter / Shift+Enter 上下跳转，Esc 关闭。 */
export function FindBar({ contentRef, scrollRef, contentKey }: FindBarProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [total, setTotal] = useState(0)
  const [current, setCurrent] = useState(-1)
  const [truncated, setTruncated] = useState(false)
  const rangesRef = useRef<readonly Range[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  const openFind = useCallback(() => {
    setOpen(true)
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])
  const closeFind = useCallback(() => setOpen(false), [])
  useFindHotkey(open, openFind, closeFind)

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [open])

  const runSearch = useCallback(
    (nextQuery: string) => {
      const root = contentRef.current
      const result =
        root === null ? { ranges: [], truncated: false } : collectDocumentRanges(root, nextQuery)
      rangesRef.current = result.ranges
      setTotal(result.ranges.length)
      setTruncated(result.truncated)
      setCurrent(result.ranges.length === 0 ? -1 : 0)
      applyFindHighlights(result.ranges, 0)

      const first = result.ranges[0]
      const container = scrollRef.current
      if (first !== undefined && container !== null) scrollRangeIntoView(first, container)
    },
    [contentRef, scrollRef],
  )

  // 打开、查询或文档变化时重新搜索并跳到第一个匹配。
  useEffect(() => {
    if (!open) {
      rangesRef.current = []
      setTotal(0)
      setCurrent(-1)
      setTruncated(false)
      clearFindHighlights()
      return
    }
    runSearch(query)
  }, [contentKey, open, query, runSearch])

  useEffect(() => () => clearFindHighlights(), [])

  const step = useCallback(
    (delta: number) => {
      const ranges = rangesRef.current
      if (ranges.length === 0) return
      setCurrent((previous) => {
        const next = (previous + delta + ranges.length) % ranges.length
        applyFindHighlights(ranges, next)
        const range = ranges[next]
        const container = scrollRef.current
        if (range !== undefined && container !== null) scrollRangeIntoView(range, container)
        return next
      })
    },
    [scrollRef],
  )

  if (!open) return null

  const countText =
    query === '' ? '' : total === 0 ? '无结果' : `${current + 1}/${total}${truncated ? '+' : ''}`

  return (
    <FindCard
      inputRef={inputRef}
      query={query}
      placeholder="在文档内查找"
      countText={countText}
      stepDisabled={total === 0}
      onQueryChange={setQuery}
      onPrev={() => step(-1)}
      onNext={() => step(1)}
      onClose={closeFind}
    />
  )
}
