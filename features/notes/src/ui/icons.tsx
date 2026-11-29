/** 笔记页使用的线性图标集合。 */

export type NotesIconName =
  | 'search'
  | 'plus'
  | 'folder'
  | 'folderPlus'
  | 'page'
  | 'star'
  | 'trash'
  | 'download'
  | 'chevron'
  | 'close'
  | 'code'
  | 'more'
  | 'pencil'
  | 'sparkle'
  | 'send'

export interface NotesIconProps {
  readonly name: NotesIconName
  readonly size?: number
  readonly filled?: boolean
}

/** 笔记页使用的一套 16px 线性图标。 */
export function NotesIcon({ name, size = 15, filled = false }: NotesIconProps) {
  const shared = {
    viewBox: '0 0 16 16',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }

  switch (name) {
    case 'search':
      return (
        <svg {...shared} aria-hidden="true">
          <circle cx="7" cy="7" r="4.2" />
          <path d="M10.2 10.2L14 14" />
        </svg>
      )
    case 'plus':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M8 3.5v9M3.5 8h9" />
        </svg>
      )
    case 'folder':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M2.2 4.6c0-.7.6-1.3 1.3-1.3h3l1.3 1.6h4.7c.7 0 1.3.6 1.3 1.3v5.3c0 .7-.6 1.3-1.3 1.3H3.5c-.7 0-1.3-.6-1.3-1.3z" />
        </svg>
      )
    case 'folderPlus':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M2.2 4.6c0-.7.6-1.3 1.3-1.3h3l1.3 1.6h4.7c.7 0 1.3.6 1.3 1.3v5.3c0 .7-.6 1.3-1.3 1.3H3.5c-.7 0-1.3-.6-1.3-1.3z" />
          <path d="M8 7.2v4.2M5.9 9.3h4.2" />
        </svg>
      )
    case 'page':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M4 2.5h5.2L12 5.4v8.1H4z" />
          <path d="M9.2 2.5v2.9H12M6.2 8.4h3.6M6.2 10.8h3.6" />
        </svg>
      )
    case 'star':
      return (
        <svg {...shared} aria-hidden="true">
          <path
            d="M8 2.35l1.76 3.56 3.93.57-2.84 2.78.67 3.91L8 11.33l-3.52 1.84.67-3.91-2.84-2.78 3.93-.57z"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      )
    case 'trash':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M3.2 4.4h9.6M6.4 4.4V2.9h3.2v1.5M4.7 4.4l.6 8.4h5.4l.6-8.4M6.6 6.6v4.2M9.4 6.6v4.2" />
        </svg>
      )
    case 'download':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M8 2.5v6.8M5.3 6.7L8 9.4l2.7-2.7M3 12.6h10" />
        </svg>
      )
    case 'chevron':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M4.8 6.3L8 9.5l3.2-3.2" />
        </svg>
      )
    case 'close':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" />
        </svg>
      )
    case 'code':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M5.6 5.1L2.7 8l2.9 2.9M10.4 5.1L13.3 8l-2.9 2.9M9.1 3.4L6.9 12.6" />
        </svg>
      )
    case 'more':
      return (
        <svg {...shared} aria-hidden="true">
          <circle cx="3.2" cy="8" r="1.05" fill="currentColor" stroke="none" />
          <circle cx="8" cy="8" r="1.05" fill="currentColor" stroke="none" />
          <circle cx="12.8" cy="8" r="1.05" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'pencil':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M3.2 12.8L4 9.6l6.5-6.5 2.4 2.4L6.4 12l-3.2.8Z" />
          <path d="M9.3 4.3l2.4 2.4" />
        </svg>
      )
    case 'sparkle':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M7.2 2.3l1.3 3.4 3.4 1.3-3.4 1.3-1.3 3.4-1.3-3.4-3.4-1.3 3.4-1.3z" />
          <path d="M11.8 9.9l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
        </svg>
      )
    case 'send':
      return (
        <svg {...shared} aria-hidden="true">
          <path d="M2.6 8.1 13.2 2.8 10.4 13 8 9.3Z" />
          <path d="M8 9.3 13.2 2.8" />
        </svg>
      )
  }
}
