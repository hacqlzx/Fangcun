/** Web 端功能页错误边界：单页渲染失败时保留外壳与导航。 */

import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  readonly children: ReactNode
}

interface State {
  readonly error: Error | null
}

/** 捕获功能页渲染异常，避免整个浏览器端白屏。 */
export class WebErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[web] 功能页渲染失败', error, info.componentStack)
  }

  override render(): ReactNode {
    if (this.state.error !== null) {
      return (
        <div className="web-error">
          <h2>页面渲染失败</h2>
          <p>{this.state.error.message}</p>
        </div>
      )
    }
    return this.props.children
  }
}
