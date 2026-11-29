/** 笔记数据模型与工作区树操作。 */

import type { PartialBlock } from '@blocknote/core'
import { createProjectWorkspace, createSeedStore } from './seed'

/** 笔记主题，跟随外壳的 data-theme。 */
export type NotesTheme = 'light' | 'dark'

/** 工作区色板，用于侧栏文件夹图标的底色。 */
export type WorkspaceTone = 'sage' | 'blue' | 'plum' | 'sand' | 'slate'

export interface NotePage {
  id: string
  title: string
  blocks: PartialBlock[]
  createdAt: number
  updatedAt: number
  favorite: boolean
}

export interface NoteWorkspace {
  id: string
  name: string
  tone: WorkspaceTone
  pages: NotePage[]
  children: NoteWorkspace[]
}

export interface NotesStore {
  version: 1
  workspaces: NoteWorkspace[]
  activeWorkspaceId: string | null
  activePageId: string | null
}

export const STORE_KEY = 'fangcun-notes-store-v1'
export const LEGACY_DRAFT_KEY = 'fangcun-notes-draft-v1'

export const workspaceTones: readonly WorkspaceTone[] = ['sage', 'blue', 'plum', 'sand', 'slate']

/** 生成页面 id；crypto.randomUUID 在 file:// 下可用，失败时退回时间戳。 */
export function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** 新建一篇空白页面。 */
export function makePage(): NotePage {
  const now = Date.now()
  return {
    id: uid(),
    title: '无标题笔记',
    blocks: [{ type: 'paragraph', content: '' }],
    createdAt: now,
    updatedAt: now,
    favorite: false,
  }
}

/** 用 AI 生成的标题与块新建页面；空内容回退成空段落。 */
export function makePageWithContent(title: string, blocks: PartialBlock[]): NotePage {
  const now = Date.now()
  return {
    id: uid(),
    title: title.trim() || 'AI 生成文档',
    blocks: blocks.length > 0 ? blocks : [{ type: 'paragraph', content: '' }],
    createdAt: now,
    updatedAt: now,
    favorite: false,
  }
}

/** 按工作区深度展开全部页面，搜索结果与收藏列表共用。 */
export function flattenPages(
  workspaces: readonly NoteWorkspace[],
): { page: NotePage; workspace: NoteWorkspace }[] {
  return workspaces.flatMap((workspace) => [
    ...workspace.pages.map((page) => ({ page, workspace })),
    ...flattenPages(workspace.children),
  ])
}

/** 按 id 递归查找工作区。 */
export function findWorkspace(
  workspaces: readonly NoteWorkspace[],
  workspaceId: string,
): NoteWorkspace | undefined {
  for (const workspace of workspaces) {
    if (workspace.id === workspaceId) return workspace
    const found = findWorkspace(workspace.children, workspaceId)
    if (found !== undefined) return found
  }
  return undefined
}

/** 返回工作区从根到自身的名称路径，用于页头面包屑。 */
export function workspacePath(
  workspaces: readonly NoteWorkspace[],
  workspaceId: string,
  trail: readonly string[] = [],
): string[] {
  for (const workspace of workspaces) {
    const next = [...trail, workspace.name]
    if (workspace.id === workspaceId) return next
    const found = workspacePath(workspace.children, workspaceId, next)
    if (found.length > 0) return found
  }
  return []
}

/** 兼容旧版本存档：补齐缺失的 pages / children 字段。 */
function normalizeWorkspace(workspace: NoteWorkspace): NoteWorkspace {
  return {
    ...workspace,
    pages: Array.isArray(workspace.pages) ? workspace.pages : [],
    children: Array.isArray(workspace.children) ? workspace.children.map(normalizeWorkspace) : [],
  }
}

/** 递归更新指定页面的字段，并刷新更新时间。 */
export function updatePageInTree(
  workspaces: readonly NoteWorkspace[],
  pageId: string,
  patch: Partial<Pick<NotePage, 'title' | 'blocks' | 'favorite'>>,
): NoteWorkspace[] {
  return workspaces.map((workspace) => ({
    ...workspace,
    pages: workspace.pages.map((page) =>
      page.id === pageId ? { ...page, ...patch, updatedAt: Date.now() } : page,
    ),
    children: updatePageInTree(workspace.children, pageId, patch),
  }))
}

/** 把新页面插到指定工作区的页面列表顶部。 */
export function addPageToTree(
  workspaces: readonly NoteWorkspace[],
  workspaceId: string,
  page: NotePage,
): NoteWorkspace[] {
  return workspaces.map((workspace) => {
    if (workspace.id === workspaceId) {
      return { ...workspace, pages: [page, ...workspace.pages] }
    }
    return { ...workspace, children: addPageToTree(workspace.children, workspaceId, page) }
  })
}

/** 从整棵工作区树里删除指定页面。 */
export function removePageFromTree(
  workspaces: readonly NoteWorkspace[],
  pageId: string,
): NoteWorkspace[] {
  return workspaces.map((workspace) => ({
    ...workspace,
    pages: workspace.pages.filter((page) => page.id !== pageId),
    children: removePageFromTree(workspace.children, pageId),
  }))
}

