/** 待交付工具占位页：目录已登记但当前构建没有打包对应功能包页面时显示。 */

import type { ToolEntry } from './catalog'
import { Icon } from './icons'

/** 目录里存在、但当前构建没有打包对应页面的工具进入「待交付」占位页。 */
export function MissingFeature({ tool }: { readonly tool: ToolEntry }) {
  return (
    <section className="empty-state" aria-labelledby="missing-feature-title">
      <span className={`tool-icon tone-${tool.tone}`}>
        <Icon name={tool.icon} />
      </span>
      <span className="tool-page-kicker">独立页面</span>
      <h2 id="missing-feature-title">{tool.name}</h2>
      <p>
        {tool.desc}。这个工具已在目录中登记，
        {tool.available ? '但当前版本没有打包它的页面。' : '功能包交付后会在这里打开正式页面。'}
      </p>
      <p className="tool-page-note">当前版本只展示入口与占位。</p>
    </section>
  )
}
