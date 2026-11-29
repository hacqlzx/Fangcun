/**
 * PDF 阅读器的按需加载壳：pdf.js 与 worker 只在第一次打开 PDF 时加载，
 * 加载失败就显示可读错误，不让整个工具页一起失败。
 */

import type { ReaderPdf } from '@fangcun/contracts'
import { type RefObject, useEffect, useState } from 'react'

type PdfModule = typeof import('./pdf')

let cached: PdfModule | null = null
let pending: Promise<PdfModule> | null = null

function loadPdf(): Promise<PdfModule> {
  if (cached !== null) return Promise.resolve(cached)
  pending ??= import('./pdf')
    .then((module) => {
      cached = module
      return module
    })
    .catch((caught: unknown) => {
      // 失败后不要缓存 rejected promise，下次打开 PDF 还能重试。
      pending = null
      throw caught
    })
  return pending
}

interface LazyPdfViewProps {
  readonly document: ReaderPdf
  readonly scrollRef: RefObject<HTMLElement | null>
  /** 用户正在拖拽分栏时暂停按新宽度重绘页面。 */
  readonly resizeActive?: boolean
}

/** 加载中 / 失败 / 就绪三种状态，调用方不必再包 Suspense。 */
export function LazyPdfView({ document, scrollRef, resizeActive = false }: LazyPdfViewProps) {
  const [module, setModule] = useState<PdfModule | null>(cached)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (module !== null) return
    let alive = true
    loadPdf()
      .then((loaded) => {
        if (alive) setModule(loaded)
      })
      .catch((caught: unknown) => {
        if (alive) setError(caught instanceof Error ? caught.message : 'PDF 阅读器加载失败。')
      })
    return () => {
      alive = false
    }
  }, [module])

  if (error !== null) {
    return <div className="reader-pdf-status is-error">PDF 阅读器加载失败：{error}</div>
  }
  if (module === null) {
    return <div className="reader-pdf-status">正在加载 PDF 阅读器…</div>
  }

  const PdfView = module.PdfView
  return <PdfView document={document} scrollRef={scrollRef} resizeActive={resizeActive} />
}
