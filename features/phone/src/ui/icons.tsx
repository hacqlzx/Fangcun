/** 手机控制页图标集：按名称从内置 SVG 路径渲染，统一 24 网格与描边。 */

import type { ReactNode } from 'react'

export type PhoneIconName =
  | 'phone'
  | 'search'
  | 'play'
  | 'stop'
  | 'wifi'
  | 'grid'
  | 'pip'
  | 'disconnect'
  | 'sun'
  | 'back'
  | 'home'
  | 'tasks'
  | 'volume-up'
  | 'volume-down'
  | 'check'
  | 'log'
  | 'clipboard'
  | 'rotate'
  | 'upload'
  | 'chevron'
  | 'chevron-down'
  | 'x'
  | 'settings'
  | 'sliders'
  | 'more'
  | 'refresh'
  | 'info'
  | 'camera'
  | 'image'
  | 'globe'
  | 'music'
  | 'folder'
  | 'calendar'
  | 'cloud-sun'
  | 'message'
  | 'map'
  | 'clock'
  | 'signal'
  | 'wifi-full'
  | 'battery'

const paths: Record<PhoneIconName, ReactNode> = {
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.2" />
      <path d="M10.8 6h2.4" />
      <circle cx="12" cy="17.4" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  search: (
    <>
      <circle cx="10.6" cy="10.6" r="6.1" />
      <path d="m15.2 15.2 4.3 4.3" />
    </>
  ),
  play: <path d="M8.4 5.4 19 12 8.4 18.6z" fill="currentColor" stroke="none" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" stroke="none" />,
  wifi: (
    <>
      <path d="M3.8 9.4a12.4 12.4 0 0 1 16.4 0M6.8 12.9a8.2 8.2 0 0 1 10.4 0M9.8 16.3a3.8 3.8 0 0 1 4.4 0" />
      <circle cx="12" cy="19.4" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  grid: (
    <>
      <rect x="3.5" y="4" width="7" height="7" rx="1.4" />
      <rect x="13.5" y="4" width="7" height="7" rx="1.4" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.4" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.4" />
    </>
  ),
  pip: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <rect x="12" y="12" width="7" height="5.5" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  disconnect: <path d="M6 6l12 12M18 6 6 18" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" />
    </>
  ),
  back: <path d="M19 12H5m6 6-6-6 6-6" />,
  home: <path d="M4 10.6 12 4l8 6.6V19a1 1 0 0 1-1 1h-4.4v-5.6H9.4V20H5a1 1 0 0 1-1-1z" />,
  tasks: (
    <>
      <rect x="4" y="4.5" width="16" height="5" rx="1.4" />
      <rect x="4" y="12" width="16" height="5" rx="1.4" />
      <path d="M8 20h8" />
    </>
  ),
  'volume-up': (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none" />
      <path d="M16 9v6M13 12h6" />
    </>
  ),
  'volume-down': (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none" />
      <path d="M13 12h6" />
    </>
  ),
  check: <path d="m5 12.5 4.2 4.2L19 7" />,
  clipboard: (
    <>
      <rect x="5.5" y="4.8" width="13" height="15" rx="2.2" />
      <path d="M9.2 4.8V3.6a1.2 1.2 0 0 1 1.2-1.2h3.2a1.2 1.2 0 0 1 1.2 1.2v1.2" />
      <path d="M9 10.5h6M9 14h6" />
    </>
  ),
  rotate: (
    <>
      <rect x="8" y="4.5" width="8" height="15" rx="1.8" />
      <path d="M3.5 9a9 9 0 0 1 3-4M3.5 9V5.2M3.5 9h3.8" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4.5M7.6 8.9 12 4.5l4.4 4.4" />
      <path d="M4.5 15.5v2.6a1.9 1.9 0 0 0 1.9 1.9h11.2a1.9 1.9 0 0 0 1.9-1.9v-2.6" />
    </>
  ),
  log: (
    <>
      <path d="M5 4h10l4 4v12H5z" />
      <path d="M15 4v4h4M8 12h8M8 16h8" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  'chevron-down': <path d="m6 9.5 6 6 6-6" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  settings: (
    <>
      <path d="M4 7h8.4m4.2 0H20M4 17h3.4m4.2 0H20" />
      <circle cx="14.6" cy="7" r="2" />
      <circle cx="9.8" cy="17" r="2" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9m4 0h3M4 17h3m4 0h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 6v5h-5M4 18v-5h5" />
      <path d="M18.8 11a7 7 0 0 0-12-3.2L4 11m16 2-2.8 3.2A7 7 0 0 1 5.2 13" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 11v5.2" />
      <circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  camera: (
    <>
      <rect x="3.5" y="6.8" width="17" height="12.2" rx="2.2" />
      <circle cx="12" cy="13" r="3.6" />
      <path d="m8.4 6.8 1.3-2h4.6l1.3 2" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
      <circle cx="9" cy="9.6" r="1.7" />
      <path d="m4.5 17 5-4.6 3.8 3.2 3.1-2.6 3.6 3.2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M3.8 12h16.4M12 3.6c2.2 2.4 3.3 5.3 3.3 8.4S14.2 18 12 20.4c-2.2-2.4-3.3-5.3-3.3-8.4S9.8 6 12 3.6z" />
    </>
  ),
  music: (
    <>
      <path d="M9.5 17.5V6.2l9-2v11.3" />
      <circle cx="7.2" cy="17.6" r="2.4" />
      <circle cx="16.2" cy="15.6" r="2.4" />
    </>
  ),
  folder: (
    <path d="M3.5 7.4a2 2 0 0 1 2-2h3l2 2h6a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z" />
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2.2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  'cloud-sun': (
    <>
      <circle cx="9" cy="8.4" r="3.2" />
      <path d="M9 2.6v1.8M3.2 8.4H5m1.4-4.4L7.6 5.6M14 8.4h1.8M7.6 11.2l-1.2 1.2" />
      <path d="M8.6 19.2a3.6 3.6 0 0 1 .4-7.2 4.7 4.7 0 0 1 9 1.4 3 3 0 0 1-.6 5.8z" />
    </>
  ),
  message: (
    <>
      <path d="M4 6.2A2.2 2.2 0 0 1 6.2 4h11.6A2.2 2.2 0 0 1 20 6.2v8.1a2.2 2.2 0 0 1-2.2 2.2H10l-4.6 3.4v-3.4A2.2 2.2 0 0 1 4 14.3z" />
      <path d="M8.2 8.6h7.6M8.2 12h5" />
    </>
  ),
  map: (
    <>
      <path d="M9.2 4.5 3.8 6.6v13l5.4-2.1 5.6 2.1 5.4-2.1v-13l-5.4 2.1z" />
      <path d="M9.2 4.5v13M14.8 6.6v13" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.4V12l3 1.9" />
    </>
  ),
  signal: (
    <path
      d="M3 18h3.2v-4.2H3zm5.2 0h3.2V9.4H8.2zm5.2 0H16.6V5h-3.2zm5.2 0h3.2V2.2h-3.2z"
      fill="currentColor"
      stroke="none"
    />
  ),
  'wifi-full': (
    <path d="M12 19.6 2.4 8.2a14.2 14.2 0 0 1 19.2 0z" fill="currentColor" stroke="none" />
  ),
  battery: (
    <>
      <rect x="2.5" y="7" width="17" height="10" rx="2.2" fill="none" />
      <rect x="4.5" y="9" width="12" height="6" rx="1" fill="currentColor" stroke="none" />
      <path d="M21.2 10.4v3.2" />
    </>
  ),
}

/** 按名称渲染图标；尺寸由 size 控制，颜色与描边继承 currentColor。 */
export function PhoneIcon({
  name,
  size = 16,
}: {
  readonly name: PhoneIconName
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
