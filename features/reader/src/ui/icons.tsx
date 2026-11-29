/** 阅读器图标集：统一 24 网格、1.7 描边的内联 SVG 图标。 */

import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

function base(props: IconProps) {
  return {
    viewBox: '0 0 24 24',
    width: 16,
    height: 16,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props,
  }
}

export function IconChevron({ open = false, ...props }: IconProps & { readonly open?: boolean }) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d={open ? 'm7 10 5 5 5-5' : 'm10 7 5 5-5 5'} />
    </svg>
  )
}

export function IconFolder({ open = false, ...props }: IconProps & { readonly open?: boolean }) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      {open ? (
        <path d="M3.5 8.5V6.8c0-.7.6-1.3 1.3-1.3h4l1.7 2h7.7c.7 0 1.3.6 1.3 1.3v.7M4 8.5h16l-2 9.2c-.1.5-.6.8-1.1.8H6.1c-.5 0-.9-.3-1.1-.8L4 8.5Z" />
      ) : (
        <path d="M3.5 7.5c0-.8.6-1.4 1.4-1.4h4l1.6 2h7.6c.8 0 1.4.6 1.4 1.4v7.6c0 .8-.6 1.4-1.4 1.4H4.9c-.8 0-1.4-.6-1.4-1.4V7.5Z" />
      )}
    </svg>
  )
}

export function IconFile(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="M6.5 3.5h7l4 4v13h-11v-17Z" />
      <path d="M13.5 3.5v4h4M9 12h6M9 15.5h6" />
    </svg>
  )
}

export function IconBook(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="M5 4.5h9.5A2.5 2.5 0 0 1 17 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z" />
      <path d="M5 17a2.5 2.5 0 0 1 2.5-2.5H17M9 8h4.5M9 11h3" />
    </svg>
  )
}

export function IconPopout(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <path d="M7 8.5h5.5M7 11.5h3.5" />
      <rect x="12.5" y="10.5" width="5.5" height="5" rx="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconFolderOpen(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="M3.5 8.5V6.8c0-.7.6-1.3 1.3-1.3h4l1.7 2h7.7c.7 0 1.3.6 1.3 1.3v.7" />
      <path d="M4 8.5h16l-2 9.2c-.1.5-.6.8-1.1.8H6.1c-.5 0-.9-.3-1.1-.8L4 8.5Z" />
    </svg>
  )
}

export function IconRefresh(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="M19 8.5A7.5 7.5 0 0 0 5.6 7M5 5.5V9h3.5M5 15.5A7.5 7.5 0 0 0 18.4 17M19 18.5V15h-3.5" />
    </svg>
  )
}

export function IconClose(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="m7 7 10 10M17 7 7 17" />
    </svg>
  )
}

export function IconSearch(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </svg>
  )
}

export function IconArrowUp(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" />
    </svg>
  )
}

export function IconArrowDown(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" />
    </svg>
  )
}

export function IconPanelLeft(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5v15" />
      <path d="M6.4 8.8h.9M6.4 12h.9M6.4 15.2h.9" />
    </svg>
  )
}

export function IconFileText(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="M6.5 3.5h7l4 4v13h-11v-17Z" />
      <path d="M13.5 3.5v4h4M9 12h6M9 15.5h4" />
    </svg>
  )
}

export function IconFilePdf(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <path d="M6.5 3.5h7l4 4v13h-11v-17Z" />
      <path d="M13.5 3.5v4h4M9 12h2.2a1.4 1.4 0 0 1 0 2.8H9V12Zm0 2.8v2.2M13.5 12v5M13.5 12h2.2M13.5 14.3h1.8" />
    </svg>
  )
}

export function IconZoomIn(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="6.2" />
      <path d="m15.6 15.6 4 4M8.4 11h5.2M11 8.4v5.2" />
    </svg>
  )
}

export function IconZoomOut(props: IconProps) {
  return (
    <svg {...base(props)} aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="6.2" />
      <path d="m15.6 15.6 4 4M8.4 11h5.2" />
    </svg>
  )
}
