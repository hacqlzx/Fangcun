/** AI 配置表单：服务商、名称、地址、Key 与默认模型。 */

import { type AiPresetId, aiPresetList, aiPresetMeta } from '@fangcun/contracts'
import { Field, Segmented, Select } from '@fangcun/ui'
import { Icon } from '../../icons'
import type { AiFormState } from './model'

interface AiConfigFormProps {
  readonly form: AiFormState
  readonly models: readonly string[]
  readonly modelHint: string | undefined
  /** 已保存配置锁定服务商、用途与端点，只允许改名称、Key 与模型。 */
  readonly locked: boolean
  readonly reveal: boolean
  readonly onToggleReveal: () => void
  readonly onUpdate: (patch: Partial<AiFormState>) => void
  readonly onChoosePreset: (preset: AiPresetId) => void
}

export function AiConfigForm({
  form,
  models,
  modelHint,
  locked,
  reveal,
  onToggleReveal,
  onUpdate,
  onChoosePreset,
}: AiConfigFormProps) {
  const preset = aiPresetMeta[form.preset]

  return (
    <>
      <div className="settings-row ai-provider-row">
        <strong>服务商</strong>
        <Segmented
          ariaLabel="AI 服务商"
          options={aiPresetList.map((item) => ({ value: item.id, label: item.label }))}
          value={form.preset}
          disabled={locked}
          onChange={onChoosePreset}
        />
      </div>

      <div className="settings-row">
        <strong>用途</strong>
        <Segmented
          ariaLabel="配置用途"
          options={[
            { value: 'chat', label: '对话' },
            { value: 'image', label: '生图' },
          ]}
          value={form.purpose}
          disabled={locked}
          onChange={(purpose) => onUpdate({ purpose })}
        />
      </div>

      <div className="ai-fields">
        <Field label="配置名称" htmlFor="ai-config-name">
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
          {...(form.preset === 'custom' && !locked ? { htmlFor: 'ai-base-url' } : {})}
        >
          {form.preset === 'custom' && !locked ? (
            <input
              id="ai-base-url"
              value={form.baseUrl}
              onChange={(event) => onUpdate({ baseUrl: event.target.value })}
              placeholder="https://example.com/v1"
              spellCheck={false}
              autoComplete="off"
            />
          ) : (
            <div className="ai-url">{form.baseUrl || '—'}</div>
          )}
        </Field>

        {form.preset === 'custom' ? (
          <Field
            label="模型列表地址（可选）"
            {...(!locked
              ? { hint: '留空时使用 Base URL 下的 /models。', htmlFor: 'ai-models-url' }
              : {})}
          >
            {locked ? (
              <div className="ai-url">{form.modelsUrl || '默认 /models'}</div>
            ) : (
              <input
                id="ai-models-url"
                value={form.modelsUrl}
                onChange={(event) => onUpdate({ modelsUrl: event.target.value })}
                placeholder="https://example.com/v1/models"
                spellCheck={false}
                autoComplete="off"
              />
            )}
          </Field>
        ) : null}

        <Field
          label="API Key"
          {...(form.preset === 'opencode-go' ? { hint: 'Key 以 oc-sk- 开头。' } : {})}
        >
          <div className="ai-key-row">
            <input
              aria-label="API Key"
              type={reveal ? 'text' : 'password'}
              value={form.apiKey}
              onChange={(event) => onUpdate({ apiKey: event.target.value })}
              placeholder={form.preset === 'opencode-go' ? 'oc-sk-…' : 'sk-…'}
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

        <Field
          label="默认模型"
          {...(form.purpose !== 'image' && modelHint !== undefined ? { hint: modelHint } : {})}
        >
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
              placeholder="例如 gpt-6"
              spellCheck={false}
              autoComplete="off"
            />
          )}
        </Field>
      </div>
    </>
  )
}
