/** 浏览器端渲染入口：先注入桥接与主题，再挂载根组件。 */

import { setRendererBridge } from '@fangcun/ipc/renderer'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fangcun/ui/styles.css'
import './styles.css'
import { App } from './App'
import { webBridge } from './bridge'
import { initWebTheme } from './theme'

setRendererBridge(webBridge)
initWebTheme()

const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 容器')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
