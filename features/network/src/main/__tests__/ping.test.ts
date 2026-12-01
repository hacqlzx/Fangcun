import type { NetworkPingEvent } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import { summarizePingAttempts } from '../../shared/ping'
import { isValidPingTarget, PingService, parsePingOutput } from '../ping'

describe('isValidPingTarget', () => {
  it('接受 IPv4 与域名，拒绝参数注入和非法形态', () => {
    expect(isValidPingTarget('192.168.1.1')).toBe(true)
    expect(isValidPingTarget('github.com')).toBe(true)
    expect(isValidPingTarget('router.lan')).toBe(true)
    expect(isValidPingTarget('localhost')).toBe(true)
    expect(isValidPingTarget('-n 100')).toBe(false)
    expect(isValidPingTarget('8.8.8.8; whoami')).toBe(false)
    expect(isValidPingTarget('bad..host')).toBe(false)
    expect(isValidPingTarget('2001:db8::1')).toBe(false)
    expect(isValidPingTarget('')).toBe(false)
  })
})

describe('parsePingOutput', () => {
  it('解析中文回包的时间与 TTL', () => {
    const output = [
      '正在 Ping github.com [140.82.112.4] 具有 32 字节的数据:',
      '来自 140.82.112.4 的回复: 字节=32 时间=9ms TTL=52',
      '',
    ].join('\r\n')
    expect(parsePingOutput(output)).toEqual({
      status: 'reply',
      address: '140.82.112.4',
      latencyMs: 9,
      ttl: 52,
    })
  })

  it('解析英文回包与小于 1ms 的延迟', () => {
    expect(parsePingOutput('Reply from 127.0.0.1: bytes=32 time<1ms TTL=128')).toEqual({
      status: 'reply',
      address: '127.0.0.1',
      latencyMs: 0.5,
      ttl: 128,
    })
    expect(parsePingOutput('Reply from 10.0.0.1: bytes=32 time=12ms TTL=64')).toMatchObject({
      status: 'reply',
      latencyMs: 12,
      ttl: 64,
    })
  })

  it('区分超时、不可达与未知输出', () => {
    expect(parsePingOutput('请求超时。').status).toBe('timeout')
    expect(parsePingOutput('Request timed out.').status).toBe('timeout')
    expect(parsePingOutput('目标主机无法访问。').status).toBe('unreachable')
    expect(parsePingOutput('Destination host unreachable.').status).toBe('unreachable')
    expect(parsePingOutput('').status).toBe('error')
  })
})

describe('summarizePingAttempts', () => {
  it('统计发送、接收、丢包与延迟', () => {
    const summary = summarizePingAttempts([
      { seq: 1, status: 'reply', address: '1.1.1.1', latencyMs: 8, ttl: 52 },
      { seq: 2, status: 'reply', address: '1.1.1.1', latencyMs: 12.4, ttl: 52 },
      { seq: 3, status: 'timeout', address: null, latencyMs: null, ttl: null },
    ])
    expect(summary).toEqual({
      sent: 3,
      received: 2,
      lost: 1,
      lossPercent: 33.3,
      minMs: 8,
      avgMs: 10.2,
      maxMs: 12.4,
    })
  })

  it('全部丢包时延迟为 null', () => {
    expect(
      summarizePingAttempts([
        { seq: 1, status: 'timeout', address: null, latencyMs: null, ttl: null },
      ]),
    ).toMatchObject({ sent: 1, received: 0, lost: 1, lossPercent: 100, minMs: null })
  })
})

const replyProbe = async () => ({
  result: { status: 'reply' as const, address: '127.0.0.1', latencyMs: 1, ttl: 128 },
  failure: null,
})

describe('PingService', () => {
  it('按次数逐条推送结果并在结束后给出汇总', async () => {
    const events: NetworkPingEvent[] = []
    const service = new PingService({ probe: replyProbe })
    const result = service.start(
      {
        runId: 'run-12345678',
        target: '127.0.0.1',
        count: 2,
        intervalMs: 200,
        packetSize: 32,
        timeoutMs: 500,
      },
      { onEvent: (event) => events.push(event) },
    )

    expect(result.ok).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 320))
    expect(events.filter((event) => event.kind === 'attempt')).toHaveLength(2)
    const done = events.find((event) => event.kind === 'done')
    expect(done).toMatchObject({
      kind: 'done',
      resolvedAddress: '127.0.0.1',
      cancelled: false,
      summary: { sent: 2, received: 2, lost: 0 },
    })
    service.dispose()
  })

  it('拒绝非法目标与并发的第二次运行', async () => {
    const service = new PingService({ probe: () => new Promise(() => {}) })
    expect(
      service.start(
        {
          runId: 'run-invalid',
          target: '-n 100',
          count: 1,
          intervalMs: 200,
          packetSize: 32,
          timeoutMs: 500,
        },
        { onEvent: () => {} },
      ),
    ).toMatchObject({ ok: false, error: { code: 'PING_INVALID_TARGET' } })

    const started = service.start(
      {
        runId: 'run-busy-1',
        target: '1.1.1.1',
        count: 1,
        intervalMs: 200,
        packetSize: 32,
        timeoutMs: 500,
      },
      { onEvent: () => {} },
    )
    expect(started.ok).toBe(true)
    expect(
      service.start(
        {
          runId: 'run-busy-2',
          target: '1.1.1.1',
          count: 1,
          intervalMs: 200,
          packetSize: 32,
          timeoutMs: 500,
        },
        { onEvent: () => {} },
      ),
    ).toMatchObject({ ok: false, error: { code: 'PING_BUSY' } })
    service.dispose()
  })
})
