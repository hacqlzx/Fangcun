/** 手机工作台卡的数据：设备列表 15 秒轮询，会话变化走事件。 */

import {
  type PhoneDevice,
  type PhoneSession,
  phoneChannels,
  phoneDevicesSchema,
  phoneListDevicesInputSchema,
  phoneOutcomeSchema,
  phoneSessionSchema,
  phoneSessionsSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { useCallback, useEffect, useState } from 'react'

export interface PhoneOverview {
  readonly devices: readonly PhoneDevice[]
  readonly sessions: readonly PhoneSession[]
  readonly failed: boolean
  readonly refresh: () => void
}

const REFRESH_INTERVAL = 15_000

/** 订阅手机设备与会话；卡片卸载时自动停止轮询。 */
export function usePhoneOverview(active = true): PhoneOverview {
  const [devices, setDevices] = useState<readonly PhoneDevice[]>([])
  const [sessions, setSessions] = useState<readonly PhoneSession[]>([])
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    if (!active) return
    try {
      const [devicesResult, sessionList] = await Promise.all([
        call(
          phoneChannels.listDevices,
          {
            request: phoneListDevicesInputSchema,
            response: phoneOutcomeSchema(phoneDevicesSchema),
          },
          { forceRefresh: false },
        ),
        call(phoneChannels.sessions, { response: phoneSessionsSchema }),
      ])
      if (devicesResult.ok) {
        setDevices(devicesResult.value)
        setFailed(false)
      } else {
        setFailed(true)
      }
      setSessions(sessionList)
    } catch {
      setFailed(true)
    }
  }, [active])

  const refresh = useCallback(() => {
    if (!active) return
    void load()
  }, [active, load])

  useEffect(() => {
    if (!active) return
    void load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, REFRESH_INTERVAL)
    const offSession = listen(phoneChannels.sessionState, phoneSessionSchema, (session) => {
      setSessions((current) => {
        const rest = current.filter((item) => item.serial !== session.serial)
        return session.state === 'idle' ? rest : [...rest, session]
      })
    })
    return () => {
      offSession()
      window.clearInterval(timer)
    }
  }, [active, load])

  return { devices, sessions, failed, refresh }
}
