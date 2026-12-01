/** 阅读器图标适配：复用共享母版，保留树节点展开状态与 SVG 属性透传。 */

import { Icon } from '@fangcun/ui'
import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

/** 根据树节点的展开状态显示对应方向。 */
export function IconChevron({ open = false, ...props }: IconProps & { readonly open?: boolean }) {
  return <Icon {...props} name={open ? 'chevron' : 'chevronRight'} />
}

/** 根据树节点的展开状态显示文件夹。 */
export function IconFolder({ open = false, ...props }: IconProps & { readonly open?: boolean }) {
  return <Icon {...props} name={open ? 'folderOpen' : 'folder'} />
}

/** 阅读器使用的file图标，支持 SVG 属性透传。 */
export function IconFile(props: IconProps) {
  return <Icon {...props} name="file" />
}

/** 阅读器使用的book图标，支持 SVG 属性透传。 */
export function IconBook(props: IconProps) {
  return <Icon {...props} name="book" />
}

/** 阅读器使用的pip图标，支持 SVG 属性透传。 */
export function IconPopout(props: IconProps) {
  return <Icon {...props} name="pip" />
}

/** 阅读器使用的folderOpen图标，支持 SVG 属性透传。 */
export function IconFolderOpen(props: IconProps) {
  return <Icon {...props} name="folderOpen" />
}

/** 阅读器使用的refresh图标，支持 SVG 属性透传。 */
export function IconRefresh(props: IconProps) {
  return <Icon {...props} name="refresh" />
}

/** 阅读器使用的close图标，支持 SVG 属性透传。 */
export function IconClose(props: IconProps) {
  return <Icon {...props} name="close" />
}

/** 阅读器使用的search图标，支持 SVG 属性透传。 */
export function IconSearch(props: IconProps) {
  return <Icon {...props} name="search" />
}

/** 阅读器使用的arrowUp图标，支持 SVG 属性透传。 */
export function IconArrowUp(props: IconProps) {
  return <Icon {...props} name="arrowUp" />
}

/** 阅读器使用的arrowDown图标，支持 SVG 属性透传。 */
export function IconArrowDown(props: IconProps) {
  return <Icon {...props} name="arrowDown" />
}

/** 阅读器使用的panelLeft图标，支持 SVG 属性透传。 */
export function IconPanelLeft(props: IconProps) {
  return <Icon {...props} name="panelLeft" />
}

/** 阅读器使用的file图标，支持 SVG 属性透传。 */
export function IconFileText(props: IconProps) {
  return <Icon {...props} name="file" />
}

/** 阅读器使用的filePdf图标，支持 SVG 属性透传。 */
export function IconFilePdf(props: IconProps) {
  return <Icon {...props} name="filePdf" />
}

/** 阅读器使用的zoomIn图标，支持 SVG 属性透传。 */
export function IconZoomIn(props: IconProps) {
  return <Icon {...props} name="zoomIn" />
}

/** 阅读器使用的zoomOut图标，支持 SVG 属性透传。 */
export function IconZoomOut(props: IconProps) {
  return <Icon {...props} name="zoomOut" />
}
