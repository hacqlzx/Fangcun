/** 标题栏窗口按钮：最小化 / 最大化 / 关闭到托盘，状态经 preload 桥与主进程同步。 */

import { useEffect, useState } from 'react'
import { Icon } from './icons'

/**
 * 自绘窗口按钮：系统 caption 按钮在浅色标题栏上几乎没有 hover 反馈，
 * 这里统一给出 hover / pressed 状态，并跟随窗口激活态变灰。
 */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false)
  const [active, setActive] = useState(true)

  useEffect(() => window.fangcun.windowControls.onMaximizedChange(setMaximized), [])

  useEffect(() => {
    const onFocus = () => setActive(true)
    const onBlur = () => setActive(false)
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const controls = window.fangcun.windowControls

  return (
    <div className="window-controls" data-active={active}>
      <button
        type="button"
        className="window-control"
        aria-label="最小化"
        title="最小化"
        onClick={() => void controls.minimize()}
      >
        <Icon name="minus" />
      </button>
      <button
        type="button"
        className="window-control"
        aria-label={maximized ? '向下还原' : '最大化'}
        title={maximized ? '向下还原' : '最大化'}
        onClick={() => {
          void controls.toggleMaximize().then(setMaximized)
        }}
      >
        <Icon name={maximized ? 'restore' : 'maximize'} />
      </button>
      <button
        type="button"
        className="window-control window-control-close"
        aria-label="关闭"
        title="关闭到托盘"
        onClick={() => void controls.close()}
      >
        <Icon name="close" />
      </button>
    </div>
  )
}
