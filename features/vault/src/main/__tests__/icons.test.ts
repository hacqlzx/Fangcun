import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseIconUrl, sniffImageMime, VaultIconService } from '../icons'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1ZkAAAAASUVORK5CYII=',
  'base64',
)

let server: Server | null = null
let dir: string | null = null

afterEach(async () => {
  if (server !== null) {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server?.close(() => resolve()))
    server = null
  }
  if (dir !== null) {
    await rm(dir, { recursive: true, force: true })
    dir = null
  }
})

async function start(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<string> {
  server = createServer(handler)
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('服务未监听')
  return `http://127.0.0.1:${address.port}`
}

async function cacheDir(): Promise<string> {
  dir = await mkdtemp(join(tmpdir(), 'vault-icons-'))
  return dir
}

describe('parseIconUrl', () => {
  it('只接受 http / https，没写协议时补 https', () => {
    expect(parseIconUrl('github.com')?.host).toBe('github.com')
    expect(parseIconUrl('http://10.0.0.8:5000')?.host).toBe('10.0.0.8:5000')
    expect(parseIconUrl('ftp://example.com')).toBeNull()
    expect(parseIconUrl('')).toBeNull()
  })
})

describe('sniffImageMime', () => {
  it('识别 PNG / ICO / SVG，拒绝 HTML', () => {
    expect(sniffImageMime(PNG, '')).toBe('image/png')
    expect(sniffImageMime(Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01]), '')).toBe('image/x-icon')
    expect(sniffImageMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), '')).toBe(
      'image/svg+xml',
    )
    expect(sniffImageMime(Buffer.from('<html>not found</html>'), 'text/html')).toBeNull()
  })
})

describe('VaultIconService', () => {
  it('抓取 /favicon.ico 并缓存，第二次不重复请求', async () => {
    let hits = 0
    const base = await start((request, response) => {
      if (request.url === '/favicon.ico') {
        hits += 1
        response.writeHead(200, { 'content-type': 'image/png' })
        response.end(PNG)
        return
      }
      response.writeHead(404)
      response.end()
    })
    const service = new VaultIconService(await cacheDir())

    const first = await service.get(base)
    expect(first.dataUrl).toMatch(/^data:image\/png;base64,/)
    expect(hits).toBe(1)

    const second = await service.get(base)
    expect(second.dataUrl).toBe(first.dataUrl)
    expect(hits).toBe(1)
  })

  it('没有 /favicon.ico 时读取页面的 link rel=icon', async () => {
    const base = await start((request, response) => {
      if (request.url === '/favicon.ico') {
        response.writeHead(404)
        response.end()
        return
      }
      if (request.url === '/') {
        response.writeHead(200, { 'content-type': 'text/html' })
        response.end('<html><head><link rel="icon" href="/icon.png"></head></html>')
        return
      }
      if (request.url === '/icon.png') {
        response.writeHead(200, { 'content-type': 'image/png' })
        response.end(PNG)
        return
      }
      response.writeHead(404)
      response.end()
    })
    const service = new VaultIconService(await cacheDir())
    const result = await service.get(base)
    expect(result.dataUrl).toMatch(/^data:image\/png;base64,/)
  })

  it('没有可用图标时返回 null，并在重试窗口内不再抓取', async () => {
    let hits = 0
    const base = await start((_request, response) => {
      hits += 1
      response.writeHead(404)
      response.end()
    })
    const service = new VaultIconService(await cacheDir())
    expect((await service.get(base)).dataUrl).toBeNull()
    const afterFirst = hits
    expect((await service.get(base)).dataUrl).toBeNull()
    expect(hits).toBe(afterFirst)
  })
})
