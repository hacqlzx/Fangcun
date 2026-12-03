/** URL 参数面板：解析完整 URL 或裸 query，以有序键值表保留重复键与空值。 */

import { Button } from '@fangcun/ui'
import type { UrlParam } from '../shared/base64-url'
import { DevtoolsIcon } from './icons'

export interface UrlParamsPanelProps {
  readonly text: string
  readonly params: readonly UrlParam[] | null
  readonly error: string | null
  readonly onTextChange: (value: string) => void
  readonly onParse: () => void
}

/** 参数解析区：只读呈现解析结果，不编辑、不回写 URL。 */
export function UrlParamsPanel({
  text,
  params,
  error,
  onTextChange,
  onParse,
}: UrlParamsPanelProps) {
  const count = params?.length ?? 0

  return (
    <section className="base64-params">
      <textarea
        className="fc-input base64-url-input"
        aria-label="URL 输入"
        placeholder="粘贴完整 URL 或 query string，例如 https://example.com/search?q=方寸&lang=zh"
        spellCheck={false}
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
      />
      <div className="base64-param-actions">
        <Button size="sm" variant="primary" onClick={onParse}>
          <DevtoolsIcon name="link" />
          解析参数
        </Button>
        <span className="base64-hint">{count} 个参数</span>
      </div>
      <div className="base64-param-panel">
        {error !== null ? (
          <div className="base64-param-empty is-error" role="status" aria-live="polite">
            <DevtoolsIcon name="alert" />
            <strong>URL 无效</strong>
            <p>{error}</p>
          </div>
        ) : params === null ? (
          <div className="base64-param-empty" role="status" aria-live="polite">
            <DevtoolsIcon name="link" />
            <strong>尚无解析结果</strong>
            <p>粘贴 URL 后点击「解析参数」</p>
          </div>
        ) : params.length === 0 ? (
          <div className="base64-param-empty" role="status" aria-live="polite">
            <DevtoolsIcon name="link" />
            <strong>没有查询参数</strong>
            <p>请检查 URL 是否包含 ?key=value</p>
          </div>
        ) : (
          <table className="base64-param-table">
            <thead>
              <tr>
                <th scope="col">键</th>
                <th scope="col">值</th>
              </tr>
            </thead>
            <tbody>
              {params.map((param, index) => (
                <tr key={`${index}-${param.key}`}>
                  <td>{param.key}</td>
                  <td>
                    {param.value === '' ? (
                      <span className="base64-empty-value">（空值）</span>
                    ) : (
                      param.value
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}
