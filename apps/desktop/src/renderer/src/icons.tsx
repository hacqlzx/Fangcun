/** 桌面外壳图标入口：复用共享图标母版，沿用外壳的尺寸和填充样式类。 */

import { type IconName, Icon as SharedIcon } from '@fangcun/ui'

export { type IconName, iconNames } from '@fangcun/ui'

/** 按目录名称渲染图标，尺寸与颜色由外壳样式控制。 */
export function Icon({
  name,
  className,
}: {
  readonly name: IconName
  readonly className?: string
}) {
  return <SharedIcon name={name} className={className ? `icon ${className}` : 'icon'} />
}
