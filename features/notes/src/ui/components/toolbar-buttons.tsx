/** 工具栏里的行内样式与列表按钮。 */

import type { ActiveStyles } from './editor-toolbar'

interface InlineStyleButtonsProps {
  readonly activeStyles: ActiveStyles
  readonly onToggle: (style: {
    bold?: boolean
    italic?: boolean
    strike?: boolean
    code?: boolean
  }) => void
}

/** 加粗、斜体、删除线、行内代码四个按钮。 */
export function InlineStyleButtons({ activeStyles, onToggle }: InlineStyleButtonsProps) {
  return (
    <>
      <button
        type="button"
        className={activeStyles.bold ? 'notes-tool is-active' : 'notes-tool'}
        title="加粗"
        aria-label="加粗"
        aria-pressed={activeStyles.bold}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onToggle({ bold: true })}
      >
        <span className="notes-tool-glyph notes-tool-glyph-bold">B</span>
      </button>
      <button
        type="button"
        className={activeStyles.italic ? 'notes-tool is-active' : 'notes-tool'}
        title="斜体"
        aria-label="斜体"
        aria-pressed={activeStyles.italic}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onToggle({ italic: true })}
      >
        <span className="notes-tool-glyph notes-tool-glyph-italic">I</span>
      </button>
      <button
        type="button"
        className={activeStyles.strike ? 'notes-tool is-active' : 'notes-tool'}
        title="删除线"
        aria-label="删除线"
        aria-pressed={activeStyles.strike}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onToggle({ strike: true })}
      >
        <span className="notes-tool-glyph notes-tool-glyph-strike">S</span>
      </button>
      <button
        type="button"
        className={activeStyles.code ? 'notes-tool is-active' : 'notes-tool'}
        title="行内代码"
        aria-label="行内代码"
        aria-pressed={activeStyles.code}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onToggle({ code: true })}
      >
        <span className="notes-tool-glyph notes-tool-glyph-code">{'</>'}</span>
      </button>
    </>
  )
}

type ListType = 'bulletListItem' | 'numberedListItem' | 'checkListItem'

interface ListButtonsProps {
  readonly cursorType: string
  readonly onToggle: (type: ListType) => void
}

/** 无序列表、有序列表、待办清单三个按钮。 */
export function ListButtons({ cursorType, onToggle }: ListButtonsProps) {
  const isActive = (type: ListType) => cursorType === type

  return (
    <>
      <button
        type="button"
        className={isActive('bulletListItem') ? 'notes-tool is-active' : 'notes-tool'}
        title="无序列表"
        aria-label="无序列表"
        aria-pressed={isActive('bulletListItem')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onToggle('bulletListItem')}
      >
        <svg
          viewBox="0 0 16 16"
          width="15"
          height="15"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="2.6" cy="4" r="1.05" fill="currentColor" stroke="none" />
          <circle cx="2.6" cy="8" r="1.05" fill="currentColor" stroke="none" />
          <circle cx="2.6" cy="12" r="1.05" fill="currentColor" stroke="none" />
          <path d="M6 4h8M6 8h8M6 12h8" />
        </svg>
      </button>
      <button
        type="button"
        className={isActive('numberedListItem') ? 'notes-tool is-active' : 'notes-tool'}
        title="有序列表"
        aria-label="有序列表"
        aria-pressed={isActive('numberedListItem')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onToggle('numberedListItem')}
      >
        <svg
          viewBox="0 0 16 16"
          width="15"
          height="15"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M6.5 4h7.5M6.5 8h7.5M6.5 12h7.5" />
          <text x="1" y="5.3" fontSize="4.4" fill="currentColor" stroke="none">
            1
          </text>
          <text x="1" y="9.3" fontSize="4.4" fill="currentColor" stroke="none">
            2
          </text>
          <text x="1" y="13.3" fontSize="4.4" fill="currentColor" stroke="none">
            3
          </text>
        </svg>
      </button>
      <button
        type="button"
        className={isActive('checkListItem') ? 'notes-tool is-active' : 'notes-tool'}
        title="待办清单"
        aria-label="待办清单"
        aria-pressed={isActive('checkListItem')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onToggle('checkListItem')}
      >
        <svg
          viewBox="0 0 16 16"
          width="15"
          height="15"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2" y="2.5" width="11" height="11" rx="2" />
          <path d="M4.8 8l2 2 4-4" />
        </svg>
      </button>
    </>
  )
}

interface LinkButtonProps {
  readonly onOpen: () => void
}

/** 插入链接按钮。 */
export function LinkButton({ onOpen }: LinkButtonProps) {
  return (
    <button
      type="button"
      className="notes-tool"
      title="插入链接"
      aria-label="插入链接"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onOpen}
    >
      <svg
        viewBox="0 0 16 16"
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M6.2 9.8l3.6-3.6" />
        <path d="M7.1 4.9l1.2-1.2a3 3 0 014.2 4.2l-1.2 1.2" />
        <path d="M8.9 11.1l-1.2 1.2a3 3 0 01-4.2-4.2l1.2-1.2" />
      </svg>
    </button>
  )
}
