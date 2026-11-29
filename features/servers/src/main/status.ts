/**
 * Linux 只读状态采集：固定命令白名单与 /proc 输出解析。
 * 命令不拼接任何用户输入；首次采样只建立基线，第二次起才有 CPU / 网络速率。
 */

import type { ServersMetricSnapshot } from '@fangcun/contracts'

/** 只读命令白名单：命令固定，不拼接任何用户输入。 */
export const STATUS_COMMANDS = {
  stat: 'cat /proc/stat',
  meminfo: 'cat /proc/meminfo',
  loadavg: 'cat /proc/loadavg',
  uptime: 'cat /proc/uptime',
  netdev: 'cat /proc/net/dev',
  osRelease: 'cat /etc/os-release',
  uname: 'uname -srm',
  cores: 'nproc',
  processes: 'ps -e --no-headers | wc -l',
  users: 'who | wc -l',
} as const

export type StatusKey = keyof typeof STATUS_COMMANDS
export type RawStatus = Readonly<Record<StatusKey, string>>

export interface CpuSample {
  readonly total: number
  readonly idle: number
}

export interface NetSample {
  readonly rx: number
  readonly tx: number
  readonly at: number
}

export interface StatusBaseline {
  readonly cpu: CpuSample
  readonly net: NetSample
}

export interface ParsedStatus {
  readonly snapshot: ServersMetricSnapshot
  readonly baseline: StatusBaseline
  /** 第二次采样起才有 CPU 百分比与网络速率；首次为 sampling。 */
  readonly sampling: boolean
}

/** 部分账号只开 SFTP（ForceCommand internal-sftp），exec 通道会被拒绝。 */
export function isExecUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ''
  return /channel open failure|channel open failed|exec request failed|open failed/i.test(message)
}

/** `/proc/stat` 首行：user nice system idle iowait irq softirq steal。 */
export function parseCpuSample(procStat: string): CpuSample | null {
  const line = procStat.split('\n').find((item) => item.startsWith('cpu '))
  if (line === undefined) return null
  const fields = line.trim().split(/\s+/).slice(1).map(Number)
  if (fields.length < 4 || fields.some((value) => !Number.isFinite(value))) return null
  const [user = 0, nice = 0, system = 0, idle = 0, iowait = 0, irq = 0, softirq = 0, steal = 0] =
    fields
  return {
    total: user + nice + system + idle + iowait + irq + softirq + steal,
    idle: idle + iowait,
  }
}

/** 两次采样之间的 CPU 使用率；间隔无效时返回 null。 */
export function cpuPercentBetween(previous: CpuSample, current: CpuSample): number | null {
  const total = current.total - previous.total
  const idle = current.idle - previous.idle
  if (total <= 0) return null
  return Math.min(100, Math.max(0, ((total - idle) / total) * 100))
}

/** 内存使用优先取 MemAvailable，缺失时用 Free + Buffers + Cached 估算。 */
export function parseMeminfo(meminfo: string): {
  usedBytes: number | null
  totalBytes: number | null
  percent: number | null
} {
  const values = new Map<string, number>()
  for (const line of meminfo.split('\n')) {
    const match = /^(\w+):\s+(\d+)/.exec(line)
    if (match !== null && match[1] !== undefined && match[2] !== undefined) {
      values.set(match[1], Number(match[2]) * 1024)
    }
  }
  const totalBytes = values.get('MemTotal') ?? null
  const available =
    values.get('MemAvailable') ??
    (values.get('MemFree') !== undefined
      ? (values.get('MemFree') ?? 0) + (values.get('Buffers') ?? 0) + (values.get('Cached') ?? 0)
      : null)
  if (totalBytes === null || available === null || totalBytes <= 0) {
    return { usedBytes: null, totalBytes, percent: null }
  }
  const usedBytes = Math.max(0, totalBytes - available)
  return { usedBytes, totalBytes, percent: Math.min(100, (usedBytes / totalBytes) * 100) }
}

/** `/proc/loadavg` 前三项即 1 / 5 / 15 分钟负载。 */
export function parseLoad(loadavg: string): number[] {
  return loadavg
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map(Number)
    .filter((value) => Number.isFinite(value))
}

