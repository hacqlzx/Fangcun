/**
 * preload 桥接 API 的类型契约：渲染进程通过 `window.fangcun` 访问窗口控制、导航与 IPC 桥。
 */

import type { NavTarget } from './navigation'
import type { ProductInfo } from './product'

/** 标题栏自绘的最小化 / 最大化 / 关闭。 */
export interface WindowControlsApi {
  readonly minimize: () => Promise<void>
  readonly toggleMaximize: () => Promise<boolean>
  readonly close: () => Promise<void>
  /** 订阅最大化状态变化，返回取消订阅的函数。 */
  readonly onMaximizedChange: (listener: (maximized: boolean) => void) => () => void
}

/** 托盘等主进程入口请求渲染进程切换页面。 */
export interface NavigationApi {
  readonly onNavigate: (listener: (target: NavTarget) => void) => () => void
}

/**
 * 功能包与主进程之间的薄桥：只透传通道与载荷，不做校验。
 * 类型与校验由 `@fangcun/contracts` 的契约配合 `@fangcun/ipc/renderer` 完成。
 */
export interface BridgeApi {
  readonly invoke: (channel: string, payload?: unknown) => Promise<unknown>
  /** 单向通知（高频输入、光标事件用），不等待主进程返回值。 */
  readonly send: (channel: string, payload?: unknown) => void
  readonly subscribe: (channel: string, listener: (payload: unknown) => void) => () => void
  /**
   * 拖入文件的本地路径：桌面端 preload 用 webUtils 换取，Web 端不提供。
   * 调用方拿不到路径时应提示用户从资源管理器拖入，而不是退回文件名。
   */
  readonly filePath?: (file: File) => string
}

/** preload 暴露给渲染进程的唯一入口，挂在 window.fangcun 上。 */
export interface FangcunApi {
  readonly product: () => Promise<ProductInfo>
  readonly windowControls: WindowControlsApi
  readonly navigation: NavigationApi
  readonly bridge: BridgeApi
}

declare global {
  interface Window {
    readonly fangcun: FangcunApi
  }
}
