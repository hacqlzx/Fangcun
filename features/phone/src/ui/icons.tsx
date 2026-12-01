/** 手机控制图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon, type IconName } from '@fangcun/ui'

const names = {
  phone: 'phone',
  search: 'search',
  play: 'play',
  stop: 'stop',
  wifi: 'wifi',
  grid: 'grid',
  pip: 'pip',
  disconnect: 'close',
  sun: 'sun',
  back: 'arrowLeft',
  home: 'home',
  tasks: 'tasks',
  'volume-up': 'volumeUp',
  'volume-down': 'volumeDown',
  check: 'check',
  log: 'log',
  clipboard: 'clipboard',
  copy: 'copy',
  rotate: 'rotate',
  upload: 'upload',
  chevron: 'chevronRight',
  'chevron-down': 'chevron',
  x: 'close',
  settings: 'settings',
  sliders: 'settings',
  more: 'more',
  refresh: 'refresh',
  info: 'info',
  camera: 'camera',
  image: 'image',
  globe: 'globe',
  music: 'music',
  folder: 'folder',
  calendar: 'calendar',
  'cloud-sun': 'cloudSun',
  message: 'message',
  map: 'map',
  clock: 'clock',
  signal: 'signal',
  'wifi-full': 'wifiFull',
  battery: 'battery',
} as const satisfies Record<string, IconName>

export type PhoneIconName = keyof typeof names

/** 使用统一图标几何，颜色继承父级。 */
export function PhoneIcon({
  name,
  size = 16,
}: {
  readonly name: PhoneIconName
  readonly size?: number
}) {
  return <Icon name={names[name]} size={size} />
}
