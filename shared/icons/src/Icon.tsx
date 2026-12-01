/** 方寸图标组件：统一几何与描边，尺寸、颜色和选中填充由调用方控制。 */

import type { SVGProps } from 'react'
import { type IconName, iconPaths } from './icon-paths'

export interface IconProps
  extends Omit<SVGProps<SVGSVGElement>, 'name' | 'children' | 'dangerouslySetInnerHTML'> {
  readonly name: IconName
  readonly size?: number
  readonly filled?: boolean
}

/** 渲染仓库内的静态 SVG；默认作为装饰图形，由外层按钮提供可访问名称。 */
export function Icon({ name, size = 16, filled = false, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `fc-icon ${className}` : 'fc-icon'}
      aria-hidden="true"
      focusable="false"
      {...props}
      data-icon={name}
      dangerouslySetInnerHTML={{ __html: iconPaths[name] }}
    />
  )
}
