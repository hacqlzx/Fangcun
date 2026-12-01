/** 快传页的保存目录面板、对话里的文件卡片与文件列表。 */

import type { TransferProgress, TransferQueueItem } from '@fangcun/contracts'
import { Button, Field, IconButton, SidePanel } from '@fangcun/ui'
import { formatBytes, formatEta, formatSpeed, formatTime, statusLabel } from './format'
import { TransferIcon } from './icons'

/** 设置走页面右侧的面板，与服务器等工具页保持一致。 */
export function SettingsPanel({
  open,
  saveDir,
  busy,
  onChoose,
  onClose,
}: {
  readonly open: boolean
  readonly saveDir: string
  readonly busy: boolean
  readonly onChoose: () => void
  readonly onClose: () => void
}) {
  return (
    <SidePanel open={open} title="快传设置" onClose={onClose}>
      <div className="transfer-settings">
        <Field label="保存目录">
          <div className="transfer-setting-dir">
            <code title={saveDir}>{saveDir}</code>
            <Button variant="secondary" size="sm" onClick={onChoose} disabled={busy}>
              <TransferIcon name="folder" size={14} />
              选择目录
            </Button>
          </div>
        </Field>
        <p className="transfer-hint">
          手机上传的文件会保存到这里；同名文件自动追加序号。修改目录不会移动已经保存的文件。
        </p>
      </div>
    </SidePanel>
  )
}

function isActive(item: TransferQueueItem): boolean {
  return item.status === 'waiting' || item.status === 'transferring'
}

function percentOf(item: TransferQueueItem, progress: TransferProgress | undefined): number {
  const transferred = progress?.transferred ?? item.transferred
  if (item.size <= 0) return item.status === 'done' ? 100 : 0
  return Math.min(100, Math.round((transferred / item.size) * 100))
}

function detailOf(item: TransferQueueItem, progress: TransferProgress | undefined): string {
  const size = formatBytes(item.size)
  if (!isActive(item)) return `${size} · ${statusLabel(item)}`
  if (item.status === 'waiting') return `${size} · 等待`
  const speed = progress?.bytesPerSecond ?? 0
  const eta = progress?.etaSeconds ?? null
  const parts = [size, `${percentOf(item, progress)}%`]
  if (speed > 0) parts.push(formatSpeed(speed))
  if (eta !== null) parts.push(`剩余 ${formatEta(eta)}`)
  return parts.join(' · ')
}

function FileActions({
  item,
  onCancel,
  onRemove,
  onReveal,
}: {
  readonly item: TransferQueueItem
  readonly onCancel: () => void
  readonly onRemove: () => void
  readonly onReveal: () => void
}) {
  return (
    <div className="transfer-file-actions">
      {item.status === 'done' && item.direction === 'upload' && item.savedPath !== undefined ? (
        <IconButton label="在文件夹中显示" size="sm" onClick={onReveal}>
          <TransferIcon name="folder" />
        </IconButton>
      ) : null}
      {isActive(item) ? (
        <IconButton label="取消传输" size="sm" tone="danger" onClick={onCancel}>
          <TransferIcon name="close" />
        </IconButton>
      ) : null}
      {!isActive(item) && item.direction === 'download' ? (
        <IconButton label="移出队列" size="sm" onClick={onRemove}>
          <TransferIcon name="close" />
        </IconButton>
      ) : null}
    </div>
  )
}

/** 对话里的文件消息：电脑发出的靠右，手机发来的靠左。 */
export function FileMessage({
  item,
  progress,
  onCancel,
  onRemove,
  onReveal,
}: {
  readonly item: TransferQueueItem
  readonly progress: TransferProgress | undefined
  readonly onCancel: () => void
  readonly onRemove: () => void
  readonly onReveal: () => void
}) {
  const out = item.direction === 'download'
  const at = item.createdAt ?? item.startedAt ?? item.finishedAt
  return (
    <div className={`transfer-msg ${out ? 'out' : 'in'}`}>
      <div className="transfer-file-msg">
        <span className={`transfer-file-icon ${item.direction}`}>
          <TransferIcon name={out ? 'send' : 'receive'} />
        </span>
        <div className="transfer-file-main">
          <span className="transfer-file-name" title={item.name}>
            {item.name}
          </span>
          <span className="transfer-file-meta">{detailOf(item, progress)}</span>
          {isActive(item) ? (
            <div className="transfer-progress">
              <div
                className={`transfer-progress-fill ${item.status}`}
                style={{ width: `${percentOf(item, progress)}%` }}
              />
            </div>
          ) : null}
          {item.error !== undefined ? (
            <span className="transfer-file-error">{item.error}</span>
          ) : null}
        </div>
        <FileActions item={item} onCancel={onCancel} onRemove={onRemove} onReveal={onReveal} />
      </div>
      {at === undefined ? null : <span className="transfer-msg-meta">{formatTime(at)}</span>}
    </div>
  )
}

/** 右侧文件列表：本次会话里所有传过的文件，与当前标签页无关。 */
export function FileList({
  items,
  progress,
  speed,
  onClear,
  onCancel,
  onRemove,
  onReveal,
}: {
  readonly items: readonly TransferQueueItem[]
  readonly progress: Readonly<Record<string, TransferProgress>>
  readonly speed: number
  readonly onClear: () => void
  readonly onCancel: (id: string) => void
  readonly onRemove: (id: string) => void
  readonly onReveal: (id: string) => void
}) {
  const finished = items.filter((item) => !isActive(item)).length
  return (
    <aside className="transfer-card transfer-files">
      <div className="transfer-files-head">
        <span>文件 {items.length}</span>
        {speed > 0 ? <span className="transfer-files-speed">{formatSpeed(speed)}</span> : null}
        <Button
          variant="link"
          size="sm"
          className="transfer-files-clear"
          onClick={onClear}
          disabled={finished === 0}
        >
          清空
        </Button>
      </div>
      <div className="transfer-files-list">
        {items.length === 0 ? (
          <p className="transfer-files-empty">还没有文件</p>
        ) : (
          items.map((item) => (
            <div className="transfer-file-row" key={item.id}>
              <span className={`transfer-file-icon ${item.direction}`}>
                <TransferIcon name={item.direction === 'upload' ? 'receive' : 'send'} />
              </span>
              <div className="transfer-file-row-main">
                <span className="transfer-file-name" title={item.name}>
                  {item.name}
                </span>
                <span className="transfer-file-meta">{detailOf(item, progress[item.id])}</span>
              </div>
              <FileActions
                item={item}
                onCancel={() => onCancel(item.id)}
                onRemove={() => onRemove(item.id)}
                onReveal={() => onReveal(item.id)}
              />
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
