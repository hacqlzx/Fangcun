/** 工作台首页：组合功能包卡片、快捷操作与最近打开，数据轮询由各卡片自己负责。 */

import { Suspense, useEffect, useState } from 'react'
import { type ToolId, toolById, tools } from '../catalog'
import { Icon } from '../icons'
import { cardsForTools } from './modules'
import { QuickActions } from './QuickActions'
import { type RecentItem, RecentPanel } from './RecentPanel'
import type { RecentTool } from './recent'
import type { WorkbenchAction } from './types'
import './workbench.css'

export interface WorkbenchViewProps {
  readonly recent: readonly RecentTool[]
  readonly onOpenTool: (id: ToolId) => void
  readonly onOpenLibrary: () => void
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** 工作台页头的本机时钟：秒级走时，切走页面后自动清理。 */
function useClock(): { time: string; date: string; iso: string } {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const weekday = WEEKDAYS[now.getDay()] ?? ''
  return {
    time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`,
    date: `${now.getMonth() + 1} 月 ${now.getDate()} 日 ${weekday}`,
    iso: now.toISOString(),
  }
}

/** 工作台：按功能包声明的卡片渲染；未提供卡片的工具自动获得通用卡。 */
export function WorkbenchView({ recent, onOpenTool, onOpenLibrary }: WorkbenchViewProps) {
  const availableTools = tools.filter((tool) => tool.available)
  const cards = cardsForTools(availableTools, onOpenTool)
  const clock = useClock()

  const openTools = [...new Map(cards.map((card) => [card.tool.id, card.tool])).values()]
  const quickActions: WorkbenchAction[] = [
    { id: 'library', label: '全部工具', icon: 'star', run: onOpenLibrary },
    ...openTools.map((tool) => ({
      id: `open-${tool.id}`,
      label: `打开${tool.name}`,
      icon: tool.icon,
      run: () => onOpenTool(tool.id),
    })),
  ]

  const recentItems: RecentItem[] = []
  for (const entry of recent) {
    const tool = toolById(entry.id)
    if (tool !== undefined) recentItems.push({ ...entry, tool })
    if (recentItems.length >= 4) break
  }

  return (
    <div className="wb-page">
      <header className="wb-head">
        <div>
          <h1>工作台</h1>
          <p className="wb-summary">
            <span className="wb-live-dot" />
            {`已启用 ${availableTools.length} 个功能，卡片状态实时更新。`}
          </p>
        </div>
        <div className="wb-clock">
          <time dateTime={clock.iso}>{clock.time}</time>
          <span>{clock.date}</span>
        </div>
      </header>

      {availableTools.length === 0 ? (
        <section className="wb-empty-state">
          <span className="tool-icon">
            <Icon name="plus" />
          </span>
          <h2>还没有启用功能</h2>
          <p>在 features.config.json 里选择功能后重新构建，已安装的功能包会自动出现在这里。</p>
        </section>
      ) : (
        <div className="wb-grid">
          {cards.map((card) => (
            <div
              key={card.id}
              className="wb-cell"
              data-module={card.id}
              data-feature={card.tool.id}
              data-span={card.span}
              data-row-span={card.rowSpan ?? 1}
            >
              <Suspense
                fallback={
                  <section className="wb-card wb-generic">
                    <p className="wb-loading-copy">正在加载卡片…</p>
                  </section>
                }
              >
                {card.render()}
              </Suspense>
            </div>
          ))}
          <div className="wb-cell" data-module="quick" data-span={4} data-row-span={1}>
            <QuickActions actions={quickActions} />
          </div>
          <div
            className="wb-cell wb-recent-cell"
            data-module="recent"
            data-span={8}
            data-row-span={1}
          >
            <RecentPanel items={recentItems} onOpen={onOpenTool} />
          </div>
        </div>
      )}
    </div>
  )
}
