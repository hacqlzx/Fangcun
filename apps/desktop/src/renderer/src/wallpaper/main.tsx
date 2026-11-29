/** 壁纸独立窗口入口：只挂载壁纸功能包的展示视图。 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fangcun/wallpaper/window/styles.css'
import { WallpaperView } from '@fangcun/wallpaper/window'

const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 容器')

createRoot(container).render(
  <StrictMode>
    <WallpaperView />
  </StrictMode>,
)
