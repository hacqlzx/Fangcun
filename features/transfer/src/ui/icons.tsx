/** 局域网快传图标适配：复用共享母版，保留页面使用的名称和尺寸接口。 */

import { Icon } from '@fangcun/ui'

export type TransferIconName =
  | 'send'
  | 'receive'
  | 'file'
  | 'folder'
  | 'copy'
  | 'qr'
  | 'stop'
  | 'settings'
  | 'close'
  | 'check'
  | 'link'
  | 'refresh'
  | 'download'
  | 'upload'
  | 'text'
  | 'device'

/** 使用统一图标几何，颜色继承父级。 */
export function TransferIcon({
  name,
  size = 16,
  className,
}: {
  readonly name: TransferIconName
  readonly size?: number
  readonly className?: string
}) {
  return <Icon name={name} size={size} className={className} />
}
