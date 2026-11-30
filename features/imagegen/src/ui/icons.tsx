/** 生图页内联图标：与全站 24 格、1.7 描边保持一致，避免为几个图标引入依赖。 */

const paths = {
  sparkle:
    '<path d="M12 3.2l1.7 4.4 4.4 1.7-4.4 1.7L12 15.4l-1.7-4.4-4.4-1.7 4.4-1.7z"/><path d="M18.2 15.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>',
  folder:
    '<path d="M3.5 7.4a2 2 0 0 1 2-2h3l2 2h6a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z"/>',
  external:
    '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  clipboard:
    '<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6m-6 4h6"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10 11v6M14 11v6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
} as const

export type ImagegenIconName = keyof typeof paths

/** 按名称渲染内联 SVG；内容为仓库内静态标记串。 */
export function ImagegenIcon({
  name,
  className,
}: {
  readonly name: ImagegenIconName
  readonly className?: string
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ? `imagegen-icon ${className}` : 'imagegen-icon'}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: paths[name] }}
    />
  )
}
