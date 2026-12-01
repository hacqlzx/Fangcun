/**
 * 网站图标：直接访问条目网址的 /favicon.ico，失败时读取页面 <link rel="icon">；
 * 结果按主机缓存到本机 30 天，不经过第三方图标服务。列表只在图标进入视口时才请求。
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { VaultIconResult } from '@fangcun/contracts'

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Fangcun/0.1'
const MAX_ICON_BYTES = 512 * 1024
const MAX_PAGE_BYTES = 512 * 1024
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000
const RETRY_AFTER_MS = 10 * 60 * 1000
const CONCURRENCY = 4

interface CachedIcon {
  readonly Mime: string
  readonly Data: string
  readonly FetchedAt: string
}

interface FetchedIcon {
  readonly mime: string
  readonly buffer: Buffer
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const JPEG = Buffer.from([0xff, 0xd8, 0xff])
const GIF = Buffer.from([0x47, 0x49, 0x46])
const ICO = Buffer.from([0x00, 0x00, 0x01, 0x00])
const BMP = Buffer.from([0x42, 0x4d])

/** 只接受 http / https；没有写协议时按 https 处理。 */
export function parseIconUrl(input: string): URL | null {
  const value = input.trim()
  if (value === '') return null
  try {
    const parsed = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null
  } catch {
    return null
  }
}

/** 同一主机共用一个缓存文件；hash 避免端口或特殊字符进入文件名。 */
export function iconCacheFile(dir: string, host: string): string {
  const hash = createHash('sha256').update(host).digest('hex').slice(0, 20)
  return join(dir, `${hash}.json`)
}

/** 根据响应类型与文件头判断图片类型；HTML 404 页不会被当成图标。 */
export function sniffImageMime(buffer: Buffer, contentType: string): string | null {
  const declared = contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  if (declared.startsWith('image/')) return declared
  if (buffer.length >= PNG.length && buffer.subarray(0, PNG.length).equals(PNG)) return 'image/png'
  if (buffer.length >= JPEG.length && buffer.subarray(0, JPEG.length).equals(JPEG))
    return 'image/jpeg'
  if (buffer.length >= GIF.length && buffer.subarray(0, GIF.length).equals(GIF)) return 'image/gif'
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  if (buffer.length >= ICO.length && buffer.subarray(0, ICO.length).equals(ICO))
    return 'image/x-icon'
  if (buffer.length >= BMP.length && buffer.subarray(0, BMP.length).equals(BMP)) return 'image/bmp'
  const head = buffer.subarray(0, 256).toString('utf8').trim().toLowerCase()
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    return 'image/svg+xml'
  }
  return null
}

