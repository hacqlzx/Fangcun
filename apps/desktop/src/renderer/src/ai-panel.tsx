/**
 * 设置页 AI 服务面板：多套 OpenAI 兼容配置的增删改、连通性检测与当前配置切换。
 * 只有标「当前」的配置会广播给其他功能包。
 */

import {
  type AiConfigEntryView,
  type AiConfigView,
  type AiPresetId,
  type AiTestReport,
  aiChannels,
  aiConfigDraftSchema,
  aiConfigIdInputSchema,
  aiConfigViewSchema,
  aiMutationResultSchema,
  aiPresetMeta,
  aiSaveResultSchema,
  aiTestReportSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { Button, ConfirmDialog, Icon, Panel, Status } from '@fangcun/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AiActions } from './settings/ai/actions'
import { AiConfigForm } from './settings/ai/config-form'
import { AiConfigList } from './settings/ai/config-list'
import { AiDefaults } from './settings/ai/defaults'
import {
  type AiFormState,
  draftOf,
  errorMessage,
  formatTime,
  formFromEntry,
  formMatchesEntry,
  headerStatus,
  newForm,
  type StatusKind,
  suggestedName,
} from './settings/ai/model'
import { AiTestReportView } from './settings/ai/report'
import { useModelRefresh } from './settings/ai/use-model-refresh'

/**
 * 设置页的 AI 服务面板：多套配置列表 + 当前配置编辑、检测、启用与删除。
 * 只有标「当前」的配置会通过 `ai.config.changed` 广播给其他功能包。
 */
export function AiPanel() {
  const [view, setView] = useState<AiConfigView | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [form, setForm] = useState<AiFormState>(() => newForm('自定义服务'))
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [reveal, setReveal] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [confirmBack, setConfirmBack] = useState(false)
  const [message, setMessage] = useState<{ kind: StatusKind; text: string } | null>(null)
  const [report, setReport] = useState<AiTestReport | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [modelsFetchedAt, setModelsFetchedAt] = useState<string | null>(null)
  const [modelsError, setModelsError] = useState<string | null>(null)
  const selectedIdRef = useRef('')

  useEffect(() => {
    selectedIdRef.current = selectedId
  }, [selectedId])

  const applyView = useCallback((next: AiConfigView, preferredId?: string) => {
    setView(next)
    const wanted = preferredId ?? next.activeId ?? next.configs[0]?.id ?? ''
    const entry = next.configs.find((config) => config.id === wanted) ?? next.configs[0] ?? null
    setSelectedId(entry?.id ?? '')
    selectedIdRef.current = entry?.id ?? ''
    setForm(entry === null ? newForm(suggestedName(next, 'custom')) : formFromEntry(entry))
    setModels(entry?.models ?? [])
    setModelsFetchedAt(entry?.modelsFetchedAt ?? null)
    setModelsError(null)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const next = await call(aiChannels.configGet, { response: aiConfigViewSchema })
      applyView(next)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [applyView])

  useEffect(() => {
    void load()
  }, [load])

  const refreshView = useCallback(async (): Promise<AiConfigView | null> => {
    try {
      const next = await call(aiChannels.configGet, { response: aiConfigViewSchema })
      setView(next)
      return next
    } catch {
      return null
    }
  }, [])

  const current = view?.configs.find((config) => config.id === selectedId) ?? null
  const activeId = view?.activeId ?? null
  const isNew = current === null
  const dirty = current !== null && !formMatchesEntry(form, current)
  const busy = saving || testing || loading
  const status = headerStatus(loading, loadError, testing, current)
  const header: { readonly kind: StatusKind; readonly label: string } =
    detailOpen || view === null ? status : { kind: 'muted', label: `${view.configs.length} 套配置` }
  const canActivate =
    current !== null &&
    current.purpose === 'chat' &&
    current.status !== 'unconfigured' &&
    current.status !== 'incomplete'

  const { modelsRefreshing } = useModelRefresh({
    current,
    dirty,
    loading,
    saving,
    testing,
    selectedIdRef,
    refreshView,
    setModels,
    setModelsFetchedAt,
    setModelsError,
  })

  const modelHint = modelsRefreshing
    ? '正在更新模型列表…'
    : modelsError !== null
      ? models.length > 0
        ? `${modelsError}；沿用缓存。`
        : modelsError
      : models.length > 0
        ? undefined
        : '填写 API Key 后自动获取。'

  const update = useCallback((patch: Partial<AiFormState>) => {
    setForm((current) => ({ ...current, ...patch }))
    // 端点一改，旧模型列表就不再属于这套配置，等重新检测或静默刷新。
    if (patch.baseUrl !== undefined || patch.modelsUrl !== undefined) {
      setModels([])
      setModelsFetchedAt(null)
      setModelsError(null)
    }
    setMessage(null)
    setReport(null)
    setConfirmDelete(false)
  }, [])

  const choosePreset = useCallback(
    (presetId: AiPresetId) => {
      setForm((current) => {
        const previousLabel = aiPresetMeta[current.preset].label
        const rename = current.name === '' || current.name === previousLabel
        return {
          ...current,
          preset: presetId,
          name: rename ? suggestedName(view, presetId) : current.name,
          baseUrl: presetId === 'custom' ? current.baseUrl : aiPresetMeta[presetId].baseUrl,
          model: current.model === '' ? aiPresetMeta[presetId].defaultModel : current.model,
          // 预设的模型端点与 Base URL 不同层级，切到自定义时不能沿用 Go 的地址。
          modelsUrl:
            presetId === 'custom'
              ? current.preset === 'custom'
                ? current.modelsUrl
                : ''
              : aiPresetMeta[presetId].modelsUrl,
        }
      })
      setModels([])
      setModelsFetchedAt(null)
      setModelsError(null)
      setMessage(null)
      setReport(null)
      setConfirmDelete(false)
    },
    [view],
  )

  const applySelect = useCallback((entry: AiConfigEntryView) => {
    setSelectedId(entry.id)
    selectedIdRef.current = entry.id
    setForm(formFromEntry(entry))
    setMessage(null)
    setReport(null)
    setModels(entry.models)
    setModelsFetchedAt(entry.modelsFetchedAt)
    setModelsError(null)
    setConfirmDelete(false)
  }, [])

  const applyNew = useCallback(() => {
    setSelectedId('')
    selectedIdRef.current = ''
    setForm(newForm(suggestedName(view, 'custom')))
    setMessage(null)
    setReport(null)
    setModels([])
    setModelsFetchedAt(null)
    setModelsError(null)
    setConfirmDelete(false)
  }, [view])

  const openConfig = useCallback(
    (entry: AiConfigEntryView) => {
      applySelect(entry)
      setDetailOpen(true)
    },
    [applySelect],
  )

  const openNew = useCallback(() => {
    applyNew()
    setDetailOpen(true)
  }, [applyNew])

  const closeDetail = useCallback(() => {
    setDetailOpen(false)
    setConfirmBack(false)
    if (current !== null) applySelect(current)
    else applyNew()
  }, [applyNew, applySelect, current])

  const backToList = useCallback(() => {
    if (dirty) {
      setConfirmBack(true)
      return
    }
    closeDetail()
  }, [closeDetail, dirty])

  const save = useCallback(async () => {
    const wasNew = form.id === ''
    setSaving(true)
    setMessage(null)
    setConfirmDelete(false)
    try {
      const result = await call(
        aiChannels.configSave,
        { request: aiConfigDraftSchema, response: aiSaveResultSchema },
        draftOf(form, models, modelsFetchedAt),
      )
      if (!result.ok) {
        setMessage({ kind: 'bad', text: result.message })
        return
      }
      setView(result.view)
      const entry = result.view.configs.find((config) => config.id === result.savedId) ?? null
      setSelectedId(entry?.id ?? '')
      selectedIdRef.current = entry?.id ?? ''
      setForm(entry === null ? form : formFromEntry(entry))
      setModels(entry?.models ?? [])
      setModelsFetchedAt(entry?.modelsFetchedAt ?? null)
      setModelsError(null)
      setReport(null)
      const activated = wasNew && result.view.activeId === result.savedId
      setMessage({
        kind: 'good',
        text: activated
          ? '配置已保存并设为当前，其他模块会收到更新。'
          : wasNew
            ? form.purpose === 'image'
              ? '生图配置已保存，可在生图页选择使用。'
              : '配置已保存；补全 API Key 和模型后可设为当前。'
            : '配置已保存。',
      })
    } catch (error) {
      setMessage({ kind: 'bad', text: `保存失败：${errorMessage(error)}` })
    } finally {
      setSaving(false)
    }
  }, [form, models, modelsFetchedAt])

  const saveDefaultModel = useCallback(
    async (entry: AiConfigEntryView, model: string) => {
      if (dirty) return
      setSaving(true)
      setMessage(null)
      try {
        const result = await call(
          aiChannels.configSave,
          { request: aiConfigDraftSchema, response: aiSaveResultSchema },
          {
            id: entry.id,
            preset: entry.preset,
            purpose: entry.purpose,
            name: entry.name,
            baseUrl: entry.baseUrl,
            modelsUrl: entry.modelsUrl,
            apiKey: entry.apiKey,
            model,
            models: entry.models,
            modelsFetchedAt: entry.modelsFetchedAt,
          },
        )
        if (!result.ok) {
          setMessage({ kind: 'bad', text: result.message })
          return
        }
        setView(result.view)
        const saved = result.view.configs.find((config) => config.id === result.savedId)
        if (saved !== undefined && saved.id === selectedId) {
          setForm(formFromEntry(saved))
          setModels(saved.models)
          setModelsFetchedAt(saved.modelsFetchedAt)
        }
        setMessage({
          kind: 'good',
          text: `已将 ${model} 设为${entry.purpose === 'image' ? '生图' : '对话'}默认模型。`,
        })
      } catch (error) {
        setMessage({ kind: 'bad', text: `保存失败：${errorMessage(error)}` })
      } finally {
        setSaving(false)
      }
    },
    [dirty, selectedId],
  )

  const test = useCallback(async () => {
    setTesting(true)
    setMessage(null)
    setReport(null)
    setConfirmDelete(false)
    try {
      const result = await call(
        aiChannels.configTest,
        { request: aiConfigDraftSchema, response: aiTestReportSchema },
        draftOf(form),
      )
      setReport(result)
      if (result.models.length > 0) {
        setModels(result.models)
        setModelsFetchedAt(result.checkedAt)
        setModelsError(null)
      }
      if (form.model === '' && result.model !== '') {
        setForm((current) => ({ ...current, model: result.model }))
      }
      if (result.saved) {
        await refreshView()
      }
    } catch (error) {
      setMessage({ kind: 'bad', text: `检测失败：${errorMessage(error)}` })
    } finally {
      setTesting(false)
    }
  }, [form, refreshView])

  const activate = useCallback(async () => {
    if (current === null) return
    setSaving(true)
    setMessage(null)
    setConfirmDelete(false)
    try {
      const result = await call(
        aiChannels.configActivate,
        { request: aiConfigIdInputSchema, response: aiMutationResultSchema },
        { id: current.id },
      )
      if (!result.ok) {
        setMessage({ kind: 'bad', text: result.message })
        return
      }
      setView(result.view)
      setMessage({ kind: 'good', text: '已设为当前配置，其他模块会收到更新。' })
    } catch (error) {
      setMessage({ kind: 'bad', text: `切换失败：${errorMessage(error)}` })
    } finally {
      setSaving(false)
    }
  }, [current])

  const remove = useCallback(async () => {
    if (current === null) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setSaving(true)
    setMessage(null)
    try {
      const result = await call(
        aiChannels.configDelete,
        { request: aiConfigIdInputSchema, response: aiMutationResultSchema },
        { id: current.id },
      )
      if (!result.ok) {
        setMessage({ kind: 'bad', text: result.message })
        return
      }
      setView(result.view)
      const next =
        result.view.configs.find((config) => config.id === result.view.activeId) ??
        result.view.configs[0] ??
        null
      setSelectedId(next?.id ?? '')
      selectedIdRef.current = next?.id ?? ''
      setForm(next === null ? newForm(suggestedName(result.view, 'custom')) : formFromEntry(next))
      setReport(null)
      setModels([])
      setModelsFetchedAt(null)
      setModelsError(null)
      setDetailOpen(false)
      setMessage({ kind: 'good', text: '配置已删除。' })
      setConfirmDelete(false)
    } catch (error) {
      setMessage({ kind: 'bad', text: `删除失败：${errorMessage(error)}` })
    } finally {
      setSaving(false)
    }
  }, [confirmDelete, current])

  return (
    <>
      <Panel
        padded={false}
        title="AI 服务"
        actions={
          <div className="ai-head-actions">
            {dirty ? <Status kind="warn">未保存修改</Status> : null}
            {detailOpen ? null : (
              <Button size="sm" onClick={openNew}>
                <Icon name="plus" size={14} />
                新建配置
              </Button>
            )}
            <Status kind={header.kind}>{header.label}</Status>
          </div>
        }
      >
        {loading ? (
          <p className="ai-loading">正在读取配置…</p>
        ) : loadError !== null && view === null ? (
          <div className="ai-load-error">
            <p>{loadError}</p>
            <Button onClick={() => void load()}>
              <Icon name="refresh" size={16} />
              重新读取
            </Button>
          </div>
        ) : detailOpen ? (
          <div className="ai-detail">
            <div className="ai-detail-head">
              <Button variant="link" size="sm" onClick={backToList}>
                <Icon name="arrowLeft" size={14} />
                返回列表
              </Button>
              <strong className="ai-detail-title">{current?.name ?? '新建配置'}</strong>
            </div>

            <AiConfigForm
              form={form}
              models={models}
              modelHint={modelHint}
              locked={current !== null}
              reveal={reveal}
              onToggleReveal={() => setReveal((current) => !current)}
              onUpdate={update}
              onChoosePreset={choosePreset}
            />

            <AiActions
              busy={busy}
              saving={saving}
              testing={testing}
              dirty={dirty}
              canActivate={canActivate}
              showActivate={
                current !== null && current.purpose === 'chat' && current.id !== activeId
              }
              showDelete={current !== null}
              confirmDelete={confirmDelete}
              message={message}
              onSave={() => void save()}
              onTest={() => void test()}
              onActivate={() => void activate()}
              onRemove={() => void remove()}
            />

            {!isNew && current !== null && current.lastCheckedAt !== null ? (
              <p className="ai-last">
                上次检测 {formatTime(current.lastCheckedAt)}
                {current.latencyMs === null ? '' : ` · ${current.latencyMs} ms`}
                {current.keyMasked === '' ? '' : ` · Key ${current.keyMasked}`}
              </p>
            ) : null}

            {report === null ? null : <AiTestReportView report={report} />}
          </div>
        ) : (
          <>
            {view === null ? null : (
              <AiDefaults view={view} busy={busy} dirty={dirty} onSaveModel={saveDefaultModel} />
            )}
            <AiConfigList view={view} onOpen={openConfig} onNew={openNew} />
          </>
        )}
      </Panel>
      <ConfirmDialog
        open={confirmBack}
        title="未保存修改"
        description="当前配置有未保存修改，返回列表后会丢失。"
        confirmLabel="继续"
        onConfirm={closeDetail}
        onCancel={() => setConfirmBack(false)}
      />
    </>
  )
}
