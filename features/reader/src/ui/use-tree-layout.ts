/**
 * 阅读器文件树布局：可拖宽、可折叠，宽度与折叠状态保存在本机。
 * 拖动期间直接写 CSS 变量，避免逐帧触发 React 重渲染导致 PDF 白屏。
 */

import { type RefObject, useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { remember, storedValue } from './storage'

const TREE_WIDTH_KEY = 'fangcun-reader-tree-width'
const TREE_HIDDEN_KEY = 'fangcun-reader-tree-hidden'
const DEFAULT_TREE_WIDTH = 260
const MIN_TREE_WIDTH = 180
const MAX_TREE_WIDTH = 560
/** 拖到最宽时也给正文留出足够空间。 */
const MIN_DOC_WIDTH = 380

function initialTreeWidth(): number {
  const parsed = Number(storedValue(TREE_WIDTH_KEY))
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_TREE_WIDTH
  return Math.min(MAX_TREE_WIDTH, Math.max(MIN_TREE_WIDTH, Math.round(parsed)))
}

export interface TreeLayout {
  readonly treeHidden: boolean
  readonly treeResizing: boolean
  readonly visibleTreeWidth: number
  readonly minTreeWidth: number
  readonly maxTreeWidth: number
  readonly toggleTree: () => void
  readonly changeTreeWidth: (width: number) => void
  readonly startTreeResize: () => void
  readonly commitTreeWidth: (width: number) => void
  readonly resetTreeWidth: () => void
}

/**
 * 文件树布局状态；`enabled` 为 true 时（已打开文件夹、页面已挂载）开始测量容器宽度。
 */
export function useTreeLayout(
  pageRef: RefObject<HTMLElement | null>,
  enabled: boolean,
): TreeLayout {
  const [treeWidth, setTreeWidth] = useState(initialTreeWidth)
  const [treeHidden, setTreeHidden] = useState(() => storedValue(TREE_HIDDEN_KEY) === '1')
  const [treeResizing, setTreeResizing] = useState(false)
  const [pageWidth, setPageWidth] = useState(0)

  // 窗口变窄时只压缩显示宽度，正文至少保留 MIN_DOC_WIDTH；
  // treeWidth 保留用户的选择，窗口变宽后自动恢复。
  useEffect(() => {
    const page = pageRef.current
    if (!enabled || page === null) return
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0
      if (width > 0) setPageWidth(width)
    })
    observer.observe(page)
    return () => observer.disconnect()
  }, [enabled, pageRef])

  const maxTreeWidth =
    pageWidth > 0
      ? Math.max(MIN_TREE_WIDTH, Math.min(MAX_TREE_WIDTH, pageWidth - MIN_DOC_WIDTH))
      : MAX_TREE_WIDTH
  const visibleTreeWidth = Math.min(treeWidth, maxTreeWidth)

  // 宽度通过 CSS 变量驱动布局；拖动时直接改它，避免每帧重渲染右侧 PDF。
  // enabled 变化意味着阅读页刚挂载（pageRef 此时才可用），必须重新写一次变量。
  useLayoutEffect(() => {
    pageRef.current?.style.setProperty('--reader-tree-width', `${visibleTreeWidth}px`)
  }, [enabled, pageRef, visibleTreeWidth])

  const changeTreeWidth = useCallback(
    (next: number) => {
      pageRef.current?.style.setProperty('--reader-tree-width', `${next}px`)
    },
    [pageRef],
  )

  const commitTreeWidth = useCallback((next: number) => {
    setTreeWidth(next)
    setTreeResizing(false)
    remember(TREE_WIDTH_KEY, String(next))
  }, [])

  const startTreeResize = useCallback(() => setTreeResizing(true), [])

  const toggleTree = useCallback(() => {
    setTreeHidden((currentHidden) => {
      const next = !currentHidden
      remember(TREE_HIDDEN_KEY, next ? '1' : null)
      return next
    })
  }, [])

  const resetTreeWidth = useCallback(() => {
    setTreeWidth(DEFAULT_TREE_WIDTH)
    remember(TREE_WIDTH_KEY, String(DEFAULT_TREE_WIDTH))
  }, [])

  return {
    treeHidden,
    treeResizing,
    visibleTreeWidth,
    minTreeWidth: MIN_TREE_WIDTH,
    maxTreeWidth,
    toggleTree,
    changeTreeWidth,
    startTreeResize,
    commitTreeWidth,
    resetTreeWidth,
  }
}
