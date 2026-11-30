/**
 * 网络工具箱的纯逻辑与探测原语：网卡枚举、子网展开、ARP / 路由解析与 TCP 存活探测。
 * 不依赖 Electron，可在测试里注入命令输出与探针结果。
 */

import { execFile } from 'node:child_process'
import { promises as dns } from 'node:dns'
import { connect } from 'node:net'
import { networkInterfaces } from 'node:os'
import type { NetworkDeviceRole, NetworkInterfaceInfo } from '@fangcun/contracts'

/** 常见虚拟网卡；列出来但不作为默认扫描目标。 */
const VIRTUAL_INTERFACE =
  /vEthernet|VMware|VirtualBox|Tailscale|ZeroTier|WSL|Hyper-V|Loopback|Bluetooth|Npcap|TAP-Windows|WireGuard|OpenVPN|docker|br-|utun|tun\d|tap\d/i
/** Wi-Fi / 以太网优先。 */
const PREFERRED_INTERFACE = /Wi-?Fi|WLAN|Wireless|以太网|Ethernet/i

/** 扫描端口：覆盖 Web、远程管理、打印与手机同步等常见服务。 */
export const SCAN_PORTS = [80, 443, 22, 445, 3389, 139, 9100, 62078, 5555, 8009, 8080, 53] as const

/** 单次扫描最多覆盖的主机数；更大的网段直接拒绝，避免误扫企业网络。 */
export const MAX_SCAN_HOSTS = 1024

const ARP_ROW = /(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})(?:\s|$)/
const DEFAULT_ROUTE_ROW =
  /^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})\s+(\d{1,3}(?:\.\d{1,3}){3})/m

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

export function formatIpv4(value: number): string {
  return [value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff].join('.')
}

export function isPrivateIpv4(address: string): boolean {
  const value = parseIpv4(address)
  if (value === null) return false
  const first = value >>> 24
  const second = (value >>> 16) & 0xff
  if (first === 10) return true
  if (first === 172 && second >= 16 && second <= 31) return true
  if (first === 192 && second === 168) return true
  return false
}

/** 点分掩码 → 前缀长度；必须是连续的 1 后接连续的 0。 */
export function netmaskToPrefixLength(netmask: string): number | null {
  const value = parseIpv4(netmask)
  if (value === null) return null
  let prefix = 0
  let seenZero = false
  for (let bit = 31; bit >= 0; bit -= 1) {
    const on = ((value >>> bit) & 1) === 1
    if (seenZero && on) return null
    if (on) prefix += 1
    else seenZero = true
  }
  return prefix
}

/** 去掉网络地址与广播地址后的可用主机数。 */
export function hostCountOfPrefix(prefixLength: number): number {
  if (prefixLength >= 31 || prefixLength < 0) return 0
  return 2 ** (32 - prefixLength) - 2
}

/** 把可扫描的网卡按「优先」与实际地址排序；虚拟网卡仍列出，但不优先。 */
export function listLanInterfaces(
  interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces(),
): NetworkInterfaceInfo[] {
  const result: NetworkInterfaceInfo[] = []
  const seen = new Set<string>()

  for (const [name, infos] of Object.entries(interfaces)) {
    if (infos === undefined) continue
    for (const info of infos) {
      if (info.family !== 'IPv4' || info.internal) continue
      if (!isPrivateIpv4(info.address)) continue
      if (seen.has(info.address)) continue
      const prefixLength = netmaskToPrefixLength(info.netmask)
      if (prefixLength === null || prefixLength > 30) continue
      const hostCount = hostCountOfPrefix(prefixLength)
      if (hostCount === 0) continue

      seen.add(info.address)
      const mac =
        info.mac === '' || info.mac === '00:00:00:00:00:00'
          ? null
          : info.mac.replace(/-/g, ':').toUpperCase()
      result.push({
        name,
        address: info.address,
        netmask: info.netmask,
        mac,
        prefixLength,
        hostCount,
        preferred: PREFERRED_INTERFACE.test(name) && !VIRTUAL_INTERFACE.test(name),
      })
    }
  }

  result.sort((left, right) => {
    if (left.preferred !== right.preferred) return left.preferred ? -1 : 1
    return compareIpv4(left.address, right.address)
  })
  return result
}

/** 按数值比较 IPv4，避免字符串排序把 192.168.1.10 排到 192.168.1.2 前面。 */
export function compareIpv4(left: string, right: string): number {
  return (parseIpv4(left) ?? 0) - (parseIpv4(right) ?? 0)
}

export type SubnetHosts =
  | { readonly kind: 'ok'; readonly hosts: string[] }
  | { readonly kind: 'too-large' }

/** 展开子网内的全部可用主机地址；网段过大时返回 too-large 而不是截断。 */
export function subnetHosts(
  address: string,
  prefixLength: number,
  maxHosts = MAX_SCAN_HOSTS,
): SubnetHosts {
  if (!Number.isInteger(prefixLength) || prefixLength < 0 || prefixLength > 30) {
    return { kind: 'ok', hosts: [] }
  }
  if (hostCountOfPrefix(prefixLength) > maxHosts) return { kind: 'too-large' }
  const addressValue = parseIpv4(address)
  if (addressValue === null) return { kind: 'ok', hosts: [] }

  const mask = prefixLength === 0 ? 0 : (0xffffffff << (32 - prefixLength)) >>> 0
  const network = (addressValue & mask) >>> 0
  const broadcast = (network | (~mask >>> 0)) >>> 0
  const hosts: string[] = []
  for (let value = network + 1; value < broadcast; value += 1) {
    hosts.push(formatIpv4(value))
  }
  return { kind: 'ok', hosts }
}

export interface DefaultRoute {
  readonly gateway: string
  readonly interfaceAddress: string
}

