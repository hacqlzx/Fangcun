/**
 * PDF 阅读：pdf.js 按页渲染、缩放与页码跳转。
 * 只挂载视口附近的页面（含前后缓冲），避免长文档一次性生成大量 canvas。
 */

import 'react-pdf/dist/Page/TextLayer.css'
import type { ReaderPdf } from '@fangcun/contracts'
import { Button, IconButton } from '@fangcun/ui'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import workerSource from 'pdfjs-dist/build/pdf.worker.min.mjs?raw'
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import { IconArrowDown, IconArrowUp, IconZoomIn, IconZoomOut } from './icons'
import { PdfFindBar } from './pdf-find'

/** worker 用内联源码转 blob：打包后的 file:// 页面直接加载文件 worker 不稳定。 */
const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const MIN_ZOOM = 0.5
const MAX_ZOOM = 2.5
const ZOOM_STEP = 0.1
/** 未渲染页面按 A4 比例（√2）占位，加载后再用真实页高修正。 */
const DEFAULT_ASPECT = Math.SQRT2
/** 页面有 54px 的 scroll-margin，判断当前页时要把这段留白算进去。 */
const PAGE_TOP_TOLERANCE = 64

interface PdfPageProps {
  readonly pageNumber: number
  readonly width: number
  readonly scrollRoot: RefObject<HTMLElement | null>
  readonly registerRef: (pageNumber: number, element: HTMLDivElement | null) => void
}

/** 单页容器：进入视口缓冲带才挂载 react-pdf 的 Page，离开后卸载释放 canvas。 */
function PdfPage({ pageNumber, width, scrollRoot, registerRef }: PdfPageProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [ratio, setRatio] = useState(DEFAULT_ASPECT)

  const setHost = useCallback(
    (element: HTMLDivElement | null) => {
      hostRef.current = element
      registerRef(pageNumber, element)
    },
    [pageNumber, registerRef],
  )

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting ?? false),
      { root: scrollRoot.current, rootMargin: '1200px 0px' },
    )
    observer.observe(host)
    return () => observer.disconnect()
  }, [pageNumber, scrollRoot])

  const handleLoad = useCallback((page: PDFPageProxy) => {
    const viewport = page.getViewport({ scale: 1 })
    setRatio(viewport.height / viewport.width)
  }, [])

  return (
    <div ref={setHost} className="reader-pdf-page" style={{ height: Math.round(width * ratio) }}>
      {visible ? (
        <Page
          pageNumber={pageNumber}
          width={width}
          renderAnnotationLayer={false}
          onLoadSuccess={handleLoad}
        />
      ) : null}
    </div>
  )
}

export interface PdfViewProps {
  readonly document: ReaderPdf
  readonly scrollRef: RefObject<HTMLElement | null>
  /** 用户正在拖拽分栏时保持当前页宽，避免每帧重绘 canvas 造成白屏。 */
  readonly resizeActive?: boolean
}

