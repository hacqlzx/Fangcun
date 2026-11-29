/** 主窗口底部状态栏：显示本机工具数与收藏数。 */

export interface StatusBarProps {
  readonly toolCount: number
  readonly favoritesCount: number
}

/** 状态栏：本机工具数量与收藏数量；版本信息留在设置-关于。 */
export function StatusBar({ toolCount, favoritesCount }: StatusBarProps) {
  return (
    <footer className="statusbar">
      <div className="sb-left">
        <span className="sb-dot" aria-hidden="true" />
        <span>本机 · {toolCount} 个工具</span>
      </div>
      <div className="sb-right">
        <span>收藏 {favoritesCount} 个</span>
      </div>
    </footer>
  )
}
