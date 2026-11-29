/** 收藏页壁纸状态：与工作台卡片共用轮询与文案。 */

import type { WidgetStatus } from '@fangcun/contracts'
import { wallpaperStatus } from './format'
import { useWallpaperOverview } from './use-wallpaper-overview'

export function useWidgetStatus(active: boolean): WidgetStatus | null {
  const { state } = useWallpaperOverview(active)
  if (!active) return null
  return wallpaperStatus(state)
}
