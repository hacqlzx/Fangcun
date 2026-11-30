/** 生图参数面板：模型、质量、尺寸 / 比例 / 分辨率、透明背景与张数。 */

import { Button, Field, Input, Select, type SelectOption, Switch } from '@fangcun/ui'
import { useEffect, useId, useState } from 'react'
import {
  alignDimension,
  QUALITY_OPTIONS,
  RATIO_OPTIONS,
  RESOLUTION_OPTIONS,
  ratioOf,
  resolutionOf,
  sizeFromRatio,
} from './options'
import type { ImagegenParams } from './params'

export interface ParameterPanelProps {
  readonly params: ImagegenParams
  readonly modelOptions: readonly SelectOption[]
  readonly modelMissing: boolean
  readonly onChange: (patch: Partial<ImagegenParams>) => void
}

interface DimensionInputProps {
  readonly label: 'W' | 'H'
  readonly value: number
  readonly align16: boolean
  readonly onChange: (value: number) => void
}

/** 数字输入在本地保留文本，失焦或回车时才夹紧与 16 对齐，避免输入过程被改写。 */
function DimensionInput({ label, value, align16, onChange }: DimensionInputProps) {
  const [text, setText] = useState(String(value))
  const id = useId()

  useEffect(() => {
    setText(String(value))
  }, [value])

  const commit = () => {
    const parsed = Number(text)
    if (Number.isFinite(parsed)) onChange(alignDimension(parsed, align16))
    else setText(String(value))
  }

  return (
    <label className="imagegen-dimension" htmlFor={id}>
      <span>{label}</span>
      <Input
        id={id}
        value={text}
        inputMode="numeric"
        aria-label={label === 'W' ? '宽度' : '高度'}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}

/** 参数面板；所有改动通过 patch 回传，由页面统一防抖保存。 */
export function ParameterPanel({
  params,
  modelOptions,
  modelMissing,
  onChange,
}: ParameterPanelProps) {
  const [customModel, setCustomModel] = useState(false)
  const ratio = ratioOf(params.width, params.height)
  const resolution = resolutionOf(params.width, params.height)
  const knownModel = modelOptions.some((option) => option.value === params.model)
  const showCustomModel = customModel || !knownModel

  useEffect(() => {
    if (modelOptions.some((option) => option.value === params.model)) setCustomModel(false)
  }, [modelOptions, params.model])

  const applyRatio = (value: string) => {
    const option = RATIO_OPTIONS.find((item) => item.value === value)
    if (option === undefined) return
    if (option.width === 0) {
      onChange({
        width: alignDimension(params.width, params.align16),
        height: alignDimension(params.height, params.align16),
      })
      return
    }
    const base =
      RESOLUTION_OPTIONS.find((item) => item.value === resolution && item.base > 0)?.base ?? 1024
    const size = sizeFromRatio(option, base, params.align16)
    onChange({ width: size.width, height: size.height })
  }

  const applyResolution = (value: string) => {
    const option = RESOLUTION_OPTIONS.find((item) => item.value === value)
    if (option === undefined || option.base === 0) return
    const ratioOption =
      RATIO_OPTIONS.find((item) => item.value === ratio) ??
      RATIO_OPTIONS.find((item) => item.value === '1:1')
    if (ratioOption === undefined) return
    const size = sizeFromRatio(ratioOption, option.base, params.align16)
    onChange({ width: size.width, height: size.height })
  }

  return (
    <div className="imagegen-params">
      <Field
        label="模型"
        {...(modelMissing ? { hint: '该生图配置没有默认模型，请选择或自定义模型。' } : {})}
      >
        <div className="imagegen-model-row">
          <Select
            options={[...modelOptions, { value: '__custom__', label: '自定义模型…' }]}
            value={showCustomModel ? '__custom__' : params.model}
            onChange={(value) => {
              if (value === '__custom__') {
                setCustomModel(true)
                return
              }
              setCustomModel(false)
              onChange({ model: value })
            }}
            ariaLabel="模型"
            placeholder="选择模型"
            minPanelWidth={220}
            maxPanelWidth={420}
          />
          {showCustomModel ? (
            <Input
              value={params.model}
              placeholder="输入模型名，例如 gpt-image-1"
              aria-label="自定义模型"
              onChange={(event) => onChange({ model: event.target.value })}
            />
          ) : null}
        </div>
      </Field>

      <div className="imagegen-section">
        <span className="imagegen-section-title">质量</span>
        <div className="imagegen-choice-grid is-three">
          {QUALITY_OPTIONS.map((option) => (
            <Button
              key={option.value || 'auto'}
              size="sm"
              variant="ghost"
              className={`imagegen-choice${params.quality === option.value ? ' is-selected' : ''}`}
              aria-pressed={params.quality === option.value}
              onClick={() => onChange({ quality: option.value })}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="imagegen-section">
        <div className="imagegen-section-head">
          <span className="imagegen-section-title">尺寸</span>
          <span className="imagegen-inline-switch">
            <span>16 倍数对齐</span>
            <Switch
              checked={params.align16}
              aria-label="16 倍数对齐"
              onChange={(event) => onChange({ align16: event.target.checked })}
            />
          </span>
        </div>
        <div className="imagegen-dimensions">
          <DimensionInput
            label="W"
            value={params.width}
            align16={params.align16}
            onChange={(width) => onChange({ width })}
          />
          <span className="imagegen-dimension-arrow" aria-hidden="true">
            ↔
          </span>
          <DimensionInput
            label="H"
            value={params.height}
            align16={params.align16}
            onChange={(height) => onChange({ height })}
          />
        </div>
      </div>

      <div className="imagegen-section">
        <span className="imagegen-section-title">分辨率</span>
        <div className="imagegen-choice-grid is-four">
          {RESOLUTION_OPTIONS.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant="ghost"
              className={`imagegen-choice${resolution === option.value ? ' is-selected' : ''}`}
              aria-pressed={resolution === option.value}
              onClick={() => applyResolution(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="imagegen-section">
        <span className="imagegen-section-title">宽高比</span>
        <div className="imagegen-ratio-grid">
          {RATIO_OPTIONS.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant="ghost"
              className={`imagegen-choice imagegen-ratio-choice${ratio === option.value ? ' is-selected' : ''}`}
              aria-pressed={ratio === option.value}
              onClick={() => applyRatio(option.value)}
            >
              {option.width > 0 ? (
                <span
                  className="imagegen-ratio-box"
                  style={{ aspectRatio: `${option.width} / ${option.height}` }}
                />
              ) : (
                <span className="imagegen-ratio-box is-auto" />
              )}
              <span>{option.label}</span>
            </Button>
          ))}
        </div>
      </div>

      <div className="imagegen-switch-row">
        <span className="imagegen-section-title">透明背景</span>
        <Switch
          checked={params.background}
          aria-label="透明背景"
          onChange={(event) => onChange({ background: event.target.checked })}
        />
      </div>

      <div className="imagegen-section">
        <span className="imagegen-section-title">生成张数</span>
        <div className="imagegen-count-grid">
          {Array.from({ length: 10 }, (_, index) => index + 1).map((count) => (
            <Button
              key={count}
              size="sm"
              variant="ghost"
              className={`imagegen-choice${params.count === count ? ' is-selected' : ''}`}
              aria-pressed={params.count === count}
              onClick={() => onChange({ count })}
            >
              {count} 张
            </Button>
          ))}
          <Input
            className="imagegen-count-custom"
            type="number"
            min={1}
            max={10}
            value={params.count}
            aria-label="自定义张数"
            onChange={(event) => {
              const count = Math.min(Math.max(Math.trunc(Number(event.target.value) || 1), 1), 10)
              onChange({ count })
            }}
          />
        </div>
      </div>
    </div>
  )
}
