/** 网络工具箱图标集：24 格 viewBox、1.7 描边，路径内联。 */

import type { ReactNode } from 'react'

export type NetworkIconName =
  | 'network'
  | 'scan'
  | 'refresh'
  | 'router'
  | 'monitor'
  | 'phone'
  | 'printer'
  | 'database'
  | 'server'
  | 'device'
  | 'gauge'
  | 'globe'
  | 'plug'
  | 'activity'
  | 'wifi'
  | 'alert'
  | 'copy'

const paths: Record<NetworkIconName, ReactNode> = {
  network: (
    <>
      <rect x="9" y="3.2" width="6" height="5" rx="1.2" />
      <rect x="3.2" y="15.8" width="6" height="5" rx="1.2" />
      <rect x="14.8" y="15.8" width="6" height="5" rx="1.2" />
      <path d="M12 8.2v3.6M6.2 15.8v-2a2 2 0 0 1 2-2h7.6a2 2 0 0 1 2 2v2" />
    </>
  ),
  scan: (
    <>
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
      <path d="M4 12h16" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 6v5h-5M4 18v-5h5" />
      <path d="M18.8 11a7 7 0 0 0-12-3.2L4 11m16 2-2.8 3.2A7 7 0 0 1 5.2 13" />
    </>
  ),
  router: (
    <>
      <rect x="3.5" y="12" width="17" height="7.5" rx="2" />
      <path d="M7 16h.01M10 16h.01M15 15.8h2.5M12 12V9M8.5 6.5a5 5 0 0 1 7 0M6 3.8a8.5 8.5 0 0 1 12 0" />
    </>
  ),
  monitor: (
    <>
      <rect x="3.5" y="4.5" width="17" height="11.5" rx="1.6" />
      <path d="M9 20h6M12 16v4" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.2" />
      <path d="M10.6 6h2.8" />
      <circle cx="12" cy="17.4" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  printer: (
    <>
      <path d="M7 8V3.5h10V8" />
      <rect x="4" y="8" width="16" height="8" rx="2" />
      <path d="M7 14h10v6.5H7zM17 11h.01" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5.5" rx="7.5" ry="3" />
      <path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" />
    </>
  ),
  server: (
    <>
      <rect x="4" y="3.5" width="16" height="6.5" rx="1.6" />
      <rect x="4" y="14" width="16" height="6.5" rx="1.6" />
      <path d="M7.2 6.8h.01M7.2 17.3h.01M10 6.8h4.6M10 17.3h4.6" />
    </>
  ),
  device: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  gauge: (
    <>
      <path d="M4.5 18a8.5 8.5 0 1 1 15 0" />
      <path d="m12 12 4-3.5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.8 12h16.4M12 3.5c2.2 2.4 3.3 5.3 3.3 8.5S14.2 18.1 12 20.5c-2.2-2.4-3.3-5.3-3.3-8.5S9.8 5.9 12 3.5z" />
    </>
  ),
  plug: (
    <>
      <path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4" />
    </>
  ),
  activity: <path d="M3.5 12h4l2.2-6 4.2 12 2.1-6h4.5" />,
  wifi: (
    <>
      <path d="M3.2 9.2a13.4 13.4 0 0 1 17.6 0M6.4 12.6a8.6 8.6 0 0 1 11.2 0M9.6 16a4 4 0 0 1 4.8 0" />
      <circle cx="12" cy="19.2" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.6 21 20H3z" />
      <path d="M12 9v4.6" />
      <circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11.5" height="12" rx="1.8" />
      <path d="M16 8V5.8A1.8 1.8 0 0 0 14.2 4H5.8A1.8 1.8 0 0 0 4 5.8v9.4A1.8 1.8 0 0 0 5.8 17H8" />
    </>
  ),
}

/** 网络工具箱图标：名称取自固定集合，颜色跟随 currentColor。 */
export function NetworkIcon({ name }: { readonly name: NetworkIconName }) {
  return (
    <svg
      className="network-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}
