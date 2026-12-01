/** 音乐壁纸图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon, type IconName } from '@fangcun/ui'

const names = {
  disc: 'disc',
  refresh: 'refresh',
  stop: 'stop',
  more: 'more',
  x: 'close',
  grid: 'grid',
  check: 'check',
  monitor: 'desktop',
  folder: 'folder',
  image: 'image',
  trash: 'trash',
  play: 'play',
  log: 'log',
  info: 'info',
  moon: 'moon',
} as const satisfies Record<string, IconName>

export type WallpaperIconName = keyof typeof names

/** 使用统一图标几何，颜色继承父级。 */
export function WallpaperIcon({
  name,
  size = 16,
}: {
  readonly name: WallpaperIconName
  readonly size?: number
}) {
  return <Icon name={names[name]} size={size} />
}
