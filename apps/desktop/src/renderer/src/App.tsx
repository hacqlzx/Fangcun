/**
 * 应用外壳：组织标题栏、侧栏、主内容区与状态栏，并在四种视图之间切换。
 * 收藏、最近打开、工具顺序与密度都经由 storage 在本机持久化。
 */

import type { ProductInfo } from '@fangcun/contracts'
import { channels, navTargetSchema } from '@fangcun/contracts'
import { listen } from '@fangcun/ipc/renderer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type GroupId, toolById, tools } from './catalog'
import { useHomeStatuses } from './home-status'
import { Icon } from './icons'
import { LibraryView } from './LibraryView'
import { SettingsView } from './SettingsView'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import {
  applyDensity,
  type Density,
  readDensity,
  readFavorites,
  readRecent,
  writeFavorites,
  writeRecent,
} from './storage'
import { ToolDetail } from './ToolDetail'
import { useTheme } from './theme'
import {
  applyToolOrder,
  readToolOrder,
  reorderGroup,
  type ToolOrder,
  writeToolOrder,
} from './tool-order'
import { isHomeView, type View, viewKey } from './view'
import { WindowControls } from './WindowControls'
import { pushRecent, type RecentTool } from './workbench/recent'
import { WorkbenchView } from './workbench/WorkbenchView'

const validIds = tools.map((tool) => tool.id)

/** 根组件：按当前视图装配侧栏与内容区，并处理托盘导航、Esc 返回工作台与主题切换。 */
export function App() {
  const [view, setView] = useState<View>({ type: 'home' })
  const [filter, setFilter] = useState<'all' | GroupId>('all')
  const [density, setDensity] = useState<Density>(readDensity)
  const [favorites, setFavorites] = useState<string[]>(() => readFavorites(validIds))
  const [recent, setRecent] = useState<RecentTool[]>(() => readRecent(validIds))
  const [toolOrder, setToolOrder] = useState<ToolOrder>(readToolOrder)
  const [product, setProduct] = useState<ProductInfo | null>(null)

  const orderedTools = useMemo(() => applyToolOrder(tools, toolOrder), [toolOrder])

  const scrollRef = useRef<HTMLDivElement>(null)
  const theme = useTheme()

  // 工作台用自己的实时数据；收藏页才需要目录卡片的状态摘要与真机轮询。
  const catalogActive = view.type === 'favorites'
  const homeStatuses = useHomeStatuses(catalogActive)

  useEffect(() => {
    let alive = true
    void window.fangcun.product().then((value) => {
      if (alive) setProduct(value)
    })
    return () => {
      alive = false
    }
  }, [])

  // 切换视图时回到顶部，避免详情页继承列表的滚动位置。
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [viewKey(view)])

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
      writeFavorites(next)
      return next
    })
  }, [])

  const reorderTools = useCallback((group: GroupId, ids: readonly string[]) => {
    setToolOrder((current) => {
      const next = reorderGroup(current, tools, group, ids)
      writeToolOrder(next)
      return next
    })
  }, [])

  const changeDensity = useCallback((value: Density) => {
    setDensity(value)
    applyDensity(value)
  }, [])

  const navigate = useCallback((next: View) => {
    if (next.type === 'tool') {
      setRecent((current) => {
        const updated = pushRecent(current, next.id)
        writeRecent(updated)
        return updated
      })
    }
    setView(next)
  }, [])

  // 托盘等主进程入口请求切换页面。
  useEffect(
    () =>
      listen(channels.navigate, navTargetSchema, (target) => {
        if (target === 'home') navigate({ type: 'home' })
        else if (target === 'settings') navigate({ type: 'settings' })
        else navigate({ type: 'tool', id: target })
      }),
    [navigate],
  )

  const toggleTheme = useCallback(() => {
    theme.setPreference(theme.effective === 'dark' ? 'light' : 'dark')
  }, [theme])

  // Esc 回到工作台。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (!isHomeView(view)) navigate({ type: 'home' })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [view, navigate])

  const entries = useMemo(
    () => orderedTools.filter((tool) => filter === 'all' || tool.group === filter),
    [filter, orderedTools],
  )

  const activeTool = view.type === 'tool' ? toolById(view.id) : undefined
  const statusOverrides = homeStatuses
  const pageLabel =
    view.type === 'home'
      ? '工作台'
      : view.type === 'favorites'
        ? '收藏'
        : view.type === 'settings'
          ? '设置'
          : (activeTool?.name ?? '工具')

  return (
    <div className="app-root">
      <header className="titlebar">
        <span className="brandmark">
          <Icon name="logo" />
        </span>
        <span className="brand">方寸</span>
        <span className="title-divider" />
        <span className="title-page">{pageLabel}</span>
        <div className="titlebar-end">
          <button
            type="button"
            className="iconbtn titlebar-theme"
            title={theme.effective === 'dark' ? '切换到浅色' : '切换到深色'}
            aria-label={theme.effective === 'dark' ? '切换到浅色' : '切换到深色'}
            onClick={toggleTheme}
          >
            <Icon name={theme.effective === 'dark' ? 'sun' : 'moon'} />
          </button>
          <WindowControls />
        </div>
      </header>

      <div className="shell">
        <Sidebar
          view={view}
          tools={orderedTools}
          favoritesCount={favorites.length}
          onNavigate={navigate}
        />

        <section className="workspace">
          <div className="main-scroll" ref={scrollRef}>
            <main className="content">
              {view.type === 'settings' ? (
                <SettingsView
                  preference={theme.preference}
                  onPreferenceChange={theme.setPreference}
                  density={density}
                  onDensityChange={changeDensity}
                  product={product}
                />
              ) : activeTool ? (
                <ToolDetail
                  tool={activeTool}
                  favorite={favorites.includes(activeTool.id)}
                  onToggleFavorite={toggleFavorite}
                  onOpenTool={(id) => navigate({ type: 'tool', id })}
                />
              ) : view.type === 'favorites' ? (
                <LibraryView
                  tools={orderedTools}
                  entries={entries}
                  favorites={favorites}
                  filter={filter}
                  onFilterChange={setFilter}
                  onOpen={(id) => navigate({ type: 'tool', id })}
                  onToggleFavorite={toggleFavorite}
                  onReorder={reorderTools}
                  statusOverrides={statusOverrides}
                />
              ) : (
                <WorkbenchView
                  recent={recent}
                  onOpenTool={(id) => navigate({ type: 'tool', id })}
                  onOpenLibrary={() => navigate({ type: 'favorites' })}
                />
              )}
            </main>
          </div>

          <StatusBar toolCount={tools.length} favoritesCount={favorites.length} />
        </section>
      </div>
    </div>
  )
}