function iconHref(html: string): string | null {
  const links = html.match(/<link\b[^>]*>/gi) ?? []
  for (const link of links) {
    if (!/\brel\s*=\s*["']?[^"'>]*icon/i.test(link)) continue
    const href = link.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i)
    const value = href?.[1] ?? href?.[2] ?? href?.[3]
    if (value !== undefined && !value.startsWith('data:')) return value
  }
  return null
}

/** 图标服务：内存 + 磁盘缓存、同主机去重与最多 4 个并发抓取。 */
export class VaultIconService {
  private readonly memory = new Map<string, { dataUrl: string | null; at: number }>()
  private readonly pending = new Map<string, Promise<string | null>>()
  private readonly failures = new Map<string, number>()
  private readonly queue: Array<() => void> = []
  private active = 0

  constructor(
    private readonly dir: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async get(url: string): Promise<VaultIconResult> {
    const parsed = parseIconUrl(url)
    if (parsed === null) return { dataUrl: null }

    const host = parsed.host
    const cached = this.memory.get(host)
    if (cached !== undefined && this.now() - cached.at < CACHE_TTL_MS) {
      return { dataUrl: cached.dataUrl }
    }
    const failedAt = this.failures.get(host)
    if (failedAt !== undefined && this.now() - failedAt < RETRY_AFTER_MS) {
      return { dataUrl: null }
    }
    const pending = this.pending.get(host)
    if (pending !== undefined) return { dataUrl: await pending }

    const task = this.enqueue(() => this.load(host, parsed))
    this.pending.set(host, task)
    try {
      return { dataUrl: await task }
    } finally {
      this.pending.delete(host)
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        this.active += 1
        void task()
          .then(resolve, reject)
          .finally(() => {
            this.active -= 1
            const next = this.queue.shift()
            if (next !== undefined) next()
          })
      }
      if (this.active < CONCURRENCY) run()
      else this.queue.push(run)
    })
  }

  private async load(host: string, parsed: URL): Promise<string | null> {
    const disk = await this.readCache(host)
    if (disk !== null && this.now() - Date.parse(disk.FetchedAt) < CACHE_TTL_MS) {
      const dataUrl = `data:${disk.Mime};base64,${disk.Data}`
      this.memory.set(host, { dataUrl, at: Date.parse(disk.FetchedAt) })
      return dataUrl
    }

    const fetched = await this.fetchIcon(parsed)
    if (fetched === null) {
      this.failures.set(host, this.now())
      const stale = disk === null ? null : `data:${disk.Mime};base64,${disk.Data}`
      if (stale !== null) this.memory.set(host, { dataUrl: stale, at: this.now() })
      return stale
    }

    const dataUrl = `data:${fetched.mime};base64,${fetched.buffer.toString('base64')}`
    await this.writeCache(host, fetched)
    this.memory.set(host, { dataUrl, at: this.now() })
    this.failures.delete(host)
    return dataUrl
  }

  private async fetchIcon(parsed: URL): Promise<FetchedIcon | null> {
    const alternate =
      parsed.protocol === 'https:'
        ? `http://${parsed.host}/favicon.ico`
        : `https://${parsed.host}/favicon.ico`
    for (const candidate of [`${parsed.origin}/favicon.ico`, alternate]) {
      const icon = await this.fetchBinary(candidate)
      if (icon !== null) return icon
    }

    const page = await this.fetchText(`${parsed.origin}/`)
    if (page === null) return null
    const href = iconHref(page)
    if (href === null) return null
    try {
      return await this.fetchBinary(new URL(href, parsed.origin).toString())
    } catch {
      return null
    }
  }

  private signal(): { signal: AbortSignal; done: () => void } {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    return { signal: controller.signal, done: () => clearTimeout(timer) }
  }

  private async fetchBinary(url: string): Promise<FetchedIcon | null> {
    const { signal, done } = this.signal()
    try {
      const response = await this.fetchImpl(url, {
        redirect: 'follow',
        signal,
        headers: { 'user-agent': USER_AGENT, accept: 'image/*,*/*;q=0.8' },
      })
      if (!response.ok) return null
      const length = Number(response.headers.get('content-length') ?? '0')
      if (Number.isFinite(length) && length > MAX_ICON_BYTES) return null
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length === 0 || buffer.length > MAX_ICON_BYTES) return null
      const mime = sniffImageMime(buffer, response.headers.get('content-type') ?? '')
      return mime === null ? null : { mime, buffer }
    } catch {
      return null
    } finally {
      done()
    }
  }

  private async fetchText(url: string): Promise<string | null> {
    const { signal, done } = this.signal()
    try {
      const response = await this.fetchImpl(url, {
        redirect: 'follow',
        signal,
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
      })
      if (!response.ok) return null
      const length = Number(response.headers.get('content-length') ?? '0')
      if (Number.isFinite(length) && length > MAX_PAGE_BYTES) return null
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length > MAX_PAGE_BYTES) return null
      return buffer.toString('utf8')
    } catch {
      return null
    } finally {
      done()
    }
  }

  private async readCache(host: string): Promise<CachedIcon | null> {
    try {
      const raw = await readFile(iconCacheFile(this.dir, host), 'utf8')
      const parsed = JSON.parse(raw) as Partial<CachedIcon>
      if (
        typeof parsed.Mime !== 'string' ||
        typeof parsed.Data !== 'string' ||
        typeof parsed.FetchedAt !== 'string'
      ) {
        return null
      }
      return { Mime: parsed.Mime, Data: parsed.Data, FetchedAt: parsed.FetchedAt }
    } catch {
      return null
    }
  }

  private async writeCache(host: string, icon: FetchedIcon): Promise<void> {
    try {
      await mkdir(this.dir, { recursive: true })
      const payload: CachedIcon = {
        Mime: icon.mime,
        Data: icon.buffer.toString('base64'),
        FetchedAt: new Date(this.now()).toISOString(),
      }
      await writeFile(iconCacheFile(this.dir, host), `${JSON.stringify(payload)}\n`, 'utf8')
    } catch {
      // 缓存写失败不影响本次图标返回。
    }
  }
}
