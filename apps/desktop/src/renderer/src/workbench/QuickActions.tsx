/** 工作台快捷操作卡：按当前模块生成刷新、打开与模块自定义动作。 */

import { Icon } from '../icons'
import type { WorkbenchAction } from './types'

/** 渲染快捷操作按钮列表；动作内容由工作台按模块注入。 */
export function QuickActions({ actions }: { readonly actions: readonly WorkbenchAction[] }) {
  return (
    <section className="wb-card wb-quick">
      <header className="wb-card-head wb-utility-head">
        <span className="tool-icon wb-glyph tone-sage">
          <Icon name="zap" />
        </span>
        <div className="wb-head-copy">
          <h2>快捷操作</h2>
          <span className="wb-head-sub">按当前模块生成</span>
        </div>
      </header>
      <div className="wb-quick-grid">
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            className="wb-quick"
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
