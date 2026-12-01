/** 序列化查看：按行渲染带行号的语法高亮，压缩模式下自动换行。 */

import type { ReactNode } from 'react'

const TOKEN_PATTERN =
  /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(true|false|null)|([{}[\],:])/g

export interface JsonCodeProps {
  readonly text: string
  /** 格式化模式显示行号；压缩模式是一整行，不显示。 */
  readonly showLines: boolean
}

/** 把一行 JSON 拆成键、字符串、数字、字面量与标点，其余空白原样保留。 */
function tokenize(line: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let cursor = 0
  TOKEN_PATTERN.lastIndex = 0
  let match = TOKEN_PATTERN.exec(line)
  while (match !== null) {
    if (match.index > cursor) nodes.push(line.slice(cursor, match.index))
    const [raw, stringToken, colon, numberToken, literal, punctuation] = match
    if (stringToken !== undefined) {
      if (colon !== undefined) {
        nodes.push(
          <span key={nodes.length} className="tok-key">
            {stringToken}
          </span>,
        )
        nodes.push(
          <span key={nodes.length} className="tok-punc">
            {colon}
          </span>,
        )
      } else {
        nodes.push(
          <span key={nodes.length} className="tok-str">
            {raw}
          </span>,
        )
      }
    } else if (numberToken !== undefined) {
      nodes.push(
        <span key={nodes.length} className="tok-num">
          {numberToken}
        </span>,
      )
    } else if (literal !== undefined) {
      nodes.push(
        <span key={nodes.length} className="tok-lit">
          {literal}
        </span>,
      )
    } else if (punctuation !== undefined) {
      nodes.push(
        <span key={nodes.length} className="tok-punc">
          {punctuation}
        </span>,
      )
    }
    cursor = TOKEN_PATTERN.lastIndex
    match = TOKEN_PATTERN.exec(line)
  }
  if (cursor < line.length) nodes.push(line.slice(cursor))
  return nodes
}

/** 序列化结果查看区：格式化逐行带行号，压缩整段折行。 */
export function JsonCode({ text, showLines }: JsonCodeProps) {
  if (!showLines) {
    return (
      <pre className="json-code is-wrapped">
        <code>{tokenize(text)}</code>
      </pre>
    )
  }

  const lines = text.split('\n')
  return (
    <div className="json-code">
      {lines.map((line, index) => (
        <div className="json-line" key={index}>
          <span className="json-line-no" aria-hidden="true">
            {index + 1}
          </span>
          <span className="json-line-code">{tokenize(line)}</span>
        </div>
      ))}
    </div>
  )
}
