/** 快传请求信任边界：会话认证、写请求头、Host / 子网 / Origin 校验。 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { SessionAuth } from './auth'
import { sendError } from './http'
import { splitHost } from './http-helpers'
import { isAllowedRemote, type LanAddress } from './paths'

export class RequestGuard {
  constructor(
    private readonly auth: SessionAuth,
    private readonly addresses: () => readonly LanAddress[],
    private readonly port: () => number,
  ) {}

  requireAuth(req: IncomingMessage, res: ServerResponse): boolean {
    if (this.auth.authenticate(req)) return true
    sendError(res, 401, 'unauthorized', '会话已失效，请重新扫码')
    return false
  }

  requireWrite(req: IncomingMessage, res: ServerResponse): boolean {
    if (req.headers['x-fc-request'] === '1') return true
    sendError(res, 403, 'forbidden', '请求来源不受信任')
    return false
  }

  checkHost(req: IncomingMessage, res: ServerResponse): boolean {
    const host = req.headers.host
    if (host === undefined) {
      sendError(res, 400, 'bad_request', '缺少 Host')
      return false
    }
    const parsed = splitHost(host)
    if (parsed.port !== this.port()) {
      sendError(res, 421, 'misdirected_request', '地址不匹配')
      return false
    }
    const allowed = new Set<string>(['localhost', '127.0.0.1'])
    for (const address of this.addresses()) allowed.add(address.address)
    if (!allowed.has(parsed.hostname)) {
      sendError(res, 421, 'misdirected_request', '地址不匹配')
      return false
    }
    return true
  }

  checkRemote(req: IncomingMessage, res: ServerResponse): boolean {
    if (isAllowedRemote(req.socket.remoteAddress ?? '', this.addresses())) return true
    sendError(res, 403, 'forbidden', '只允许同一局域网访问')
    return false
  }

  checkOrigin(req: IncomingMessage, res: ServerResponse): boolean {
    const origin = req.headers.origin
    if (origin === undefined) return true
    try {
      const parsed = new URL(origin)
      if (parsed.protocol !== 'http:') throw new Error('protocol')
      const allowed = new Set<string>(['localhost', '127.0.0.1'])
      for (const address of this.addresses()) allowed.add(address.address)
      if (!allowed.has(parsed.hostname)) throw new Error('host')
      if (Number(parsed.port || 80) !== this.port()) throw new Error('port')
      return true
    } catch {
      sendError(res, 403, 'forbidden', '请求来源不受信任')
      return false
    }
  }
}
