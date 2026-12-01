/** 单张卡片的错误边界：卡片渲染失败只替换自己，不影响其他卡片。 */

import { Button, Icon } from '@fangcun/ui'
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface WidgetErrorBoundaryProps {
  readonly name: string
  readonly children: ReactNode
}

interface WidgetErrorBoundaryState {
  readonly failed: boolean
}

/** 卡片级错误边界；重试只重新挂载当前卡片。 */
export class WidgetErrorBoundary extends Component<
  WidgetErrorBoundaryProps,
  WidgetErrorBoundaryState
> {
  override state: WidgetErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): WidgetErrorBoundaryState {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[widget] ${this.props.name} 渲染失败`, error, info.componentStack)
  }

  private readonly retry = (): void => {
    this.setState({ failed: false })
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <section className="wb-card wb-widget-error">
        <div className="wb-widget-error-body">
          <strong>卡片加载失败</strong>
          <span>{this.props.name} 暂时不可用，其他卡片不受影响。</span>
          <Button size="sm" onClick={this.retry}>
            <Icon name="refresh" size={14} />
            重试
          </Button>
        </div>
      </section>
    )
  }
}
