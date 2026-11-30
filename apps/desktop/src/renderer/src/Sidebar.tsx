/** 侧栏导航：工作台 / 收藏入口、按目录分组展示全部工具，底部固定设置。 */

import { Fragment, type ReactNode } from 'react'
import { type ToolEntry, visibleGroups } from './catalog'
import type { ToneName } from './catalog-extra'
import { Icon, type IconName } from './icons'
import type { View } from './view'

export interface SidebarProps {
  readonly view: View
  readonly tools: readonly ToolEntry[]
  readonly favoritesCount: number
  readonly onNavigate: (view: View) => void
}

function NavRow({
  icon,
  label,
  active,
  onClick,
  trailing,
  tone,
}: {
  readonly icon: IconName
  readonly label: string
  readonly active: boolean
  readonly onClick: () => void
  readonly trailing?: ReactNode
  readonly tone?: ToneName
}) {
  return (
    <button
      type="button"
      className={active ? 'nav-row active' : 'nav-row'}
      title={label}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      <span className={tone === undefined ? 'nav-ico' : `nav-ico tone-${tone}`}>
        <Icon name={icon} />
      </span>
      <span className="nav-text">{label}</span>
      {trailing}
    </button>
  )
}

/** 左侧导航：工作台 / 收藏，四个分类下的 11 个工具，底部设置。 */
export function Sidebar({ view, tools, favoritesCount, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="主导航">
      <div className="side-scroll">
        <nav className="nav-group" aria-label="工作空间">
          <NavRow
            icon="home"
            label="工作台"
            active={view.type === 'home'}
            onClick={() => onNavigate({ type: 'home' })}
          />
          <NavRow
            icon="star"
            label="收藏"
            active={view.type === 'favorites'}
            onClick={() => onNavigate({ type: 'favorites' })}
            trailing={<span className="nav-count">{favoritesCount}</span>}
          />
        </nav>

        {visibleGroups().map((group) => (
          <Fragment key={group.id}>
            <div className="nav-label">{group.name}</div>
            <nav className="nav-group" aria-label={group.name}>
              {tools
                .filter((tool) => tool.group === group.id)
                .map((tool) => (
                  <NavRow
                    key={tool.id}
                    icon={tool.icon}
                    label={tool.name}
                    tone={tool.tone}
                    active={view.type === 'tool' && view.id === tool.id}
                    onClick={() => onNavigate({ type: 'tool', id: tool.id })}
                  />
                ))}
            </nav>
          </Fragment>
        ))}
      </div>

      <div className="side-foot">
        <NavRow
          icon="settings"
          label="设置"
          active={view.type === 'settings'}
          onClick={() => onNavigate({ type: 'settings' })}
        />
        <div className="side-local">
          <span className="dot" />
          <span>本机工作空间</span>
        </div>
      </div>
    </aside>
  )
}
