import { promises as fs } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { transferLimitValues } from '@fangcun/contracts'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionAuth } from '../auth'
import type { LanAddress } from '../paths'
import { TransferServer } from '../server'

const address: LanAddress = {
  address: '127.0.0.1',
  interfaceName: 'test',
  prefixLength: 8,
  label: 'test · 127.0.0.1',
  preferred: true,
}

let server: TransferServer
let auth: SessionAuth
let dir: string
let base: string

beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'fangcun-transfer-'))
  auth = new SessionAuth()
  server = new TransferServer({
    auth,
    addresses: () => [address],
    selectedAddress: () => address.address,
    saveDir: () => dir,
    deviceName: 'test-pc',
    limits: { ...transferLimitValues },
    startedAt: Date.now(),
    expiresAt: () => Date.now() + 3_600_000,
    hooks: {
      onActivity: () => undefined,
      onStateChanged: () => undefined,
      onProgress: () => undefined,
      onError: () => undefined,
    },
  })
  await server.start()
  const port = server.info?.port
  if (port === undefined) throw new Error('服务未监听')
  base = `http://127.0.0.1:${port}`
})

afterEach(async () => {
  await server.stop()
  await fs.rm(dir, { recursive: true, force: true })
})

function sessionCookie(): string {
  return `fc_transfer=${auth.token}`
}

interface RequestInitWithHeaders {
  readonly method?: string
  readonly headers?: Record<string, string>
  readonly body?: string | Uint8Array
}

async function api(path: string, init: RequestInitWithHeaders = {}): Promise<Response> {
  const requestInit: RequestInit = {
    method: init.method ?? 'GET',
    headers: {
      'X-FC-Request': '1',
      cookie: sessionCookie(),
      ...(init.headers ?? {}),
    },
    ...(init.body === undefined ? {} : { body: init.body as unknown as BodyInit }),
  }
  return fetch(`${base}${path}`, requestInit)
}

function setCookies(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] }
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie()
  const value = headers.get('set-cookie')
  return value === null ? [] : [value]
}

async function createUpload(
  name: string,
  size: number,
): Promise<{ uploadId: string; name: string }> {
  const response = await api('/api/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, size }),
  })
  expect(response.status).toBe(200)
  return (await response.json()) as { uploadId: string; name: string }
}

