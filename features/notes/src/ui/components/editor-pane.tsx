/** 页面编辑区。 */

import type { PartialBlock } from '@blocknote/core'
import { zh } from '@blocknote/core/locales'
import { BlockNoteView as BlockNoteViewImpl } from '@blocknote/mantine'
import { useCreateBlockNote } from '@blocknote/react'
import { type ComponentType, useCallback, useEffect, useRef, useState } from 'react'
import type { AiIndicator } from '../../shared/ai'
import type { NotePage, NotesTheme } from '../../shared/model'
import { EditorHeader, type SaveState } from './editor-header'
import {
  type ActiveStyles,
  type CursorBlock,
  EditorToolbar,
  type NotesEditor,
} from './editor-toolbar'
import { MarkdownSource } from './markdown-source'

interface NotesEditorViewProps {
  readonly editor: NotesEditor
  readonly theme: NotesTheme
  readonly onChange: () => void
  readonly onSelectionChange?: () => void
  readonly portalElements: { readonly default: HTMLElement }
}

/**
 * BlockNote 的泛型推断在 exactOptionalPropertyTypes 下会把 editor 推成
 * 更宽的 BlockSchema，导致 BlockNoteView 的 props 不匹配；这里收窄成
 * 默认 schema 的组件签名，避免在页面里散落 unknown 断言。
 */
const BlockNoteView = BlockNoteViewImpl as unknown as ComponentType<NotesEditorViewProps>

interface EditorPaneProps {
  readonly page: NotePage
  readonly workspaceName: string
  readonly theme: NotesTheme
  readonly aiIndicator: AiIndicator
  readonly onTitleChange: (title: string) => void
  readonly onBlocksChange: (blocks: PartialBlock[]) => void
  readonly onToggleFavorite: () => void
  readonly onDelete: () => void
  readonly onSummarize: (title: string, markdown: string) => void
  readonly onOpenChat: () => void
  readonly onEditorReady: (editor: NotesEditor | null) => void
}

/** 页面编辑区：BlockNote 可视化编辑、Markdown 源码模式与自动保存。 */
export function EditorPane({
  page,
  workspaceName,
  theme,
  aiIndicator,
  onTitleChange,
  onBlocksChange,
  onToggleFavorite,
  onDelete,
  onSummarize,
  onOpenChat,
  onEditorReady,
}: EditorPaneProps) {
  const editor = useCreateBlockNote({ initialContent: page.blocks, dictionary: zh })
  const [mode, setMode] = useState<'visual' | 'markdown'>('visual')
  const [markdown, setMarkdown] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [cursorBlock, setCursorBlock] = useState<CursorBlock>({
    type: 'paragraph',
    level: null,
  })
  const [activeStyles, setActiveStyles] = useState<ActiveStyles>({
    bold: false,
    italic: false,
    strike: false,
    code: false,
  })

  const latestBlocks = useRef<PartialBlock[]>(page.blocks)
  const onBlocksChangeRef = useRef(onBlocksChange)
  onBlocksChangeRef.current = onBlocksChange
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refreshToolbar = useCallback(() => {
    try {
      const block = editor.getTextCursorPosition().block
      const level = (block.props as Record<string, unknown>).level
      setCursorBlock({
        type: block.type,
        level: typeof level === 'number' ? level : null,
      })
      const styles = editor.getActiveStyles()
      setActiveStyles({
        bold: styles.bold === true,
        italic: styles.italic === true,
        strike: styles.strike === true,
        code: styles.code === true,
      })
    } catch {
      // 编辑器还没准备好时保持上一次状态即可。
    }
  }, [editor])

  const handleChange = useCallback(() => {
    latestBlocks.current = editor.document
    if (saveTimer.current !== null) clearTimeout(saveTimer.current)
    setSaveState('saving')
    saveTimer.current = setTimeout(() => {
      onBlocksChangeRef.current(latestBlocks.current)
      setSaveState('saved')
    }, 400)
    refreshToolbar()
  }, [editor, refreshToolbar])

  useEffect(() => {
    refreshToolbar()
  }, [refreshToolbar])

  useEffect(() => {
    onEditorReady(editor)
    return () => onEditorReady(null)
  }, [editor, onEditorReady])

  useEffect(
    () => () => {
      if (saveTimer.current !== null) clearTimeout(saveTimer.current)
      onBlocksChangeRef.current(latestBlocks.current)
    },
    [],
  )

  const enterSource = () => {
    setMarkdown(editor.blocksToMarkdownLossy(editor.document))
    setMode('markdown')
  }

  const applySource = () => {
    const parsed = editor.tryParseMarkdownToBlocks(markdown)
    const blocks: PartialBlock[] =
      parsed.length > 0 ? (parsed as PartialBlock[]) : [{ type: 'paragraph', content: '' }]
    editor.replaceBlocks(editor.document, blocks)
    latestBlocks.current = blocks
    setMode('visual')
    handleChange()
    refreshToolbar()
  }

  const copyMarkdown = () => {
    void navigator.clipboard.writeText(markdown).catch(() => {
      // 剪贴板不可用时用户仍可手动复制文本框内容。
    })
  }

  const exportMarkdown = () => {
    const body = editor.blocksToMarkdownLossy(editor.document)
    const text = `# ${page.title || '无标题笔记'}\n\n${body}`
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${(page.title || '未命名').replace(/[\\/:*?"<>|]/g, '-').slice(0, 60)}.md`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const requestSummary = () => {
    const sourceText =
      mode === 'markdown' ? markdown : editor.blocksToMarkdownLossy(editor.document)
    onSummarize(page.title || '无标题笔记', sourceText)
  }

  return (
    <article className="notes-card">
      <EditorHeader
        page={page}
        workspaceName={workspaceName}
        saveState={saveState}
        aiIndicator={aiIndicator}
        onTitleChange={onTitleChange}
        onToggleFavorite={onToggleFavorite}
        onDelete={onDelete}
        onExport={exportMarkdown}
        onSummarize={requestSummary}
        onOpenChat={onOpenChat}
        onFocusEditor={() => editor.focus()}
      />

      {mode === 'visual' ? (
        <>
          <EditorToolbar
            editor={editor}
            cursorBlock={cursorBlock}
            activeStyles={activeStyles}
            onEnterSource={enterSource}
            onRefresh={refreshToolbar}
          />
          <div className="notes-editor">
            <BlockNoteView
              editor={editor}
              theme={theme}
              onChange={handleChange}
              onSelectionChange={refreshToolbar}
              portalElements={{ default: document.body }}
            />
          </div>
        </>
      ) : (
        <MarkdownSource
          markdown={markdown}
          onMarkdownChange={setMarkdown}
          onBack={applySource}
          onCopy={copyMarkdown}
          onExport={exportMarkdown}
        />
      )}
    </article>
  )
}
