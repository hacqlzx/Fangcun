/** 主进程日志实现：串行追加与按大小轮换，写日志失败不阻断业务。 */

import { appendFile, mkdir, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { logDir } from './paths'

const MAX_BYTES = 2 * 1024 * 1024

let queue: Promise<void> = Promise.resolve()
let dirReady: Promise<void> | null = null

async function writeLine(line: string): Promise<void> {
  dirReady ??= mkdir(logDir(), { recursive: true }).then(() => undefined)
  await dirReady

  const file = join(logDir(), 'main.log')
  try {
    const info = await stat(file)
    if (info.size > MAX_BYTES) await rename(file, join(logDir(), 'main.1.log'))
  } catch {
    // 文件还不存在，直接写。
  }
  await appendFile(file, line, 'utf8')
}

function stringifyDetail(detail: unknown): string {
  if (detail === undefined) return ''
  try {
    return ` ${JSON.stringify(detail)}`
  } catch {
    return ' [detail 不可序列化]'
  }
}

/**
 * 主进程日志：串行写入 `%LOCALAPPDATA%\Fangcun\logs\main.log`，超过 2 MiB 轮换成 main.1.log。
 * 日志失败不影响业务，异常一律吞掉。
 */
export function log(scope: string, message: string, detail?: unknown): void {
  const line = `${new Date().toISOString()} [${scope}] ${message}${stringifyDetail(detail)}\n`
  queue = queue.then(() => writeLine(line)).catch(() => undefined)
}