async function putChunk(uploadId: string, offset: number, data: Uint8Array): Promise<Response> {
  return api(`/api/uploads/${uploadId}?offset=${offset}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: data,
  })
}

function rawGet(path: string, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = new URL(base)
    const req = request(
      {
        hostname: url.hostname,
        port: url.port,
        path,
        headers: { Host: host },
      },
      (response) => {
        response.resume()
        resolve(response.statusCode ?? 0)
      },
    )
    req.on('error', reject)
    req.end()
  })
}

describe('TransferServer 认证与静态页', () => {
  it('未登录访问 session 返回 401，令牌登录后可用', async () => {
    const page = await fetch(`${base}/`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('方寸快传')

    const unauthorized = await fetch(`${base}/api/session`)
    expect(unauthorized.status).toBe(401)

    const login = await fetch(`${base}/s/${auth.token}`, { redirect: 'manual' })
    expect(login.status).toBe(302)
    const cookie = setCookies(login)
      .find((value) => value.startsWith('fc_transfer='))
      ?.split(';')[0]
    expect(cookie).toBeTruthy()

    const session = await fetch(`${base}/api/session`, {
      headers: { cookie: cookie ?? '' },
    })
    expect(session.status).toBe(200)
    const body = (await session.json()) as { deviceName: string; texts: unknown[] }
    expect(body.deviceName).toBe('test-pc')
    expect(body.texts).toEqual([])
  })

  it('写请求缺少自定义头返回 403', async () => {
    const response = await fetch(`${base}/api/text`, {
      method: 'POST',
      headers: { cookie: sessionCookie(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'hi' }),
    })
    expect(response.status).toBe(403)
  })

  it('错误访问码被拒绝', async () => {
    const wrong = auth.accessCode === '000000' ? '111111' : '000000'
    const response = await fetch(`${base}/api/auth/code`, {
      method: 'POST',
      headers: { 'X-FC-Request': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: wrong }),
    })
    expect([401, 429]).toContain(response.status)
  })

  it('正确访问码换取会话，错误令牌返回 404', async () => {
    const login = await fetch(`${base}/api/auth/code`, {
      method: 'POST',
      headers: { 'X-FC-Request': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: auth.accessCode }),
    })
    expect(login.status).toBe(204)
    const cookie = setCookies(login)
      .find((value) => value.startsWith('fc_transfer='))
      ?.split(';')[0]
    expect(cookie).toBeTruthy()
    const session = await fetch(`${base}/api/session`, {
      headers: { cookie: cookie ?? '' },
    })
    expect(session.status).toBe(200)

    const badToken = await fetch(`${base}/s/not-a-token`)
    expect(badToken.status).toBe(404)
  })

  it('Host 不匹配返回 421', async () => {
    expect(await rawGet('/', 'evil.example.com')).toBe(421)
    const port = server.info?.port
    expect(await rawGet('/', `127.0.0.1:${port}`)).toBe(200)
  })
})

describe('TransferServer 上传', () => {
  it('分片上传、同偏移重试与完成落盘', async () => {
    const content = new TextEncoder().encode('hello world')
    const created = await createUpload('测试.txt', content.length)

    const first = await putChunk(created.uploadId, 0, content.slice(0, 5))
    expect(first.status).toBe(200)
    expect(((await first.json()) as { received: number }).received).toBe(5)

    const retry = await putChunk(created.uploadId, 0, content.slice(0, 5))
    expect(retry.status).toBe(200)
    expect(((await retry.json()) as { received: number }).received).toBe(5)

    const second = await putChunk(created.uploadId, 5, content.slice(5))
    expect(second.status).toBe(200)

    const complete = await api(`/api/uploads/${created.uploadId}/complete`, { method: 'POST' })
    expect(complete.status).toBe(200)
    const done = (await complete.json()) as { name: string }
    expect(done.name).toBe('测试.txt')
    expect(await fs.readFile(join(dir, '测试.txt'), 'utf8')).toBe('hello world')
  })

  it('同名文件自动追加序号', async () => {
    const content = new TextEncoder().encode('same')
    for (let index = 0; index < 2; index += 1) {
      const created = await createUpload('同名.txt', content.length)
      await putChunk(created.uploadId, 0, content)
      const complete = await api(`/api/uploads/${created.uploadId}/complete`, {
        method: 'POST',
      })
      expect(complete.status).toBe(200)
    }
    expect(await fs.readFile(join(dir, '同名.txt'), 'utf8')).toBe('same')
    expect(await fs.readFile(join(dir, '同名 (1).txt'), 'utf8')).toBe('same')
  })

  it('偏移跳跃返回 409，取消会删除临时文件', async () => {
    const content = new TextEncoder().encode('abcdef')
    const created = await createUpload('cancel.txt', content.length)
    await putChunk(created.uploadId, 0, content.slice(0, 2))

    const gap = await putChunk(created.uploadId, 4, content.slice(4))
    expect(gap.status).toBe(409)
    expect(((await gap.json()) as { received: number }).received).toBe(2)

    const cancel = await api(`/api/uploads/${created.uploadId}`, { method: 'DELETE' })
    expect(cancel.status).toBe(204)

    const entries = await fs.readdir(dir)
    expect(entries.some((entry) => entry.endsWith('.part'))).toBe(false)
    expect(entries.includes('cancel.txt')).toBe(false)
  })
})

describe('TransferServer 下载与文本', () => {
  it('票据下载支持 Range', async () => {
    const filePath = join(dir, 'download.txt')
    await fs.writeFile(filePath, '0123456789', 'utf8')
    await server.addDownloadFile(filePath, 'download.txt', 10, Date.now())

    const list = await api('/api/files')
    const files = (await list.json()) as { files: Array<{ id: string; name: string }> }
    expect(files.files[0]?.name).toBe('download.txt')

    const ticketResponse = await api(`/api/files/${files.files[0]?.id}/ticket`, {
      method: 'POST',
    })
    expect(ticketResponse.status).toBe(200)
    const ticket = (await ticketResponse.json()) as { ticket: string }

    const full = await fetch(`${base}/d/${ticket.ticket}`)
    expect(full.status).toBe(200)
    expect(await full.text()).toBe('0123456789')

    const range = await fetch(`${base}/d/${ticket.ticket}`, {
      headers: { Range: 'bytes=2-5' },
    })
    expect(range.status).toBe(206)
    expect(range.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(await range.text()).toBe('2345')
  })

  it('手机发来的文本进入会话', async () => {
    const response = await api('/api/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '你好，电脑' }),
    })
    expect(response.status).toBe(200)
    const texts = server.session.snapshotTexts()
    expect(texts.at(-1)?.text).toBe('你好，电脑')
    expect(texts.at(-1)?.direction).toBe('to-pc')
  })

  it('文本超过 32 KB 返回 413', async () => {
    const response = await api('/api/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'a'.repeat(33 * 1024) }),
    })
    expect(response.status).toBe(413)
  })
})
