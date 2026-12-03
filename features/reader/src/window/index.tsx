/** 阅读器小窗：同步当前文档（Markdown / 文本 / PDF），支持置顶、最大化与文档内查找。 */

import type { ReaderDocument } from '@fangcun/contracts'
import {
  readerChangedSchema,
  readerChannels,
  readerDocumentSchema,
  readerFileActivatedSchema,
  readerOpenExternalInputSchema,
  readerOutcomeSchema,
  readerPopoutAlwaysOnTopInputSchema,
  readerPopoutStateSchema,
  readerReadInputSchema,
  readerReadLinkInputSchema,
  readerVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { useCallback, useEffect, useRef, useState } from 'react'
import { FindBar } from '../ui/find-bar'
import { IconBook, IconClose as IconCloseOutline, IconFileText } from '../ui/icons'
import { MarkdownView } from '../ui/markdown'
import { LazyPdfView } from '../ui/pdf-lazy'
import { TextView } from '../ui/text'
import { IconClose, IconMaximize, IconMinimize, IconPin, IconRestore } from './icons'

const initialPath = new URLSearchParams(window.location.search).get('path') ?? ''

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '读取失败'
}

/** 阅读器小窗：自绘标题栏 + 当前文档正文，默认置顶，关闭即收回。 */
export function ReaderWindow() {
  const [file, setFile] = useState<ReaderDocument | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pinned, setPinned] = useState(true)
  const [maximized, setMaximized] = useState(false)
  const [busy, setBusy] = useState(initialPath !== '')
  const fileRef = useRef<ReaderDocument | null>(null)
  const loadSeq = useRef(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const docRef = useRef<HTMLElement>(null)

  const applyFile = useCallback((next: ReaderDocument, cancelPending = true) => {
    if (cancelPending) loadSeq.current += 1
    fileRef.current = next
    setFile(next)
    setError(null)
    setBusy(false)
    document.title = `${next.name} · 方寸阅读器`
  }, [])

  const loadFile = useCallback(
    async (path: string) => {
      const request = ++loadSeq.current
      setBusy(true)
      setError(null)
      try {
        const result = await call(
          readerChannels.read,
          {
            request: readerReadInputSchema,
            response: readerOutcomeSchema(readerDocumentSchema),
          },
          { path },
        )
        if (request !== loadSeq.current) return
        if (result.ok) applyFile(result.value, false)
        else setError(result.error.message)
      } catch (caught) {
        if (request === loadSeq.current) setError(messageOf(caught))
      } finally {
        if (request === loadSeq.current) setBusy(false)
      }
    },
    [applyFile],
  )

  useEffect(() => {
    if (initialPath !== '') void loadFile(initialPath)
  }, [loadFile])

  useEffect(
    () =>
      listen(readerChannels.fileActivated, readerFileActivatedSchema, ({ document: next }) => {
        applyFile(next)
      }),
    [applyFile],
  )

  useEffect(
    () =>
      listen(readerChannels.changed, readerChangedSchema, () => {
        const current = fileRef.current
        if (current !== null) void loadFile(current.path)
      }),
    [loadFile],
  )

  const currentPath = file?.path ?? null
  useEffect(() => {
    // 只看路径：勾选待办会重新下发同一文档，不能把阅读位置拉回顶部。
    if (currentPath !== null) scrollRef.current?.scrollTo({ top: 0 })
  }, [currentPath])

  useEffect(() => window.fangcun.windowControls.onMaximizedChange(setMaximized), [])

  const openRelative = useCallback(
    async (href: string) => {
      const current = fileRef.current
      if (current === null) return
      setBusy(true)
      setError(null)
      try {
        const result = await call(
          readerChannels.readLink,
          {
            request: readerReadLinkInputSchema,
            response: readerOutcomeSchema(readerDocumentSchema),
          },
          { documentPath: current.path, href },
        )
        if (result.ok) applyFile(result.value)
        else setError(result.error.message)
      } catch (caught) {
        setError(messageOf(caught))
      } finally {
        setBusy(false)
      }
    },
    [applyFile],
  )

  const openExternal = useCallback(async (url: string) => {
    try {
      const result = await call(
        readerChannels.openExternal,
        {
          request: readerOpenExternalInputSchema,
          response: readerVoidOutcomeSchema,
        },
        { url },
      )
      if (!result.ok) setError(result.error.message)
    } catch (caught) {
      setError(messageOf(caught))
    }
  }, [])

  const togglePin = useCallback(async () => {
    const next = !pinned
    try {
      const result = await call(
        readerChannels.popoutSetAlwaysOnTop,
        {
          request: readerPopoutAlwaysOnTopInputSchema,
          response: readerPopoutStateSchema,
        },
        { on: next },
      )
      setPinned(result)
    } catch {
      setPinned(next)
    }
  }, [pinned])

  const close = useCallback(() => {
    void call(readerChannels.popoutClose, { response: readerVoidOutcomeSchema }).catch(
      () => undefined,
    )
  }, [])

  const toggleMaximize = useCallback(async () => {
    try {
      setMaximized(await window.fangcun.windowControls.toggleMaximize())
    } catch {
      // 最大化失败不影响阅读。
    }
  }, [])

  return (
    <div className="reader-window-root">
      <header className="reader-window-bar">
        <span className="reader-window-mark" aria-hidden="true">
          <IconBook width={14} height={14} />
        </span>
        <span className="reader-window-title" title={file?.name ?? '阅读器小窗'}>
          {file?.name ?? '阅读器小窗'}
        </span>
        {file !== null && file.relativePath !== file.name ? (
          <span className="reader-window-path" title={file.relativePath}>
            {file.relativePath}
          </span>
        ) : null}
        <span className="reader-window-spacer" />
        {busy ? <span className="reader-window-status">读取中…</span> : null}
        <button
          type="button"
          className={pinned ? 'reader-window-btn is-active' : 'reader-window-btn'}
          title={pinned ? '取消置顶' : '置顶'}
          aria-pressed={pinned}
          onClick={() => void togglePin()}
        >
          <IconPin pinned={pinned} />
        </button>
        <button
          type="button"
          className="reader-window-btn"
          title="最小化"
          onClick={() => void window.fangcun.windowControls.minimize()}
        >
          <IconMinimize />
        </button>
        <button
          type="button"
          className="reader-window-btn"
          title={maximized ? '向下还原' : '最大化'}
          onClick={() => void toggleMaximize()}
        >
          {maximized ? <IconRestore /> : <IconMaximize />}
        </button>
        <button
          type="button"
          className="reader-window-btn reader-window-close"
          title="关闭小窗"
          onClick={close}
        >
          <IconClose />
        </button>
      </header>

      {error !== null ? (
        <div className="reader-window-error" role="alert">
          <span>{error}</span>
          <button type="button" aria-label="关闭提示" onClick={() => setError(null)}>
            <IconCloseOutline />
          </button>
        </div>
      ) : null}

      {file !== null && file.format !== 'pdf' ? (
        <FindBar
          contentRef={docRef}
          scrollRef={scrollRef}
          contentKey={`${file.path}:${file.mtime}`}
        />
      ) : null}

      <main className="reader-window-scroll" ref={scrollRef}>
        {file === null ? (
          <div className="reader-window-empty">
            <IconFileText width={28} height={28} />
            <p>{busy ? '正在读取文档…' : '还没有可显示的文档'}</p>
            <span>
              {busy ? '从阅读器同步当前文件。' : '从阅读器选择一个文档，内容会同步到这个小窗。'}
            </span>
          </div>
        ) : file.format === 'pdf' ? (
          <LazyPdfView document={file} scrollRef={scrollRef} />
        ) : (
          <article
            className={
              file.format === 'markdown'
                ? 'reader-doc reader-window-doc'
                : 'reader-doc reader-window-doc is-text'
            }
            ref={docRef}
            aria-label={file.name}
          >
            {file.format === 'markdown' ? (
              <MarkdownView
                file={file}
                onOpenRelative={(href) => void openRelative(href)}
                onOpenExternal={(url) => void openExternal(url)}
                onError={setError}
              />
            ) : (
              <TextView file={file} />
            )}
          </article>
        )}
      </main>
    </div>
  )
}
