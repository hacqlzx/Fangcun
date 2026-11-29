/** AI 模型列表静默刷新：只拉 /models，不改检测状态。 */

import {
  type AiConfigEntryView,
  type AiConfigView,
  aiChannels,
  aiConfigIdInputSchema,
  aiModelsResultSchema,
  isModelCacheStale,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { errorMessage } from './model'

interface ModelRefreshOptions {
  readonly current: AiConfigEntryView | null
  readonly dirty: boolean
  readonly loading: boolean
  readonly saving: boolean
  readonly testing: boolean
  readonly selectedIdRef: RefObject<string>
  readonly refreshView: () => Promise<AiConfigView | null>
  readonly setModels: Dispatch<SetStateAction<string[]>>
  readonly setModelsFetchedAt: Dispatch<SetStateAction<string | null>>
  readonly setModelsError: Dispatch<SetStateAction<string | null>>
}

/** 在打开设置页时静默更新模型列表；每个缓存状态每次打开只尝试一次。 */
export function useModelRefresh({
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
}: ModelRefreshOptions) {
  const [modelsRefreshing, setModelsRefreshing] = useState(false)
  const attempted = useRef(new Set<string>())

  const refreshModels = useCallback(
    async (id: string): Promise<void> => {
      setModelsRefreshing(true)
      try {
        const result = await call(
          aiChannels.configModels,
          { request: aiConfigIdInputSchema, response: aiModelsResultSchema },
          { id },
        )
        if (result.ok) {
          if (selectedIdRef.current === id) {
            setModels(result.models)
            setModelsFetchedAt(result.fetchedAt)
            setModelsError(null)
          }
          await refreshView()
        } else if (selectedIdRef.current === id) {
          setModelsError(`模型列表刷新失败：${result.message}`)
        }
      } catch (error) {
        if (selectedIdRef.current === id) {
          setModelsError(`模型列表刷新失败：${errorMessage(error)}`)
        }
      } finally {
        setModelsRefreshing(false)
      }
    },
    [refreshView, selectedIdRef, setModels, setModelsError, setModelsFetchedAt],
  )

  useEffect(() => {
    if (loading || saving || testing || dirty || current === null) return
    if (current.apiKey === '' || current.baseUrl === '') return
    if (current.models.length > 0 && !isModelCacheStale(current.modelsFetchedAt)) return
    const key = `${current.id}:${current.preset}:${current.baseUrl}:${current.modelsUrl}:${current.modelsFetchedAt ?? 'none'}`
    if (attempted.current.has(key)) return
    attempted.current.add(key)
    void refreshModels(current.id)
  }, [current, dirty, loading, refreshModels, saving, testing])

  return { modelsRefreshing }
}
