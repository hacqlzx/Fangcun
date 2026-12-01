/** 服务器页左栏：服务器列表与新增入口。 */

import type { ServersProfilesView } from '@fangcun/contracts'
import { Icon, IconButton } from '@fangcun/ui'

interface ServerListProps {
  readonly profiles: ServersProfilesView['profiles']
  readonly activeProfileId: string | null
  readonly openServers: Readonly<Record<string, boolean>>
  readonly onSelect: (profileId: string) => void
  readonly onAdd: () => void
}

export function ServerList({
  profiles,
  activeProfileId,
  openServers,
  onSelect,
  onAdd,
}: ServerListProps) {
  return (
    <aside className="servers-list" aria-label="服务器">
      <header className="servers-list-head">
        <span>服务器</span>
        <span className="servers-count">{profiles.length}</span>
        <IconButton label="添加服务器" size="sm" className="servers-add-icon" onClick={onAdd}>
          <Icon name="plus" size={14} />
        </IconButton>
      </header>
      <div className="servers-list-scroll">
        {profiles.length === 0 ? (
          <p className="servers-list-empty">还没有服务器</p>
        ) : (
          profiles.map((item) => {
            const active = item.id === activeProfileId
            const connected = openServers[item.id] === true
            return (
              <button
                key={item.id}
                type="button"
                className={active ? 'servers-item is-active' : 'servers-item'}
                onClick={() => onSelect(item.id)}
              >
                <span className="servers-item-main">
                  <span className="servers-item-name">{item.name}</span>
                  <span className="servers-item-host">{item.connection.host}</span>
                </span>
                <span className={connected ? 'servers-item-state is-good' : 'servers-item-state'}>
                  {connected ? '已连接' : '未连接'}
                </span>
              </button>
            )
          })
        )}
      </div>
      <button type="button" className="servers-add" onClick={onAdd}>
        <Icon name="plus" size={14} />
        添加服务器
      </button>
    </aside>
  )
}
