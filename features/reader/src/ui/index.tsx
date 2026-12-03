/** 阅读器页：文件夹树、Markdown / 文本 / PDF 阅读、文档内查找与阅读小窗。 */

import './styles.css'
import {
  type ReaderDocument,
  type ReaderEntry,
  type ReaderOpenResult,
  type ReaderState,
  readerChangedSchema,
  readerChannels,
  readerDocumentSchema,
  readerFileActivatedSchema,
  readerListInputSchema,
  readerOpenExternalInputSchema,
  readerOpenResultSchema,
  readerOutcomeSchema,
  readerPopoutChangedSchema,
  readerPopoutInputSchema,
  readerPopoutStateSchema,
  readerReadInputSchema,
  readerReadLinkInputSchema,
  readerStateSchema,
  readerTreeSchema,
  readerVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { Button, IconButton, Splitter, Tree } from '@fangcun/ui'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { EmptyDocument, type EntryMap, TreeNode, Welcome } from './components'
import { FindBar } from './find-bar'
import {
  IconClose,
  IconFilePdf,
  IconFileText,
  IconFolderOpen,
  IconPanelLeft,
  IconPopout,
  IconRefresh,
} from './icons'
import { MarkdownView } from './markdown'
import { LazyPdfView } from './pdf-lazy'
import { remember } from './storage'
import { TextView } from './text'
import { useTreeLayout } from './use-tree-layout'

const LAST_FOLDER_KEY = 'fangcun-reader-folder'
const LAST_FILE_KEY = 'fangcun-reader-file'

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '读取失败'
}

/** 收集根目录与文件之间需要展开的目录；路径来自主进程，按系统分隔符向上截取。 */
function ancestorDirectories(rootPath: string, filePath: string): string[] {
  const separator = filePath.includes('\\') ? '\\' : '/'
  const root = rootPath.endsWith(separator) ? rootPath.slice(0, -1) : rootPath
  const directories: string[] = []
  let currentPath = filePath
  while (true) {
    const index = currentPath.lastIndexOf(separator)
    if (index <= 0) break
    currentPath = currentPath.slice(0, index)
    if (currentPath.length <= root.length) break
    directories.unshift(currentPath)
  }
  return directories
}