/** 把子工作区挂到指定父工作区下。 */
export function addChildWorkspaceToTree(
  workspaces: readonly NoteWorkspace[],
  parentId: string,
  child: NoteWorkspace,
): NoteWorkspace[] {
  return workspaces.map((workspace) => {
    if (workspace.id === parentId) {
      return { ...workspace, children: [...workspace.children, child] }
    }
    return {
      ...workspace,
      children: addChildWorkspaceToTree(workspace.children, parentId, child),
    }
  })
}

/** 递归重命名指定工作区。 */
export function renameWorkspaceInTree(
  workspaces: readonly NoteWorkspace[],
  workspaceId: string,
  name: string,
): NoteWorkspace[] {
  return workspaces.map((workspace) => ({
    ...workspace,
    name: workspace.id === workspaceId ? name : workspace.name,
    children: renameWorkspaceInTree(workspace.children, workspaceId, name),
  }))
}

/** 删除工作区及其全部子工作区。 */
export function removeWorkspaceFromTree(
  workspaces: readonly NoteWorkspace[],
  workspaceId: string,
): NoteWorkspace[] {
  return workspaces
    .filter((workspace) => workspace.id !== workspaceId)
    .map((workspace) => ({
      ...workspace,
      children: removeWorkspaceFromTree(workspace.children, workspaceId),
    }))
}

/** 收集工作区及其所有子工作区 id，折叠状态清理时使用。 */
export function collectWorkspaceIds(workspace: NoteWorkspace): string[] {
  return [workspace.id, ...workspace.children.flatMap(collectWorkspaceIds)]
}

/** 统计工作区下的子工作区与页面数量，删除确认文案使用。 */
export function countWorkspaceContents(workspace: NoteWorkspace): {
  childCount: number
  pageCount: number
} {
  let childCount = 0
  let pageCount = workspace.pages.length
  for (const child of workspace.children) {
    const nested = countWorkspaceContents(child)
    childCount += 1 + nested.childCount
    pageCount += nested.pageCount
  }
  return { childCount, pageCount }
}

/** 读取本机存档；数据损坏或版本不符时回到种子数据，避免笔记页打不开。 */
export function loadStore(): NotesStore {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<NotesStore>
      if (parsed.version === 1 && Array.isArray(parsed.workspaces)) {
        const isLegacy = parsed.workspaces.some((workspace) => !Array.isArray(workspace.children))
        const workspaces = parsed.workspaces.map(normalizeWorkspace)
        if (isLegacy) {
          const work = workspaces.find((workspace) => workspace.id === 'ws-work')
          if (
            work !== undefined &&
            !work.children.some(
              (child) => child.id === 'ws-work-project' || child.name === '方寸项目',
            )
          ) {
            work.children.push(createProjectWorkspace())
          }
        }
        const storedWorkspaceId = parsed.activeWorkspaceId
        const activeWorkspaceId =
          typeof storedWorkspaceId === 'string' &&
          findWorkspace(workspaces, storedWorkspaceId) !== undefined
            ? storedWorkspaceId
            : (workspaces[0]?.id ?? null)
        const storedPageId = parsed.activePageId
        const activePageId =
          typeof storedPageId === 'string' &&
          flattenPages(workspaces).some((entry) => entry.page.id === storedPageId)
            ? storedPageId
            : null
        return { version: 1, workspaces, activeWorkspaceId, activePageId }
      }
    }
  } catch {
    // 数据损坏时回到种子数据，避免笔记页打不开。
  }

  const store = createSeedStore()
  try {
    const legacy = localStorage.getItem(LEGACY_DRAFT_KEY)
    if (legacy !== null) {
      const blocks: unknown = JSON.parse(legacy)
      if (Array.isArray(blocks) && blocks.length > 0) {
        const welcome = store.workspaces[0]?.pages[0]
        if (welcome !== undefined) welcome.blocks = blocks as PartialBlock[]
      }
    }
  } catch {
    // 旧草稿不可读就忽略。
  }
  return store
}

/** 写入本机存档；存储不可用时只影响持久化，不影响本次编辑。 */
export function saveStore(store: NotesStore): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store))
  } catch {
    // 存储不可用时只影响持久化，不影响本次编辑。
  }
}

/** 列表里的相对时间：一小时内精确到分钟，更早只显示日期。 */
export function formatRelative(timestamp: number): string {
  const diff = Date.now() - timestamp
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  const date = new Date(timestamp)
  return `${date.getMonth() + 1}-${date.getDate()}`
}

/** 递归提取 BlockNote 块的纯文本，用于字数统计。 */
function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(textOf).join('')
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    let text = ''
    if (typeof record.text === 'string') text += record.text
    if (record.content !== undefined) text += textOf(record.content)
    if (record.children !== undefined) text += textOf(record.children)
    if (record.rows !== undefined) text += textOf(record.rows)
    if (record.cells !== undefined) text += textOf(record.cells)
    return text
  }
  return ''
}

/** 统计正文字数（不计空白）。 */
export function countCharacters(blocks: readonly PartialBlock[]): number {
  return textOf(blocks).replace(/\s/g, '').length
}
