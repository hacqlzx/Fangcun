/** 系统监控采样 hook：按设置与页面可见性轮询快照，并维护一小时内的趋势点。 */

import type { MonitorSample, MonitorSettings } from '@fangcun/contracts'
import {
  monitorChannels,
  monitorHistorySchema,
  monitorSampleOutcomeSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { useEffect, useRef, useState } from 'react'

export interface MonitorPoint {
  readonly at: number
  readonly cpu: number
  readonly memory: number
  readonly gpu: number | null
  readonly down: number
  readonly up: number
}

const HISTORY_MS = 24 * 60 * 60 * 1000
const HIDDEN_INTERVAL_MS = 10_000

function mergeHistory(
  first: readonly MonitorPoint[],
  second: readonly MonitorPoint[],
): MonitorPoint[] {
  const cutoff = Date.now() - HISTORY_MS
  const byAt = new Map<number, MonitorPoint>()
  for (const point of [...first, ...second]) {
    if (point.at >= cutoff) byAt.set(point.at, point)
  }
  return [...byAt.values()].sort((left, right) => left.at - right.at)
}

function pointOf(sample: MonitorSample): MonitorPoint {
  return {
    at: sample.at,
    cpu: sample.cpu.usage,
    memory:
      sample.memory.totalBytes > 0
        ? Math.min(100, Math.max(0, (sample.memory.usedBytes / sample.memory.totalBytes) * 100))
        : 0,
    gpu: sample.gpu.usage,
    down: sample.network?.downBytesPerSec ?? 0,
    up: sample.network?.upBytesPerSec ?? 0,
  }
}

/**
 * 页面可见时按采样间隔刷新，隐藏后降到 10 秒；错误只保留最近一条文案。
 * 趋势点最多保留 24 小时，与主进程记录保持一致。
 */
export function useMonitor(settings: MonitorSettings | null): {
  readonly sample: MonitorSample | null
  readonly history: readonly MonitorPoint[]
  readonly error: string | null
  readonly resetHistory: () => void
} {
  const [sample, setSample] = useState<MonitorSample | null>(null)
  const [history, setHistory] = useState<readonly MonitorPoint[]>([])
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const interval = settings?.intervalMs ?? 2000

  // 打开页面或切换保留时长时，以主进程的记录为准重建趋势。
  const historyHours = settings?.historyHours ?? 24
  useEffect(() => {
    let alive = true
    void call(monitorChannels.history, { response: monitorHistorySchema })
      .then((result) => {
        if (alive) setHistory(result.points)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [historyHours])

  useEffect(() => {
    let alive = true
    let timer = 0

    const tick = async () => {
      if (busy.current) return
      busy.current = true
      try {
        const result = await call(monitorChannels.snapshot, {
          response: monitorSampleOutcomeSchema,
        })
        if (!alive) return
        if (!result.ok) {
          setError(`${result.error.message}${result.error.detail ?? ''}`)
          return
        }
        setError(null)
        setSample(result.value)
        const point = pointOf(result.value)
        setHistory((current) => mergeHistory(current, [point]))
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : '采样失败')
      } finally {
        busy.current = false
      }
    }

    const schedule = () => {
      window.clearInterval(timer)
      const visible = document.visibilityState === 'visible'
      timer = window.setInterval(() => void tick(), visible ? interval : HIDDEN_INTERVAL_MS)
    }

    void tick()
    schedule()
    const onVisibility = () => {
      schedule()
      if (document.visibilityState === 'visible') void tick()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [interval])

  const resetHistory = () => setHistory([])
  return { sample, history, error, resetHistory }
}
