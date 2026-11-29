/** 笔记页的基础 hooks。 */

import { useEffect, useState } from 'react'
import type { NotesTheme } from '../shared/model'

function readTheme(): NotesTheme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

/** 跟随外壳的 data-theme 切换编辑器明暗主题。 */
export function useNotesTheme(): NotesTheme {
  const [theme, setTheme] = useState<NotesTheme>(readTheme)

  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(readTheme()))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
    return () => observer.disconnect()
  }, [])

  return theme
}
