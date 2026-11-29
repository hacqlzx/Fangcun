/** AI 配置表单：服务商、名称、地址、Key 与默认模型。 */

import { type AiPresetId, aiPresetList, aiPresetMeta } from '@fangcun/contracts'
import { Field, Segmented, Select } from '@fangcun/ui'
import { Icon } from '../../icons'
import type { AiFormState } from './model'

interface AiConfigFormProps {
  readonly form: AiFormState
  readonly models: readonly string[]
  readonly modelHint: string
  readonly reveal: boolean
  readonly onToggleReveal: () => void
  readonly onUpdate: (patch: Partial<AiFormState>) => void
  readonly onChoosePreset: (preset: AiPresetId) => void
}

export function AiConfigForm({
  form,
  models,
  modelHint,
  reveal,
  onToggleReveal,
  onUpdate,
  onChoosePreset,
}: AiConfigFormProps) {
  const preset = aiPresetMeta[form.preset]

  return (
    <>
      <div className="settings-row ai-provider-row">
        <div>
          <strong>服务商</strong>
          <small>{preset.description}</small>
        </div>
        <Segmented
          ariaLabel="AI 服务商"
          options={aiPresetList.map((item) => ({ value: item.id, label: item.label }))}
          value={form.preset}
          onChange={onChoosePreset}
        />
      </div>

      <div className="ai-fields">
        <Field
          label="配置名称"
          hint="用于区分多套配置；重名会自动加序号。"
          htmlFor="ai-config-name"
        >
          <input
            id="ai-config-name"
            value={form.name}
            onChange={(event) => onUpdate({ name: event.target.value })}
            placeholder={preset.label}
            spellCheck={false}
            autoComplete="off"
          />
        </Field>

        <Field
          label="Base URL"
          hint={
            form.preset === 'custom'
              ? 'OpenAI 兼容地址，通常以 /v1 结尾；可直接填到 /chat/completions。'
              : '由预设固定；一个 API Key 在 Go / Zen 之间通用。'
          }
          {...(form.preset === 'custom' ? { htmlFor: 'ai-base-url' } : {})}
        >
          {form.preset === 'custom' ? (
            <input
              id="ai-base-url"
              value={form.baseUrl}
              onChange={(event) => onUpdate({ baseUrl: event.target.value })}
              placeholder="https://example.com/v1"
              spellCheck={false}
              autoComplete="off"
            />
          ) : (
            <div className="ai-url">{form.baseUrl}</div>
          )}
        </Field>

        {form.preset === 'custom' ? (
          <Field
            label="模型列表地址（可选）"
            hint="留空时使用 Base URL 下的 /models。"
            htmlFor="ai-models-url"
          >
            <input
              id="ai-models-url"
              value={form.modelsUrl}
              onChange={(event) => onUpdate({ modelsUrl: event.target.value })}
              placeholder="https://example.com/v1/models"
              spellCheck={false}
              autoComplete="off"
            />
          </Field>
        ) : null}

        <Field label="API Key" hint="按你的选择明文保存在本机 PersonalToolbox\ai.local.json。">
          <div className="ai-key-row">
            <input
              aria-label="API Key"
              type={reveal ? 'text' : 'password'}
              value={form.apiKey}
              onChange={(event) => onUpdate({ apiKey: event.target.value })}
              placeholder="sk-…"
              spellCheck={false}
              autoComplete="off"
            />
            <button
              type="button"
              className="iconbtn ai-key-toggle"
              aria-label={reveal ? '隐藏 API Key' : '显示 API Key'}
              aria-pressed={reveal}
              onClick={onToggleReveal}
            >
              <Icon name={reveal ? 'eyeOff' : 'eye'} />
            </button>
          </div>
        </Field>

        <Field label="默认模型" hint={modelHint}>
          {models.length > 0 ? (
            <Select
              className="ai-model-select"
              ariaLabel="默认模型"
              searchLabel="搜索模型"
              searchPlaceholder="搜索模型…"
              options={models.map((model) => ({ value: model, label: model }))}
              value={form.model}
              onChange={(model) => onUpdate({ model })}
              placeholder="选择模型"
              minPanelWidth={280}
              maxPanelWidth={560}
            />
          ) : (
            <input
              aria-label="默认模型"
              value={form.model}
              onChange={(event) => onUpdate({ model: event.target.value })}
              placeholder="例如 kimi-k3"
              spellCheck={false}
              autoComplete="off"
            />
          )}
        </Field>
      </div>
    </>
  )
}
