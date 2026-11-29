/** 收藏页服务器状态：与工作台卡片共用轮询与文案。 */

import type { WidgetStatus } from '@fangcun/contracts'
import { serversStatus } from './status'
import { useServersOverview } from './use-servers-overview'

export function useWidgetStatus(active: boolean): WidgetStatus | null {
  const servers = useServersOverview(active)
  if (!active) return null
  return serversStatus(servers.state, servers.status, servers.profileCount)
}
