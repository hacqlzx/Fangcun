/** 前端视图路由：只在工作台 / 收藏 / 工具 / 设置之间切换，不经过主进程。 */

import type { ToolId } from './catalog'

/** 工作台路由：只在前端的几个视图之间切换，后续接真实路由时替换这一层。 */
export type View =
  | { readonly type: 'home' }
  | { readonly type: 'favorites' }
  | { readonly type: 'tool'; readonly id: ToolId }
  | { readonly type: 'settings' }

/** 视图的稳定标识，用于切换时判断是否重置滚动位置。 */
export function viewKey(view: View): string {
  return view.type === 'tool' ? `tool:${view.id}` : view.type
}

/** 工作台与收藏页共用一个内容区，Esc 从其他视图回到这里。 */
export function isHomeView(view: View): boolean {
  return view.type === 'home' || view.type === 'favorites'
}
