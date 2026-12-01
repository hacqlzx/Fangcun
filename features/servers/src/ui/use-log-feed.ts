/** 日志读取状态：一次读取只认最新请求，切换服务器或断开时由调用方 reset。 */

import type { ServersLogLineLimit, ServersLogResult, ServersLogSource } from '@fangcun/contracts'
import {
  serversChannels,
  serversLogInputSchema,
  serversLogResultSchema,
  serversOutcomeSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { useCallback, useRef, useState } from 'react'

export interface LogFeed {
  readonly log: ServersLogResult | null
  readonly loading: boolean
  readonly error: string | null
  readonly fetchLog: () => Promise<void>
  readonly reset: () => void
}

/** 读取指定来源与行数的日志；失败时同时回报错误文案，供页面顶部提示使用。 */
export function useLogFeed(
  source: ServersLogSource,
  lines: ServersLogLineLimit,
  onError: (message: string) => void,
): LogFeed {
  const [log, setLog] = useState<ServersLogResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const token = useRef(0)

  const reset = useCallback(() => {
    token.current += 1
    setLog(null)
    setLoading(false)
    setError(null)
  }, [])

  const fetchLog = useCallback(async () => {
    const current = ++token.current
    setLoading(true)
    setError(null)
    const result = await call(
      serversChannels.logFetch,
      {
        request: serversLogInputSchema,
        response: serversOutcomeSchema(serversLogResultSchema),
      },
      { source, lines },
    )
    if (current !== token.current) return
    setLoading(false)
    if (!result.ok) {
      const text = `${result.error.message}${result.error.detail ?? ''}`
      setError(text)
      onError(text)
      return
    }
    setLog(result.value)
  }, [source, lines, onError])

  return { log, loading, error, fetchLog, reset }
}
