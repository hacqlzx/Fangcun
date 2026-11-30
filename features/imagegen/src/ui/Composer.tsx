/** 生图中栏：提示词、参考图、参数与生成操作。 */

import type { ImagegenReference } from '@fangcun/contracts'
import { Button, type SelectOption } from '@fangcun/ui'
import type { KeyboardEvent } from 'react'
import type { AiGate } from './ai'
import { ImagegenIcon } from './icons'
import { ParameterPanel } from './ParameterPanel'
import type { ImagegenParams } from './params'
import { ReferencePicker } from './ReferencePicker'

export interface ComposerProps {
  readonly modelOptions: readonly SelectOption[]
  readonly modelMissing: boolean
  readonly prompt: string
  readonly onPromptChange: (value: string) => void
  readonly onPromptKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  readonly promptHistory: readonly string[]
  readonly promptLibraryOpen: boolean
  readonly onTogglePromptLibrary: () => void
  readonly onUsePrompt: (prompt: string) => void
  readonly onOpenAssets: () => void
  readonly references: readonly ImagegenReference[]
  readonly onAddReferences: (files: readonly ImagegenReference[]) => void
  readonly onRemoveReference: (index: number) => void
  readonly onReadClipboard: () => void
  readonly params: ImagegenParams
  readonly onParamsChange: (patch: Partial<ImagegenParams>) => void
  readonly gate: AiGate
  readonly busy: boolean
  readonly error: string | null
  readonly notice: string | null
  readonly onReportError: (message: string) => void
  readonly onGenerate: () => void
  readonly onCancel: () => void
}

/** 中栏参数区；生成按钮固定在底部，参数超出时只滚动中间内容。 */
export function Composer({
  modelOptions,
  modelMissing,
  prompt,
  onPromptChange,
  onPromptKeyDown,
  promptHistory,
  promptLibraryOpen,
  onTogglePromptLibrary,
  onUsePrompt,
  onOpenAssets,
  references,
  onAddReferences,
  onRemoveReference,
  onReadClipboard,
  params,
  onParamsChange,
  gate,
  busy,
  error,
  notice,
  onReportError,
  onGenerate,
  onCancel,
}: ComposerProps) {
  return (
    <section className="imagegen-composer">
      <div className="imagegen-composer-scroll">
        {gate.blocking ? (
          <p className={`imagegen-gate is-${gate.tone}`} role="status">
            {gate.message}
          </p>
        ) : null}

        <div className="imagegen-section">
          <div className="imagegen-section-head">
            <span className="imagegen-section-title">提示词</span>
            <div className="imagegen-section-actions">
              <Button size="sm" variant="ghost" onClick={onTogglePromptLibrary}>
                <ImagegenIcon name="sparkle" />
                提示词库
              </Button>
              <Button size="sm" variant="ghost" onClick={onOpenAssets}>
                <ImagegenIcon name="folder" />
                我的资产
              </Button>
            </div>
          </div>
          <textarea
            id="imagegen-prompt"
            className="imagegen-prompt"
            rows={5}
            value={prompt}
            aria-label="提示词"
            placeholder="描述画面主体、风格、构图、光线和用途"
            onChange={(event) => onPromptChange(event.target.value)}
            onKeyDown={onPromptKeyDown}
          />
          {promptLibraryOpen ? (
            <div className="imagegen-prompt-library">
              {promptHistory.length === 0 ? (
                <span className="imagegen-prompt-empty">
                  还没有历史提示词，生成一次后会自动记录。
                </span>
              ) : (
                promptHistory.slice(0, 10).map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="imagegen-prompt-item"
                    title={item}
                    onClick={() => {
                      onUsePrompt(item)
                      onTogglePromptLibrary()
                    }}
                  >
                    {item}
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>

        <ReferencePicker
          references={references}
          busy={busy}
          onAdd={onAddReferences}
          onRemove={onRemoveReference}
          onClipboard={onReadClipboard}
          onError={onReportError}
        />

        <ParameterPanel
          params={params}
          modelOptions={modelOptions}
          modelMissing={modelMissing}
          onChange={onParamsChange}
        />
      </div>

      <div className="imagegen-actions">
        {error !== null ? (
          <p className="imagegen-message is-error" role="alert">
            {error}
          </p>
        ) : null}
        {notice !== null ? <p className="imagegen-message is-notice">{notice}</p> : null}
        <div className="imagegen-action-row">
          <Button variant="primary" onClick={onGenerate} disabled={busy || gate.blocking}>
            <ImagegenIcon name="sparkle" />
            {busy ? '正在生成…' : '开始生成'}
          </Button>
          {busy ? <Button onClick={onCancel}>取消</Button> : null}
        </div>
      </div>
    </section>
  )
}
