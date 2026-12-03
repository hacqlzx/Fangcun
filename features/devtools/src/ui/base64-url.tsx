/** Base64 / URL 工具：三模式切换、示例、清空、交换与复制的状态编排。 */

import { Button, type TabItem, Tabs } from '@fangcun/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type ConvertDirection,
  type ConvertMode,
  type ConvertResult,
  convertText,
  parseUrlParams,
  type UrlParam,
} from '../shared/base64-url'
import { ConvertPanels } from './base64-url-convert'
import { UrlParamsPanel } from './base64-url-params'
import { DevtoolsIcon } from './icons'

type ToolMode = ConvertMode | 'params'

const MODE_ITEMS: readonly TabItem<ToolMode>[] = [
  { value: 'base64', label: 'Base64' },
  { value: 'url', label: 'URL 编解码' },
  { value: 'params', label: 'URL 参数' },
]

const EXAMPLES: Record<ConvertMode, Record<ConvertDirection, string>> = {
  base64: {
    encode: '方寸工具 · 本地处理 ✨',
    decode: '5pa55a+45bel5YW3IMK3IOacrOWcsOWkhOeQhiDinKg=',
  },
  url: {
    encode: '方寸 工具 & URL 编码',
    decode: '%E6%96%B9%E5%AF%B8%20%E5%B7%A5%E5%85%B7%20%26%20URL',
  },
}

const PARAMS_EXAMPLE = 'https://example.com/search?q=方寸&lang=zh&tag=tools&tag=local&empty='

const EMPTY_RESULT: ConvertResult = { output: '', error: null }

/** 开发者工具的 Base64 / URL 主体；所有转换都在渲染层完成，不上传网络。 */
export function Base64UrlTool() {
  const [mode, setMode] = useState<ToolMode>('base64')
  const [direction, setDirection] = useState<ConvertDirection>('encode')
  const [input, setInput] = useState('')
  const [urlText, setUrlText] = useState('')
  const [params, setParams] = useState<readonly UrlParam[] | null>(null)
  const [paramError, setParamError] = useState<string | null>(null)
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

  const result = useMemo(
    () => (mode === 'params' ? null : convertText(input, mode, direction)),
    [mode, input, direction],
  )

  const applyParams = useCallback((text: string) => {
    const parsed = parseUrlParams(text)
    if (parsed.ok) {
      setParams(parsed.params)
      setParamError(null)
      return
    }
    setParams(null)
    setParamError(parsed.error)
  }, [])

  const loadExample = useCallback(() => {
    if (mode === 'params') {
      setUrlText(PARAMS_EXAMPLE)
      applyParams(PARAMS_EXAMPLE)
      return
    }
    setInput(EXAMPLES[mode][direction])
  }, [mode, direction, applyParams])

  const clear = useCallback(() => {
    if (mode === 'params') {
      setUrlText('')
      setParams(null)
      setParamError(null)
      return
    }
    setInput('')
  }, [mode])

  const swap = useCallback(() => {
    if (result === null || result.output === '') return
    setInput(result.output)
    setDirection((current) => (current === 'encode' ? 'decode' : 'encode'))
  }, [result])

  const copyResult = useCallback(async () => {
    const output = result?.output ?? ''
    if (output === '') return
    try {
      await navigator.clipboard.writeText(output)
      showToast('已复制')
    } catch {
      // 系统策略可能拒绝剪贴板访问，提示用户手动选择文本。
      showToast('复制失败，请手动选择文本')
    }
  }, [result, showToast])

  return (
    <section className="base64-tool">
      <div className="devtools-toolbar">
        <span className="devtools-glyph">
          <DevtoolsIcon name="link" />
        </span>
        <div className="devtools-title">
          <h2>Base64 / URL</h2>
          <p>文本编解码与 URL 参数解析，内容仅在本机处理</p>
        </div>
        <div className="devtools-actions">
          <Button size="sm" onClick={loadExample}>
            <DevtoolsIcon name="sparkle" />
            载入示例
          </Button>
          <Button size="sm" variant="ghost" onClick={clear}>
            <DevtoolsIcon name="trash" />
            清空
          </Button>
        </div>
      </div>

      <Tabs
        className="base64-modes"
        ariaLabel="转换模式"
        items={MODE_ITEMS}
        value={mode}
        onChange={setMode}
      />

      {mode === 'params' ? (
        <UrlParamsPanel
          text={urlText}
          params={params}
          error={paramError}
          onTextChange={setUrlText}
          onParse={() => applyParams(urlText)}
        />
      ) : (
        <ConvertPanels
          mode={mode}
          direction={direction}
          input={input}
          result={result ?? EMPTY_RESULT}
          onInputChange={setInput}
          onDirectionChange={setDirection}
          onSwap={swap}
          onCopy={() => void copyResult()}
        />
      )}

      {toast !== null ? (
        <div className="devtools-toast" role="status">
          {toast}
        </div>
      ) : null}
    </section>
  )
}
