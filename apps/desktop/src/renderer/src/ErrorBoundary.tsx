/** 工具页错误边界：单个功能包渲染失败时只替换该页内容，不影响其他工具。 */

import { Button, Icon } from '@fangcun/ui'
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ToolErrorBoundaryProps {
  readonly toolName: string
  readonly children: ReactNode
}

interface ToolErrorBoundaryState {
  readonly failed: boolean
}

/** 单个工具的渲染错误只影响该工具页，不把整个主窗带下去。 */
export class ToolErrorBoundary extends Component<ToolErrorBoundaryProps, ToolErrorBoundaryState> {
  override state: ToolErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ToolErrorBoundaryState {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[tool] ${this.props.toolName} 渲染失败`, error, info.componentStack)
  }

  private readonly retry = (): void => {
    this.setState({ failed: false })
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <section className="empty-state">
        <h2>{this.props.toolName}暂时不可用</h2>
        <p>页面渲染时出错，其他工具不受影响。可以重试，或查看主进程日志。</p>
        <Button onClick={this.retry}>
          <Icon name="refresh" size={16} />
          重试
        </Button>
      </section>
    )
  }
}
