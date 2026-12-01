/** 生图页：左侧生成记录、中间参数工作台、右侧结果区。 */

import './styles.css'
import {
  type FeaturePageProps,
  type ImagegenGeneration,
  type ImagegenReference,
  imagegenChannels,
  imagegenClipboardSchema,
  imagegenConfigInputSchema,
  imagegenConfigSaveResultSchema,
  imagegenConfigSchema,
  imagegenGenerateInputSchema,
  imagegenGenerateValueSchema,
  imagegenHistorySchema,
  imagegenImageInputSchema,
  imagegenOutcomeSchema,
  imagegenPickDirectorySchema,
  imagegenReferenceLoadSchema,
  imagegenRemoveManyInputSchema,
  imagegenVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { imageEntryOf, imageGateOf } from './ai'
import { Composer } from './Composer'
import { HistoryPanel } from './HistoryPanel'
import { Lightbox } from './Lightbox'
import {
  configKeyOf,
  type ImagegenParams,
  paramsFromConfig,
  paramsFromGeneration,
  sizeOfParams,
} from './params'
import { ResultPanel } from './ResultPanel'
import { useAiConfig } from './use-ai-config'

const MAX_REFERENCES = 4

const DEFAULT_PARAMS: ImagegenParams = {
  model: '',
  quality: '',
  width: 1024,
  height: 1024,
  align16: true,
  background: false,
  count: 1,
}

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason)
}

