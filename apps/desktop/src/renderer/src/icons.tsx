/**
 * 线性图标：路径取自 docs/2-设计稿/设计终稿.html 的符号表，
 * 统一 24 格 viewBox、1.7 描边，尺寸与颜色由 `.icon` 与父级决定。
 * 内容是仓库内的静态标记串，直接内联渲染。
 */
const paths = {
  logo: '<rect x="4" y="4" width="16" height="16" rx="3.2"/><rect x="9.2" y="9.2" width="5.6" height="5.6" rx="1.3" fill="currentColor" stroke="none"/>',
  home: '<path d="M4 10.6 12 4l8 6.6V19a1 1 0 0 1-1 1h-4.4v-5.6H9.4V20H5a1 1 0 0 1-1-1z"/>',
  star: '<path d="m12 3.6 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z"/>',
  search: '<circle cx="10.6" cy="10.6" r="6.4"/><path d="m15.4 15.4 4.4 4.4"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/>',
  moon: '<path d="M20.2 14.3A8.4 8.4 0 0 1 9.7 3.8a8.6 8.6 0 1 0 10.5 10.5z"/>',
  settings:
    '<path d="M4 7h8.4m4.2 0H20M4 17h3.4m4.2 0H20"/><circle cx="14.6" cy="7" r="2"/><circle cx="9.8" cy="17" r="2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  chevron: '<path d="m6 9.5 6 6 6-6"/>',
  disc: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.4"/><path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5"/>',
  phone:
    '<rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M10.6 6h2.8"/><circle cx="12" cy="17.4" r=".9" fill="currentColor" stroke="none"/>',
  folder:
    '<path d="M3.5 7.4a2 2 0 0 1 2-2h3l2 2h6a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z"/>',
  server:
    '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M8 7.5h.01M8 16.5h.01M12 7.5h5M12 16.5h5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.6" y="9.6" width="4.8" height="4.8" rx="1"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
  desktop: '<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M12 16v5m-5 0h10"/>',
  activity: '<path d="M3.5 12h4l2.2-6 4.2 12 2.1-6h4.5"/>',
  code: '<path d="m8.5 8-5 4 5 4M15.5 8l5 4-5 4M13.5 5l-3 14"/>',
  network:
    '<rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="3.2" y="15.8" width="6" height="5" rx="1.2"/><rect x="14.8" y="15.8" width="6" height="5" rx="1.2"/><path d="M12 8.2v3.6M6.2 15.8v-2a2 2 0 0 1 2-2h7.6a2 2 0 0 1 2 2v2"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3 1.9"/>',
  history:
    '<path d="M4 5.2v4.6h4.6"/><path d="M4.6 9.8a8 8 0 1 1-.4 4"/><path d="M12 8v4.4l3 1.8"/>',
  wifi: '<path d="M3.8 9.4a12.4 12.4 0 0 1 16.4 0M6.8 12.9a8.2 8.2 0 0 1 10.4 0M9.8 16.3a3.8 3.8 0 0 1 4.4 0"/><circle cx="12" cy="19.4" r=".9" fill="currentColor" stroke="none"/>',
  services:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8h18M10 8v13m4-9h3m-3 4h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  zap: '<path d="M13.2 3 5.8 13.4h5.4L10.8 21l7.4-10.4h-5.4z"/>',
  refresh:
    '<path d="M20 6v5h-5M4 18v-5h5"/><path d="M18.8 11a7 7 0 0 0-12-3.2L4 11m16 2-2.8 3.2A7 7 0 0 1 5.2 13"/>',
  check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  file: '<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 13h8m-8 4h6"/>',
  play: '<path d="M8.4 5.4 19 12 8.4 18.6z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  link: '<path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/>',
  minus: '<path d="M5 12h14"/>',
  maximize: '<rect x="5.5" y="5.5" width="13" height="13" rx="1"/>',
  restore: '<rect x="9" y="9" width="10" height="10" rx="1"/><path d="M5 16V5h11"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  clipboard:
    '<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1" fill="var(--fc-surface)"/><path d="M9 12h6m-6 4h6"/>',
  transfer: '<path d="M3 7h16m-4-4 4 4-4 4M21 17H5m4-4-4 4 4 4"/>',
  workflow:
    '<rect x="3" y="3" width="7" height="6" rx="1"/><rect x="14" y="15" width="7" height="6" rx="1"/><path d="M10 6h5a3 3 0 0 1 3 3v6M6 9v9h8"/>',
  capture:
    '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M7 12h10"/><path d="M8 9h8m-8 6h6"/>',
  book: '<path d="M12 6a8 8 0 0 0-9-2v15a8 8 0 0 1 9 2 8 8 0 0 1 9-2V4a8 8 0 0 0-9 2Zm0 0v15"/>',
  note: '<path d="M7 3.5h11.5v17H7A2.5 2.5 0 0 1 4.5 18V6A2.5 2.5 0 0 1 7 3.5Z"/><path d="M8.5 3.5v17M13.5 3.5v5l-1.5-1-1.5 1v-5"/>',
  sparkle:
    '<path d="M12 3.2l1.7 4.4 4.4 1.7-4.4 1.7L12 15.4l-1.7-4.4-4.4-1.7 4.4-1.7z"/><path d="M18.2 15.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>',
  eye: '<path d="M2.8 12s3.4-5.6 9.2-5.6S21.2 12 21.2 12s-3.4 5.6-9.2 5.6S2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.6"/>',
  eyeOff:
    '<path d="m4 4 16 16"/><path d="M9.9 5.4A10.6 10.6 0 0 1 12 5.2c5.8 0 9.2 6.8 9.2 6.8a17 17 0 0 1-2.7 3.5M6.3 6.9A16.7 16.7 0 0 0 2.8 12s3.4 6.8 9.2 6.8c1.2 0 2.3-.2 3.3-.6"/><path d="M9.6 9.8a2.8 2.8 0 0 0 3.9 3.9"/>',
} as const

export type IconName = keyof typeof paths
export const iconNames = Object.keys(paths) as IconName[]

/** 按名称渲染内联 SVG 图标；内容为仓库内静态标记串，不处理外部输入。 */
export function Icon({
  name,
  className,
}: {
  readonly name: IconName
  readonly className?: string
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ? `icon ${className}` : 'icon'}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: paths[name] }}
    />
  )
}
