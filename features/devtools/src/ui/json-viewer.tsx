/** JSON 查看器：左侧输入，右侧树形 / 序列化查看，附格式化、压缩、排序与转义。 */

import { Button, IconButton, Segmented, Switch, Tag } from '@fangcun/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  byteLength,
  collectStats,
  countLines,
  formatBytes,
  type JsonIndent,
  type JsonParseError,
  parseJson,
  serializeJson,
} from '../shared/json'
import { DevtoolsIcon } from './icons'
import { JsonCode } from './json-code'
import { JsonInput } from './json-input'
import { JsonTree } from './json-tree'
import { SAMPLE_JSON } from './sample'

type ViewMode = 'tree' | 'format' | 'minified'

const VIEW_OPTIONS = [
  { value: 'tree', label: '树形' },
  { value: 'format', label: '格式化' },
  { value: 'minified', label: '压缩' },
] as const

const INDENT_OPTIONS = [
  { value: '2', label: '2 空格' },
  { value: '4', label: '4 空格' },
  { value: 'tab', label: 'Tab' },
] as const

const INDENT_LABEL: Record<JsonIndent, string> = {
  '2': '2 空格',
  '4': '4 空格',
  tab: 'Tab',
}

/** 开发者工具的 JSON 查看器主体；所有处理都在渲染层完成，不上传网络。 */
export function JsonViewer() {
  const [text, setText] = useState('')
  const [view, setView] = useState<ViewMode>('tree')
  const [indent, setIndent] = useState<JsonIndent>('2')
  const [sortKeys, setSortKeys] = useState(false)
  const [escapeUnicode, setEscapeUnicode] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2200)
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  const parsed = useMemo(() => parseJson(text), [text])
  const stats = useMemo(() => (parsed.ok ? collectStats(parsed.value) : null), [parsed])

  const formatted = useMemo(
    () => (parsed.ok ? serializeJson(parsed.value, { indent, sortKeys, escapeUnicode }) : ''),
    [parsed, indent, sortKeys, escapeUnicode],
  )
  const minified = useMemo(
    () => (parsed.ok ? serializeJson(parsed.value, { indent, sortKeys, escapeUnicode }, true) : ''),
    [parsed, indent, sortKeys, escapeUnicode],
  )
  const viewText = view === 'minified' ? minified : formatted

  const copyText = useCallback(
    async (value: string, message: string) => {
      try {
        await navigator.clipboard.writeText(value)
        showToast(message)
      } catch {
        // 剪贴板可能被系统策略拒绝，提示用户手动复制即可。
        showToast('复制失败，请手动选择文本')
      }
    },
    [showToast],
  )

  const pasteFromClipboard = useCallback(async () => {
    try {
      const value = await navigator.clipboard.readText()
      if (value.trim() === '') {
        showToast('剪贴板为空')
        return
      }
      setText(value)
      showToast('已从剪贴板载入')
    } catch {
      showToast('无法读取剪贴板，请直接粘贴到输入框')
    }
  }, [showToast])

  const formatInput = () => {
    if (parsed.ok) setText(formatted)
  }

  const minifyInput = () => {
    if (parsed.ok) setText(minified)
  }

  const empty = text.trim() === ''

  let statusIcon: 'clock' | 'check' | 'alert' = 'clock'
  let statusText = '粘贴或拖入 JSON 后自动校验'
  if (!empty && parsed.ok && stats !== null) {
    statusIcon = 'check'
    statusText = `有效 JSON · ${stats.nodes} 个节点 · 深度 ${stats.depth} · ${formatBytes(byteLength(text))}`
  } else if (!empty && !parsed.ok) {
    statusIcon = 'alert'
    statusText = `第 ${parsed.error.line} 行第 ${parsed.error.column} 列 · ${parsed.error.message}`
  }

  return (
    <section className="json-viewer">
      <div className="devtools-toolbar">
        <span className="devtools-glyph">
          <DevtoolsIcon name="braces" />
        </span>
        <div className="devtools-title">
          <h2>JSON 查看器</h2>
          <p>树形与序列化查看 · 格式化、压缩、排序与转义</p>
        </div>
        <div className="devtools-actions">
          <Button size="sm" variant="primary" disabled={!parsed.ok} onClick={formatInput}>
            <DevtoolsIcon name="sparkle" />
            格式化输入
          </Button>
          <Button size="sm" disabled={!parsed.ok} onClick={minifyInput}>
            <DevtoolsIcon name="minus" />
            压缩输入
          </Button>
          <Button
            size="sm"
            disabled={!parsed.ok}
            onClick={() => void copyText(view === 'tree' ? formatted : viewText, '已复制查看内容')}
          >
            <DevtoolsIcon name="copy" />
            复制
          </Button>
          <Button size="sm" variant="ghost" disabled={empty} onClick={() => setText('')}>
            <DevtoolsIcon name="trash" />
            清空
          </Button>
        </div>
      </div>

      <div className="devtools-options">
        <span className="devtools-opt-label">查看</span>
        <Segmented ariaLabel="查看方式" options={VIEW_OPTIONS} value={view} onChange={setView} />
        <span className="devtools-opt-label">缩进</span>
        <Segmented
          ariaLabel="缩进大小"
          options={INDENT_OPTIONS}
          value={indent}
          onChange={setIndent}
        />
        <Switch
          checked={sortKeys}
          label="排序键"
          onChange={(event) => setSortKeys(event.target.checked)}
        />
        <Switch
          checked={escapeUnicode}
          label="转义非 ASCII"
          onChange={(event) => setEscapeUnicode(event.target.checked)}
        />
        <span className="devtools-spacer" />
        <Tag size="sm" tone={empty ? 'neutral' : parsed.ok ? 'good' : 'bad'} dot>
          {empty ? '等待输入' : parsed.ok ? '有效 JSON' : '语法错误'}
        </Tag>
      </div>

      <div className="devtools-split">
        <JsonInput
          value={text}
          onChange={setText}
          onClear={() => setText('')}
          onFormat={formatInput}
        />

        <div className="devtools-pane devtools-view">
          <div className="devtools-pane-head">
            <strong>查看</strong>
            <span className="devtools-meta">
              {view === 'tree'
                ? '树形'
                : view === 'format'
                  ? `格式化 · ${INDENT_LABEL[indent]}`
                  : '压缩 · 单行'}
            </span>
            <span className="devtools-spacer" />
            {stats !== null ? (
              <span className="devtools-meta">
                {stats.nodes} 个节点 · 深度 {stats.depth}
              </span>
            ) : null}
            <IconButton
              label="复制查看内容"
              size="sm"
              disabled={!parsed.ok}
              onClick={() =>
                void copyText(view === 'tree' ? formatted : viewText, '已复制查看内容')
              }
            >
              <DevtoolsIcon name="copy" />
            </IconButton>
          </div>
          <div className="devtools-view-body">
            {empty ? (
              <div className="json-empty">
                <span className="json-empty-icon">
                  <DevtoolsIcon name="braces" />
                </span>
                <strong>还没有可查看的 JSON</strong>
                <p>在左侧粘贴 JSON，或把 .json 文件拖进输入区；全部在本机处理。</p>
                <div className="json-empty-actions">
                  <Button size="sm" variant="primary" onClick={() => setText(SAMPLE_JSON)}>
                    <DevtoolsIcon name="sparkle" />
                    载入示例
                  </Button>
                  <Button size="sm" onClick={() => void pasteFromClipboard()}>
                    <DevtoolsIcon name="clipboard" />
                    从剪贴板粘贴
                  </Button>
                </div>
              </div>
            ) : parsed.ok ? (
              view === 'tree' ? (
                <JsonTree value={parsed.value} sortKeys={sortKeys} onCopy={copyText} />
              ) : (
                <JsonCode text={viewText} showLines={view === 'format'} />
              )
            ) : (
              <JsonErrorPanel error={parsed.error} text={text} />
            )}
          </div>
        </div>
      </div>

      <div className="devtools-status">
        <DevtoolsIcon name={statusIcon} />
        <span>{statusText}</span>
        <span className="devtools-spacer" />
        <span>
          {INDENT_LABEL[indent]}缩进 · {countLines(text)} 行 · UTF-8 · 本地处理
        </span>
      </div>
      {toast !== null ? (
        <div className="devtools-toast" role="status">
          {toast}
        </div>
      ) : null}
    </section>
  )
}

/** 语法错误面板：显示行列号、原始错误与出错行片段。 */
function JsonErrorPanel({
  error,
  text,
}: {
  readonly error: JsonParseError
  readonly text: string
}) {
  const lineText = text.split('\n')[error.line - 1] ?? ''
  const excerpt = lineText.length > 320 ? `${lineText.slice(0, 320)}…` : lineText
  const caret = `${' '.repeat(Math.max(0, Math.min(error.column - 1, 319)))}^`

  return (
    <div className="json-error" role="alert">
      <span className="json-error-icon">
        <DevtoolsIcon name="alert" />
      </span>
      <strong>
        语法错误 · 第 {error.line} 行第 {error.column} 列
      </strong>
      <p>{error.message}</p>
      <pre className="json-error-code">
        {excerpt}
        {'\n'}
        {caret}
      </pre>
      <span className="json-error-detail">{error.detail}</span>
    </div>
  )
}
