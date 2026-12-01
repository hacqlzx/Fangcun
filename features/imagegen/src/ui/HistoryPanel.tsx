/** 左侧生成记录：多选、批量移除，以及切换到右侧结果。 */

import type { ImagegenGeneration } from '@fangcun/contracts'
import { Button, Checkbox } from '@fangcun/ui'
import { ImagegenIcon } from './icons'
import { formatDuration, formatTime, qualityText, sizeText } from './options'

export interface HistoryPanelProps {
  readonly items: readonly ImagegenGeneration[]
  readonly selectedId: string | null
  readonly checkedIds: ReadonlySet<string>
  readonly busy: boolean
  readonly onSelect: (id: string) => void
  readonly onToggleCheck: (id: string) => void
  readonly onToggleAll: () => void
  readonly onNew: () => void
  readonly onDelete: () => void
}

/** 生成记录栏；没有记录时只显示引导，不占据右侧结果区。 */
export function HistoryPanel({
  items,
  selectedId,
  checkedIds,
  busy,
  onSelect,
  onToggleCheck,
  onToggleAll,
  onNew,
  onDelete,
}: HistoryPanelProps) {
  const allChecked = items.length > 0 && items.every((item) => checkedIds.has(item.id))
  const someChecked = checkedIds.size > 0

  return (
    <aside className="imagegen-history">
      <div className="imagegen-history-head">
        <div className="imagegen-history-title">
          <span>生成记录</span>
          <span className="imagegen-history-count">{items.length}</span>
        </div>
        <div className="imagegen-history-actions">
          <Button size="sm" variant="ghost" onClick={onNew} disabled={busy}>
            <ImagegenIcon name="plus" />
            新建
          </Button>
          <Button size="sm" variant="ghost" onClick={onToggleAll} disabled={items.length === 0}>
            {allChecked ? '取消全选' : '全选'}
          </Button>
          <Button size="sm" variant="ghost" onClick={onDelete} disabled={!someChecked || busy}>
            <ImagegenIcon name="trash" />
            删除
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="imagegen-history-empty">
          <ImagegenIcon name="sparkle" />
          <span>还没有生成记录</span>
        </div>
      ) : (
        <div className="imagegen-history-list">
          {items.map((item) => {
            const selected = item.id === selectedId
            const checked = checkedIds.has(item.id)
            const first = item.images[0]
            const configText = [
              item.model || '未记录模型',
              sizeText(item.size),
              item.quality === '' ? '' : qualityText(item.quality),
            ]
              .filter((part) => part !== '')
              .join(' · ')
            return (
              <article
                key={item.id}
                className={`imagegen-history-item${selected ? ' is-selected' : ''}`}
              >
                <span className="imagegen-history-check">
                  <Checkbox
                    label=""
                    aria-label={`选择：${item.prompt}`}
                    checked={checked}
                    onChange={() => onToggleCheck(item.id)}
                  />
                </span>
                <button
                  type="button"
                  className="imagegen-history-select"
                  aria-pressed={selected}
                  onClick={() => onSelect(item.id)}
                >
                  {first !== undefined ? (
                    <span className="imagegen-history-thumb">
                      <img src={first.url} alt="" loading="lazy" />
                      {item.images.length > 1 ? (
                        <span className="imagegen-history-more">+{item.images.length - 1}</span>
                      ) : null}
                    </span>
                  ) : null}
                  <span className="imagegen-history-copy">
                    <span className="imagegen-history-prompt" title={item.prompt}>
                      {item.prompt}
                    </span>
                    <span className="imagegen-history-config" title={configText}>
                      {configText}
                    </span>
                    <span className="imagegen-history-meta">
                      <span className="imagegen-tag">
                        {item.count < item.requestedCount
                          ? `成功 ${item.count}/${item.requestedCount}`
                          : `成功 ${item.count}`}
                      </span>
                      {item.references.length > 0 ? (
                        <span className="imagegen-tag is-muted">参考 {item.references.length}</span>
                      ) : null}
                      {item.background ? <span className="imagegen-tag is-muted">透明</span> : null}
                      <span>{formatDuration(item.latencyMs)}</span>
                      <span>{formatTime(item.createdAt)}</span>
                    </span>
                  </span>
                </button>
              </article>
            )
          })}
        </div>
      )}
    </aside>
  )
}
