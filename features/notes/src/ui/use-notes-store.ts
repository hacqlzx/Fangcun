/** 笔记页的本地存档与工作区树状态。 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addChildWorkspaceToTree,
  addPageToTree,
  collectWorkspaceIds,
  findWorkspace,
  flattenPages,
  loadStore,
  makePage,
  type NotePage,
  type NotesStore,
  type NoteWorkspace,
  removePageFromTree,
  removeWorkspaceFromTree,
  renameWorkspaceInTree,
  saveStore,
  uid,
  updatePageInTree,
  workspacePath,
  workspaceTones,
} from '../shared/model'

/** 笔记页的本地状态：工作区树、页面增删改、折叠状态与存档。 */
export function useNotesStore() {
  const [store, setStore] = useState<NotesStore>(loadStore)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const storeRef = useRef(store)
  storeRef.current = store

  useEffect(() => {
    const timer = setTimeout(() => saveStore(store), 300)
    return () => clearTimeout(timer)
  }, [store])

  useEffect(
    () => () => {
      saveStore(storeRef.current)
    },
    [],
  )

  const allPages = useMemo(() => flattenPages(store.workspaces), [store.workspaces])
  const activeEntry = allPages.find((entry) => entry.page.id === store.activePageId) ?? null
  const activePage = activeEntry?.page ?? null
  const activeWorkspace =
    activeEntry?.workspace ??
    (store.activeWorkspaceId === null
      ? undefined
      : findWorkspace(store.workspaces, store.activeWorkspaceId)) ??
    store.workspaces[0] ??
    null
  const activeWorkspacePath =
    activeEntry === null ? [] : workspacePath(store.workspaces, activeEntry.workspace.id)

  const updatePage = useCallback(
    (pageId: string, patch: Partial<Pick<NotePage, 'title' | 'blocks' | 'favorite'>>) => {
      setStore((current) => ({
        ...current,
        workspaces: updatePageInTree(current.workspaces, pageId, patch),
      }))
    },
    [],
  )

  const selectPage = useCallback((workspaceId: string, pageId: string) => {
    setStore((current) => ({
      ...current,
      activeWorkspaceId: workspaceId,
      activePageId: pageId,
    }))
  }, [])

  const createPage = useCallback((workspaceId: string) => {
    const page = makePage()
    setStore((current) => ({
      ...current,
      activeWorkspaceId: workspaceId,
      activePageId: page.id,
      workspaces: addPageToTree(current.workspaces, workspaceId, page),
    }))
  }, [])

  const addPage = useCallback((workspaceId: string, page: NotePage) => {
    setStore((current) => ({
      ...current,
      workspaces: addPageToTree(current.workspaces, workspaceId, page),
      activeWorkspaceId: workspaceId,
      activePageId: page.id,
    }))
    setCollapsed((current) => {
      const next = new Set(current)
      next.delete(workspaceId)
      return next
    })
  }, [])

  const deletePage = useCallback((pageId: string) => {
    setStore((current) => {
      const currentEntry = flattenPages(current.workspaces).find(
        (entry) => entry.page.id === pageId,
      )
      const workspaces = removePageFromTree(current.workspaces, pageId)
      if (current.activePageId !== pageId) return { ...current, workspaces }

      const sameWorkspace =
        currentEntry === undefined
          ? undefined
          : findWorkspace(workspaces, currentEntry.workspace.id)
      const nextInWorkspace = sameWorkspace?.pages[0]
      const fallback = flattenPages(workspaces)[0]

      return {
        ...current,
        workspaces,
        activePageId: nextInWorkspace?.id ?? fallback?.page.id ?? null,
        activeWorkspaceId:
          nextInWorkspace === undefined
            ? (fallback?.workspace.id ?? current.activeWorkspaceId)
            : (sameWorkspace?.id ?? current.activeWorkspaceId),
      }
    })
  }, [])

  const createWorkspace = useCallback(
    (name: string, parentId: string | null) => {
      const workspaceId = uid()
      const parent = parentId === null ? undefined : findWorkspace(store.workspaces, parentId)
      const tone =
        parent?.tone ?? workspaceTones[store.workspaces.length % workspaceTones.length] ?? 'slate'
      const workspace: NoteWorkspace = {
        id: workspaceId,
        name,
        tone,
        pages: [],
        children: [],
      }
      setStore((current) => ({
        ...current,
        workspaces:
          parentId === null
            ? [...current.workspaces, workspace]
            : addChildWorkspaceToTree(current.workspaces, parentId, workspace),
        activeWorkspaceId: workspaceId,
        activePageId: null,
      }))
      if (parentId !== null) {
        setCollapsed((current) => {
          const next = new Set(current)
          next.delete(parentId)
          return next
        })
      }
    },
    [store.workspaces],
  )

  const renameWorkspace = useCallback((workspaceId: string, name: string) => {
    setStore((current) => ({
      ...current,
      workspaces: renameWorkspaceInTree(current.workspaces, workspaceId, name),
    }))
  }, [])

  const deleteWorkspace = useCallback((workspaceId: string) => {
    const target = findWorkspace(storeRef.current.workspaces, workspaceId)
    if (target === undefined) return
    const removedIds = collectWorkspaceIds(target)

    setStore((current) => {
      const workspaces = removeWorkspaceFromTree(current.workspaces, workspaceId)
      const activePageExists =
        current.activePageId !== null &&
        flattenPages(workspaces).some((entry) => entry.page.id === current.activePageId)
      const activeWorkspaceExists =
        current.activeWorkspaceId !== null &&
        findWorkspace(workspaces, current.activeWorkspaceId) !== undefined

      // 删掉的不是当前内容时保持选中，否则回退到剩余页面的第一项。
      if (activePageExists || (current.activePageId === null && activeWorkspaceExists)) {
        return { ...current, workspaces }
      }

      const fallback = flattenPages(workspaces)[0]
      return {
        ...current,
        workspaces,
        activePageId: fallback?.page.id ?? null,
        activeWorkspaceId: fallback?.workspace.id ?? workspaces[0]?.id ?? null,
      }
    })

    setCollapsed((current) => {
      const next = new Set(current)
      for (const id of removedIds) next.delete(id)
      return next
    })
  }, [])

  const toggleCollapsed = useCallback((workspaceId: string) => {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(workspaceId)) next.delete(workspaceId)
      else next.add(workspaceId)
      return next
    })
  }, [])

  return {
    store,
    collapsed,
    allPages,
    activePage,
    activeWorkspace,
    activeWorkspacePath,
    hasWorkspaces: store.workspaces.length > 0,
    updatePage,
    selectPage,
    createPage,
    addPage,
    deletePage,
    createWorkspace,
    renameWorkspace,
    deleteWorkspace,
    toggleCollapsed,
  }
}