/** PDF 阅读区：顶部工具栏 + 按页虚拟化的正文。 */
export function PdfView({ document, scrollRef, resizeActive = false }: PdfViewProps) {
  const [numPages, setNumPages] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [fitWidth, setFitWidth] = useState(680)
  const [error, setError] = useState<string | null>(null)
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const pageElements = useRef(new Map<number, HTMLDivElement>())
  // pdf.js 会把传入的 buffer 转移给 worker，复制一份避免原始文档失效。
  const file = useMemo(() => ({ data: document.data.slice() }), [document])

  useEffect(() => {
    setNumPages(0)
    setCurrentPage(1)
    setZoom(1)
    setError(null)
    setPdf(null)
  }, [document.path])

  useEffect(() => {
    const host = scrollRef.current
    if (host === null) return
    // 拖动分栏期间容器的宽度每帧都在变，但这里不重建观察器：
    // 等松手后重新观察一次，拿最终宽度统一重绘。拖动中保持旧页宽，页面不会白屏。
    if (resizeActive) return
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0
      if (width > 0) setFitWidth(Math.max(280, Math.round(width - 48)))
    })
    observer.observe(host)
    return () => observer.disconnect()
  }, [resizeActive, scrollRef])

  // 按页面顶部与容器顶部的位置取当前页；visited 的页可能仍留在缓冲带里，
  // 不能再用「最小可见页码」判断，否则跳页后页码会停在上一页。
  const syncCurrentPage = useCallback(() => {
    const container = scrollRef.current
    if (container === null) return
    const top = container.getBoundingClientRect().top
    const entries = [...pageElements.current.entries()].sort((left, right) => left[0] - right[0])
    let current = entries[0]?.[0] ?? 1
    for (const [page, element] of entries) {
      if (element.getBoundingClientRect().top - top <= PAGE_TOP_TOLERANCE) current = page
      else break
    }
    setCurrentPage(current)
  }, [scrollRef])

  useEffect(() => {
    const container = scrollRef.current
    if (container === null) return
    let frame = 0
    const onScroll = () => {
      if (frame !== 0) return
      frame = requestAnimationFrame(() => {
        frame = 0
        syncCurrentPage()
      })
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      container.removeEventListener('scroll', onScroll)
      if (frame !== 0) cancelAnimationFrame(frame)
    }
  }, [scrollRef, syncCurrentPage])

  useEffect(() => {
    syncCurrentPage()
  }, [numPages, syncCurrentPage])

  const registerRef = useCallback((pageNumber: number, element: HTMLDivElement | null) => {
    if (element === null) pageElements.current.delete(pageNumber)
    else pageElements.current.set(pageNumber, element)
  }, [])

  const goToPage = useCallback(
    (pageNumber: number) => {
      if (numPages === 0) return
      const target = Math.min(Math.max(1, pageNumber), numPages)
      pageElements.current.get(target)?.scrollIntoView({ block: 'start' })
      setCurrentPage(target)
    },
    [numPages],
  )

  const zoomBy = useCallback((delta: number) => {
    setZoom((value) =>
      Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((value + delta) * 10) / 10)),
    )
  }, [])

  const width = Math.round(fitWidth * zoom)
  const pageNumbers = Array.from({ length: numPages }, (_, index) => index + 1)

  return (
    <div className="reader-pdf">
      <div className="reader-pdf-toolbar">
        <IconButton
          label="上一页"
          size="sm"
          disabled={numPages === 0 || currentPage <= 1}
          onClick={() => goToPage(currentPage - 1)}
        >
          <IconArrowUp />
        </IconButton>
        <span className="reader-pdf-pageinfo" aria-live="polite">
          {numPages === 0 ? '—' : `${currentPage} / ${numPages}`}
        </span>
        <IconButton
          label="下一页"
          size="sm"
          disabled={numPages === 0 || currentPage >= numPages}
          onClick={() => goToPage(currentPage + 1)}
        >
          <IconArrowDown />
        </IconButton>
        <span className="reader-pdf-divider" aria-hidden="true" />
        <IconButton
          label="缩小"
          size="sm"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => zoomBy(-ZOOM_STEP)}
        >
          <IconZoomOut />
        </IconButton>
        <span className="reader-pdf-zoom">{Math.round(zoom * 100)}%</span>
        <IconButton
          label="放大"
          size="sm"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => zoomBy(ZOOM_STEP)}
        >
          <IconZoomIn />
        </IconButton>
        <Button size="sm" variant="ghost" disabled={zoom === 1} onClick={() => setZoom(1)}>
          适应宽度
        </Button>
      </div>

      <PdfFindBar
        pdf={pdf}
        documentKey={`${document.path}:${document.mtime}`}
        pageElements={pageElements}
        scrollRef={scrollRef}
        goToPage={goToPage}
      />

      <Document
        file={file}
        // 默认 suspense 会把加载中抛给外层边界，worker 慢时页面会长时间空等；
        // 关闭后加载态与错误都由本组件的文案负责。
        suspense={false}
        loading={<div className="reader-pdf-status">正在解析 PDF…</div>}
        error={<div className="reader-pdf-status is-error">{error ?? '无法打开这个 PDF。'}</div>}
        onLoadSuccess={(loaded) => {
          setPdf(loaded)
          setNumPages(loaded.numPages)
          setError(null)
        }}
        onLoadError={(caught) => setError(caught.message || '无法打开这个 PDF。')}
      >
        {pageNumbers.map((pageNumber) => (
          <PdfPage
            key={pageNumber}
            pageNumber={pageNumber}
            width={width}
            scrollRoot={scrollRef}
            registerRef={registerRef}
          />
        ))}
      </Document>
    </div>
  )
}
