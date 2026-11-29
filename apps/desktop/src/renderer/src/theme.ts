/**
 * 主题偏好：读取、持久化并订阅系统深浅变化。
 * 首帧之前由 initTheme 写入 <html data-theme>，避免启动闪烁。
 */

import { useCallback, useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'
export type EffectiveTheme = 'light' | 'dark'

const STORAGE_KEY = 'fangcun-theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')

/** 读取用户选择；localStorage 在 file:// 下可能不可用，失败就回落到跟随系统。 */
export function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  } catch {
    // 忽略：按默认值走。
  }
  return 'system'
}

/** 把用户偏好解析成实际主题；system 跟随系统深浅。 */
export function effectiveTheme(preference: ThemePreference): EffectiveTheme {
  if (preference === 'system') return media.matches ? 'dark' : 'light'
  return preference
}

/** 首帧之前就把主题写到 <html>，避免启动时闪一下浅色。 */
export function initTheme(): void {
  document.documentElement.dataset.theme = effectiveTheme(readPreference())
}

/** 提供主题偏好与实际主题，并把变化同步到 <html data-theme>。 */
export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(readPreference)
  const [systemDark, setSystemDark] = useState(media.matches)

  useEffect(() => {
    const onChange = () => setSystemDark(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const effective: EffectiveTheme =
    preference === 'system' ? (systemDark ? 'dark' : 'light') : preference

  useEffect(() => {
    document.documentElement.dataset.theme = effective
  }, [effective])

  const setPreference = useCallback((value: ThemePreference) => {
    setPreferenceState(value)
    try {
      localStorage.setItem(STORAGE_KEY, value)
    } catch {
      // 忽略：本次会话仍然生效。
    }
  }, [])

  return { preference, effective, setPreference }
}
