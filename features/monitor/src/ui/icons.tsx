/** 系统监控图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon, type IconName } from '@fangcun/ui'

const names = {
  activity: 'activity',
  cpu: 'cpu',
  memory: 'memory',
  disk: 'disk',
  network: 'network',
  gpu: 'gpu',
  settings: 'settings',
  close: 'close',
  overlay: 'pip',
  search: 'search',
  refresh: 'refresh',
  check: 'check',
  chevron: 'chevron',
  trash: 'trash',
} as const satisfies Record<string, IconName>

export type MonitorIconName = keyof typeof names

/** 使用统一图标几何，颜色继承父级。 */
export function MonitorIcon({
  name,
  size = 16,
}: {
  readonly name: MonitorIconName
  readonly size?: number
}) {
  return <Icon name={names[name]} size={size} />
}
