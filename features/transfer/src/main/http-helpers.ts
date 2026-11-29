/** 快传 HTTP 的通用辅助：监听、写文件、SSE、Content-Disposition 与请求体守卫。 */

import type { promises as fs } from 'node:fs'
import type { Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException) => {
      server.off('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.off('error', onError)
      const address = server.address() as AddressInfo | null
      if (address === null) {
        reject(new Error('监听地址不可用'))
        return
      }
      resolve(address.port)
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, '0.0.0.0')
  })
}

export async function writeAll(
  handle: Awaited<ReturnType<typeof fs.open>> | null,
  buffer: Buffer,
  offset: number,
): Promise<void> {
  if (handle === null) throw new Error('上传已关闭')
  let written = 0
  while (written < buffer.length) {
    const result = await handle.write(buffer, written, buffer.length - written, offset + written)
    if (result.bytesWritten <= 0) throw new Error('写入失败')
    written += result.bytesWritten
  }
}

export function writeEvent(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

export function contentDisposition(name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

export function splitHost(host: string): { hostname: string; port: number } {
  const index = host.lastIndexOf(':')
  if (index < 0) return { hostname: host, port: 80 }
  return {
    hostname: host.slice(0, index),
    port: Number(host.slice(index + 1)),
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isSafeSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}
