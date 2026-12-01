/** 网站图标：进入视口后才向主进程请求，主机级缓存避免同一站点重复抓取。 */

import {
  type VaultItemKind,
  vaultChannels,
  vaultIconInputSchema,
  vaultIconResultSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { useEffect, useRef, useState } from 'react'
import { VaultIcon, type VaultIconName } from './icons'

const cache = new Map<string, string | null>()
const pending = new Map<string, Promise<string | null>>()

function hostOf(url: string): string | null {
  const value = url.trim()
  if (value === '') return null
  try {
    const parsed = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`)
    return parsed.host === '' ? null : parsed.host
  } catch {
    return null
  }
}

function loadIcon(url: string): Promise<string | null> {
  const host = hostOf(url)
  if (host === null) return Promise.resolve(null)
  const cached = cache.get(host)
  if (cached !== undefined) return Promise.resolve(cached)
  const existing = pending.get(host)
  if (existing !== undefined) return existing

  const task = call(
    vaultChannels.icon,
    { request: vaultIconInputSchema, response: vaultIconResultSchema },
    { url },
  )
    .then((result) => {
      cache.set(host, result.dataUrl)
      return result.dataUrl
    })
    .catch(() => {
      cache.set(host, null)
      return null
    })
    .finally(() => pending.delete(host))
  pending.set(host, task)
  return task
}

export interface FaviconProps {
  readonly url: string
  readonly kind: VaultItemKind
  readonly size?: number
}

/** 列表与详情共用：网站按视口懒加载 favicon；服务器 / 笔记直接显示类型图标。 */
export function Favicon({ url, kind, size = 16 }: FaviconProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    if (kind !== 'login' || url === '') {
      setSrc(null)
      return
    }
    const host = hostOf(url)
    if (host === null) {
      setSrc(null)
      return
    }
    const cached = cache.get(host)
    if (cached !== undefined) {
      setSrc(cached)
      return
    }

    const element = ref.current
    if (element === null) return
    let cancelled = false
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        void loadIcon(url).then((value) => {
          if (!cancelled) setSrc(value)
        })
      },
      { rootMargin: '80px' },
    )
    observer.observe(element)
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [url, kind])

  const fallback: VaultIconName = kind === 'server' ? 'server' : kind === 'note' ? 'note' : 'globe'

  return (
    <span ref={ref} className="vault-favicon">
      {src === null ? (
        <VaultIcon name={fallback} size={size} />
      ) : (
        <img src={src} width={size} height={size} alt="" loading="lazy" draggable={false} />
      )}
    </span>
  )
}
