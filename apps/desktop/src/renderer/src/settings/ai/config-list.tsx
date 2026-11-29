/** AI 配置列表：多套配置 chip、当前标记与新建入口。 */

import { type AiConfigEntryView, type AiConfigView, aiPresetMeta } from '@fangcun/contracts'
import { statusLabels } from './model'

interface AiConfigListProps {
  readonly view: AiConfigView | null
  readonly selectedId: string
  readonly onSelect: (entry: AiConfigEntryView) => void
  readonly onNew: () => void
}

export function AiConfigList({ view, selectedId, onSelect, onNew }: AiConfigListProps) {
  return (
    <div className="ai-config-bar">
      <div className="ai-config-list">
        {view?.configs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={entry.id === selectedId ? 'ai-config-chip selected' : 'ai-config-chip'}
            aria-pressed={entry.id === selectedId}
            title={`${entry.name} · ${statusLabels[entry.status]}`}
            onClick={() => onSelect(entry)}
          >
            <span className="ai-config-main">
              <span className="ai-config-name">{entry.name}</span>
              <span className="ai-config-meta">
                {aiPresetMeta[entry.preset].label} · {entry.model || '未选模型'}
              </span>
            </span>
            <span className="ai-config-facts">
              {entry.id === view.activeId ? <span className="ai-config-active">当前</span> : null}
              <span className={`ai-config-dot ai-config-dot-${entry.status}`} aria-hidden="true" />
            </span>
          </button>
        ))}
        {view !== null && view.configs.length === 0 ? (
          <span className="ai-config-empty">还没有配置</span>
        ) : null}
        <button type="button" className="ai-config-add" onClick={onNew}>
          + 新建配置
        </button>
      </div>
    </div>
  )
}
