/** 阅读器独立窗口入口：按 URL 参数或本地主题偏好确定首帧主题后再挂载视图。 */

import { createRoot } from 'react-dom/client'
import '@fangcun/ui/styles.css'
import '@fangcun/reader/ui/styles.css'
import '@fangcun/reader/window/styles.css'
import { ReaderWindow } from '@fangcun/reader/window'

function effectiveTheme(): 'light' | 'dark' {
  const query = new URLSearchParams(window.location.search).get('theme')
  if (query === 'light' || query === 'dark') return query

  let preference: 'system' | 'light' | 'dark' = 'system'
  try {
    const stored = localStorage.getItem('fangcun-theme')
    if (stored === 'light' || stored === 'dark' || stored === 'system') preference = stored
  } catch {
    // localStorage 不可用时跟随系统。
  }
  if (preference === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return preference
}

document.documentElement.dataset.theme = effectiveTheme()

const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 容器')

createRoot(container).render(<ReaderWindow />)
