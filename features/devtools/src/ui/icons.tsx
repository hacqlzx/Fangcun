/** 开发者工具图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon, type IconName } from '@fangcun/ui'

const names = {
  braces: 'braces',
  link: 'link',
  clock: 'clock',
  regex: 'regex',
  diff: 'diff',
  copy: 'copy',
  trash: 'trash',
  check: 'check',
  alert: 'alert',
  chevron: 'chevronRight',
  sparkle: 'sparkle',
  clipboard: 'clipboard',
  expand: 'expand',
  collapse: 'collapse',
  minus: 'minus',
  transfer: 'transfer',
} as const satisfies Record<string, IconName>

export type DevtoolsIconName = keyof typeof names

export interface DevtoolsIconProps {
  readonly name: DevtoolsIconName
  readonly className?: string
}

/** 使用统一图标几何，颜色继承父级。 */
export function DevtoolsIcon({ name, className }: DevtoolsIconProps) {
  return (
    <Icon
      name={names[name]}
      className={className ? `devtools-icon ${className}` : 'devtools-icon'}
    />
  )
}
