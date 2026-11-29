/** 可视化模式工具栏。 */

import type { useCreateBlockNote } from '@blocknote/react'
import { MenuItem, MenuSeparator } from '@fangcun/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { NotesIcon } from '../icons'
import { InlineStyleButtons, LinkButton, ListButtons } from './toolbar-buttons'

export type NotesEditor = ReturnType<typeof useCreateBlockNote>

export interface CursorBlock {
  readonly type: string
  readonly level: number | null
}

export interface ActiveStyles {
  readonly bold: boolean
  readonly italic: boolean
  readonly strike: boolean
  readonly code: boolean
}

type NotesBlockChoice = 'paragraph' | 'heading1' | 'heading2' | 'heading3' | 'quote' | 'codeBlock'

interface EditorToolbarProps {
  readonly editor: NotesEditor
  readonly cursorBlock: CursorBlock
  readonly activeStyles: ActiveStyles
  readonly onEnterSource: () => void
  readonly onRefresh: () => void
}

function blockLabelOf(type: string, level: number | null): string {
  if (type === 'heading') return `标题 ${level ?? 1}`
  const labels: Record<string, string> = {
    bulletListItem: '无序列表',
    numberedListItem: '有序列表',
    checkListItem: '待办清单',
    quote: '引用',
    codeBlock: '代码块',
  }
  return labels[type] ?? '正文'
}

function blockMarkOf(type: string, level: number | null): string {
  if (type === 'heading') return `H${level ?? 1}`
  if (type === 'quote') return '“'
  if (type === 'codeBlock') return '{}'
  if (type.endsWith('ListItem')) return '•'
  return '¶'
}

