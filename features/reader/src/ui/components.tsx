/** 阅读器页的目录树行与欢迎/空文档视图。 */

import type { ReaderEntry } from '@fangcun/contracts'
import { Button, TreeItem, TreeMessage } from '@fangcun/ui'
import {
  IconBook,
  IconChevron,
  IconFilePdf,
  IconFileText,
  IconFolder,
  IconFolderOpen,
} from './icons'

export type EntryMap = Readonly<Record<string, readonly ReaderEntry[]>>

interface TreeNodeProps {
  readonly entry: ReaderEntry
  readonly expanded: ReadonlySet<string>
  readonly loading: ReadonlySet<string>
  readonly entries: EntryMap
  readonly activePath: string | null
  readonly onToggle: (entry: ReaderEntry) => void
  readonly onSelect: (entry: ReaderEntry) => void
}

export function TreeNode({
  entry,
  expanded,
  loading,
  entries,
  activePath,
  onToggle,
  onSelect,
}: TreeNodeProps) {
  const directory = entry.kind === 'directory'
  const open = expanded.has(entry.path)
  const active = !directory && activePath === entry.path
  const children = entries[entry.path]

  return (
    <TreeItem
      label={entry.name}
      title={entry.relativePath === '' ? entry.name : entry.relativePath}
      active={active}
      expanded={directory ? open : false}
      expandable={directory}
      onToggle={directory ? () => onToggle(entry) : undefined}
      onSelect={directory ? undefined : () => onSelect(entry)}
      chevron={
        directory ? (
          <IconChevron open={open} className="reader-tree-chevron" />
        ) : (
          <span className="reader-tree-chevron-spacer" aria-hidden="true" />
        )
      }
      icon={
        directory ? (
          <IconFolder open={open} className="reader-tree-icon is-folder" />
        ) : entry.format === 'pdf' ? (
          <IconFilePdf className="reader-tree-icon is-pdf" />
        ) : (
          <IconFileText className="reader-tree-icon" />
        )
      }
    >
      {loading.has(entry.path) ? (
        <TreeMessage>加载中…</TreeMessage>
      ) : (children?.length ?? 0) === 0 ? (
        <TreeMessage>空文件夹</TreeMessage>
      ) : (
        children?.map((child) => (
          <TreeNode
            key={child.path}
            entry={child}
            expanded={expanded}
            loading={loading}
            entries={entries}
            activePath={activePath}
            onToggle={onToggle}
            onSelect={onSelect}
          />
        ))
      )}
    </TreeItem>
  )
}

export function Welcome({
  busy,
  onOpenFolder,
  onOpenFile,
}: {
  readonly busy: boolean
  readonly onOpenFolder: () => void
  readonly onOpenFile: () => void
}) {
  return (
    <section className="reader-welcome">
      <div className="reader-welcome-card">
        <span className="reader-welcome-icon" aria-hidden="true">
          <IconBook width={26} height={26} />
        </span>
        <h2>阅读器</h2>
        <p>打开一个文件夹，左侧会像 VS Code 一样显示目录树；支持 Markdown、文本与 PDF 文件。</p>
        <div className="reader-welcome-actions">
          <Button variant="primary" size="lg" disabled={busy} onClick={onOpenFolder}>
            <IconFolderOpen />
            打开文件夹
          </Button>
          <Button size="lg" disabled={busy} onClick={onOpenFile}>
            <IconFileText />
            打开文件
          </Button>
        </div>
        <p className="reader-welcome-hint">只读取本地文件，不会上传或修改内容。</p>
      </div>
    </section>
  )
}

export function EmptyDocument() {
  return (
    <div className="reader-doc-empty">
      <IconFileText width={26} height={26} />
      <p>从左侧选择一个文档</p>
      <span>目录树显示 Markdown、文本与 PDF 文件；系统与隐藏目录不显示</span>
    </div>
  )
}
