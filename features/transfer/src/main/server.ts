/**
 * 快传 HTTP 服务：静态手机页 + 认证 + SSE + 分片上传 + 票据下载。
 * 只依赖 node:http；所有写操作先过 Host / 子网 / 自定义头检查。
 */

import { randomBytes } from 'node:crypto'
import { createReadStream, promises as fs } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import type {
  TransferDevice,
  TransferLimits,
  TransferServer as TransferServerInfo,
  TransferText,
} from '@fangcun/contracts'
import type { SessionAuth } from './auth'
import { freeDiskBytes } from './fs-utils'
import {
  HttpBodyError,
  readBody,
  readJson,
  sendEmpty,
  sendError,
  sendJson,
  sendText,
  setBaseHeaders,
  setPageCsp,
} from './http'
import {
  contentDisposition,
  isRecord,
  isSafeSize,
  listen,
  writeAll,
  writeEvent,
} from './http-helpers'
import {
  buildCandidateName,
  type LanAddress,
  normalizeRemoteAddress,
  parseRange,
  parseUserAgentLabel,
  sanitizeFileName,
} from './paths'
import { RequestGuard } from './request-guard'
import { type DownloadRecord, TransferSession, type UploadRecord } from './session'
import appCss from './web/app.css?raw'
import appJs from './web/app.js?raw'
import pageHtml from './web/page.html?raw'

const PREFERRED_PORT = 8737
const UPLOAD_EXPIRE_MS = 60 * 60 * 1000
const TICKET_EXPIRE_MS = 10 * 60 * 1000
const MAX_DISK_MARGIN = 512 * 1024 * 1024

interface SseClient {
  readonly res: ServerResponse
  readonly deviceId: string
  lastSeenAt: number
}

export interface TransferServerHooks {
  readonly onActivity: () => void
  readonly onStateChanged: () => void
  readonly onProgress: (id: string, transferred: number, total: number) => void
  readonly onError: (message: string, detail?: unknown) => void
}

export interface TransferServerOptions {
  readonly auth: SessionAuth
  readonly addresses: () => readonly LanAddress[]
  readonly selectedAddress: () => string | null
  readonly saveDir: () => string
  readonly deviceName: string
  readonly limits: TransferLimits
  readonly hooks: TransferServerHooks
  readonly startedAt: number
  readonly expiresAt: () => number
}

type CreateUploadResult =
  | {
      readonly ok: true
      readonly uploadId: string
      readonly name: string
      readonly size: number
      readonly maxChunkBytes: number
    }
  | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string }

/**
 * 快传 HTTP 服务：静态手机页 + 认证 + SSE + 分片上传 + 票据下载。
 * 只依赖 node:http，不引入框架；所有写操作先过 Host / 子网 / 自定义头检查。
 */
export class TransferServer {
  readonly session = new TransferSession()

  private server: Server | null = null
  private port = 0
  private readonly sseClients = new Set<SseClient>()
  private readonly activeDownloads = new Map<ServerResponse, string>()
  private heartbeatTimer: NodeJS.Timeout | null = null
  private cleanupTimer: NodeJS.Timeout | null = null
  private stopped = false
  private readonly guard: RequestGuard

  constructor(private readonly options: TransferServerOptions) {
    this.guard = new RequestGuard(options.auth, options.addresses, () => this.port)
  }

  get info(): TransferServerInfo | null {
    if (this.port === 0) return null
    const host = this.options.selectedAddress()
    if (host === null) return null
    const url = `http://${host}:${this.port}`
    return {
      host,
      port: this.port,
      url,
      qrUrl: `${url}/s/${this.options.auth.token}`,
      accessCode: this.options.auth.accessCode,
      startedAt: this.options.startedAt,
      expiresAt: this.options.expiresAt(),
    }
  }

  get activeAddresses(): readonly LanAddress[] {
    return this.options.addresses()
  }

  async start(): Promise<void> {
    if (this.server !== null) return
    this.stopped = false
    const server = createServer((request, response) => {
      void this.handle(request, response)
    })
    server.requestTimeout = 0
    server.headersTimeout = 60_000
    server.keepAliveTimeout = 65_000
    server.maxConnections = 32

    try {
      this.port = await listen(server, PREFERRED_PORT)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'EADDRINUSE') throw error
      this.port = await listen(server, 0)
    }