/** 可视化模式的 Markdown 工具栏：段落样式、行内样式、列表与链接。 */
export function EditorToolbar({
  editor,
  cursorBlock,
  activeStyles,
  onEnterSource,
  onRefresh,
}: EditorToolbarProps) {
  const [linkValue, setLinkValue] = useState<string | null>(null)
  const [linkError, setLinkError] = useState('')
  const [styleMenuOpen, setStyleMenuOpen] = useState(false)
  const styleMenuRef = useRef<HTMLDivElement | null>(null)
  const focusLinkInput = useCallback((input: HTMLInputElement | null) => {
    input?.focus()
  }, [])

  useEffect(() => {
    if (!styleMenuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && styleMenuRef.current?.contains(event.target)) return
      setStyleMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setStyleMenuOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [styleMenuOpen])

  const toggleType = (type: 'bulletListItem' | 'numberedListItem' | 'checkListItem' | 'quote') => {
    const block = editor.getTextCursorPosition().block
    editor.updateBlock(block.id, { type: block.type === type ? 'paragraph' : type })
    editor.focus()
    onRefresh()
  }

  const applyBlockChoice = (choice: NotesBlockChoice) => {
    const block = editor.getTextCursorPosition().block
    if (choice === 'paragraph') {
      editor.updateBlock(block.id, { type: 'paragraph' })
    } else if (choice === 'quote') {
      editor.updateBlock(block.id, { type: 'quote' })
    } else if (choice === 'codeBlock') {
      editor.updateBlock(block.id, { type: 'codeBlock', props: { language: 'plain' } })
    } else {
      const level = Number(choice.slice(-1))
      editor.updateBlock(block.id, { type: 'heading', props: { level } })
    }
    setStyleMenuOpen(false)
    editor.focus()
    onRefresh()
  }

  const toggleInline = (style: {
    bold?: boolean
    italic?: boolean
    strike?: boolean
    code?: boolean
  }) => {
    editor.toggleStyles(style)
    editor.focus()
    onRefresh()
  }

  const insertDivider = () => {
    const block = editor.getTextCursorPosition().block
    editor.insertBlocks([{ type: 'divider' }], block.id, 'after')
    editor.focus()
  }

  const openLink = () => {
    setLinkError('')
    setLinkValue('https://')
  }

  const applyLink = () => {
    const trimmed = (linkValue ?? '').trim()
    if (!/^(https?:|mailto:)/i.test(trimmed)) {
      setLinkError('请输入 http / https / mailto 链接')
      return
    }
    try {
      editor.createLink(trimmed)
      setLinkValue(null)
      setLinkError('')
      editor.focus()
    } catch {
      setLinkError('当前光标位置无法创建链接')
    }
  }

  const isHeading = (level: number) => cursorBlock.type === 'heading' && cursorBlock.level === level
  const isBlockChoice = (choice: NotesBlockChoice) => {
    if (choice === 'paragraph') return cursorBlock.type === 'paragraph'
    if (choice === 'quote') return cursorBlock.type === 'quote'
    if (choice === 'codeBlock') return cursorBlock.type === 'codeBlock'
    return isHeading(Number(choice.slice(-1)))
  }
  const blockLabel = blockLabelOf(cursorBlock.type, cursorBlock.level)
  const blockMark = blockMarkOf(cursorBlock.type, cursorBlock.level)

  return (
    <>
      <div className="notes-toolbar" role="toolbar" aria-label="Markdown 格式工具栏">
        <div className="notes-style-menu" ref={styleMenuRef}>
          <button
            type="button"
            className="notes-style-trigger"
            title="段落样式"
            aria-haspopup="true"
            aria-expanded={styleMenuOpen}
            onClick={() => setStyleMenuOpen((open) => !open)}
          >
            <span className="notes-style-mark">{blockMark}</span>
            <span className="notes-style-label">{blockLabel}</span>
            <span className="notes-style-chevron">▾</span>
          </button>
          {styleMenuOpen && (
            <div className="notes-style-pop">
              {(
                [
                  ['paragraph', '正文', '¶'],
                  ['heading1', '标题 1', 'H1'],
                  ['heading2', '标题 2', 'H2'],
                  ['heading3', '标题 3', 'H3'],
                ] as const
              ).map(([choice, label, mark]) => (
                <MenuItem
                  key={choice}
                  mark={mark}
                  selected={isBlockChoice(choice)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => applyBlockChoice(choice)}
                >
                  {label}
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem
                mark="“"
                selected={isBlockChoice('quote')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applyBlockChoice('quote')}
              >
                引用
              </MenuItem>
              <MenuItem
                mark={'{}'}
                selected={isBlockChoice('codeBlock')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applyBlockChoice('codeBlock')}
              >
                代码块
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                mark="—"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  insertDivider()
                  setStyleMenuOpen(false)
                }}
              >
                分割线
              </MenuItem>
            </div>
          )}
        </div>
        <span className="notes-tool-sep" />
        <InlineStyleButtons activeStyles={activeStyles} onToggle={toggleInline} />
        <span className="notes-tool-sep" />
        <ListButtons cursorType={cursorBlock.type} onToggle={toggleType} />
        <span className="notes-tool-sep" />
        <LinkButton onOpen={openLink} />
        <span className="notes-toolbar-spacer" />
        <button
          type="button"
          className="notes-tool notes-tool-mode"
          title="编辑 Markdown 源码"
          onClick={onEnterSource}
        >
          <NotesIcon name="code" size={14} />
          源码
        </button>
      </div>

      {linkValue !== null && (
        <div className="notes-link-bar">
          <input
            ref={focusLinkInput}
            value={linkValue}
            placeholder="https://"
            aria-label="链接地址"
            onChange={(event) => setLinkValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applyLink()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                setLinkValue(null)
              }
            }}
          />
          <button type="button" className="notes-tool" onClick={applyLink}>
            插入
          </button>
          <button type="button" className="notes-tool" onClick={() => setLinkValue(null)}>
            取消
          </button>
          {linkError !== '' && <span className="notes-link-error">{linkError}</span>}
        </div>
      )}
    </>
  )
}
