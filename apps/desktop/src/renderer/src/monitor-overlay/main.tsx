/** 系统监控悬浮窗入口：只挂载功能包提供的悬浮视图。 */

import { createRoot } from 'react-dom/client'
import '@fangcun/ui/styles.css'
import '@fangcun/monitor/window/styles.css'
import { MonitorOverlay } from '@fangcun/monitor/window'

const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 容器')

createRoot(container).render(<MonitorOverlay />)
