/** AI 配置读取 hook。 */

import type { AiConfigSnapshot } from '@fangcun/contracts'
import { aiConfigChangedTopic, aiConfigService } from '@fangcun/contracts'
import { useBusEvent, useService } from '@fangcun/plugin-sdk/renderer'
import { useEffect, useState } from 'react'

/** AI 配置读取结果，总结与写作两个流程共用。 */
export function useAiConfig() {
  const service = useService(aiConfigService)
  const [snapshot, setSnapshot] = useState<AiConfigSnapshot | null>(null)
  const [readError, setReadError] = useState<string | null>(null)

  useBusEvent(aiConfigChangedTopic, (next) => {
    setSnapshot(next)
    setReadError(null)
  })

  useEffect(() => {
    if (service.status !== 'available') return
    let active = true
    void service.client
      .get({})
      .then((next) => {
        if (!active) return
        setSnapshot(next)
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

  return { service, snapshot, readError }
}

export type AiConfigState = ReturnType<typeof useAiConfig>
