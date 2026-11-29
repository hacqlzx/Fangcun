/** 笔记侧栏：搜索、收藏与工作区树。 */

import { IconButton, Tree, TreeItem } from '@fangcun/ui'
import type { ReactElement } from 'react'
import type { NotePage, NoteWorkspace } from '../shared/model'
import { NotesIcon } from './icons'
import { PageRow } from './page-row'

export interface PageEntry {
  readonly page: NotePage
  readonly workspace: NoteWorkspace
}

interface NotesSidebarProps {
  readonly workspaces: readonly NoteWorkspace[]
  readonly activePageId: string | null
  readonly collapsed: ReadonlySet<string>
  readonly query: string
  readonly normalizedQuery: string
  readonly searchResults: readonly PageEntry[]
  readonly favoritePages: readonly PageEntry[]
  readonly workspaceMenuId: string | null
  readonly onQueryChange: (value: string) => void
  readonly onCreateWorkspace: () => void
  readonly onToggleCollapsed: (workspaceId: string) => void
  readonly onCreatePage: (workspaceId: string) => void
  readonly onOpenWorkspaceMenu: (workspace: NoteWorkspace, button: HTMLButtonElement) => void
  readonly onSelectPage: (workspaceId: string, pageId: string) => void
  readonly onRenamePage: (page: NotePage) => void
  readonly onToggleFavorite: (page: NotePage) => void
  readonly onDeletePage: (page: NotePage) => void
}

/** 笔记侧栏：搜索、收藏、工作区树与页面行。 */
export function NotesSidebar({
  workspaces,
  activePageId,
  collapsed,
  query,
  normalizedQuery,
  searchResults,
  favoritePages,
  workspaceMenuId,
  onQueryChange,
  onCreateWorkspace,
  onToggleCollapsed,
  onCreatePage,
  onOpenWorkspaceMenu,
  onSelectPage,
  onRenamePage,
  onToggleFavorite,
  onDeletePage,
}: NotesSidebarProps) {
  const renderPage = (entry: PageEntry, workspaceLabel?: string) => (
    <PageRow
      key={entry.page.id}
      page={entry.page}
      active={entry.page.id === activePageId}
      {...(workspaceLabel === undefined ? {} : { workspaceLabel })}
      onSelect={() => onSelectPage(entry.workspace.id, entry.page.id)}
      onRename={() => onRenamePage(entry.page)}
      onToggleFavorite={() => onToggleFavorite(entry.page)}
      onDelete={() => onDeletePage(entry.page)}
    />
  )

  const renderWorkspace = (workspace: NoteWorkspace): ReactElement => {
    const isCollapsed = collapsed.has(workspace.id)
    const hasChildren = workspace.children.length > 0
    const hasPages = workspace.pages.length > 0
    return (
      <TreeItem
        key={workspace.id}
        label={workspace.name}
        title={workspace.name}
        className="notes-ws-item"
        expanded={!isCollapsed}
        expandable
        onToggle={() => onToggleCollapsed(workspace.id)}
        icon={
          <span className={`notes-ws-icon is-${workspace.tone}`}>
            <NotesIcon name="folder" size={14} />
          </span>
        }
        chevronPosition="end"
        chevron={
          <span className={isCollapsed ? 'notes-ws-chevron is-collapsed' : 'notes-ws-chevron'}>
            <NotesIcon name="chevron" size={12} />
          </span>
        }
        actions={
          <>
            <IconButton
              label={`${workspace.name}的更多操作`}
              size="sm"
              aria-haspopup="menu"
              aria-expanded={workspaceMenuId === workspace.id}
              onClick={(event) => onOpenWorkspaceMenu(workspace, event.currentTarget)}
            >
              <NotesIcon name="more" size={13} />
            </IconButton>
            <IconButton
              label={`在${workspace.name}新建页面`}
              size="sm"
              onClick={() => onCreatePage(workspace.id)}
            >
              <NotesIcon name="plus" size={13} />
            </IconButton>
          </>
        }
      >
        {workspace.children.map((child) => renderWorkspace(child))}
        {workspace.pages.map((page) => renderPage({ page, workspace }))}
        {!hasChildren && !hasPages && <p className="notes-sidebar-empty">还没有页面</p>}
      </TreeItem>
    )
  }

  return (
    <aside className="notes-sidebar" aria-label="笔记工作区">
      <div className="notes-sidebar-head">
        <div className="notes-sidebar-title">
          <span className="notes-sidebar-mark">
            <NotesIcon name="folder" size={14} />
          </span>
          工作区
        </div>
        <IconButton label="新建工作区" variant="outline" onClick={onCreateWorkspace}>
          <NotesIcon name="folderPlus" size={15} />
        </IconButton>
      </div>

      <div className="notes-search">
        <span className="notes-search-icon">
          <NotesIcon name="search" size={14} />
        </span>
        <input
          className="notes-search-input"
          value={query}
          placeholder="搜索页面"
          aria-label="搜索页面"
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              onQueryChange('')
            }
          }}
        />
        {query !== '' && (
          <IconButton
            label="清空搜索"
            size="sm"
            className="notes-search-clear"
            onClick={() => onQueryChange('')}
          >
            <NotesIcon name="close" size={12} />
          </IconButton>
        )}
      </div>

      <div className="notes-sidebar-scroll">
        {normalizedQuery !== '' ? (
          <>
            <div className="notes-sidebar-label">
              <NotesIcon name="search" size={12} />
              搜索结果 · {searchResults.length}
            </div>
            {searchResults.length === 0 ? (
              <p className="notes-sidebar-empty">没有匹配的页面</p>
            ) : (
              <Tree ariaLabel="搜索结果" className="notes-page-list">
                {searchResults.map((entry) => renderPage(entry, entry.workspace.name))}
              </Tree>
            )}
          </>
        ) : (
          <>
            {favoritePages.length > 0 && (
              <section className="notes-ws">
                <div className="notes-sidebar-label">
                  <NotesIcon name="star" size={12} />
                  收藏
                </div>
                <Tree ariaLabel="收藏的页面" className="notes-page-list">
                  {favoritePages.map((entry) => renderPage(entry))}
                </Tree>
              </section>
            )}

            <Tree ariaLabel="笔记工作区" guides className="notes-ws-tree">
              {workspaces.map((workspace) => renderWorkspace(workspace))}
            </Tree>
          </>
        )}
      </div>
    </aside>
  )
}
