/** 生图图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon } from '@fangcun/ui'

export type ImagegenIconName =
  | 'sparkle'
  | 'folder'
  | 'external'
  | 'upload'
  | 'plus'
  | 'clipboard'
  | 'trash'
  | 'close'

/** 使用统一图标几何，颜色继承父级。 */
export function ImagegenIcon({
  name,
  className,
}: {
  readonly name: ImagegenIconName
  readonly className?: string
}) {
  return <Icon name={name} className={className ? `imagegen-icon ${className}` : 'imagegen-icon'} />
}
