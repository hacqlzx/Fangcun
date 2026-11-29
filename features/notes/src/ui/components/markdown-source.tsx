/** Markdown 源码编辑模式。 */

interface MarkdownSourceProps {
  readonly markdown: string
  readonly onMarkdownChange: (value: string) => void
  readonly onBack: () => void
  readonly onCopy: () => void
  readonly onExport: () => void
}

/** Markdown 源码模式：直接编辑并返回可视化。 */
export function MarkdownSource({
  markdown,
  onMarkdownChange,
  onBack,
  onCopy,
  onExport,
}: MarkdownSourceProps) {
  return (
    <>
      <div className="notes-toolbar" role="toolbar" aria-label="Markdown 源码工具栏">
        <span className="notes-tool is-active">源码</span>
        <button type="button" className="notes-tool" onClick={onCopy}>
          复制
        </button>
        <button type="button" className="notes-tool" onClick={onBack}>
          返回可视化
        </button>
        <span className="notes-toolbar-spacer" />
        <button type="button" className="notes-tool" onClick={onExport}>
          导出 .md
        </button>
      </div>
      <textarea
        className="notes-source"
        value={markdown}
        spellCheck={false}
        aria-label="Markdown 源码"
        onChange={(event) => onMarkdownChange(event.target.value)}
      />
      <p className="notes-source-hint">
        源码模式按 Markdown 编辑；返回可视化时会重新解析，复杂块可能降级。
      </p>
    </>
  )
}
