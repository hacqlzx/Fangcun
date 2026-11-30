/** AI 设置顶部的默认模型选择：对话与生图各一个，下拉列出配置缓存的全部模型。 */

import type { AiConfigEntryView, AiConfigView } from '@fangcun/contracts'
import { Select } from '@fangcun/ui'

export interface AiDefaultsProps {
  readonly view: AiConfigView
  readonly busy: boolean
  readonly dirty: boolean
  readonly onSaveModel: (entry: AiConfigEntryView, model: string) => void | Promise<void>
}

function modelOptionsOf(entry: AiConfigEntryView | null) {
  if (entry === null) return []
  const models = entry.model === '' ? [...entry.models] : [entry.model, ...entry.models]
  const seen = new Set<string>()
  return models
    .filter((model) => {
      const value = model.trim()
      if (value === '' || seen.has(value)) return false
      seen.add(value)
      return true
    })
    .map((model) => ({ value: model, label: model }))
}

/** 顶部默认模型行：只保留两个当前配置的模型下拉，不再附带说明文字。 */
export function AiDefaults({ view, busy, dirty, onSaveModel }: AiDefaultsProps) {
  const chatEntry =
    view.configs.find((entry) => entry.id === view.activeId && entry.purpose === 'chat') ??
    view.configs.find((entry) => entry.purpose === 'chat') ??
    null
  const imageEntry = view.configs.find((entry) => entry.purpose === 'image') ?? null
  const disabled = busy || dirty

  const save = (entry: AiConfigEntryView | null, model: string) => {
    if (entry === null || model === entry.model) return
    void onSaveModel(entry, model)
  }

  return (
    <section className="ai-defaults">
      <div className="ai-defaults-item">
        <span className="ai-defaults-label">对话模型</span>
        <Select
          options={modelOptionsOf(chatEntry)}
          value={chatEntry?.model ?? ''}
          onChange={(model) => save(chatEntry, model)}
          ariaLabel="对话默认模型"
          placeholder={chatEntry === null ? '还没有对话配置' : '选择对话模型'}
          disabled={disabled || chatEntry === null}
          minPanelWidth={240}
          maxPanelWidth={460}
        />
      </div>
      <div className="ai-defaults-item">
        <span className="ai-defaults-label">生图模型</span>
        <Select
          options={modelOptionsOf(imageEntry)}
          value={imageEntry?.model ?? ''}
          onChange={(model) => save(imageEntry, model)}
          ariaLabel="生图默认模型"
          placeholder={imageEntry === null ? '还没有生图配置' : '选择生图模型'}
          disabled={disabled || imageEntry === null}
          minPanelWidth={240}
          maxPanelWidth={460}
        />
      </div>
    </section>
  )
}
