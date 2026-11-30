/** AI 配置读取 hook：生图页据此展示可选的配置并判断能否发起生图。 */

import { type AiConfigList, aiConfigChangedTopic, aiConfigService } from '@fangcun/contracts'
import { useBusEvent, useService } from '@fangcun/plugin-sdk/renderer'
import { useCallback, useEffect, useState } from 'react'

/** 读取 AI 配置摘要列表；保留主题变化时重新读取，保证名称与状态是最新的。 */
export function useAiConfig() {
  const service = useService(aiConfigService)
  const [list, setList] = useState<AiConfigList | null>(null)
  const [readError, setReadError] = useState<string | null>(null)

  const read = useCallback(() => {
    if (service.status !== 'available') return () => undefined
    let active = true
    void service.client
      .list({})
      .then((next) => {
        if (!active) return
        setList(next)
        setReadError(null)
      })
      .catch((error: unknown) => {
        if (!active) return
        setReadError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      active = false
    }
  }, [service.status, service.client])

  useEffect(() => read(), [read])

  useBusEvent(aiConfigChangedTopic, () => {
    read()
  })

  return { service, list, readError }
}
