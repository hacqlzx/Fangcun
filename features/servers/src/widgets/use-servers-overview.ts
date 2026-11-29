/** 服务器工作台卡的数据：状态、容量、保留事件与 15 秒轮询。 */

import {
  type ServersState,
  type ServersStatus,
  serversCapacitySchema,
  serversChannels,
  serversConnectionStateSchema,
  serversOutcomeSchema,
  serversProfilesViewSchema,
  serversStateSchema,
  serversStateService,
  serversStatusSchema,
  serversStatusTopic,
  serversTransferStateSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { useBusState, useService } from '@fangcun/plugin-sdk/renderer'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface ServersCapacity {
  readonly totalBytes: number
  readonly availableBytes: number
}

export interface ServersOverview {
  readonly state: ServersState | null
  readonly capacity: ServersCapacity | null
  readonly status: ServersStatus | null
  readonly profileCount: number
  readonly activeName: string | null
  readonly host: string | null
  readonly refresh: () => void
}

const REFRESH_INTERVAL = 15_000

/** 订阅服务器状态与容量；卡片卸载时自动停止轮询。 */
export function useServersOverview(active = true): ServersOverview {
  const busState = useBusState(serversStatusTopic)
  const { client } = useService(serversStateService)
  const [state, setState] = useState<ServersState | null>(null)
  const [capacity, setCapacity] = useState<ServersCapacity | null>(null)
  const [status, setStatus] = useState<ServersStatus | null>(null)
  const [profileCount, setProfileCount] = useState(0)
  const [activeName, setActiveName] = useState<string | null>(null)
  const [host, setHost] = useState<string | null>(null)
  const lastStatus = useRef<ServersStatus | null>(null)

  const liveStatus = busState.status === 'ready' ? busState.data : null

  useEffect(() => {
    if (liveStatus !== null) {
      lastStatus.current = liveStatus
      setStatus(liveStatus)
    }
  }, [liveStatus])

  const load = useCallback(async () => {
    if (!active) return
    try {
      const [nextState, summary, profiles] = await Promise.all([
        call(serversChannels.state, { response: serversStateSchema }),
        client.get({}),
        call(serversChannels.profilesList, { response: serversProfilesViewSchema }),
      ])
      setState(nextState)
      if (!nextState.connected) {
        setCapacity(null)
      } else {
        const result = await call(serversChannels.capacity, {
          response: serversOutcomeSchema(serversCapacitySchema),
        })
        setCapacity(result.ok ? result.value : null)
      }
      setProfileCount(profiles.profiles.length)
      const active =
        summary.servers.find((item) => item.id === summary.activeServerId) ?? summary.servers[0]
      setActiveName(active?.name ?? null)
      setHost(active?.host ?? null)
      const summaryStatus =
        summary.servers.find((item) => item.status !== null)?.status ?? lastStatus.current
      if (summaryStatus !== null) setStatus(summaryStatus)
    } catch {
      // 功能未注册或主进程暂时不可用时保持上一条状态。
    }
  }, [active, client])

  const refresh = useCallback(() => {
    if (!active) return
    void client.refresh({ serverId: null }).catch(() => undefined)
    void load()
  }, [active, client, load])

  useEffect(() => {
    if (!active) return
    void load()
    const offConnection = listen(
      serversChannels.connectionState,
      serversConnectionStateSchema,
      () => {
        void load()
      },
    )
    const offTransfer = listen(
      serversChannels.transferState,
      serversTransferStateSchema,
      (transfer) => {
        if (transfer.phase === 'done' || transfer.phase === 'failed') void load()
      },
    )
    const offStatus = listen(serversChannels.statusChanged, serversStatusSchema, (value) => {
      setStatus(value)
    })
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, REFRESH_INTERVAL)
    return () => {
      offConnection()
      offTransfer()
      offStatus()
      window.clearInterval(timer)
    }
  }, [active, load])

  return { state, capacity, status, profileCount, activeName, host, refresh }
}