/** `/proc/uptime` 第一项是秒数，含小数。 */
export function parseUptimeSeconds(uptime: string): number | null {
  const parsed = Number.parseFloat(uptime.trim().split(/\s+/)[0] ?? '')
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

/** 汇总所有非 lo 网卡的累计收发字节。 */
export function parseNetdev(netdev: string): { rx: number; tx: number } | null {
  const lines = netdev.split('\n').slice(2)
  let rx = 0
  let tx = 0
  let seen = false
  for (const line of lines) {
    const [namePart, dataPart] = line.split(':')
    if (namePart === undefined || dataPart === undefined) continue
    if (namePart.trim() === 'lo') continue
    const fields = dataPart.trim().split(/\s+/)
    const rxBytes = Number(fields[0])
    const txBytes = Number(fields[8])
    if (!Number.isFinite(rxBytes) || !Number.isFinite(txBytes)) continue
    rx += rxBytes
    tx += txBytes
    seen = true
  }
  return seen ? { rx, tx } : null
}

/** 优先 PRETTY_NAME，缺失时回退 NAME。 */
export function parseOsName(osRelease: string): string {
  const match = /^PRETTY_NAME="?(.*?)"?$/m.exec(osRelease)
  if (match !== null && match[1] !== undefined) return match[1]
  const name = /^NAME="?(.*?)"?$/m.exec(osRelease)
  return name?.[1] ?? ''
}

/** 解析单行计数值（进程数 / 用户数）；负值或非数字返回 null。 */
export function parseCount(output: string): number | null {
  const parsed = Number.parseInt(output.trim(), 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

export interface DiskUsage {
  readonly usedBytes: number
  readonly totalBytes: number
  readonly percent: number
}

/**
 * 把一轮命令输出投影成状态快照。首次采样返回 sampling=true；
 * 非 Linux（uname 不含 Linux 且没有 /proc 输出）时 snapshot 为空，由服务置为 unavailable。
 */
export function parseStatus(
  raw: RawStatus,
  disk: DiskUsage | null,
  previous: StatusBaseline | null,
  now = Date.now(),
): ParsedStatus | null {
  const cpu = parseCpuSample(raw.stat)
  const net = parseNetdev(raw.netdev)
  const kernel = raw.uname.trim()
  const isLinux = kernel.includes('Linux') || cpu !== null
  if (!isLinux) return null

  const memory = parseMeminfo(raw.meminfo)
  const netSample = net === null ? null : { ...net, at: now }
  const baseline: StatusBaseline | null =
    cpu === null && netSample === null
      ? previous
      : {
          cpu: cpu ?? previous?.cpu ?? { total: 0, idle: 0 },
          net: netSample ?? previous?.net ?? { rx: 0, tx: 0, at: now },
        }

  const cpuPercent = previous !== null && cpu !== null ? cpuPercentBetween(previous.cpu, cpu) : null
  let rxRate: number | null = null
  let txRate: number | null = null
  if (previous !== null && netSample !== null) {
    const seconds = (netSample.at - previous.net.at) / 1000
    if (seconds > 0.2) {
      rxRate = Math.max(0, (netSample.rx - previous.net.rx) / seconds)
      txRate = Math.max(0, (netSample.tx - previous.net.tx) / seconds)
    }
  }

  return {
    snapshot: {
      cpuPercent,
      memoryUsedBytes: memory.usedBytes,
      memoryTotalBytes: memory.totalBytes,
      memoryPercent: memory.percent,
      diskUsedBytes: disk?.usedBytes ?? null,
      diskTotalBytes: disk?.totalBytes ?? null,
      diskPercent: disk?.percent ?? null,
      load: parseLoad(raw.loadavg),
      uptimeSeconds: parseUptimeSeconds(raw.uptime),
      netRxBytesPerSecond: rxRate,
      netTxBytesPerSecond: txRate,
      osName: parseOsName(raw.osRelease),
      kernel,
      cores: parseCount(raw.cores),
      processes: parseCount(raw.processes),
      users: parseCount(raw.users),
    },
    baseline: baseline ?? {
      cpu: cpu ?? { total: 0, idle: 0 },
      net: netSample ?? { rx: 0, tx: 0, at: now },
    },
    sampling: previous === null || cpu === null,
  }
}
