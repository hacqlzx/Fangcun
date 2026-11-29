/** 工作台「最近打开」卡：展示本机最近使用的工具入口。 */

import type { ToolEntry, ToolId } from '../catalog'
import { Icon } from '../icons'
import { type RecentTool, recentTimeText } from './recent'

export interface RecentItem extends RecentTool {
  readonly tool: ToolEntry
}

export interface RecentPanelProps {
  readonly items: readonly RecentItem[]
  readonly onOpen: (id: ToolId) => void
}

/** 渲染最近打开列表；没有记录时显示空状态。 */
export function RecentPanel({ items, onOpen }: RecentPanelProps) {
  return (
    <section className="wb-card wb-recent">
      <header className="wb-card-head wb-utility-head">
        <span className="tool-icon wb-glyph tone-slate">
          <Icon name="history" />
        </span>
        <div className="wb-head-copy">
          <h2>最近打开</h2>
          <span className="wb-head-sub">只保存在本机</span>
        </div>
        <span className="wb-head-hint">
          {items.length > 0 ? `最近 ${items.length} 个` : '暂无记录'}
        </span>
      </header>

      {items.length === 0 ? (
        <div className="wb-recent-empty">
          <Icon name="activity" />
          <span>打开工具后，最近使用会留在这里。</span>
        </div>
      ) : (
        <div className="wb-recent-grid">
          {items.map((item) => (
            <button
              key={item.tool.id}
              type="button"
              className="wb-recent"
              onClick={() => onOpen(item.tool.id)}
            >
              <span className={`tool-icon wb-recent-icon tone-${item.tool.tone}`}>
                <Icon name={item.tool.icon} />
              </span>
              <span className="wb-recent-copy">
                <strong>{item.tool.name}</strong>
                <span>{item.tool.desc}</span>
              </span>
              <span className="wb-recent-time">{recentTimeText(item.at)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
