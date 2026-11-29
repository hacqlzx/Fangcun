/** 收藏页卡片状态：由功能包导出的状态 hook 汇总，宿主不感知具体功能。 */

import type { WidgetStatus } from '@fangcun/contracts'
import type { StatusKind } from './catalog'
import { useFeatureStatuses } from './feature-statuses.generated'

export interface CardStatus {
  readonly label: string
  readonly kind?: StatusKind
}

function toCardStatus(status: WidgetStatus): CardStatus {
  return status.kind === undefined || status.kind === 'muted'
    ? { label: status.label }
    : { label: status.label, kind: status.kind }
}

/** 目录页可见时，运行各功能包的状态 hook。 */
export function useHomeStatuses(active: boolean): Record<string, CardStatus> {
  const statuses = useFeatureStatuses(active)
  const result: Record<string, CardStatus> = {}
  for (const [id, status] of Object.entries(statuses)) {
    if (status !== null) result[id] = toCardStatus(status)
  }
  return result
}
