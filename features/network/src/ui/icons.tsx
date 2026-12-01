/** 网络工具箱图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon, type IconName } from '@fangcun/ui'

const names = {
  network: 'network',
  scan: 'scan',
  refresh: 'refresh',
  router: 'router',
  monitor: 'desktop',
  phone: 'phone',
  printer: 'printer',
  database: 'database',
  server: 'server',
  device: 'device',
  gauge: 'gauge',
  globe: 'globe',
  plug: 'plug',
  activity: 'activity',
  wifi: 'wifi',
  alert: 'alert',
  copy: 'copy',
  play: 'play',
  stop: 'stop',
} as const satisfies Record<string, IconName>

export type NetworkIconName = keyof typeof names

/** 使用统一图标几何，颜色继承父级。 */
export function NetworkIcon({ name }: { readonly name: NetworkIconName }) {
  return <Icon name={names[name]} className="network-icon" />
}
