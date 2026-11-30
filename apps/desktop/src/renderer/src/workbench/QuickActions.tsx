/** 工作台快捷操作卡：按尺寸显示不同数量的工具入口。 */

import type { WidgetSize } from '@fangcun/contracts'
import { Icon } from '../icons'
import type { WorkbenchAction } from './types'

export interface QuickActionsProps {
  readonly size: WidgetSize
  readonly actions: readonly WorkbenchAction[]
}

/** 渲染快捷操作按钮；1×1 默认只露出四个，格子变大后通过容器查询补到六个。 */
export function QuickActions({ size, actions }: QuickActionsProps) {
  const shown = actions.slice(0, 6)

  return (
    <section className="wb-card wb-quick" data-size={size}>
      <header className="wb-card-head wb-utility-head">
        <span className="tool-icon wb-glyph tone-sage">
          <Icon name="zap" />
        </span>
        <div className="wb-head-copy">
          <h2>快捷操作</h2>
          <span className="wb-head-sub">全部工具与常用入口</span>
        </div>
      </header>
      <div className="wb-quick-grid">
        {shown.map((action) => (
          <button
            key={action.id}
            type="button"
            className="wb-quick-item"
            onClick={action.run}
            disabled={action.disabled}
          >
            <Icon name={action.icon} />
            <span>{action.label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
