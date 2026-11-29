/** 音乐壁纸页图标集：按名称从内置 SVG 路径渲染，统一 24 网格与描边。 */

import type { ReactNode } from 'react'

export type WallpaperIconName =
  | 'disc'
  | 'refresh'
  | 'stop'
  | 'more'
  | 'x'
  | 'grid'
  | 'check'
  | 'monitor'
  | 'folder'
  | 'image'
  | 'trash'
  | 'play'
  | 'log'
  | 'info'
  | 'moon'

const paths: Record<WallpaperIconName, ReactNode> = {
  disc: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 6v5h-5M4 18v-5h5" />
      <path d="M18.8 11a7 7 0 0 0-12-3.2L4 11m16 2-2.8 3.2A7 7 0 0 1 5.2 13" />
    </>
  ),
  stop: <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" stroke="none" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6 6 18" />,
  grid: (
    <>
      <rect x="3.5" y="4" width="7" height="7" rx="1.4" />
      <rect x="13.5" y="4" width="7" height="7" rx="1.4" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.4" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.4" />
    </>
  ),
  check: <path d="m5 12.5 4.2 4.2L19 7" />,
  monitor: (
    <>
      <rect x="3.5" y="5" width="17" height="11.4" rx="2" />
      <path d="M9.2 20h5.6M12 16.4V20" />
    </>
  ),
  folder: (
    <path d="M3.5 7.4a2 2 0 0 1 2-2h3l2 2h6a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z" />
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
      <circle cx="9" cy="9.6" r="1.7" />
      <path d="m4.5 17 5-4.6 3.8 3.2 3.1-2.6 3.6 3.2" />
    </>
  ),
  trash: (
    <>
      <path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10 11v6M14 11v6" />
    </>
  ),
  play: <path d="M8.4 5.4 19 12 8.4 18.6z" fill="currentColor" stroke="none" />,
  log: (
    <>
      <path d="M5 4h10l4 4v12H5z" />
      <path d="M15 4v4h4M8 12h8M8 16h8" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 11v5.2" />
      <circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  moon: <path d="M20.2 14.3A8.4 8.4 0 0 1 9.7 3.8a8.6 8.6 0 1 0 10.5 10.5z" />,
}

/** 按名称渲染图标；尺寸由 size 控制，颜色与描边继承 currentColor。 */
export function WallpaperIcon({
  name,
  size = 16,
}: {
  readonly name: WallpaperIconName
  readonly size?: number
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  )
}