/** 阅读器：VS Code 风格文件夹树 + Markdown / 文本 / PDF 阅读。 */
export function ReaderPage() {
  const [root, setRoot] = useState<ReaderState | null>(null)
  const [entriesByPath, setEntriesByPath] = useState<EntryMap>({})
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const [loadingPaths, setLoadingPaths] = useState<ReadonlySet<string>>(() => new Set())
  const [current, setCurrent] = useState<ReaderDocument | null>(null)
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [popoutOpen, setPopoutOpen] = useState(false)
  const pageRef = useRef<HTMLElement>(null)
  const docScrollRef = useRef<HTMLDivElement>(null)
  const docRef = useRef<HTMLElement>(null)
  const {
    treeHidden,
    treeResizing,
    visibleTreeWidth,
    minTreeWidth,
    maxTreeWidth,
    toggleTree,
    changeTreeWidth,
    startTreeResize,
    commitTreeWidth,
    resetTreeWidth,
  } = useTreeLayout(pageRef, root !== null)

  const applyOpenResult = useCallback((result: ReaderOpenResult, restoreLastFile = false) => {
    setRoot({ rootPath: result.rootPath, rootName: result.rootName })
    setEntriesByPath({ [result.tree.path]: result.tree.entries })
    setExpanded(new Set())
    setCurrent(result.file)
    setError(null)
    remember(LAST_FOLDER_KEY, result.rootPath)
    if (result.file !== null) remember(LAST_FILE_KEY, result.file.path)
    else if (!restoreLastFile) remember(LAST_FILE_KEY, null)
  }, [])

  useEffect(() => {
    let alive = true

    const restoreLastFile = async () => {
      let lastFile: string | null = null
      try {
        lastFile = localStorage.getItem(LAST_FILE_KEY)
      } catch {
        lastFile = null
      }
      if (lastFile === null) return

      const fileResult = await call(
        readerChannels.read,
        {
          request: readerReadInputSchema,
          response: readerOutcomeSchema(readerDocumentSchema),
        },
        { path: lastFile },
      )
      if (!alive) return
      if (fileResult.ok) setCurrent(fileResult.value)
      else remember(LAST_FILE_KEY, null)
    }

    const restore = async () => {
      try {
        const state = await call(readerChannels.state, { response: readerStateSchema })
        if (!alive) return

        if (state !== null) {
          const result = await call(
            readerChannels.list,
            {
              request: readerListInputSchema,
              response: readerOutcomeSchema(readerTreeSchema),
            },
            { path: state.rootPath },
          )
          if (!alive) return
          if (result.ok) {
            setRoot(state)
            setEntriesByPath({ [result.value.path]: result.value.entries })
            await restoreLastFile()
          } else {
            remember(LAST_FOLDER_KEY, null)
            remember(LAST_FILE_KEY, null)
          }
          return
        }

        let last: string | null = null
        try {
          last = localStorage.getItem(LAST_FOLDER_KEY)
        } catch {
          last = null
        }
        if (last === null) return

        const result = await call(
          readerChannels.openFolderPath,
          {
            request: readerListInputSchema,
            response: readerOutcomeSchema(readerOpenResultSchema),
          },
          { path: last },
        )
        if (!alive) return
        if (result.ok) {
          applyOpenResult(result.value, true)
          await restoreLastFile()
        } else {
          remember(LAST_FOLDER_KEY, null)
          remember(LAST_FILE_KEY, null)
        }
      } catch (caught) {
        if (alive) setError(messageOf(caught))
      } finally {
        if (alive) setRestoring(false)
      }
    }

    void restore()
    return () => {
      alive = false
    }
  }, [applyOpenResult])

  useEffect(() => {
    let alive = true
    const off = listen(readerChannels.popoutChanged, readerPopoutChangedSchema, ({ open }) => {
      setPopoutOpen(open)
    })
    void call(readerChannels.popoutState, { response: readerPopoutStateSchema })
      .then((open) => {
        if (alive) setPopoutOpen(open)
      })
      .catch(() => undefined)
    return () => {
      alive = false
      off()
    }
  }, [])

  useEffect(
    () =>
      listen(readerChannels.fileActivated, readerFileActivatedSchema, ({ document }) => {
        setCurrent(document)
        setError(null)
        remember(LAST_FILE_KEY, document.path)
      }),
    [],
  )

  const currentPath = current?.path ?? null
  useEffect(() => {
    if (currentPath !== null) docScrollRef.current?.scrollTo({ top: 0 })
  }, [currentPath])

  // 展开是异步的，选中行出现后补一次滚动；只对文档切换生效，避免用户展开其它目录时被拉回。
  const pendingReveal = useRef(false)
  useEffect(() => {
    if (currentPath !== null) pendingReveal.current = true
  }, [currentPath])

  const openFolder = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await call(readerChannels.openFolder, {
        response: readerOutcomeSchema(readerOpenResultSchema.nullable()),
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      if (result.value !== null) applyOpenResult(result.value)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }, [applyOpenResult])

  const openFile = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await call(readerChannels.openFile, {
        response: readerOutcomeSchema(readerOpenResultSchema.nullable()),
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      if (result.value !== null) applyOpenResult(result.value)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }, [applyOpenResult])

  const loadDirectory = useCallback(async (directoryPath: string) => {
    setLoadingPaths((currentPaths) => new Set(currentPaths).add(directoryPath))
    try {
      const result = await call(
        readerChannels.list,
        {
          request: readerListInputSchema,
          response: readerOutcomeSchema(readerTreeSchema),
        },
        { path: directoryPath },
      )
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setEntriesByPath((currentEntries) => ({
        ...currentEntries,
        [result.value.path]: result.value.entries,
      }))
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setLoadingPaths((currentPaths) => {
        const next = new Set(currentPaths)
        next.delete(directoryPath)
        return next
      })
    }
  }, [])

  // 文档可能来自链接、独立小窗或上次会话恢复，不一定经过点击树行：
  // 这里统一展开它所在的各级目录，保证左侧树始终同步选中。
  useEffect(() => {
    if (root === null || currentPath === null) return
    const directories = ancestorDirectories(root.rootPath, currentPath)
    if (directories.length === 0) return
    setExpanded((currentExpanded) => {
      let changed = false
      const next = new Set(currentExpanded)
      for (const directory of directories) {
        if (next.has(directory)) continue
        next.add(directory)
        changed = true
      }
      return changed ? next : currentExpanded
    })
    for (const directory of directories) {
      if (entriesByPath[directory] === undefined) void loadDirectory(directory)
    }
  }, [root, currentPath, entriesByPath, loadDirectory])

  // 选中行要在目录内容加载完成后才出现，所以滚动放到 entriesByPath 更新之后再尝试。
  useEffect(() => {
    if (!pendingReveal.current || treeHidden) return
    const row = pageRef.current?.querySelector<HTMLElement>('.reader-tree .fc-tree-row.is-active')
    if (row === null || row === undefined) return
    row.scrollIntoView({ block: 'nearest' })
    pendingReveal.current = false
  }, [treeHidden, currentPath, entriesByPath])

  const toggleDirectory = useCallback(
    (entry: ReaderEntry) => {
      if (expanded.has(entry.path)) {
        setExpanded((currentExpanded) => {
          const next = new Set(currentExpanded)
          next.delete(entry.path)
          return next
        })
        return
      }
      setExpanded((currentExpanded) => new Set(currentExpanded).add(entry.path))
      if (entriesByPath[entry.path] === undefined) void loadDirectory(entry.path)
    },
    [entriesByPath, expanded, loadDirectory],
  )

  const selectFile = useCallback(async (entry: ReaderEntry) => {
    if (entry.kind !== 'file') return
    setBusy(true)
    setError(null)
    try {
      const result = await call(
        readerChannels.read,
        {
          request: readerReadInputSchema,
          response: readerOutcomeSchema(readerDocumentSchema),
        },
        { path: entry.path },
      )
      if (result.ok) {
        setCurrent(result.value)
        remember(LAST_FILE_KEY, result.value.path)
      } else setError(result.error.message)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }, [])

  const openRelative = useCallback(
    async (href: string) => {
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
        if (result.ok) {
          setCurrent(result.value)
          remember(LAST_FILE_KEY, result.value.path)
        } else setError(result.error.message)
      } catch (caught) {
        setError(messageOf(caught))
      } finally {
        setBusy(false)
      }
    },
    [current],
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

  const openPopout = useCallback(async () => {
    if (current === null) return
    setBusy(true)
    setError(null)
    try {
      const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
      const result = await call(
        readerChannels.popoutOpen,
        {
          request: readerPopoutInputSchema,
          response: readerOutcomeSchema(readerPopoutStateSchema),
        },
        { path: current.path, theme },
      )
      if (!result.ok) setError(result.error.message)
      else setPopoutOpen(result.value)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }, [current])

  const closePopout = useCallback(async () => {
    try {
      const result = await call(readerChannels.popoutClose, {
        response: readerVoidOutcomeSchema,
      })
      if (!result.ok) setError(result.error.message)
      else setPopoutOpen(false)
    } catch (caught) {
      setError(messageOf(caught))
    }
  }, [])

  /** 重新列出根目录与所有已展开目录。 */
  const listTrees = useCallback(async () => {
    if (root === null) return
    const paths = [root.rootPath, ...expanded]
    const nextEntries: Record<string, readonly ReaderEntry[]> = {}
    let rootError: string | null = null
    for (const path of paths) {
      const result = await call(
        readerChannels.list,
        {
          request: readerListInputSchema,
          response: readerOutcomeSchema(readerTreeSchema),
        },
        { path },
      )
      if (result.ok) nextEntries[result.value.path] = result.value.entries
      else if (path === root.rootPath) rootError = result.error.message
    }
    setEntriesByPath((currentEntries) => ({ ...currentEntries, ...nextEntries }))
    if (rootError !== null) setError(rootError)
  }, [expanded, root])

  const refresh = useCallback(async () => {
    if (root === null) return
    setBusy(true)
    setError(null)
    try {
      await listTrees()

      if (current !== null) {
        const result = await call(
          readerChannels.read,
          {
            request: readerReadInputSchema,
            response: readerOutcomeSchema(readerDocumentSchema),
          },
          { path: current.path },
        )
        if (result.ok) setCurrent(result.value)
        else {
          setCurrent(null)
          remember(LAST_FILE_KEY, null)
        }
      }
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }, [current, listTrees])

  // 根目录文件变化由主进程监听并推送；这里只做去抖后的刷新。
  useEffect(() => {
    if (root === null) return
    return listen(readerChannels.changed, readerChangedSchema, (payload) => {
      if (payload.rootPath === root.rootPath) void refresh()
    })
  }, [root, refresh])

  const rootEntries = root === null ? [] : (entriesByPath[root.rootPath] ?? [])

  function renderEntries(entries: readonly ReaderEntry[]): ReactNode {
    return entries.map((entry) => (
      <TreeNode
        key={entry.path}
        entry={entry}
        expanded={expanded}
        loading={loadingPaths}
        entries={entriesByPath}
        activePath={current?.path ?? null}
        onToggle={toggleDirectory}
        onSelect={(item) => void selectFile(item)}
      />
    ))
  }

  if (restoring) {
    return (
      <section className="reader-page reader-boot">
        <span>正在打开上次文件夹…</span>
      </section>
    )
  }

  if (root === null) {
    return (
      <section className="reader-page reader-page-welcome">
        <Welcome
          busy={busy}
          onOpenFolder={() => void openFolder()}
          onOpenFile={() => void openFile()}
        />
        {error !== null ? (
          <div className="reader-error reader-error-welcome" role="alert">
            <span>{error}</span>
            <IconButton label="关闭提示" size="sm" onClick={() => setError(null)}>
              <IconClose />
            </IconButton>
          </div>
        ) : null}
      </section>
    )
  }

  return (
    <section ref={pageRef} className={treeHidden ? 'reader-page is-tree-hidden' : 'reader-page'}>
      {treeHidden ? null : (
        <aside className="reader-sidebar" aria-label="文档目录">
          <header className="reader-sidebar-head">
            <span className="reader-root" title={root.rootPath}>
              <IconFolderOpen className="reader-root-icon" />
              <span className="reader-root-name">{root.rootName}</span>
            </span>
            <IconButton label="刷新目录" disabled={busy} onClick={() => void refresh()}>
              <IconRefresh />
            </IconButton>
          </header>

          <Tree ariaLabel="文档" className="reader-tree">
            {rootEntries.length === 0 ? (
              <p className="reader-tree-empty">这个文件夹里没有可阅读的文件</p>
            ) : (
              renderEntries(rootEntries)
            )}
          </Tree>

          <footer className="reader-sidebar-foot">
            <Button
              variant="ghost"
              size="lg"
              block
              disabled={busy}
              onClick={() => void openFolder()}
            >
              <IconFolderOpen />
              打开其他文件夹
            </Button>
          </footer>
        </aside>
      )}

      {treeHidden ? null : (
        <Splitter
          label="调整文件树宽度"
          value={visibleTreeWidth}
          min={minTreeWidth}
          max={maxTreeWidth}
          onChange={changeTreeWidth}
          onDragStart={startTreeResize}
          onCommit={commitTreeWidth}
          onReset={resetTreeWidth}
        />
      )}

      <div className="reader-main">
        <header className="reader-toolbar">
          <IconButton label={treeHidden ? '显示文件树' : '隐藏文件树'} onClick={toggleTree}>
            <IconPanelLeft />
          </IconButton>
          {treeHidden ? (
            <IconButton label="打开文件夹" disabled={busy} onClick={() => void openFolder()}>
              <IconFolderOpen />
            </IconButton>
          ) : null}
          <div className="reader-breadcrumb">
            {current === null ? (
              <span className="reader-toolbar-hint">
                {treeHidden ? '文件树已隐藏' : '从左侧选择文档'}
              </span>
            ) : (
              <>
                {current.format === 'pdf' ? (
                  <IconFilePdf className="reader-breadcrumb-icon" />
                ) : (
                  <IconFileText className="reader-breadcrumb-icon" />
                )}
                <span className="reader-current-name">{current.name}</span>
                {current.format === 'text' ? (
                  <span className="reader-doc-encoding" title="文本编码">
                    {current.encoding}
                  </span>
                ) : null}
                {current.relativePath === current.name ? null : (
                  <span className="reader-current-path">{current.relativePath}</span>
                )}
              </>
            )}
          </div>
          <div className="reader-toolbar-actions">
            {busy ? <span className="reader-toolbar-status">读取中…</span> : null}
            <IconButton
              label={popoutOpen ? '聚焦阅读小窗' : '在独立小窗中阅读'}
              active={popoutOpen}
              disabled={busy || current === null}
              onClick={() => void openPopout()}
            >
              <IconPopout />
            </IconButton>
            {popoutOpen ? (
              <IconButton label="收回小窗" onClick={() => void closePopout()}>
                <IconClose />
              </IconButton>
            ) : null}
            <IconButton label="打开文档" disabled={busy} onClick={() => void openFile()}>
              <IconFileText />
            </IconButton>
            <IconButton label="刷新" disabled={busy} onClick={() => void refresh()}>
              <IconRefresh />
            </IconButton>
          </div>
        </header>

        {error !== null ? (
          <div className="reader-error" role="alert">
            <span>{error}</span>
            <IconButton label="关闭提示" size="sm" onClick={() => setError(null)}>
              <IconClose />
            </IconButton>
          </div>
        ) : null}

        {current !== null && current.format !== 'pdf' ? (
          <FindBar
            contentRef={docRef}
            scrollRef={docScrollRef}
            contentKey={`${current.path}:${current.mtime}`}
          />
        ) : null}

        <div className="reader-doc-scroll" ref={docScrollRef}>
          {current === null ? (
            <EmptyDocument />
          ) : current.format === 'pdf' ? (
            <LazyPdfView document={current} scrollRef={docScrollRef} resizeActive={treeResizing} />
          ) : (
            <article
              className={current.format === 'markdown' ? 'reader-doc' : 'reader-doc is-text'}
              ref={docRef}
              aria-label={current.name}
            >
              {current.format === 'markdown' ? (
                <MarkdownView
                  file={current}
                  onOpenRelative={(href) => void openRelative(href)}
                  onOpenExternal={(url) => void openExternal(url)}
                  onError={setError}
                />
              ) : (
                <TextView file={current} />
              )}
            </article>
          )}
        </div>
      </div>
    </section>
  )
}
