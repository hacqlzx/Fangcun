/** 工作台「最近打开」卡：按尺寸显示 3 / 4 / 6 条工具入口。 */

import type { WidgetSize } from '@fangcun/contracts'
import type { ToolEntry, ToolId } from '../catalog'
import { Icon } from '../icons'
import { type RecentTool, recentTimeText } from './recent'

export interface RecentItem extends RecentTool {
  readonly tool: ToolEntry
}

export interface RecentPanelProps {
  readonly size: WidgetSize
  readonly items: readonly RecentItem[]
  readonly onOpen: (id: ToolId) => void
}

const LIMITS: Record<string, number> = {
  '1x1': 5,
  '1x2': 4,
  '1x3': 6,
}

/** 渲染最近打开列表；1×1 单列三条，2×1 双列四条，3×1 三列六条。 */
export function RecentPanel({ size, items, onOpen }: RecentPanelProps) {
  const shown = items.slice(0, LIMITS[size] ?? 4)

  return (
    <section className="wb-card wb-recent" data-size={size}>
      <header className="wb-card-head wb-utility-head">
        <span className="tool-icon wb-glyph tone-slate">
          <Icon name="history" />
        </span>
        <div className="wb-head-copy">
          <h2>最近打开</h2>
          <span className="wb-head-sub">只保存在本机</span>
        </div>
        <span className="wb-head-hint">
          {shown.length > 0 ? `最近 ${shown.length} 个` : '暂无记录'}
        </span>
      </header>

      {shown.length === 0 ? (
        <div className="wb-recent-empty">
          <Icon name="activity" />
          <span>打开工具后，最近使用会留在这里。</span>
        </div>
      ) : (
        <div className="wb-recent-grid">
          {shown.map((item) => (
            <button
              key={item.tool.id}
              type="button"
              className="wb-recent-item"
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
