/** 阅读器页的本机存储：不可用时降级为仅本次会话有效，不影响当前阅读。 */

export function remember(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // localStorage 不可用时只影响下次恢复，不影响本次阅读。
  }
}

export function storedValue(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
