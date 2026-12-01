/** 工具栏里的行内样式与列表按钮。 */

import { Icon } from '@fangcun/ui'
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
        <Icon name="bold" size={15} />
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
        <Icon name="italic" size={15} />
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
        <Icon name="strikethrough" size={15} />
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
        <Icon name="code" size={15} />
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
        <Icon name="list" size={15} />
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
        <Icon name="listOrdered" size={15} />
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
        <Icon name="checkSquare" size={15} />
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
      <Icon name="link" size={15} />
    </button>
  )
}
