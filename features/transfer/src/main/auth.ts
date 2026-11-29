/**
 * 快传认证：会话令牌 + 6 位访问码 + 按 IP 的失败限流。
 * 令牌与访问码只在本进程内存中，服务停止即失效。
 */

import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { appendCookie, cookieValue, parseCookies } from './http'

const SESSION_COOKIE = 'fc_transfer'
const DEVICE_COOKIE = 'fc_device'
const COOKIE_MAX_AGE = 2 * 60 * 60

interface AttemptRecord {
  minuteStart: number
  minuteCount: number
  hourStart: number
  hourCount: number
  failures: number
  lockedUntil: number
}

export type CodeCheckResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly retryAfter: number }

/** 定长哈希后比较，避免通过耗时差异泄漏访问码。 */
export function safeEqual(left: string, right: string): boolean {
  const a = createHash('sha256').update(left).digest()
  const b = createHash('sha256').update(right).digest()
  return timingSafeEqual(a, b)
}

/** 会话令牌 + 6 位访问码 + 按 IP 的失败限流。 */
export class SessionAuth {
  readonly token = randomBytes(32).toString('base64url')
  readonly accessCode = String(randomInt(0, 1_000_000)).padStart(6, '0')
  private readonly attempts = new Map<string, AttemptRecord>()

  verifyToken(value: string | undefined): boolean {
    return value !== undefined && value.length > 0 && safeEqual(value, this.token)
  }

  cookieToken(req: IncomingMessage): string | undefined {
    return parseCookies(req.headers.cookie)[SESSION_COOKIE]
  }

  authenticate(req: IncomingMessage): boolean {
    return this.verifyToken(this.cookieToken(req))
  }

  deviceId(req: IncomingMessage): string | undefined {
    return parseCookies(req.headers.cookie)[DEVICE_COOKIE]
  }

  ensureDeviceId(req: IncomingMessage, res: ServerResponse): string {
    const existing = this.deviceId(req)
    if (existing !== undefined && existing.length > 0) return existing
    const id = randomBytes(16).toString('base64url')
    appendCookie(res, cookieValue(DEVICE_COOKIE, id, COOKIE_MAX_AGE))
    return id
  }

  issueSessionCookie(res: ServerResponse): void {
    appendCookie(res, cookieValue(SESSION_COOKIE, this.token, COOKIE_MAX_AGE))
  }

  /** 5 次/分钟、20 次/小时；连续失败 10 次锁 15 分钟。 */
  checkCode(ip: string, code: string): CodeCheckResult {
    const now = Date.now()
    let record = this.attempts.get(ip)
    if (record === undefined) {
      record = {
        minuteStart: now,
        minuteCount: 0,
        hourStart: now,
        hourCount: 0,
        failures: 0,
        lockedUntil: 0,
      }
      this.attempts.set(ip, record)
      this.trimAttempts()
    }

    if (record.lockedUntil > now) {
      return { ok: false, retryAfter: Math.ceil((record.lockedUntil - now) / 1000) }
    }
    if (now - record.minuteStart >= 60_000) {
      record.minuteStart = now
      record.minuteCount = 0
    }
    if (now - record.hourStart >= 3_600_000) {
      record.hourStart = now
      record.hourCount = 0
    }
    if (record.minuteCount >= 5) {
      return {
        ok: false,
        retryAfter: Math.max(1, Math.ceil((record.minuteStart + 60_000 - now) / 1000)),
      }
    }
    if (record.hourCount >= 20) {
      return {
        ok: false,
        retryAfter: Math.max(1, Math.ceil((record.hourStart + 3_600_000 - now) / 1000)),
      }
    }

    record.minuteCount += 1
    record.hourCount += 1

    if (safeEqual(code, this.accessCode)) {
      record.failures = 0
      return { ok: true }
    }

    record.failures += 1
    if (record.failures >= 10) {
      record.lockedUntil = now + 15 * 60_000
      record.failures = 0
      return { ok: false, retryAfter: 15 * 60 }
    }
    return { ok: false, retryAfter: 0 }
  }

  private trimAttempts(): void {
    if (this.attempts.size <= 512) return
    const oldest = this.attempts.keys().next().value
    if (typeof oldest === 'string') this.attempts.delete(oldest)
  }
}
