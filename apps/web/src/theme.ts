/** 浏览器端主题：跟随系统深浅，允许手动切换并持久化。 */

import { useCallback, useEffect, useState } from 'react'

export type WebTheme = 'light' | 'dark'

const STORAGE_KEY = 'fangcun-web-theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')

function readStored(): WebTheme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

function apply(theme: WebTheme): void {
  document.documentElement.dataset.theme = theme
}

/** 首帧之前落定主题，避免启动时闪一下默认外观。 */
export function initWebTheme(): void {
  apply(readStored() ?? (media.matches ? 'dark' : 'light'))
}

/** 提供当前主题与切换函数。 */
export function useWebTheme() {
  const [override, setOverride] = useState<WebTheme | null>(readStored)
  const [systemDark, setSystemDark] = useState(media.matches)

  useEffect(() => {
    const onChange = () => setSystemDark(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const effective: WebTheme = override ?? (systemDark ? 'dark' : 'light')

  useEffect(() => {
    apply(effective)
  }, [effective])

  const toggle = useCallback(() => {
    setOverride((current) => {
      const next = (current ?? (media.matches ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // 忽略：本次会话仍然生效。
      }
      return next
    })
  }, [])

  return { effective, toggle }
}
