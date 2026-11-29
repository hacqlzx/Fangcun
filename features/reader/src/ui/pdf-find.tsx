/**
 * PDF 查找：按页用 pdf.js 提取文本计数，跳转到命中页后在该页文本层高亮。
 * 搜索覆盖整份文档，不要求页面已经挂载；高亮只作用于当前命中页。
 */

import type { PDFDocumentProxy } from 'pdfjs-dist'
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import {
  applyFindHighlights,
  clearFindHighlights,
  collectDocumentRanges,
  FIND_MATCH_LIMIT,
  findTextMatches,
  scrollRangeIntoView,
} from './find'
import { FindCard, useFindHotkey } from './find-card'

interface PageMatches {
  readonly page: number
  readonly count: number
}

interface ActiveMatch {
  readonly page: number
  readonly local: number
  readonly query: string
}

interface PdfFindBarProps {
  readonly pdf: PDFDocumentProxy | null
  /** 文档变化键（路径 + mtime），变化时清空页文本缓存与高亮。 */
  readonly documentKey: string
  readonly pageElements: RefObject<Map<number, HTMLDivElement>>
  readonly scrollRef: RefObject<HTMLElement | null>
  readonly goToPage: (page: number) => void
}

async function getPageText(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  cache: Map<number, string>,
): Promise<string> {
  const cached = cache.get(pageNumber)
  if (cached !== undefined) return cached

  const page = await pdf.getPage(pageNumber)
  const content = await page.getTextContent()
  let text = ''
  for (const item of content.items) {
    if (!('str' in item)) continue
    text += item.str
    if (item.hasEOL) text += '\n'
  }
  cache.set(pageNumber, text)
  return text
}

/** PDF 查找条：整份文档计数，命中的页内文本层负责高亮与滚动定位。 */
export function PdfFindBar({
  pdf,
  documentKey,
  pageElements,
  scrollRef,
  goToPage,
}: PdfFindBarProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<readonly PageMatches[]>([])
  const [total, setTotal] = useState(0)
  const [current, setCurrent] = useState(-1)
  const [searching, setSearching] = useState(false)
  const [active, setActive] = useState<ActiveMatch | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const pageTexts = useRef(new Map<number, string>())
  const searchSeq = useRef(0)
  const appliedKey = useRef('')

  const clearSearch = useCallback(() => {
    searchSeq.current += 1
    pageTexts.current.clear()
    setMatches([])
    setTotal(0)
    setCurrent(-1)
    setSearching(false)
    setActive(null)
    appliedKey.current = ''
    clearFindHighlights()
  }, [])

  useEffect(() => {
    clearSearch()
  }, [clearSearch, documentKey])

  // 命中的页面可能还没挂载、文本层也还没渲染，用低频轮询等待并保持高亮。
  const applyActive = useCallback(
    (target: ActiveMatch) => {
      const host = pageElements.current?.get(target.page)
      const layer = host?.querySelector<HTMLElement>('.textLayer')
      if (layer === undefined || layer === null) return false

      const { ranges } = collectDocumentRanges(layer, target.query)
      if (ranges.length === 0) return false

      const index = Math.min(target.local, ranges.length - 1)
      applyFindHighlights(ranges, index)
      const key = `${target.page}:${target.local}:${target.query}`
      if (appliedKey.current !== key) {
        appliedKey.current = key
        const range = ranges[index]
        const container = scrollRef.current
        if (range !== undefined && container !== null) scrollRangeIntoView(range, container)
      }
      return true
    },
    [pageElements, scrollRef],
  )

  useEffect(() => {
    if (active === null) return
    applyActive(active)
    const timer = setInterval(() => applyActive(active), 600)
    return () => clearInterval(timer)
  }, [active, applyActive])

  const activate = useCallback(
    (index: number, pages: readonly PageMatches[], searchQuery: string) => {
      let remaining = index
      for (const pageMatch of pages) {
        if (remaining < pageMatch.count) {
          setCurrent(index)
          setActive({ page: pageMatch.page, local: remaining, query: searchQuery })
          goToPage(pageMatch.page)
          return
        }
        remaining -= pageMatch.count
      }
    },
    [goToPage],
  )

  const runSearch = useCallback(
    async (searchQuery: string) => {
      const seq = ++searchSeq.current
      clearFindHighlights()
      appliedKey.current = ''
      setMatches([])
      setTotal(0)
      setCurrent(-1)
      setActive(null)

      if (pdf === null || searchQuery === '') {
        setSearching(false)
        return
      }

      setSearching(true)
      const results: PageMatches[] = []
      let countTotal = 0
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        if (countTotal >= FIND_MATCH_LIMIT) break
        const text = await getPageText(pdf, pageNumber, pageTexts.current)
        if (seq !== searchSeq.current) return
        const found = findTextMatches(text, searchQuery, FIND_MATCH_LIMIT - countTotal)
        if (found.length > 0) {
          results.push({ page: pageNumber, count: found.length })
          countTotal += found.length
        }
      }
      if (seq !== searchSeq.current) return

      setSearching(false)
      setMatches(results)
      setTotal(countTotal)
      if (countTotal > 0) activate(0, results, searchQuery)
    },
    [activate, pdf],
  )

  // 输入防抖，避免长文档每敲一个字符就重扫全篇。
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => void runSearch(query), 250)
    return () => clearTimeout(timer)
  }, [open, query, runSearch])

  useEffect(
    () => () => {
      searchSeq.current += 1
      clearFindHighlights()
    },
    [],
  )

  const openFind = useCallback(() => {
    setOpen(true)
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  const closeFind = useCallback(() => {
    setOpen(false)
    searchSeq.current += 1
    setMatches([])
    setTotal(0)
    setCurrent(-1)
    setSearching(false)
    setActive(null)
    appliedKey.current = ''
    clearFindHighlights()
  }, [])

  useFindHotkey(open, openFind, closeFind)

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [open])

  const step = useCallback(
    (delta: number) => {
      if (total === 0) return
      const next = (current + delta + total) % total
      activate(next, matches, query)
    },
    [activate, current, matches, query, total],
  )

  if (!open) return null

  const countText =
    pdf === null
      ? query === ''
        ? ''
        : '正在解析…'
      : searching
        ? '搜索中…'
        : query === ''
          ? ''
          : total === 0
            ? '无结果'
            : `${current + 1}/${total}${total >= FIND_MATCH_LIMIT ? '+' : ''}`

  return (
    <FindCard
      inputRef={inputRef}
      query={query}
      placeholder="在 PDF 内查找"
      countText={countText}
      stepDisabled={searching || total === 0}
      onQueryChange={setQuery}
      onPrev={() => step(-1)}
      onNext={() => step(1)}
      onClose={closeFind}
    />
  )
}
