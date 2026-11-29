/** 笔记工具页入口。 */

import '@blocknote/core/fonts/inter.css'
import '@blocknote/mantine/style.css'
import './styles.css'
import type { PartialBlock } from '@blocknote/core'
import { Button, MenuItem, MenuSeparator } from '@fangcun/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { aiIndicatorOf, parseGeneratedDocument } from '../shared/ai'
import {
  countWorkspaceContents,
  findWorkspace,
  makePageWithContent,
  type NotePage,
  type NoteWorkspace,
} from '../shared/model'
import { AiChatDrawer } from './components/ai-chat-drawer'
import { AiSummaryDialog } from './components/dialogs'
import { EditorPane } from './components/editor-pane'
import type { NotesEditor } from './components/editor-toolbar'
import { useNotesTheme } from './hooks'
import { NotesIcon } from './icons'
import { type DialogState, NotesDialogs } from './notes-dialogs'
import { NotesSidebar } from './sidebar'
import { useAiConfig } from './use-ai-config'
import { useNotesChat } from './use-notes-chat'
import { useNotesStore } from './use-notes-store'
import { useNotesSummary } from './use-notes-summary'

interface WorkspaceMenuState {
  id: string
  left: number
  top: number
}

/** 笔记工具页：侧栏工作区树 + 页面编辑区 + AI 总结 / 写作。 */
export function NotesPage() {
  const theme = useNotesTheme()
  const ai = useAiConfig()
  const notes = useNotesStore()
  const {
    store,
    collapsed,
    allPages,
    activePage,
    activeWorkspace,
    activeWorkspacePath,
    hasWorkspaces,
    updatePage,
    selectPage,
    createPage,
    addPage,
    deletePage,
    createWorkspace,
    renameWorkspace,
    deleteWorkspace,
    toggleCollapsed,
  } = notes
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [workspaceMenu, setWorkspaceMenu] = useState<WorkspaceMenuState | null>(null)
  const workspaceMenuRef = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<NotesEditor | null>(null)

  // 工作区菜单是 fixed 定位，避免被侧栏滚动区域裁掉。
  useEffect(() => {
    if (workspaceMenu === null) return
    const closeMenu = () => setWorkspaceMenu(null)
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && workspaceMenuRef.current?.contains(event.target)) return
      closeMenu()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closeMenu()
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', closeMenu, true)
    window.addEventListener('resize', closeMenu)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', closeMenu, true)
      window.removeEventListener('resize', closeMenu)
    }
  }, [workspaceMenu])

  const menuWorkspace =
    workspaceMenu === null ? undefined : findWorkspace(store.workspaces, workspaceMenu.id)
  const aiIndicator = aiIndicatorOf(ai.service.status, ai.snapshot, ai.readError)

  const openWorkspaceMenu = (workspace: NoteWorkspace, button: HTMLButtonElement) => {
    const rect = button.getBoundingClientRect()
    const width = 184
    const height = 120
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
    let top = rect.bottom + 4
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 4)
    }
    setWorkspaceMenu({ id: workspace.id, left, top })
  }

  const openRename = (page: NotePage) => {
    setDialog({ kind: 'rename', pageId: page.id, value: page.title })
  }

  const openDelete = (page: NotePage) => {
    setDialog({ kind: 'delete', pageId: page.id, title: page.title || '无标题笔记' })
  }

  const newPageInActiveWorkspace = () => {
    const workspace = activeWorkspace ?? store.workspaces[0]
    if (workspace !== undefined) {
      createPage(workspace.id)
      return
    }
    setDialog({ kind: 'workspace', value: '新工作区', parentId: null })
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'n') return
      const target = event.target as HTMLElement | null
      if (
        target !== null &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }
      event.preventDefault()
      newPageInActiveWorkspace()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const createNoteFromMarkdown = useCallback(
    (markdown: string): string | null => {
      const generated = parseGeneratedDocument(markdown)
      if (generated.body === '') return 'AI 返回的文档没有正文，请重试。'
      const editor = editorRef.current
      if (editor === null) return '编辑器还没准备好，请稍后再试。'
      const workspace = activeWorkspace
      if (workspace === null) return '当前没有可用工作区，请先选择一个工作区。'

      const parsed = editor.tryParseMarkdownToBlocks(generated.body) as PartialBlock[]
      const blocks: PartialBlock[] =
        parsed.length > 0 ? parsed : [{ type: 'paragraph', content: generated.body }]
      addPage(workspace.id, makePageWithContent(generated.title, blocks))
      return null
    },
    [activeWorkspace, addPage],
  )

  const registerEditor = useCallback((editor: NotesEditor | null) => {
    editorRef.current = editor
  }, [])

  const summary = useNotesSummary(ai)
  const chat = useNotesChat(ai, { createDocument: createNoteFromMarkdown })

  const normalizedQuery = query.trim().toLowerCase()
  const searchResults =
    normalizedQuery === ''
      ? []
      : allPages.filter(({ page }) => page.title.toLowerCase().includes(normalizedQuery))
  const favoritePages = allPages.filter(({ page }) => page.favorite)

  return (
    <div className="notes-page">
      <NotesSidebar
        workspaces={store.workspaces}
        activePageId={store.activePageId}
        collapsed={collapsed}
        query={query}
        normalizedQuery={normalizedQuery}
        searchResults={searchResults}
        favoritePages={favoritePages}
        workspaceMenuId={workspaceMenu?.id ?? null}
        onQueryChange={setQuery}
        onCreateWorkspace={() =>
          setDialog({ kind: 'workspace', value: '新工作区', parentId: null })
        }
        onToggleCollapsed={toggleCollapsed}
        onCreatePage={createPage}
        onOpenWorkspaceMenu={openWorkspaceMenu}
        onSelectPage={selectPage}
        onRenamePage={openRename}
        onToggleFavorite={(page) => updatePage(page.id, { favorite: !page.favorite })}
        onDeletePage={openDelete}
      />

      <main className="notes-main">
        {activePage === null || activeWorkspace === null ? (
          <div className="notes-empty">
            <div className="notes-empty-mark">
              <NotesIcon name={hasWorkspaces ? 'page' : 'folderPlus'} size={24} />
            </div>
            <h2>{hasWorkspaces ? '选择或新建一页' : '新建一个工作区'}</h2>
            <p>
              {hasWorkspaces
                ? '左侧按工作区组织笔记，选中页面后开始写作。'
                : '还没有工作区。先建一个工作区，再用页面记录内容。'}
            </p>
            <Button
              variant="primary"
              onClick={
                hasWorkspaces
                  ? newPageInActiveWorkspace
                  : () => setDialog({ kind: 'workspace', value: '新工作区', parentId: null })
              }
            >
              <NotesIcon name={hasWorkspaces ? 'plus' : 'folderPlus'} size={14} />
              {hasWorkspaces ? '新建页面' : '新建工作区'}
            </Button>
          </div>
        ) : (
          <EditorPane
            key={activePage.id}
            page={activePage}
            workspaceName={activeWorkspacePath.join(' / ') || activeWorkspace.name}
            theme={theme}
            aiIndicator={aiIndicator}
            onTitleChange={(title) => updatePage(activePage.id, { title })}
            onBlocksChange={(blocks) => updatePage(activePage.id, { blocks })}
            onToggleFavorite={() => updatePage(activePage.id, { favorite: !activePage.favorite })}
            onDelete={() => openDelete(activePage)}
            onSummarize={summary.start}
            onOpenChat={chat.openChat}
            onEditorReady={registerEditor}
          />
        )}
      </main>

      {workspaceMenu !== null && menuWorkspace !== undefined && (
        <div
          className="notes-ws-menu"
          role="menu"
          aria-label={`${menuWorkspace.name}的操作`}
          ref={workspaceMenuRef}
          style={{ left: workspaceMenu.left, top: workspaceMenu.top }}
        >
          <MenuItem
            role="menuitem"
            icon={<NotesIcon name="folderPlus" size={14} />}
            onClick={() => {
              setDialog({
                kind: 'workspace',
                value: '新工作区',
                parentId: menuWorkspace.id,
              })
              setWorkspaceMenu(null)
            }}
          >
            新建子工作区
          </MenuItem>
          <MenuItem
            role="menuitem"
            icon={<NotesIcon name="pencil" size={14} />}
            onClick={() => {
              setDialog({
                kind: 'workspaceRename',
                workspaceId: menuWorkspace.id,
                value: menuWorkspace.name,
              })
              setWorkspaceMenu(null)
            }}
          >
            重命名工作区
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            role="menuitem"
            danger
            icon={<NotesIcon name="trash" size={14} />}
            onClick={() => {
              const { childCount, pageCount } = countWorkspaceContents(menuWorkspace)
              setDialog({
                kind: 'workspaceDelete',
                workspaceId: menuWorkspace.id,
                name: menuWorkspace.name,
                childCount,
                pageCount,
              })
              setWorkspaceMenu(null)
            }}
          >
            删除工作区
          </MenuItem>
        </div>
      )}

      <NotesDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        onRenamePage={(pageId, value) => updatePage(pageId, { title: value })}
        onCreateWorkspace={createWorkspace}
        onRenameWorkspace={renameWorkspace}
        onDeleteWorkspace={deleteWorkspace}
        onDeletePage={deletePage}
      />
      {summary.summary !== null && (
        <AiSummaryDialog
          summary={summary.summary}
          onClose={summary.close}
          onRetry={summary.retry}
        />
      )}
      {chat.open && (
        <AiChatDrawer
          messages={chat.messages}
          input={chat.input}
          loading={chat.loading}
          generating={chat.generating}
          error={chat.error}
          model={ai.snapshot?.active?.model ?? ''}
          workspaceName={activeWorkspace?.name ?? ''}
          inputRef={chat.inputRef}
          scrollRef={chat.scrollRef}
          onInputChange={chat.setInput}
          onSend={chat.send}
          onGenerate={chat.generate}
          onSaveDocument={chat.saveDocument}
          onClose={chat.closeChat}
          onSuggestion={(value) => {
            chat.setInput(value)
            chat.inputRef.current?.focus()
          }}
        />
      )}
    </div>
  )
}
