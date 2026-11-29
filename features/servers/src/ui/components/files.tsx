/** 服务器文件页：面包屑、传输进度与文件表。 */

import type { ServersEntry, ServersTransferProgress } from '@fangcun/contracts'
import { Button, Panel, Table, type TableColumn } from '@fangcun/ui'
import { formatBytes } from '../format'

type ConnectionState = 'connected' | 'connecting' | 'disconnected'

interface ServersFilesViewProps {
  readonly connection: ConnectionState
  readonly entries: readonly ServersEntry[]
  readonly columns: readonly TableColumn<ServersEntry>[]
  readonly segments: readonly string[]
  readonly capacity: { readonly totalBytes: number; readonly availableBytes: number } | null
  readonly progress: ServersTransferProgress | null
  readonly progressPercent: number | null
  readonly onRefresh: (path: string) => void
}

export function ServersFilesView({
  connection,
  entries,
  columns,
  segments,
  capacity,
  progress,
  progressPercent,
  onRefresh,
}: ServersFilesViewProps) {
  return (
    <div className="servers-files">
      <div className="files-breadcrumb">
        <Button variant="link" className="files-crumb" onClick={() => onRefresh('')}>
          主目录
        </Button>
        {segments.map((segment, index) => (
          <span key={`${segment}-${index}`} className="files-crumb-group">
            <span className="files-crumb-sep">/</span>
            <Button
              variant="link"
              className="files-crumb"
              onClick={() => onRefresh(segments.slice(0, index + 1).join('/'))}
            >
              {segment}
            </Button>
          </span>
        ))}
        <span className="files-spacer" />
        {capacity !== null ? (
          <span className="files-capacity">
            可用 {formatBytes(capacity.availableBytes)} / 共 {formatBytes(capacity.totalBytes)}
          </span>
        ) : null}
      </div>

      {progress !== null ? (
        <div className="files-progress">
          <span className="files-progress-label">
            {progress.kind === 'upload' ? '上传' : '下载'} {progress.name} ·{' '}
            {formatBytes(progress.completed)} / {formatBytes(progress.total)}
          </span>
          <div className="files-progress-bar">
            <i style={{ width: `${progressPercent ?? 0}%` }} />
          </div>
        </div>
      ) : null}

      <Panel padded={false}>
        <Table
          columns={columns}
          rows={entries}
          rowKey={(entry) => entry.path}
          ariaLabel="文件列表"
          fill
          empty={
            connection === 'connected'
              ? '这个文件夹是空的。'
              : '选择「连接」后，就能浏览和传输远程文件。'
          }
        />
      </Panel>
    </div>
  )
}
