/** JSON 输入：等宽文本框、同步行号槽与拖入文件载入。 */

import { IconButton } from '@fangcun/ui'
import { type DragEvent, type KeyboardEvent, type UIEvent, useRef, useState } from 'react'
import { byteLength, countLines, formatBytes } from '../shared/json'
import { DevtoolsIcon } from './icons'

export interface JsonInputProps {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly onClear: () => void
  readonly onFormat: () => void
}

/** 左侧输入面板：Ctrl+Enter 整理格式，拖入 .json 直接读取文本。 */
export function JsonInput({ value, onChange, onClear, onFormat }: JsonInputProps) {
  const gutterRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const lines = countLines(value)
  const lineNumbers = Array.from({ length: lines }, (_, index) => index + 1).join('\n')

  const handleScroll = (event: UIEvent<HTMLTextAreaElement>) => {
    const gutter = gutterRef.current
    if (gutter !== null) gutter.scrollTop = event.currentTarget.scrollTop
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      onFormat()
    }
  }

  const handleDragOver = (event: DragEvent<HTMLTextAreaElement>) => {
    event.preventDefault()
    setDragging(true)
  }

  const handleDrop = async (event: DragEvent<HTMLTextAreaElement>) => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file === undefined) return
    onChange(await file.text())
  }

  return (
    <div className="devtools-pane json-input">
      <div className="devtools-pane-head">
        <strong>输入</strong>
        <span className="devtools-meta">粘贴或拖入 .json 文件</span>
        <span className="devtools-spacer" />
        <span className="devtools-meta">{formatBytes(byteLength(value))}</span>
        <IconButton label="清空输入" size="sm" disabled={value === ''} onClick={onClear}>
          <DevtoolsIcon name="trash" />
        </IconButton>
      </div>
      <div className={`json-input-body${dragging ? ' is-dragging' : ''}`}>
        <div className="json-gutter" ref={gutterRef} aria-hidden="true">
          {lineNumbers}
        </div>
        <textarea
          className="json-textarea"
          aria-label="JSON 输入"
          placeholder="在此粘贴 JSON，或把 .json 文件拖进来…"
          spellCheck={false}
          wrap="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          onDragOver={handleDragOver}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => void handleDrop(event)}
        />
        {dragging ? <div className="json-drop-hint">松开载入文件</div> : null}
      </div>
    </div>
  )
}
