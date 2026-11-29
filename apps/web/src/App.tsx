/** 浏览器端外壳：按启用清单渲染工具导航与功能页。 */

import { type ToolId, toolCatalog, toolGroups } from '@fangcun/contracts'
import { FeatureRuntimeProvider } from '@fangcun/plugin-sdk/renderer'
import { Suspense, useCallback, useEffect, useState } from 'react'
import { WebErrorBoundary } from './ErrorBoundary'
import { webToolIds } from './generated/features.generated'
import { toolPages } from './generated/tool-pages.generated'
import { useWebTheme } from './theme'

interface NavTool {
  readonly id: ToolId
  readonly name: string
  readonly desc: string
  readonly group: string
}

interface NavGroup {
  readonly id: string
  readonly name: string
  readonly tools: readonly NavTool[]
}

/** 从地址栏解析当前工具；未启用或格式不合法时回到欢迎页。 */
function readToolFromHash(): ToolId | null {
  const match = /^#\/tool\/([a-z0-9-]+)$/.exec(window.location.hash)
  return webToolIds.find((id) => id === match?.[1]) ?? null
}

/** 当前启用清单按分组整理，空分组不渲染。 */
function navGroups(): readonly NavGroup[] {
  return toolGroups
    .map((group) => ({
      id: group.id,
      name: group.name,
      tools: webToolIds
        .map((id) => ({ ...toolCatalog[id], id }))
        .filter((tool) => tool.group === group.id),
    }))
    .filter((group) => group.tools.length > 0)
}

/** 浏览器端根组件：左侧工具导航，右侧渲染当前功能页。 */
export function App() {
  const [active, setActive] = useState<ToolId | null>(readToolFromHash)
  const { effective, toggle } = useWebTheme()
  const groups = navGroups()

  useEffect(() => {
    const onHashChange = () => setActive(readToolFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    const entry = active === null ? undefined : toolCatalog[active]
    document.title = entry === undefined ? '方寸 · 浏览器端' : `${entry.name} · 方寸`
  }, [active])

  const openTool = useCallback((id: ToolId) => {
    window.location.hash = `#/tool/${id}`
    setActive(id)
  }, [])

  const Page = active === null ? undefined : toolPages[active]

  return (
    <div className="web-shell">
      <aside className="web-sidebar">
        <header className="web-brand">
          <span className="web-brand-mark">方</span>
          <span className="web-brand-text">
            <strong>方寸</strong>
            <small>浏览器端</small>
          </span>
        </header>

        <nav className="web-nav" aria-label="工具">
          {groups.map((group) => (
            <section key={group.id} className="web-nav-group">
              <h2>{group.name}</h2>
              {group.tools.map((tool) => (
                <a
                  key={tool.id}
                  className={
                    tool.id === active ? 'web-nav-item web-nav-item-active' : 'web-nav-item'
                  }
                  href={`#/tool/${tool.id}`}
                  aria-current={tool.id === active ? 'page' : undefined}
                >
                  <span>{tool.name}</span>
                  <small>{tool.desc}</small>
                </a>
              ))}
            </section>
          ))}
        </nav>

        <footer className="web-foot">
          <span>{webToolIds.length} 个可用工具</span>
          <button type="button" className="web-theme" onClick={toggle}>
            {effective === 'dark' ? '切到浅色' : '切到深色'}
          </button>
        </footer>
      </aside>

      <main className="web-main">
        {active === null || Page === undefined ? (
          <div className="web-welcome">
            <h1>方寸 · 浏览器端</h1>
            <p>当前构建启用了 {webToolIds.length} 个功能，选择左侧工具开始使用。</p>
            <p className="web-hint">服务器、手机控制、壁纸与阅读器等桌面专属能力仍保留在桌面端。</p>
          </div>
        ) : (
          <FeatureRuntimeProvider featureId={active}>
            <WebErrorBoundary>
              <Suspense fallback={<p className="web-loading">正在加载…</p>}>
                <Page onOpenTool={openTool} />
              </Suspense>
            </WebErrorBoundary>
          </FeatureRuntimeProvider>
        )}
      </main>
    </div>
  )
}
