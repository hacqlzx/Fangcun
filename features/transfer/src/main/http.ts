import type { IncomingMessage, ServerResponse } from 'node:http'

/** HTTP 响应的统一头部与 body 读取；不依赖任何框架。 */

/** 请求体读取失败：过大 / 非 JSON / 空体，由路由层映射成 4xx。 */
export class HttpBodyError extends Error {
  readonly code: 'payload_too_large' | 'invalid_json' | 'empty_body'

  constructor(code: 'payload_too_large' | 'invalid_json' | 'empty_body') {
    super(code)
    this.name = 'HttpBodyError'
    this.code = code
  }
}

/** 所有响应共用的安全头：禁缓存、禁嗅探、禁嵌入。 */
export function setBaseHeaders(res: ServerResponse): void {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
}

/** 手机页面专用的严格 CSP：脚本样式只允许同源，禁止外连与嵌套。 */
export function setPageCsp(res: ServerResponse): void {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  )
}

/** 发送 JSON；响应头已发出时直接结束，避免二次写头报错。 */
export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) {
    res.end()
    return
  }
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/** 统一错误体：`{ error: { code, message } }`。 */
export function sendError(
  res: ServerResponse,
  status: number,
  code: string,
  message: string,
): void {
  sendJson(res, status, { error: { code, message } })
}

/** 发送文本 / HTML / CSS，调用方负责 Content-Type。 */
export function sendText(
  res: ServerResponse,
  status: number,
  body: string,
  contentType: string,
): void {
  if (res.headersSent) {
    res.end()
    return
  }
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

/** 发送空响应，默认 204。 */
export function sendEmpty(res: ServerResponse, status = 204): void {
  if (res.headersSent) {
    res.end()
    return
  }
  res.writeHead(status)
  res.end()
}

/** 读取请求体并强制上限；超限或空体抛 HttpBodyError。 */
export function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? Number.NaN)
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpBodyError('payload_too_large'))
      return
    }

    const chunks: Buffer[] = []
    let total = 0

    const cleanup = () => {
      req.off('data', onData)
      req.off('end', onEnd)
      req.off('error', onError)
    }
    const onData = (chunk: Buffer) => {
      total += chunk.length
      if (total > limit) {
        cleanup()
        reject(new HttpBodyError('payload_too_large'))
        return
      }
      chunks.push(chunk)
    }
    const onEnd = () => {
      cleanup()
      if (total === 0) reject(new HttpBodyError('empty_body'))
      else resolve(Buffer.concat(chunks))
    }
    const onError = (error: Error) => {
      cleanup()
      reject(error)
    }

    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
  })
}

/** 读取并解析 JSON 请求体；非 JSON 抛 invalid_json。 */
export async function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  const buffer = await readBody(req, limit)
  try {
    return JSON.parse(buffer.toString('utf8'))
  } catch {
    throw new HttpBodyError('invalid_json')
  }
}

/** 宽松解析 Cookie；非法百分号编码保留原文。 */
export function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {}
  if (header === undefined) return result
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) continue
    const key = part.slice(0, index).trim()
    if (key === '') continue
    const raw = part.slice(index + 1).trim()
    try {
      result[key] = decodeURIComponent(raw)
    } catch {
      result[key] = raw
    }
  }
  return result
}

/** 追加 Set-Cookie，保留已有的多条 cookie。 */
export function appendCookie(res: ServerResponse, cookie: string): void {
  const existing = res.getHeader('Set-Cookie')
  const list: string[] = Array.isArray(existing)
    ? existing.map((value) => String(value))
    : typeof existing === 'string'
      ? [existing]
      : []
  list.push(cookie)
  res.setHeader('Set-Cookie', list)
}

/** 生成 HttpOnly + SameSite=Strict 的 cookie 头，局域网场景不依赖 HTTPS。 */
export function cookieValue(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${encodeURIComponent(value)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`
}
