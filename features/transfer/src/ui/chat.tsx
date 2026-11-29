/** 快传右侧聊天区：设备标签页与消息流（文字气泡 + 文件卡片）。 */

import type {
  TransferDevice,
  TransferProgress,
  TransferQueueItem,
  TransferText,
} from '@fangcun/contracts'
import { IconButton, Tabs } from '@fangcun/ui'
import { useEffect, useRef } from 'react'
import { FileMessage } from './components'
import { formatTime } from './format'
import { TransferIcon } from './icons'

/** 选中的标签：`all` 汇总全部设备，其余为设备 id。 */
export const CHAT_ALL = 'all'

export type ChatEntry =
  | { readonly kind: 'text'; readonly at: number; readonly item: TransferText }
  | { readonly kind: 'file'; readonly at: number; readonly item: TransferQueueItem }

/** 文件没有独立的创建时间时，退回到开始 / 完成时间，保证对话顺序稳定。 */
function fileTime(item: TransferQueueItem): number {
  return item.createdAt ?? item.startedAt ?? item.finishedAt ?? 0
}

/**
 * 汇总某个标签下的消息：电脑发出的文本是广播的，每个设备标签都能看到；
 * 未归属设备的文件（刚添加、还没被下载）只在「全部」里出现。
 */
export function buildChatEntries(
  target: string,
  texts: readonly TransferText[],
  queue: readonly TransferQueueItem[],
): ChatEntry[] {
  const entries: ChatEntry[] = []
  for (const item of texts) {
    if (target !== CHAT_ALL && item.direction === 'to-pc' && item.deviceId !== target) continue
    entries.push({ kind: 'text', at: item.at, item })
  }
  for (const item of queue) {
    if (target !== CHAT_ALL && item.deviceId !== target) continue
    entries.push({ kind: 'file', at: fileTime(item), item })
  }
  return entries.sort(
    (left, right) => left.at - right.at || left.item.id.localeCompare(right.item.id),
  )
}

export function DeviceTabs({
  devices,
  active,
  onSelect,
}: {
  readonly devices: readonly TransferDevice[]
  readonly active: string
  readonly onSelect: (id: string) => void
}) {
  const items = [
    { value: CHAT_ALL, label: '全部' },
    ...devices.map((device) => ({ value: device.id, label: device.label, dot: true })),
  ]
  return (
    <Tabs
      items={items}
      value={active}
      onChange={onSelect}
      ariaLabel="连接设备"
      className="transfer-chat-tabs"
    />
  )
}

export function ChatThread({
  entries,
  progress,
  onCancel,
  onRemove,
  onReveal,
  onCopy,
}: {
  readonly entries: readonly ChatEntry[]
  readonly progress: Readonly<Record<string, TransferProgress>>
  readonly onCancel: (id: string) => void
  readonly onRemove: (id: string) => void
  readonly onReveal: (id: string) => void
  readonly onCopy: (text: string) => void
}) {
  const bottom = useRef<HTMLDivElement>(null)
  // 只在条目数量变化时贴底，进度刷新不会打断向上翻看历史。
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [entries.length])

  if (entries.length === 0) {
    return (
      <div className="transfer-thread transfer-thread-empty">
        <span className="transfer-thread-empty-icon">
          <TransferIcon name="receive" size={20} />
        </span>
        <strong>还没有消息</strong>
        <span>手机扫码后发文字或上传文件；点「添加文件」发出的文件也会出现在这里</span>
      </div>
    )
  }

  return (
    <div className="transfer-thread" role="log" aria-live="polite">
      {entries.map((entry) =>
        entry.kind === 'text' ? (
          <div
            key={`t:${entry.item.id}`}
            className={`transfer-msg ${entry.item.direction === 'to-phone' ? 'out' : 'in'}`}
          >
            <div className="transfer-bubble">
              <span>{entry.item.text}</span>
              <IconButton
                label="复制文本"
                size="sm"
                className="transfer-bubble-copy"
                onClick={() => onCopy(entry.item.text)}
              >
                <TransferIcon name="copy" size={13} />
              </IconButton>
            </div>
            <span className="transfer-msg-meta">{formatTime(entry.item.at)}</span>
          </div>
        ) : (
          <FileMessage
            key={`f:${entry.item.id}`}
            item={entry.item}
            progress={progress[entry.item.id]}
            onCancel={() => onCancel(entry.item.id)}
            onRemove={() => onRemove(entry.item.id)}
            onReveal={() => onReveal(entry.item.id)}
          />
        ),
      )}
      <div ref={bottom} />
    </div>
  )
}
