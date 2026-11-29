/** 主窗口渲染入口：先落定主题与密度，再挂载功能运行时与根组件。 */

import { FeatureRuntimeProvider } from '@fangcun/plugin-sdk/renderer'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fangcun/ui/styles.css'
import './app.css'
import '@fangcun/ui/widget.css'
import { App } from './App'
import { applyDensity, readDensity } from './storage'
import { initTheme } from './theme'

const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 容器')

// 首帧之前落定主题与密度，避免启动时闪一下默认外观。
initTheme()
applyDensity(readDensity())

createRoot(container).render(
  <StrictMode>
    <FeatureRuntimeProvider featureId="core">
      <App />
    </FeatureRuntimeProvider>
  </StrictMode>,
)
