/** 文档查找条外壳：输入、计数、上下跳转与快捷键，Markdown 与 PDF 共用。 */

import { IconButton } from '@fangcun/ui'
import { type KeyboardEvent, type RefObject, useEffect } from 'react'
import { IconArrowDown, IconArrowUp, IconClose, IconSearch } from './icons'

interface FindCardProps {
  readonly inputRef: RefObject<HTMLInputElement | null>
  readonly query: string
  readonly placeholder: string
  readonly countText: string
  readonly stepDisabled: boolean
  readonly onQueryChange: (query: string) => void
  readonly onPrev: () => void
  readonly onNext: () => void
  readonly onClose: () => void
}

/** 查找条外观与输入交互；具体怎么搜索、怎么高亮由调用方决定。 */
export function FindCard({
  inputRef,
  query,
  placeholder,
  countText,
  stepDisabled,
  onQueryChange,
  onPrev,
  onNext,
  onClose,
}: FindCardProps) {
  return (
    <search className="reader-find">
      <IconSearch className="reader-find-icon" />
      <input
        ref={inputRef}
        className="reader-find-input"
        type="text"
        value={query}
        placeholder={placeholder}
        aria-label={placeholder}
        spellCheck={false}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            if (event.shiftKey) onPrev()
            else onNext()
          }
        }}
      />
      <span className="reader-find-count" aria-live="polite">
        {countText}
      </span>
      <IconButton label="上一个匹配（Shift+Enter）" disabled={stepDisabled} onClick={onPrev}>
        <IconArrowUp />
      </IconButton>
      <IconButton label="下一个匹配（Enter）" disabled={stepDisabled} onClick={onNext}>
        <IconArrowDown />
      </IconButton>
      <IconButton label="关闭查找（Esc）" onClick={onClose}>
        <IconClose />
      </IconButton>
    </search>
  )
}

/**
 * 文档查找快捷键：Ctrl/Cmd+F 打开，Esc 关闭。
 * 用捕获阶段先于应用壳的全局 Esc，关闭查找时不要顺带返回工作台。
 */
export function useFindHotkey(open: boolean, onOpen: () => void, onClose: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        onOpen()
        return
      }
      if (open && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onOpen, onClose])
}
