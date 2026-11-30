/** AI 配置列表：按行展示全部配置，点击进入详情；新建入口固定在工具栏。 */

import type { AiConfigEntryView, AiConfigView } from '@fangcun/contracts'
import { aiPresetMeta } from '@fangcun/contracts'
import { Button } from '@fangcun/ui'
import { statusLabels } from './model'

interface AiConfigListProps {
  readonly view: AiConfigView | null
  readonly onOpen: (entry: AiConfigEntryView) => void
  readonly onNew: () => void
}

export function AiConfigList({ view, onOpen, onNew }: AiConfigListProps) {
  const configs = view?.configs ?? []
  const activeId = view?.activeId ?? null

  return (
    <div className="ai-config-panel">
      {configs.length === 0 ? (
        <div className="ai-config-empty">
          <p>还没有配置</p>
          <Button variant="primary" onClick={onNew}>
            新建配置
          </Button>
        </div>
      ) : (
        <div className="ai-config-rows">
          {configs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="ai-config-row"
              title={`${entry.name} · ${statusLabels[entry.status]}`}
              onClick={() => onOpen(entry)}
            >
              <span className="ai-config-main">
                <span className="ai-config-name">{entry.name}</span>
                <span className="ai-config-meta">
                  {[
                    aiPresetMeta[entry.preset].label,
                    entry.purpose === 'image' ? '生图' : '对话',
                    entry.model || '未选模型',
                  ].join(' · ')}
                </span>
              </span>
              <span className="ai-config-facts">
                {entry.id === activeId ? <span className="ai-config-active">当前</span> : null}
                <span
                  className={`ai-config-dot ai-config-dot-${entry.status}`}
                  aria-hidden="true"
                />
                <span className="ai-config-chevron" aria-hidden="true">
                  ›
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
