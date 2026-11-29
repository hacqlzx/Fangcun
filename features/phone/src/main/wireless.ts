import { connect } from 'node:net'
import { networkInterfaces } from 'node:os'

/**
 * 无线调试：mDNS 设备发现、`adb connect` 结果解析、本机网段 5555 扫描。
 * 纯函数与探测函数分开，扫描用注入的 probe 便于单测。
 */

export type MdnsService = 'adb' | 'adb-tls-connect'

export interface MdnsEndpoint {
  readonly endpoint: string
  readonly service: MdnsService
}

/** 旧版只认这两个服务，配对服务（_adb-tls-pairing._tcp）忽略。 */
const MDNS_SERVICE_TYPES: Record<string, MdnsService> = {
  '_adb._tcp': 'adb',
  '_adb-tls-connect._tcp': 'adb-tls-connect',
}

export const DEFAULT_ADB_PORT = 5555

function parseIpv4(value: string): number | null {
  const parts = value.split('.')
  if (parts.length !== 4) return null
  let result = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const octet = Number(part)
    if (octet > 255) return null
    result = result * 256 + octet
  }
  return result >>> 0
}

function formatIpv4(value: number): string {
  return [value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff].join('.')
}

function popcount(value: number): number {
  let bits = value >>> 0
  let count = 0
  while (bits !== 0) {
    count += bits & 1
    bits >>>= 1
  }
  return count
}

/**
 * 归一化手动输入的地址：`192.168.1.5`、`192.168.1.5:5555` 或主机名。
 * 不带端口时补 5555；拒绝协议头、空格、非法端口与非 IPv4 形态的纯数字主机。
 */
export function normalizeWifiEndpoint(input: string): string | null {
  const text = input.trim()
  if (text === '' || /\s/.test(text) || text.includes('://')) return null
  const match = /^([A-Za-z0-9][A-Za-z0-9.-]*)(?::(\d{1,5}))?$/.exec(text)
  if (match === null) return null
  const host = match[1]
  const portText = match[2]
  if (host === undefined) return null

  const port = portText === undefined ? DEFAULT_ADB_PORT : Number(portText)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null

  // 纯数字点分形态必须是合法 IPv4；主机名保持原样。
  if (/^[\d.]+$/.test(host)) {
    if (parseIpv4(host) === null) return null
  } else if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) {
    return null
  }
  return `${host}:${port}`
}

/**
 * 解析 `adb mdns services`：
 * `adb-XXXX\t_adb._tcp\t192.168.1.5:5555`。
 * 忽略 pairing 服务、畸形行与重复端点。
 */
export function parseMdnsServices(output: string): MdnsEndpoint[] {
  const seen = new Set<string>()
  const endpoints: MdnsEndpoint[] = []
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('List of')) continue
    const parts = trimmed.split(/\s+/)
    if (parts.length !== 3) continue
    const type = parts[1]?.replace(/\.$/, '')
    const rawEndpoint = parts[2]
    if (type === undefined || rawEndpoint === undefined) continue
    const service = MDNS_SERVICE_TYPES[type]
    if (service === undefined) continue
    const endpoint = normalizeWifiEndpoint(rawEndpoint)
    if (endpoint === null || seen.has(endpoint)) continue
    seen.add(endpoint)
    endpoints.push({ endpoint, service })
  }
  return endpoints
}

export interface ConnectAttempt {
  readonly endpoint: string
  readonly connected: boolean
  readonly reason: string | null
}

/** `adb connect` 的输出不靠退出码，按文案判定。 */
export function parseConnectOutput(endpoint: string, output: string): ConnectAttempt {
  const text = output.toLowerCase()
  if (text.includes('already connected') || /(^|\s)connected to\s/.test(text)) {
    return { endpoint, connected: true, reason: null }
  }
  const reason = text.includes('no route')
    ? 'no-route'
    : text.includes('failed to connect') || text.includes('cannot connect')
      ? 'refused'
      : text.includes('unable to connect')
        ? 'unreachable'
        : 'unknown'
  return { endpoint, connected: false, reason }
}

/** 本机 IPv4 子网的可用主机地址；跳过回环、169.254 与超过 maxHosts 的子网。 */
export function subnetHosts(address: string, netmask: string, maxHosts = 1024): string[] {
  const addressValue = parseIpv4(address)
  const maskValue = parseIpv4(netmask)
  if (addressValue === null || maskValue === null) return []
  if ((addressValue & 0xff000000) >>> 0 === 0x7f000000) return []
  if ((addressValue & 0xffff0000) >>> 0 === 0xa9fe0000) return []

  const prefix = popcount(maskValue)
  if (prefix >= 31) return []
  const hostCount = 2 ** (32 - prefix) - 2
  if (hostCount > maxHosts) return []

  const network = (addressValue & maskValue) >>> 0
  const broadcast = (network | (~maskValue >>> 0)) >>> 0
  const hosts: string[] = []
  for (let value = network + 1; value < broadcast; value += 1) {
    hosts.push(formatIpv4(value))
  }
  return hosts
}

export interface LocalSubnet {
  readonly address: string
  readonly netmask: string
  readonly name: string
}

/** 只取物理/虚拟网卡上可扫描的 IPv4。 */
export function localIpv4Subnets(
  interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces(),
): LocalSubnet[] {
  const subnets: LocalSubnet[] = []
  for (const [name, list] of Object.entries(interfaces)) {
    for (const info of list ?? []) {
      if (info.family !== 'IPv4' || info.internal) continue
      if (info.address.startsWith('127.') || info.address.startsWith('169.254.')) continue
      if (info.netmask === '' || info.netmask === '255.255.255.255') continue
      subnets.push({ address: info.address, netmask: info.netmask, name })
    }
  }
  return subnets
}

/** 单端口探测：250 ms 内连上即视为开放。 */
export function probePort(host: string, port: number, timeoutMs = 250): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    const socket = connect({ host, port })
    const finish = (open: boolean) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

/** 以固定并发跑完全部任务，结果保持输入顺序。 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let index = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const current = index
      index += 1
      const item = items[current]
      if (item === undefined) return
      results[current] = await worker(item)
    }
  })
  await Promise.all(runners)
  return results
}

export interface ScanOptions {
  readonly subnets?: readonly LocalSubnet[]
  readonly port?: number
  readonly concurrency?: number
  readonly probe?: (host: string, port: number) => Promise<boolean>
  readonly maxTotalHosts?: number
}

/**
 * 扫描本机各 IPv4 子网的 adb 端口（默认 5555），返回开放的主机地址。
 * 手动刷新才调用；后台轮询不扫网段。
 */
export async function scanLanForAdb(options: ScanOptions = {}): Promise<string[]> {
  const port = options.port ?? DEFAULT_ADB_PORT
  const probe = options.probe ?? probePort
  const subnets = options.subnets ?? localIpv4Subnets()
  const maxTotalHosts = options.maxTotalHosts ?? 2048

  const hosts: string[] = []
  const seen = new Set<string>()
  for (const subnet of subnets) {
    for (const host of subnetHosts(subnet.address, subnet.netmask)) {
      if (seen.has(host)) continue
      seen.add(host)
      hosts.push(host)
      if (hosts.length >= maxTotalHosts) break
    }
    if (hosts.length >= maxTotalHosts) break
  }

  const results = await mapLimit(hosts, options.concurrency ?? 64, async (host) => ({
    host,
    open: await probe(host, port),
  }))
  return results.filter((item) => item.open).map((item) => item.host)
}
