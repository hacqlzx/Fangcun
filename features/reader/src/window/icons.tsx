/** 阅读器小窗图标：复用共享的置顶与窗口控制图标。 */

import { Icon } from '@fangcun/ui'

interface IconProps {
  readonly className?: string
}

/** 置顶时填充图钉，保留针脚轮廓。 */
export function IconPin({ className, pinned }: IconProps & { readonly pinned: boolean }) {
  return <Icon name="pin" size={14} filled={pinned} className={className} />
}

/** 小窗标题栏的最小化图标。 */
export function IconMinimize() {
  return <Icon name="minus" size={12} />
}

/** 小窗标题栏的最大化图标。 */
export function IconMaximize() {
  return <Icon name="maximize" size={12} />
}

/** 小窗标题栏的还原图标。 */
export function IconRestore() {
  return <Icon name="restore" size={12} />
}

/** 小窗标题栏的关闭图标。 */
export function IconClose() {
  return <Icon name="close" size={12} />
}
