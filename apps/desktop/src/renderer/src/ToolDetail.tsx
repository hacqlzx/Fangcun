/** 工具详情页：按生成表动态加载功能包页面，未打包的工具显示占位，渲染错误就地兜底。 */

import type { ToolId as ContractToolId } from '@fangcun/contracts'
import { FeatureRuntimeProvider } from '@fangcun/plugin-sdk/renderer'
import { Button } from '@fangcun/ui'
import { Suspense } from 'react'
import type { ToolEntry, ToolId } from './catalog'
import { ToolErrorBoundary } from './ErrorBoundary'
import { Icon } from './icons'
import { MissingFeature } from './MissingFeature'
import { toolPages } from './tool-pages.generated'

interface ToolDetailProps {
  readonly tool: ToolEntry
  readonly favorite: boolean
  readonly onToggleFavorite: (id: ToolId) => void
  readonly onOpenTool: (id: ToolId) => void
}

/** 渲染当前工具的页头、收藏按钮与功能包页面；页面通过 Suspense 懒加载。 */
export function ToolDetail({ tool, favorite, onToggleFavorite, onOpenTool }: ToolDetailProps) {
  const Page = tool.available ? toolPages[tool.id as ContractToolId] : undefined
  return (
    <>
      <header className="detail-head">
        <span className={`tool-icon tone-${tool.tone}`}>
          <Icon name={tool.icon} />
        </span>
        <div className="detail-copy">
          <h1>{tool.name}</h1>
          <p>{tool.desc}</p>
        </div>
        <Button
          className="detail-favorite"
          aria-pressed={favorite}
          aria-label={`${tool.name}，收藏`}
          onClick={() => onToggleFavorite(tool.id)}
        >
          <Icon name="star" />
          {favorite ? '已收藏' : '收藏'}
        </Button>
      </header>
      <ToolErrorBoundary toolName={tool.name}>
        <Suspense fallback={<p className="tool-loading">正在加载…</p>}>
          {Page === undefined ? (
            <MissingFeature tool={tool} />
          ) : (
            <FeatureRuntimeProvider featureId={tool.id}>
              <Page onOpenTool={onOpenTool} />
            </FeatureRuntimeProvider>
          )}
        </Suspense>
      </ToolErrorBoundary>
    </>
  )
}
