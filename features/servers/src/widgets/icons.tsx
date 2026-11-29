/** 服务器工作台卡使用的小图标。 */

interface GlyphProps {
  readonly size?: number
}

/** 服务器机架图标。 */
export function ServerGlyph({ size = 16 }: GlyphProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="4" width="16" height="7" rx="2" />
      <rect x="4" y="13" width="16" height="7" rx="2" />
      <path d="M8 7.5h.01M8 16.5h.01M12 7.5h5M12 16.5h5" />
    </svg>
  )
}

/** 刷新图标。 */
export function RefreshGlyph({ size = 16 }: GlyphProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6v5h-5M4 18v-5h5" />
      <path d="M18.8 11a7 7 0 0 0-12-3.2L4 11m16 2-2.8 3.2A7 7 0 0 1 5.2 13" />
    </svg>
  )
}