    this.server = server
    this.heartbeatTimer = setInterval(() => this.heartbeat(), 25_000)
    this.heartbeatTimer.unref()
    this.cleanupTimer = setInterval(() => void this.cleanup(), 60_000)
    this.cleanupTimer.unref()
    await this.cleanupStaleTemp(this.options.saveDir())
  }

  async stop(reason: 'stopped' | 'idle' | 'replaced' = 'stopped'): Promise<void> {
    if (this.server === null || this.stopped) return
    this.stopped = true
    this.broadcast('closed', { reason })
    for (const client of this.sseClients) {
      try {
        client.res.end()
      } catch {
        // 连接已断。
      }
    }
    this.sseClients.clear()
    if (this.heartbeatTimer !== null) clearInterval(this.heartbeatTimer)
    if (this.cleanupTimer !== null) clearInterval(this.cleanupTimer)
    this.heartbeatTimer = null
    this.cleanupTimer = null

    for (const upload of this.session.uploads.values()) {
      await this.closeUploadTemp(upload)
    }
    this.session.uploads.clear()
    for (const response of this.activeDownloads.keys()) {
      response.destroy()
    }
    this.activeDownloads.clear()

    const server = this.server
    this.server = null
    this.port = 0
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }

  broadcastQueue(): void {
    this.broadcast('queue', { files: this.fileList() })
  }

  broadcastText(text: TransferText): void {
    this.broadcast('text', { id: text.id, text: text.text, at: text.at })
  }

  async addDownloadFile(path: string, name: string, size: number, mtime: number): Promise<void> {
    const record: DownloadRecord = {
      id: `f_${randomBytes(12).toString('base64url')}`,
      path,
      name,
      size,
      mtime,
      addedAt: Date.now(),
    }
    this.session.files.set(record.id, record)
    this.session.setQueueItem({
      id: record.id,
      direction: 'download',
      name: record.name,
      size: record.size,
      transferred: 0,
      status: 'waiting',
      createdAt: record.addedAt,
    })
    this.session.bump()
    this.options.hooks.onStateChanged()
    this.broadcastQueue()
  }

  removeDownloadFile(id: string): void {
    const record = this.session.files.get(id)
    if (record === undefined) return
    this.cancelDownload(id)
    this.session.files.delete(id)
    this.session.removeTicketsForFile(id)
    this.session.removeQueueItem(id)
    this.session.bump()
    this.options.hooks.onStateChanged()
    this.broadcastQueue()
  }

  async sendText(text: string): Promise<TransferText> {
    const item: TransferText = {
      id: `t_${randomBytes(12).toString('base64url')}`,
      direction: 'to-phone',
      text,
      at: Date.now(),
    }
    this.session.addText(item)
    this.session.bump()
    this.options.hooks.onStateChanged()
    this.broadcastText(item)
    return item
  }

  async cancelTransfer(id: string): Promise<void> {
    if (this.session.uploads.has(id)) {
      await this.cancelUpload(id, 'cancelled')
      return
    }
    this.cancelDownload(id)
  }

  async cancelUpload(id: string, status: 'cancelled' | 'failed', notify = true): Promise<void> {
    const upload = this.session.uploads.get(id)
    if (upload === undefined) return
    await this.closeUploadTemp(upload)
    upload.status = status
    upload.handle = null
    this.session.patchQueueItem(id, {
      status,
      finishedAt: Date.now(),
      ...(status === 'failed' ? { error: '上传已过期' } : {}),
    })
    if (notify) {
      this.session.bump()
      this.options.hooks.onStateChanged()
    }
  }

  private cancelDownload(id: string): void {
    let found = false
    for (const [response, fileId] of this.activeDownloads) {
      if (fileId !== id) continue
      found = true
      this.activeDownloads.delete(response)
      response.destroy()
    }
    if (!found && this.session.getQueueItem(id)?.status === 'waiting') {
      this.session.patchQueueItem(id, { status: 'cancelled', finishedAt: Date.now() })
      this.session.bump()
      this.options.hooks.onStateChanged()
    }
  }

  private async closeUploadTemp(upload: UploadRecord): Promise<void> {
    if (upload.handle !== null) {
      await upload.handle.close().catch(() => undefined)
      upload.handle = null
    }
    await fs.unlink(upload.tempPath).catch(() => undefined)
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    setBaseHeaders(res)
    try {
      if (!this.guard.checkHost(req, res)) return
      if (!this.guard.checkRemote(req, res)) return
      if (!this.guard.checkOrigin(req, res)) return

      const url = new URL(req.url ?? '/', 'http://localhost')
      const pathname = decodeURIComponent(url.pathname)
      const method = req.method ?? 'GET'
      this.options.hooks.onActivity()

      if (method === 'GET' && pathname === '/') {
        setPageCsp(res)
        sendText(res, 200, pageHtml, 'text/html; charset=utf-8')
        return
      }
      if (method === 'GET' && pathname === '/app.js') {
        sendText(res, 200, appJs, 'text/javascript; charset=utf-8')
        return
      }
      if (method === 'GET' && pathname === '/app.css') {
        sendText(res, 200, appCss, 'text/css; charset=utf-8')
        return
      }
      if (method === 'GET' && pathname.startsWith('/s/')) {
        this.handleTokenLogin(req, res, pathname.slice('/s/'.length))
        return
      }
      if (method === 'POST' && pathname === '/api/auth/code') {
        await this.handleCodeLogin(req, res)
        return
      }
      if (method === 'GET' && pathname === '/api/session') {
        this.handleSession(req, res)
        return
      }
      if (method === 'GET' && pathname === '/api/events') {
        this.handleEvents(req, res)
        return
      }
      if (method === 'POST' && pathname === '/api/uploads') {
        await this.handleCreateUpload(req, res)
        return
      }
      const uploadMatch = /^\/api\/uploads\/([^/]+)(?:\/complete)?$/.exec(pathname)
      if (uploadMatch !== null) {
        const id = uploadMatch[1] ?? ''
        if (method === 'PUT' && pathname.endsWith(`/${id}`)) {
          await this.handleWriteChunk(req, res, id, url)
          return
        }
        if (method === 'GET' && pathname.endsWith(`/${id}`)) {
          this.handleUploadStatus(req, res, id)
          return
        }
        if (method === 'POST' && pathname.endsWith('/complete')) {
          await this.handleCompleteUpload(req, res, id)
          return
        }
        if (method === 'DELETE' && pathname.endsWith(`/${id}`)) {
          await this.handleCancelUpload(req, res, id)
          return
        }
      }
      if (method === 'GET' && pathname === '/api/files') {
        this.handleFiles(req, res)
        return
      }
      const ticketMatch = /^\/api\/files\/([^/]+)\/ticket$/.exec(pathname)
      if (method === 'POST' && ticketMatch !== null) {
        this.handleTicket(req, res, ticketMatch[1] ?? '')
        return
      }
      if (method === 'GET' && pathname.startsWith('/d/')) {
        await this.handleDownload(req, res, pathname.slice('/d/'.length))
        return
      }
      if (method === 'POST' && pathname === '/api/text') {
        await this.handleIncomingText(req, res)
        return
      }
      sendError(res, 404, 'not_found', '接口不存在')
    } catch (error) {
      this.handleFailure(req, res, error)
    }
  }

  private handleTokenLogin(req: IncomingMessage, res: ServerResponse, token: string): void {
    if (!this.options.auth.verifyToken(token)) {
      sendError(res, 404, 'not_found', '会话不存在')
      return
    }
    this.options.auth.ensureDeviceId(req, res)
    this.options.auth.issueSessionCookie(res)
    res.writeHead(302, { Location: '/' })
    res.end()
  }

  private async handleCodeLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!this.guard.requireWrite(req, res)) return
    const body = await readJson(req, 4096)
    if (!isRecord(body) || typeof body.code !== 'string') {
      sendError(res, 400, 'bad_request', '请输入访问码')
      return
    }
    const ip = normalizeRemoteAddress(req.socket.remoteAddress ?? 'unknown')
    const result = this.options.auth.checkCode(ip, body.code)
    if (!result.ok) {
      if (result.retryAfter > 0) {
        sendError(res, 429, 'rate_limited', `尝试次数过多，请 ${result.retryAfter} 秒后再试`)
      } else {
        sendError(res, 401, 'unauthorized', '访问码不正确')
      }
      return
    }
    this.options.auth.ensureDeviceId(req, res)
    this.options.auth.issueSessionCookie(res)
    sendEmpty(res)
  }

  private handleSession(req: IncomingMessage, res: ServerResponse): void {
    if (!this.guard.requireAuth(req, res)) return
    this.options.auth.ensureDeviceId(req, res)
    sendJson(res, 200, {
      deviceName: this.options.deviceName,
      serverName: '方寸快传',
      limits: this.options.limits,
      texts: this.session.snapshotTexts(),
      version: 1,
    })
  }

  private handleEvents(req: IncomingMessage, res: ServerResponse): void {
    if (!this.guard.requireAuth(req, res)) return
    const deviceId = this.options.auth.ensureDeviceId(req, res)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Cache-Control': 'no-store',
    })
    res.flushHeaders()
    res.write('retry: 3000\n\n')

    const now = Date.now()
    const client: SseClient = { res, deviceId, lastSeenAt: now }
    this.sseClients.add(client)
    this.session.connectDevice(this.buildDevice(req, deviceId, now))
    this.session.bump()
    this.options.hooks.onStateChanged()

    writeEvent(res, 'ready', { deviceId, serverName: '方寸快传' })
    writeEvent(res, 'queue', { files: this.fileList() })

    req.on('close', () => {
      if (!this.sseClients.delete(client)) return
      this.session.disconnectDevice(deviceId)
      this.session.bump()
      this.options.hooks.onStateChanged()
    })
  }

  private async handleCreateUpload(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!this.guard.requireAuth(req, res)) return
    if (!this.guard.requireWrite(req, res)) return
    const body = await readJson(req, 16 * 1024)
    if (!isRecord(body) || typeof body.name !== 'string' || !isSafeSize(body.size)) {
      sendError(res, 400, 'bad_request', '文件名或大小不合法')
      return
    }
    const deviceId = this.options.auth.ensureDeviceId(req, res)
    const result = await this.createUpload(deviceId, body.name, body.size)
    if (!result.ok) {
      sendError(res, result.status, result.code, result.message)
      return
    }
    sendJson(res, 200, {
      uploadId: result.uploadId,
      name: result.name,
      size: result.size,
      maxChunkBytes: result.maxChunkBytes,
    })
  }

  private async createUpload(
    deviceId: string,
    rawName: string,
    size: number,
  ): Promise<CreateUploadResult> {
    if (size > this.options.limits.maxFileBytes) {
      return { ok: false, status: 413, code: 'payload_too_large', message: '单个文件最大支持 4 GB' }
    }
    const active = [...this.session.uploads.values()].filter(
      (upload) => upload.status === 'receiving',
    ).length
    if (active >= this.options.limits.maxUploads) {
      return {
        ok: false,
        status: 429,
        code: 'rate_limited',
        message: '同时进行的上传过多，请稍后再试',
      }
    }

    const dir = this.options.saveDir()
    await fs.mkdir(dir, { recursive: true })
    const free = await freeDiskBytes(dir)
    if (free !== null && free < size + MAX_DISK_MARGIN) {
      return {
        ok: false,
        status: 507,
        code: 'insufficient_storage',
        message: '电脑磁盘空间不足',
      }
    }

    const id = `u_${randomBytes(12).toString('base64url')}`
    const name = sanitizeFileName(rawName)
    const tempPath = join(dir, `.fc-${id}.part`)
    let handle: Awaited<ReturnType<typeof fs.open>>
    try {
      handle = await fs.open(tempPath, 'wx')
    } catch (error) {
      return {
        ok: false,
        status: 500,
        code: 'internal',
        message: error instanceof Error ? error.message : '无法创建临时文件',
      }
    }

    const now = Date.now()
    const record: UploadRecord = {
      id,
      deviceId,
      name,
      size,
      received: 0,
      tempPath,
      dir,
      createdAt: now,
      updatedAt: now,
      status: 'receiving',
      handle,
    }
    this.session.uploads.set(id, record)
    this.session.setQueueItem({
      id,
      direction: 'upload',
      name,
      size,
      transferred: 0,
      status: 'waiting',
      deviceId,
      createdAt: now,
    })
    this.session.bump()
    this.options.hooks.onStateChanged()
    return {
      ok: true,
      uploadId: id,
      name,
      size,
      maxChunkBytes: this.options.limits.maxChunkBytes,
    }
  }

  private async handleWriteChunk(
    req: IncomingMessage,
    res: ServerResponse,
    id: string,
    url: URL,
  ): Promise<void> {
    if (!this.guard.requireAuth(req, res)) return
    if (!this.guard.requireWrite(req, res)) return

    const upload = this.session.uploads.get(id)
    if (upload === undefined) {
      sendError(res, 404, 'not_found', '上传不存在')
      return
    }
    if (upload.status !== 'receiving') {
      sendError(res, 410, 'gone', '上传已结束')
      return
    }
    const offset = Number(url.searchParams.get('offset') ?? '0')
    if (!Number.isSafeInteger(offset) || offset < 0) {
      sendError(res, 400, 'bad_request', '偏移不合法')
      return
    }
    const declared = Number(req.headers['content-length'] ?? Number.NaN)
    if (Number.isFinite(declared) && declared > this.options.limits.maxChunkBytes) {
      sendError(res, 413, 'payload_too_large', '单个分片过大')
      return
    }
    const buffer = await readBody(req, this.options.limits.maxChunkBytes)

    if (offset < upload.received) {
      sendJson(res, 200, { received: upload.received, size: upload.size })
      return
    }
    if (offset > upload.received) {
      sendJson(res, 409, { received: upload.received, size: upload.size })
      return
    }

    try {
      await writeAll(upload.handle, buffer, offset)
    } catch (error) {
      await this.cancelUpload(id, 'failed')
      sendError(res, 500, 'internal', error instanceof Error ? error.message : '写入失败')
      return
    }

    upload.received += buffer.length
    upload.updatedAt = Date.now()
    const existing = this.session.getQueueItem(id)
    this.session.patchQueueItem(id, {
      transferred: upload.received,
      status: 'transferring',
      ...(existing?.startedAt === undefined ? { startedAt: Date.now() } : {}),
    })
    if (existing?.status === 'waiting') this.options.hooks.onStateChanged()
    this.options.hooks.onProgress(id, upload.received, upload.size)
    sendJson(res, 200, { received: upload.received, size: upload.size })
  }

  private handleUploadStatus(req: IncomingMessage, res: ServerResponse, id: string): void {
    if (!this.guard.requireAuth(req, res)) return
    const upload = this.session.uploads.get(id)
    if (upload === undefined) {
      sendError(res, 404, 'not_found', '上传不存在')
      return
    }
    sendJson(res, 200, {
      received: upload.received,
      size: upload.size,
      status: upload.status,
    })
  }

  private async handleCompleteUpload(
    req: IncomingMessage,
    res: ServerResponse,
    id: string,
  ): Promise<void> {
    if (!this.guard.requireAuth(req, res)) return
    if (!this.guard.requireWrite(req, res)) return
    req.resume()
    const upload = this.session.uploads.get(id)
    if (upload === undefined) {
      sendError(res, 404, 'not_found', '上传不存在')
      return
    }
    if (upload.status === 'done') {
      sendJson(res, 200, { name: upload.finalName ?? upload.name, size: upload.size })
      return
    }
    if (upload.status !== 'receiving') {
      sendError(res, 410, 'gone', '上传已结束')
      return
    }
    if (upload.received !== upload.size) {
      sendJson(res, 409, { received: upload.received, size: upload.size })
      return
    }

    const finalPath = await this.reserveFinalPath(upload.dir, upload.name)
    try {
      if (upload.handle !== null) {
        await upload.handle.close()
        upload.handle = null
      }
      await fs.rename(upload.tempPath, finalPath)
    } catch (error) {
      upload.status = 'failed'
      await fs.unlink(upload.tempPath).catch(() => undefined)
      this.session.patchQueueItem(id, {
        status: 'failed',
        error: error instanceof Error ? error.message : '保存失败',
        finishedAt: Date.now(),
      })
      this.session.bump()
      this.options.hooks.onStateChanged()
      sendError(res, 500, 'internal', '保存文件失败')
      return
    }

    const finalName = finalPath.slice(upload.dir.length + 1)
    upload.status = 'done'
    upload.finalName = finalName
    this.session.patchQueueItem(id, {
      name: finalName,
      savedPath: finalPath,
      status: 'done',
      transferred: upload.size,
      finishedAt: Date.now(),
    })
    this.options.hooks.onProgress(id, upload.size, upload.size)
    this.session.bump()
    this.options.hooks.onStateChanged()
    sendJson(res, 200, { name: finalName, size: upload.size })
  }

  private async handleCancelUpload(
    req: IncomingMessage,
    res: ServerResponse,
    id: string,
  ): Promise<void> {
    if (!this.guard.requireAuth(req, res)) return
    if (!this.guard.requireWrite(req, res)) return
    await this.cancelUpload(id, 'cancelled')
    sendEmpty(res)
  }

  private handleFiles(req: IncomingMessage, res: ServerResponse): void {
    if (!this.guard.requireAuth(req, res)) return
    sendJson(res, 200, { files: this.fileList() })
  }

  private handleTicket(req: IncomingMessage, res: ServerResponse, id: string): void {
    if (!this.guard.requireAuth(req, res)) return
    if (!this.guard.requireWrite(req, res)) return
    req.resume()
    const file = this.session.files.get(id)
    if (file === undefined) {
      sendError(res, 404, 'not_found', '文件不存在')
      return
    }
    const ticket = `d_${randomBytes(24).toString('base64url')}`
    const expiresAt = Date.now() + TICKET_EXPIRE_MS
    this.session.tickets.set(ticket, { ticket, fileId: id, expiresAt })
    sendJson(res, 200, { ticket, url: `/d/${ticket}`, expiresAt })
  }

  private async handleDownload(
    req: IncomingMessage,
    res: ServerResponse,
    ticket: string,
  ): Promise<void> {
    const record = this.session.resolveTicket(ticket, Date.now())
    if (record === null) {
      sendError(res, 410, 'gone', '下载链接已过期')
      return
    }
    const file = this.session.files.get(record.fileId)
    if (file === undefined) {
      sendError(res, 404, 'not_found', '文件不存在')
      return
    }
    if (this.activeDownloads.size >= this.options.limits.maxDownloads) {
      sendError(res, 429, 'rate_limited', '同时下载的文件过多，请稍后再试')
      return
    }

    let stat: Awaited<ReturnType<typeof fs.stat>>
    try {
      stat = await fs.stat(file.path)
    } catch {
      sendError(res, 404, 'not_found', '文件不存在')
      return
    }
    if (!stat.isFile()) {
      sendError(res, 404, 'not_found', '文件不存在')
      return
    }

    const size = stat.size
    const range = parseRange(req.headers.range, size)
    if (range.kind === 'invalid') {
      res.writeHead(416, {
        'Content-Range': `bytes */${size}`,
        'Content-Length': 0,
      })
      res.end()
      return
    }
    const start = range.kind === 'satisfiable' ? range.start : 0
    const end = range.kind === 'satisfiable' ? range.end : size - 1
    const length = end - start + 1

    res.writeHead(range.kind === 'satisfiable' ? 206 : 200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': length,
      'Content-Disposition': contentDisposition(file.name),
      'Accept-Ranges': 'bytes',
      ...(range.kind === 'satisfiable' ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    })

    if (req.method === 'HEAD' || length <= 0) {
      res.end()
      return
    }

    this.activeDownloads.set(res, file.id)
    // 下载走票据、不带会话校验，这里只读设备 Cookie，把文件归到发起下载的手机对话里。
    const deviceId = this.session.getQueueItem(file.id)?.deviceId ?? this.options.auth.deviceId(req)
    this.session.patchQueueItem(file.id, {
      status: 'transferring',
      transferred: start,
      startedAt: Date.now(),
      ...(deviceId === undefined ? {} : { deviceId }),
    })
    this.session.bump()
    this.options.hooks.onStateChanged()

    let sent = 0
    let finished = false
    const finish = (status: 'done' | 'cancelled' | 'failed'): void => {
      if (finished) return
      finished = true
      this.activeDownloads.delete(res)
      this.session.patchQueueItem(file.id, {
        status,
        transferred: start + sent,
        finishedAt: Date.now(),
      })
      this.session.bump()
      this.options.hooks.onProgress(file.id, start + sent, size)
      this.options.hooks.onStateChanged()
    }

    const stream = createReadStream(file.path, { start, end })
    stream.on('data', (chunk: Buffer) => {
      sent += chunk.length
      this.session.patchQueueItem(file.id, { transferred: start + sent })
      this.options.hooks.onProgress(file.id, start + sent, size)
    })
    stream.on('end', () => {
      if (!res.writableEnded) res.end()
      finish('done')
    })
    stream.on('error', () => {
      res.destroy()
      finish('failed')
    })
    res.on('close', () => {
      if (!finished) {
        stream.destroy()
        finish('cancelled')
      }
    })
    stream.pipe(res)
  }

  private async handleIncomingText(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!this.guard.requireAuth(req, res)) return
    if (!this.guard.requireWrite(req, res)) return
    const body = await readJson(req, 64 * 1024)
    if (!isRecord(body) || typeof body.text !== 'string' || body.text.trim() === '') {
      sendError(res, 400, 'bad_request', '文本不能为空')
      return
    }
    if (Buffer.byteLength(body.text, 'utf8') > this.options.limits.maxTextBytes) {
      sendError(res, 413, 'payload_too_large', '文本过长')
      return
    }
    const deviceId = this.options.auth.ensureDeviceId(req, res)
    const item: TransferText = {
      id: `t_${randomBytes(12).toString('base64url')}`,
      direction: 'to-pc',
      text: body.text,
      at: Date.now(),
      deviceId,
    }
    this.session.addText(item)
    this.session.bump()
    this.options.hooks.onStateChanged()
    sendJson(res, 200, { id: item.id, at: item.at })
  }

  private buildDevice(req: IncomingMessage, deviceId: string, now: number): TransferDevice {
    return {
      id: deviceId,
      label: parseUserAgentLabel(req.headers['user-agent']),
      address: normalizeRemoteAddress(req.socket.remoteAddress ?? 'unknown'),
      connectedAt: now,
      lastSeenAt: now,
    }
  }

  private fileList(): Array<{ id: string; name: string; size: number; mtime: number }> {
    return [...this.session.files.values()].map((file) => ({
      id: file.id,
      name: file.name,
      size: file.size,
      mtime: file.mtime,
    }))
  }

  private async reserveFinalPath(dir: string, name: string): Promise<string> {
    for (let index = 0; index < 1000; index += 1) {
      const candidate = join(dir, buildCandidateName(name, index))
      try {
        await fs.access(candidate)
      } catch {
        return candidate
      }
    }
    return join(dir, buildCandidateName(name, Date.now()))
  }

  private async cleanupStaleTemp(dir: string): Promise<void> {
    try {
      const entries = await fs.readdir(dir)
      const now = Date.now()
      for (const entry of entries) {
        if (!entry.startsWith('.fc-') || !entry.endsWith('.part')) continue
        const file = join(dir, entry)
        try {
          const stat = await fs.stat(file)
          if (now - stat.mtimeMs > UPLOAD_EXPIRE_MS) await fs.unlink(file)
        } catch {
          // 文件可能刚被另一个清理流程删除。
        }
      }
    } catch {
      // 保存目录不存在或不可读时留给开始流程报错。
    }
  }

  private async cleanup(): Promise<void> {
    const now = Date.now()
    for (const upload of [...this.session.uploads.values()]) {
      if (upload.status === 'receiving' && now - upload.updatedAt > UPLOAD_EXPIRE_MS) {
        await this.cancelUpload(upload.id, 'failed')
      }
    }
    this.session.cleanupExpiredTickets(now)
  }

  private heartbeat(): void {
    const now = Date.now()
    for (const client of [...this.sseClients]) {
      try {
        client.res.write(': ping\n\n')
        client.lastSeenAt = now
        this.session.touchDevice(client.deviceId, now)
      } catch {
        if (this.sseClients.delete(client)) {
          this.session.disconnectDevice(client.deviceId)
          this.session.bump()
          this.options.hooks.onStateChanged()
        }
      }
    }
  }

  private broadcast(event: string, data: unknown): void {
    for (const client of [...this.sseClients]) {
      try {
        writeEvent(client.res, event, data)
      } catch {
        if (this.sseClients.delete(client)) {
          this.session.disconnectDevice(client.deviceId)
          this.session.bump()
          this.options.hooks.onStateChanged()
        }
      }
    }
  }

  private handleFailure(req: IncomingMessage, res: ServerResponse, error: unknown): void {
    if (error instanceof HttpBodyError) {
      if (error.code === 'payload_too_large') {
        sendError(res, 413, 'payload_too_large', '请求体过大')
      } else {
        sendError(res, 400, 'bad_request', '请求体格式不正确')
      }
      setTimeout(() => req.destroy(), 50).unref()
      return
    }
    this.options.hooks.onError('快传请求失败', error)
    if (!res.headersSent) {
      sendError(res, 500, 'internal', '操作未完成')
    } else {
      res.destroy()
    }
  }
}
