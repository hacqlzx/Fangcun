/** 手机投屏独立窗口入口：只挂载手机功能包提供的投屏视图。 */

import { createRoot } from 'react-dom/client'
import '@fangcun/ui/styles.css'
import '@fangcun/phone/ui/styles.css'
import '@fangcun/phone/window/styles.css'
import { MirrorWindow } from '@fangcun/phone/window'

const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 容器')

createRoot(container).render(<MirrorWindow />)
