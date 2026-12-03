/** Base64 / URL 编解码主体：方向切换、交换输入输出、双栏结果与复制。 */

import { Button, IconButton, Segmented } from '@fangcun/ui'
import type { ConvertDirection, ConvertMode, ConvertResult } from '../shared/base64-url'
import { DevtoolsIcon } from './icons'

const DIRECTION_OPTIONS = [
  { value: 'encode', label: '编码' },
  { value: 'decode', label: '解码' },
] as const

export interface ConvertPanelsProps {
  readonly mode: ConvertMode
  readonly direction: ConvertDirection
  readonly input: string
  readonly result: ConvertResult
  readonly onInputChange: (value: string) => void
  readonly onDirectionChange: (value: ConvertDirection) => void
  readonly onSwap: () => void
  readonly onCopy: () => void
}

/** 双栏转换区：输入即转换，错误显示在结果栏，复制只作用于成功结果。 */
export function ConvertPanels({
  mode,
  direction,
  input,
  result,
  onInputChange,
  onDirectionChange,
  onSwap,
  onCopy,
}: ConvertPanelsProps) {
  const output = result.output
  const emptyInput = input === ''

  let statusKind: 'idle' | 'success' | 'error' = 'idle'
  let statusIcon: 'clock' | 'check' | 'alert' = 'clock'
  let statusText = '等待输入'
  if (!emptyInput) {
    if (result.error !== null) {
      statusKind = 'error'
      statusIcon = 'alert'
      statusText = result.error
    } else {
      statusKind = 'success'
      statusIcon = 'check'
      statusText = '转换成功'
    }
  }

  return (
    <>
      <div className="base64-controls">
        <Segmented
          ariaLabel="转换方向"
          options={DIRECTION_OPTIONS}
          value={direction}
          onChange={onDirectionChange}
        />
        <IconButton label="交换输入与结果" size="sm" disabled={output === ''} onClick={onSwap}>
          <DevtoolsIcon name="transfer" />
        </IconButton>
        <span className="base64-hint">
          {mode === 'base64' ? 'UTF-8 文本 ⇄ Base64' : 'URI 组件编码 / 解码 · + 保持为加号'}
        </span>
      </div>

      <div className="devtools-split">
        <div className="devtools-pane">
          <div className="devtools-pane-head">
            <strong>输入</strong>
            <span className="base64-count">{input.length} 字符</span>
          </div>
          <textarea
            className="base64-editor"
            aria-label="转换输入"
            placeholder="粘贴或输入要转换的文本…"
            spellCheck={false}
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
          />
          <footer className="base64-pane-foot">
            <span>输入内容</span>
            <span>本地处理</span>
          </footer>
        </div>

        <div className="devtools-pane">
          <div className="devtools-pane-head">
            <strong>结果</strong>
            <span className="base64-count">{output.length} 字符</span>
            <span className="devtools-spacer" />
            <Button size="sm" disabled={output === ''} onClick={onCopy}>
              <DevtoolsIcon name="copy" />
              复制结果
            </Button>
          </div>
          {result.error !== null ? (
            <div className="base64-error">
              <span className="base64-error-icon">
                <DevtoolsIcon name="alert" />
              </span>
              <p>{result.error}</p>
            </div>
          ) : (
            <textarea
              className="base64-editor"
              aria-label="转换结果"
              placeholder="转换结果会显示在这里"
              spellCheck={false}
              readOnly
              value={output}
            />
          )}
          <footer className="base64-pane-foot" role="status" aria-live="polite">
            <span className={`base64-status is-${statusKind}`}>
              <DevtoolsIcon name={statusIcon} />
              <span>{statusText}</span>
            </span>
            <span>UTF-8</span>
          </footer>
        </div>
      </div>
    </>
  )
}