/** 解析 Windows `route print -4` 的默认路由；忽略 0.0.0.0 的按链路默认路由。 */
export function parseDefaultRoute(output: string): DefaultRoute | null {
  const match = DEFAULT_ROUTE_ROW.exec(output)
  if (match === null) return null
  const gateway = match[1]
  const interfaceAddress = match[2]
  if (gateway === undefined || interfaceAddress === undefined) return null
  if (parseIpv4(gateway) === null || parseIpv4(interfaceAddress) === null) return null
  if (gateway === '0.0.0.0') return null
  return { gateway, interfaceAddress }
}

/** 解析 Windows `arp -a`，输出统一为 `AA:BB:CC:DD:EE:FF`；跳过组播与全零 / 全广播条目。 */
export function parseArpTable(output: string): Record<string, string> {
  const table: Record<string, string> = {}
  for (const line of output.split(/\r?\n/)) {
    const match = ARP_ROW.exec(line)
    if (match === null) continue
    const ip = match[1]
    const mac = match[2]
    if (ip === undefined || mac === undefined) continue
    const normalized = mac.replace(/-/g, ':').toUpperCase()
    if (normalized === '00:00:00:00:00:00' || normalized === 'FF:FF:FF:FF:FF:FF') continue
    const firstOctet = Number.parseInt(normalized.slice(0, 2), 16)
    if (!Number.isFinite(firstOctet) || (firstOctet & 1) === 1) continue
    table[ip] = normalized
  }
  return table
}

/** 根据开放端口与本机 / 网关身份推断设备类型；顺序即优先级。 */
export function classifyRole(input: {
  readonly isSelf: boolean
  readonly isGateway: boolean
  readonly openPorts: readonly number[]
}): NetworkDeviceRole {
  if (input.isSelf) return 'self'
  if (input.isGateway) return 'gateway'
  const ports = new Set(input.openPorts)
  if (ports.has(9100) || ports.has(631) || ports.has(515)) return 'printer'
  if (ports.has(62078) || ports.has(5555)) return 'phone'
  if (ports.has(22) && (ports.has(445) || ports.has(139))) return 'nas'
  if (ports.has(445) || ports.has(3389) || ports.has(139)) return 'computer'
  if (ports.has(22) || ports.has(80) || ports.has(443)) return 'server'
  return 'unknown'
}

export type PortProbeState = 'open' | 'refused' | 'dead'

export interface PortProbeResult {
  readonly port: number
  readonly state: PortProbeState
  readonly elapsedMs: number
}

/**
 * 单端口 TCP 探测：连上为 open；被拒绝（ECONNREFUSED / ECONNRESET）说明主机在线但端口关闭；
 * 其余错误与超时视为不可达。超时使用 socket 自身的 setTimeout，避免计时器泄漏。
 */
export function probePort(host: string, port: number, timeoutMs = 380): Promise<PortProbeResult> {
  return new Promise((resolve) => {
    const started = performance.now()
    let settled = false
    const socket = connect({ host, port })
    const finish = (state: PortProbeState) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve({ port, state, elapsedMs: Math.round(performance.now() - started) })
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => finish('open'))
    socket.once('timeout', () => finish('dead'))
    socket.once('error', (error: NodeJS.ErrnoException) => {
      const code = error.code
      finish(
        code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'ECONNABORTED'
          ? 'refused'
          : 'dead',
      )
    })
  })
}

export interface HostProbeResult {
  readonly alive: boolean
  readonly latencyMs: number | null
  readonly openPorts: number[]
}

/** 并发探测一台主机的全部端口；任一端口有响应即视为在线。 */
export async function probeHost(
  host: string,
  ports: readonly number[],
  timeoutMs = 380,
): Promise<HostProbeResult> {
  const outcomes = await Promise.all(ports.map((port) => probePort(host, port, timeoutMs)))
  const reachable = outcomes.filter((item) => item.state !== 'dead')
  if (reachable.length === 0) return { alive: false, latencyMs: null, openPorts: [] }
  return {
    alive: true,
    latencyMs: Math.min(...reachable.map((item) => item.elapsedMs)),
    openPorts: outcomes
      .filter((item) => item.state === 'open')
      .map((item) => item.port)
      .sort((left, right) => left - right),
  }
}

/** 反向 DNS 只做锦上添花：超时或失败都返回 null，不阻塞扫描。 */
export async function reverseHostname(ip: string, timeoutMs = 450): Promise<string | null> {
  let timer: NodeJS.Timeout | undefined
  try {
    const names = await Promise.race([
      dns.reverse(ip).catch(() => [] as string[]),
      new Promise<string[]>((resolve) => {
        timer = setTimeout(() => resolve([]), timeoutMs)
      }),
    ])
    const name = names.find((item) => item !== '' && item !== ip)
    return name === undefined ? null : name.replace(/\.$/, '')
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

function runCommand(
  file: string,
  args: readonly string[],
  timeoutMs = 1800,
): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      file,
      [...args],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (typeof stdout === 'string' && stdout.trim() !== '') {
          resolve(stdout)
          return
        }
        resolve(error === null ? '' : null)
      },
    )
  })
}

/** 读取 ARP 表；非 Windows 或命令失败时返回空表。 */
export async function readArpTable(): Promise<Record<string, string>> {
  if (process.platform !== 'win32') return {}
  const output = await runCommand('arp', ['-a'])
  return output === null ? {} : parseArpTable(output)
}

/** 读取默认路由；非 Windows 或命令失败时返回 null。 */
export async function readDefaultRoute(): Promise<DefaultRoute | null> {
  if (process.platform !== 'win32') return null
  const output = await runCommand('route', ['print', '-4'])
  return output === null ? null : parseDefaultRoute(output)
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