/** 生图工具页。 */
export function ImagegenPage(_props: FeaturePageProps) {
  const ai = useAiConfig()

  const [loaded, setLoaded] = useState(false)
  const [aiConfigId, setAiConfigId] = useState('')
  const [params, setParams] = useState<ImagegenParams>(DEFAULT_PARAMS)
  const [saveDir, setSaveDir] = useState('')
  const [prompt, setPrompt] = useState('')
  const [promptHistory, setPromptHistory] = useState<readonly string[]>([])
  const [promptLibraryOpen, setPromptLibraryOpen] = useState(false)
  const [references, setReferences] = useState<readonly ImagegenReference[]>([])
  const [history, setHistory] = useState<readonly ImagegenGeneration[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ item: ImagegenGeneration; index: number } | null>(null)
  const savedRef = useRef('')

  const imageEntry = useMemo(() => imageEntryOf(ai.list, aiConfigId), [ai.list, aiConfigId])
  const activeConfigId = imageEntry?.id ?? ''
  const gate = useMemo(
    () => imageGateOf(ai.service.status, ai.list, imageEntry, ai.readError),
    [ai.service.status, ai.list, imageEntry, ai.readError],
  )
  const modelMissing =
    imageEntry !== null && imageEntry.model.trim() === '' && imageEntry.models.length === 0

  // 模型候选项来自这套生图配置的完整缓存列表；默认模型置顶，另保留「自定义模型」。
  const modelOptions = useMemo(() => {
    if (imageEntry === null) return []
    const models: string[] = []
    const seen = new Set<string>()
    const add = (model: string) => {
      const value = model.trim()
      if (value === '' || seen.has(value)) return
      seen.add(value)
      models.push(value)
    }
    add(imageEntry.model)
    for (const model of imageEntry.models) add(model)
    return models.map((model) => ({ value: model, label: model }))
  }, [imageEntry])

  const syncedConfigRef = useRef('')
  // 生图页不提供配置切换；自动落到「生图」用途的配置，并保留用户已选的有效模型。
  useEffect(() => {
    if (imageEntry === null) return
    if (aiConfigId !== imageEntry.id) setAiConfigId(imageEntry.id)
    if (syncedConfigRef.current === imageEntry.id) return
    syncedConfigRef.current = imageEntry.id
    const configured = imageEntry.model.trim()
    setParams((current) => {
      const currentModel = current.model.trim()
      const known =
        currentModel !== '' &&
        (currentModel === configured || imageEntry.models.includes(currentModel))
      if (known) return current
      return configured === '' ? current : { ...current, model: configured }
    })
  }, [imageEntry, aiConfigId])

  useEffect(() => {
    let alive = true
    void Promise.all([
      call(imagegenChannels.configGet, { response: imagegenConfigSchema }),
      call(imagegenChannels.history, { response: imagegenHistorySchema }),
    ])
      .then(([config, stored]) => {
        if (!alive) return
        const nextParams = paramsFromConfig(config)
        setAiConfigId(config.aiConfigId)
        setParams(nextParams)
        setSaveDir(config.saveDir)
        setPromptHistory(config.promptHistory)
        setHistory(stored.items)
        setSelectedId(stored.items[0]?.id ?? null)
        savedRef.current = configKeyOf(config.aiConfigId, nextParams, config.saveDir)
        setLoaded(true)
      })
      .catch((reason: unknown) => {
        if (!alive) return
        setError(messageOf(reason))
        setLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [])

  // 参数或配置变化后防抖保存；首屏加载的值与磁盘一致，不会多写一次。
  useEffect(() => {
    if (!loaded) return
    const key = configKeyOf(aiConfigId, params, saveDir)
    if (key === savedRef.current) return
    const timer = window.setTimeout(() => {
      void call(
        imagegenChannels.configSave,
        {
          request: imagegenConfigInputSchema,
          response: imagegenConfigSaveResultSchema,
        },
        {
          aiConfigId,
          model: params.model,
          size: sizeOfParams(params),
          quality: params.quality,
          background: params.background,
          align16: params.align16,
          count: params.count,
          saveDir,
        },
      )
        .then((result) => {
          if (!result.ok) {
            setError(result.message)
            return
          }
          savedRef.current = configKeyOf(
            result.config.aiConfigId,
            paramsFromConfig(result.config),
            result.config.saveDir,
          )
          setPromptHistory(result.config.promptHistory)
          if (result.config.saveDir !== saveDir) setSaveDir(result.config.saveDir)
        })
        .catch((reason: unknown) => setError(messageOf(reason)))
    }, 500)
    return () => window.clearTimeout(timer)
  }, [loaded, aiConfigId, params, saveDir])

  useEffect(() => {
    if (preview === null) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // 用捕获阶段先于应用层的「Esc 回工作台」监听，否则关大图时会连带退出整个生图页。
      event.preventDefault()
      setPreview(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [preview])

  const updateParams = useCallback((patch: Partial<ImagegenParams>) => {
    setParams((current) => ({ ...current, ...patch }))
  }, [])

  const generate = useCallback(async () => {
    const value = prompt.trim()
    if (value === '') {
      setError('请先写下画面描述。')
      setNotice(null)
      return
    }
    if (params.model.trim() === '') {
      setError('请填写生图模型，例如 gpt-image-1。')
      setNotice(null)
      return
    }
    if (gate.blocking) {
      setError(gate.message)
      setNotice(null)
      return
    }

    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await call(
        imagegenChannels.generate,
        {
          request: imagegenGenerateInputSchema,
          response: imagegenOutcomeSchema(imagegenGenerateValueSchema),
        },
        {
          aiConfigId: activeConfigId,
          prompt: value,
          model: params.model.trim(),
          size: sizeOfParams(params),
          quality: params.quality,
          background: params.background,
          align16: params.align16,
          count: params.count,
          references: [...references],
        },
      )
      if (result.ok) {
        setHistory(result.value.history.items)
        setSelectedId(result.value.item.id)
        setCheckedIds(new Set())
        setPromptHistory(result.value.config.promptHistory)
        savedRef.current = configKeyOf(
          result.value.config.aiConfigId,
          paramsFromConfig(result.value.config),
          result.value.config.saveDir,
        )
        setNotice(
          result.value.item.count < params.count
            ? `请求 ${params.count} 张，服务端实际返回 ${result.value.item.count} 张。`
            : `已保存 ${result.value.item.count} 张图片。`,
        )
      } else if (result.error.code === 'CANCELLED') {
        setNotice(result.error.message)
      } else {
        setError(result.error.message)
      }
    } catch (reason) {
      setError(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }, [prompt, params, activeConfigId, references, gate])

  const handlePromptKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      void generate()
    }
  }

  const cancel = useCallback(async () => {
    setNotice('正在取消…')
    try {
      await call(imagegenChannels.cancel, { response: imagegenVoidOutcomeSchema })
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [])

  const pickDirectory = useCallback(async () => {
    try {
      const result = await call(imagegenChannels.pickDirectory, {
        response: imagegenPickDirectorySchema,
      })
      if (result.path !== null) {
        setSaveDir(result.path)
        setError(null)
      }
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [])

  const openDir = useCallback(async () => {
    try {
      const result = await call(imagegenChannels.openDir, {
        response: imagegenVoidOutcomeSchema,
      })
      if (!result.ok) setError(result.error.message)
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [])

  const openFile = useCallback(async (item: ImagegenGeneration, index: number) => {
    try {
      const result = await call(
        imagegenChannels.openImage,
        { request: imagegenImageInputSchema, response: imagegenVoidOutcomeSchema },
        { id: item.id, index },
      )
      if (!result.ok) setError(result.error.message)
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [])

  const reveal = useCallback(async (item: ImagegenGeneration, index: number) => {
    try {
      const result = await call(
        imagegenChannels.revealImage,
        { request: imagegenImageInputSchema, response: imagegenVoidOutcomeSchema },
        { id: item.id, index },
      )
      if (!result.ok) setError(result.error.message)
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [])

  const readClipboard = useCallback(async () => {
    try {
      const result = await call(imagegenChannels.clipboard, {
        response: imagegenClipboardSchema,
      })
      const image = result.image
      if (image === null) {
        setNotice('剪贴板里没有图片，请改用上传。')
        return
      }
      setReferences((current) => [...current, image].slice(0, MAX_REFERENCES))
      setNotice(null)
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [])

  const addReferences = useCallback((files: readonly ImagegenReference[]) => {
    setReferences((current) => {
      const next = [...current]
      for (const file of files) {
        if (next.length >= MAX_REFERENCES) break
        next.push(file)
      }
      if (next.length < current.length + files.length) {
        setNotice(`最多 ${MAX_REFERENCES} 张参考图，多余的已忽略。`)
      }
      return next
    })
  }, [])

  const removeReference = useCallback((index: number) => {
    setReferences((current) => current.filter((_, position) => position !== index))
  }, [])

  const toggleCheck = useCallback((id: string) => {
    setCheckedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const toggleAll = useCallback(() => {
    setCheckedIds((current) => {
      const allChecked = history.length > 0 && history.every((item) => current.has(item.id))
      return allChecked ? new Set() : new Set(history.map((item) => item.id))
    })
  }, [history])

  const removeSelected = useCallback(async () => {
    if (checkedIds.size === 0) return
    try {
      const result = await call(
        imagegenChannels.removeMany,
        {
          request: imagegenRemoveManyInputSchema,
          response: imagegenOutcomeSchema(imagegenHistorySchema),
        },
        { ids: [...checkedIds] },
      )
      if (result.ok) {
        setHistory(result.value.items)
        setCheckedIds(new Set())
        setSelectedId((current) =>
          current !== null && checkedIds.has(current)
            ? (result.value.items[0]?.id ?? null)
            : current,
        )
        setNotice('已从历史移除；本地图片文件仍保留在保存目录。')
      } else {
        setError(result.error.message)
      }
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [checkedIds])

  const newGeneration = useCallback(() => {
    setPrompt('')
    setReferences([])
    setSelectedId(null)
    setCheckedIds(new Set())
    setPromptLibraryOpen(false)
    setError(null)
    setNotice(null)
    document.getElementById('imagegen-prompt')?.focus()
  }, [])

  /** 从历史恢复提示词、参数与参考图；参考图按需从主进程读回 base64。 */
  const reuseGeneration = useCallback(async (item: ImagegenGeneration) => {
    setPrompt(item.prompt)
    setParams(paramsFromGeneration(item))
    setPromptLibraryOpen(false)
    setError(null)
    if (item.references.length === 0) {
      setReferences([])
      setNotice('已填入历史提示词与参数。')
      return
    }
    try {
      const loaded = await Promise.all(
        item.references.map((reference) =>
          call(
            imagegenChannels.referenceLoad,
            {
              request: imagegenImageInputSchema,
              response: imagegenReferenceLoadSchema,
            },
            { id: item.id, index: reference.index },
          ),
        ),
      )
      const images = loaded.flatMap((result) => (result.image === null ? [] : [result.image]))
      setReferences(images)
      setNotice(
        images.length < item.references.length
          ? `已填入历史提示词与参数；${item.references.length - images.length} 张参考图已不可用。`
          : `已填入历史提示词、参数与 ${images.length} 张参考图。`,
      )
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [])

  const selectedItem = history.find((item) => item.id === selectedId) ?? null

  return (
    <section className="imagegen-page">
      <HistoryPanel
        items={history}
        selectedId={selectedId}
        checkedIds={checkedIds}
        busy={busy}
        onSelect={setSelectedId}
        onToggleCheck={toggleCheck}
        onToggleAll={toggleAll}
        onNew={newGeneration}
        onDelete={() => void removeSelected()}
      />

      <Composer
        modelOptions={modelOptions}
        modelMissing={modelMissing}
        prompt={prompt}
        onPromptChange={setPrompt}
        onPromptKeyDown={handlePromptKeyDown}
        promptHistory={promptHistory}
        promptLibraryOpen={promptLibraryOpen}
        onTogglePromptLibrary={() => setPromptLibraryOpen((open) => !open)}
        onUsePrompt={setPrompt}
        onOpenAssets={() => void openDir()}
        references={references}
        onAddReferences={addReferences}
        onRemoveReference={removeReference}
        onReadClipboard={() => void readClipboard()}
        params={params}
        onParamsChange={updateParams}
        gate={gate}
        busy={busy}
        error={error}
        notice={notice}
        onReportError={setError}
        onGenerate={() => void generate()}
        onCancel={() => void cancel()}
      />

      <ResultPanel
        item={selectedItem}
        busy={busy}
        onPreview={(item, index) => setPreview({ item, index })}
        onOpenFile={(item, index) => void openFile(item, index)}
        onReveal={(item, index) => void reveal(item, index)}
        onReuse={(item) => void reuseGeneration(item)}
        onChangeDir={() => void pickDirectory()}
      />

      {preview !== null ? (
        <Lightbox
          item={preview.item}
          index={preview.index}
          onClose={() => setPreview(null)}
          onOpenFile={(item, index) => void openFile(item, index)}
          onReveal={(item, index) => void reveal(item, index)}
        />
      ) : null}
    </section>
  )
}
