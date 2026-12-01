/** 密码箱图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon, type IconName } from '@fangcun/ui'

const names = {
  lock: 'lock',
  key: 'key',
  copy: 'copy',
  eye: 'eye',
  eyeOff: 'eyeOff',
  plus: 'plus',
  search: 'search',
  trash: 'trash',
  edit: 'edit',
  external: 'external',
  download: 'download',
  upload: 'upload',
  folder: 'folder',
  server: 'server',
  globe: 'globe',
  note: 'note',
  star: 'star',
  more: 'more',
  check: 'check',
  terminal: 'terminal',
  google: 'google',
  refresh: 'refresh',
  alert: 'alert',
  info: 'info',
  x: 'close',
  chevronDown: 'chevron',
  chevronRight: 'chevronRight',
} as const satisfies Record<string, IconName>

export type VaultIconName = keyof typeof names

export interface VaultIconProps {
  readonly name: VaultIconName
  readonly size?: number
  readonly className?: string
}

/** 使用统一图标几何，颜色继承父级。 */
export function VaultIcon({ name, size = 16, className }: VaultIconProps) {
  return <Icon name={names[name]} size={size} className={className} />
}
