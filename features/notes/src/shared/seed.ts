/** 首次启动的种子数据与旧存档迁移默认值。 */

import type { PartialBlock } from '@blocknote/core'
import type { NotePage, NotesStore, NoteWorkspace } from './model'

const defaultContent: PartialBlock[] = [
  {
    type: 'paragraph',
    content:
      '这是 BlockNote 0.57 的集成预览。左侧按工作区组织页面，顶部工具栏可以直接改标题、列表、引用和代码块。',
  },
  {
    type: 'heading',
    props: { level: 2 },
    content: '可以试试',
  },
  {
    type: 'bulletListItem',
    content: '输入 / 打开块菜单，插入标题、列表、代码块或表格',
  },
  {
    type: 'bulletListItem',
    content: '选中文字后使用顶部工具栏加粗、斜体、删除线或创建链接',
  },
  {
    type: 'bulletListItem',
    content: '拖动块左侧的手柄调整顺序，Tab / Shift+Tab 调整层级',
  },
  {
    type: 'checkListItem',
    props: { checked: false },
    content: '把这段示例换成你自己的第一条笔记',
  },
  {
    type: 'quote',
    content: '方寸之间，自有天地。',
  },
  {
    type: 'codeBlock',
    props: { language: 'typescript' },
    content: 'const note = "hello, fangcun"',
  },
  {
    type: 'divider',
  },
  {
    type: 'paragraph',
    content: '所有内容自动保存在本机，切换页面或刷新都不会丢。',
  },
]

function seedPage(
  id: string,
  title: string,
  blocks: PartialBlock[],
  hoursAgo: number,
  favorite = false,
): NotePage {
  const now = Date.now()
  return {
    id,
    title,
    blocks,
    createdAt: now - (hoursAgo + 24) * 3_600_000,
    updatedAt: now - hoursAgo * 3_600_000,
    favorite,
  }
}

/** “工作”工作区下的默认子工作区，旧存档迁移时也会补上。 */
export function createProjectWorkspace(): NoteWorkspace {
  const blocks: PartialBlock[] = [
    { type: 'heading', props: { level: 2 }, content: '笔记模块' },
    { type: 'paragraph', content: '这是子工作区里的页面，侧栏的文件行只显示标题。' },
    { type: 'checkListItem', props: { checked: false }, content: '补页面拖拽与排序' },
  ]
  return {
    id: 'ws-work-project',
    name: '方寸项目',
    tone: 'blue',
    pages: [seedPage('seed-project-note', '笔记模块', blocks, 2)],
    children: [],
  }
}

/** 首次打开时的演示数据：三个工作区、若干页面与一篇欢迎笔记。 */
export function createSeedStore(): NotesStore {
  const weekly: PartialBlock[] = [
    { type: 'heading', props: { level: 2 }, content: '本周完成' },
    { type: 'bulletListItem', content: '完成笔记模块的 BlockNote 集成' },
    { type: 'bulletListItem', content: '补齐工作区、页面列表和 Markdown 工具栏' },
    { type: 'heading', props: { level: 2 }, content: '下周计划' },
    { type: 'checkListItem', props: { checked: false }, content: '接入 SQLite 本地库' },
    { type: 'checkListItem', props: { checked: false }, content: '设计页面树拖拽与排序' },
  ]

  const meeting: PartialBlock[] = [
    { type: 'heading', props: { level: 2 }, content: '议题' },
    { type: 'paragraph', content: '确认笔记首版的范围：块编辑器、工作区、Markdown 工具栏。' },
    { type: 'heading', props: { level: 2 }, content: '结论' },
    { type: 'bulletListItem', content: '先不做多人协作与分享' },
    { type: 'bulletListItem', content: '同步与 AI 放到下一阶段' },
  ]

  const reading: PartialBlock[] = [
    { type: 'heading', props: { level: 2 }, content: '核心观点' },
    { type: 'paragraph', content: '深度工作需要在无干扰的状态下进行，才能把认知能力推向极限。' },
    { type: 'quote', content: '高质量工作产出 = 时间 × 专注度。' },
    { type: 'heading', props: { level: 2 }, content: '可以实践的点' },
    { type: 'bulletListItem', content: '每天留出一段不被打断的深度工作时间' },
    { type: 'bulletListItem', content: '把浅层事务集中到固定时段处理' },
  ]

  const research: PartialBlock[] = [
    { type: 'heading', props: { level: 2 }, content: '结论' },
    {
      type: 'paragraph',
      content:
        'BlockNote 适合做方寸笔记的编辑器内核：块模型、斜杠菜单、拖拽和 Markdown 转换都已具备。',
    },
    { type: 'heading', props: { level: 2 }, content: '下一步' },
    { type: 'checkListItem', props: { checked: false }, content: '补 SQLite 本地库与页面树' },
    { type: 'checkListItem', props: { checked: false }, content: '接入云同步与冲突副本' },
    { type: 'checkListItem', props: { checked: false }, content: '接入 AI 写作与笔记问答' },
  ]

  const welcome = seedPage('seed-welcome', '欢迎使用方寸笔记', defaultContent, 0, true)

  return {
    version: 1,
    activeWorkspaceId: 'ws-personal',
    activePageId: welcome.id,
    workspaces: [
      {
        id: 'ws-personal',
        name: '个人',
        tone: 'sage',
        pages: [welcome, seedPage('seed-reading', '读书笔记 · 深度工作', reading, 3)],
        children: [],
      },
      {
        id: 'ws-work',
        name: '工作',
        tone: 'blue',
        pages: [
          seedPage('seed-weekly', '项目周报', weekly, 5),
          seedPage('seed-meeting', '会议记录', meeting, 26),
        ],
        children: [createProjectWorkspace()],
      },
      {
        id: 'ws-study',
        name: '学习',
        tone: 'plum',
        pages: [seedPage('seed-research', 'BlockNote 调研', research, 1)],
        children: [],
      },
    ],
  }
}
