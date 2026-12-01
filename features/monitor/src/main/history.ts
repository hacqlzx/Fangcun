/**
 * 趋势记录：主进程把采样点追加到 `Monitor/history.jsonl`，最多保留 24 小时。
 * 采样点至少间隔 10 秒，避免页面轮询把文件写大；启动时裁剪过期点并重写。
 */

import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { MonitorHistoryPoint, MonitorSample } from '@fangcun/contracts'
import { monitorHistoryPointSchema } from '@fangcun/contracts'
import { configPath, log } from '@fangcun/platform'

const HISTORY_PATH = 'Monitor/history.jsonl'
const DEFAULT_RETENTION_MS = 24 * 60 * 60 * 1000
const MIN_GAP_MS = 10_000
const COMPACT_MS = 30 * 60 * 1000

/** 采样快照转趋势点：只保留图表需要的字段。 */
export function historyPointOf(sample: MonitorSample): MonitorHistoryPoint {
  return {
    at: sample.at,
    cpu: sample.cpu.usage,
    memory:
      sample.memory.totalBytes > 0
        ? Math.min(100, Math.max(0, (sample.memory.usedBytes / sample.memory.totalBytes) * 100))
        : 0,
    gpu: sample.gpu.usage,
    down: sample.network?.downBytesPerSec ?? 0,
    up: sample.network?.upBytesPerSec ?? 0,
  }
}

/** 24 小时环形趋势文件；写入串行化，失败只记日志不影响采样。 */
export class MonitorHistory {
  private readonly path = configPath(HISTORY_PATH)
  private points: MonitorHistoryPoint[] = []
  private retentionMs = DEFAULT_RETENTION_MS
  private lastAt = 0
  private lastCompactAt = 0
  private queue: Promise<void> = Promise.resolve()

  /** 读取历史并裁剪到最近 24 小时；文件损坏的行直接跳过。 */
  async load(): Promise<void> {
    try {
      const text = await readFile(this.path, 'utf8')
      const cutoff = Date.now() - this.retentionMs
      const seen = new Set<number>()
      const points: MonitorHistoryPoint[] = []
      for (const line of text.split('\n')) {
        if (line.trim() === '') continue
        let raw: unknown
        try {
          raw = JSON.parse(line)
        } catch {
          continue
        }
        const parsed = monitorHistoryPointSchema.safeParse(raw)
        if (!parsed.success || parsed.data.at < cutoff || seen.has(parsed.data.at)) continue
        seen.add(parsed.data.at)
        points.push(parsed.data)
      }
      points.sort((left, right) => left.at - right.at)
      this.points = points
      this.lastAt = points[points.length - 1]?.at ?? 0
      await this.rewrite()
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        log('monitor', '读取趋势记录失败', { error: String(error) })
      }
    }
  }

  /** 追加采样点；间隔不足 10 秒时跳过，保持文件体积可控。 */
  /** 调整保留时长；已有数据按新窗口裁剪并重写文件。 */
  setRetention(hours: number): void {
    this.retentionMs = hours * 60 * 60 * 1000
    this.prune()
    this.queue = this.queue
      .then(() => this.rewrite())
      .catch((error: unknown) => log('monitor', '调整趋势保留失败', { error: String(error) }))
  }

  append(sample: MonitorSample): void {
    const point = historyPointOf(sample)
    if (point.at - this.lastAt < MIN_GAP_MS) return
    this.lastAt = point.at
    this.points.push(point)
    this.prune()
    const line = `${JSON.stringify(point)}\n`
    this.queue = this.queue
      .then(async () => {
        await mkdir(dirname(this.path), { recursive: true })
        await appendFile(this.path, line, 'utf8')
      })
      .catch((error: unknown) => log('monitor', '写入趋势记录失败', { error: String(error) }))
    if (Date.now() - this.lastCompactAt > COMPACT_MS) {
      this.lastCompactAt = Date.now()
      this.queue = this.queue
        .then(() => this.rewrite())
        .catch((error: unknown) => log('monitor', '整理趋势记录失败', { error: String(error) }))
    }
  }

  list(): MonitorHistoryPoint[] {
    this.prune()
    return [...this.points]
  }

  async clear(): Promise<void> {
    this.points = []
    this.lastAt = 0
    await this.queue.catch(() => undefined)
    await rm(this.path, { force: true }).catch(() => undefined)
  }

  private prune(): void {
    const cutoff = Date.now() - this.retentionMs
    if (this.points.length === 0 || this.points[0]?.at === undefined) return
    let index = 0
    while (index < this.points.length && (this.points[index]?.at ?? 0) < cutoff) index += 1
    if (index > 0) this.points = this.points.slice(index)
  }

  private async rewrite(): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true })
    const text = this.points.map((point) => `${JSON.stringify(point)}\n`).join('')
    await writeFile(this.path, text, 'utf8')
  }
}
