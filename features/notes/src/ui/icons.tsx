/** 笔记图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon, type IconName } from '@fangcun/ui'

const names = {
  search: 'search',
  plus: 'plus',
  folder: 'folder',
  folderPlus: 'folderPlus',
  page: 'file',
  star: 'star',
  trash: 'trash',
  download: 'download',
  chevron: 'chevron',
  close: 'close',
  code: 'code',
  more: 'more',
  pencil: 'edit',
  sparkle: 'sparkle',
  send: 'send',
  copy: 'copy',
  refresh: 'refresh',
  check: 'check',
} as const satisfies Record<string, IconName>

export type NotesIconName = keyof typeof names

export interface NotesIconProps {
  readonly name: NotesIconName
  readonly size?: number
  readonly filled?: boolean
}

/** 使用统一图标几何，颜色继承父级。 */
export function NotesIcon({ name, size = 15, filled = false }: NotesIconProps) {
  return <Icon name={names[name]} size={size} filled={filled} />
}
