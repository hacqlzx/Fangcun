import { BlockList, isIP } from 'node:net'
import type { NetworkInterfaceInfo } from 'node:os'

/** 局域网快传的纯逻辑：文件名、网卡筛选、子网判断、Range 与 UA 标签。 */

export interface LanAddress {
  readonly address: string
  readonly interfaceName: string
  readonly prefixLength: number
  readonly label: string
  readonly preferred: boolean
}

const VIRTUAL_INTERFACE =
  /vEthernet|VMware|VirtualBox|Tailscale|ZeroTier|WSL|Hyper-V|Loopback|Bluetooth|Npcap|TAP-Windows|WireGuard|OpenVPN|docker|br-|utun|tun\d|tap\d/i
const PREFERRED_INTERFACE = /Wi-?Fi|WLAN|Wireless|以太网|Ethernet/i
const RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i
const MAX_FILE_NAME_LENGTH = 120

/** 点分十进制掩码 → 前缀长度；必须是连续的 1 后接连续的 0。 */
export function netmaskToPrefixLength(netmask: string): number | null {
  const parts = netmask.split('.')
  if (parts.length !== 4) return null
  let prefix = 0
  let seenZero = false
  for (const part of parts) {
    const value = Number(part)
    if (!Number.isInteger(value) || value < 0 || value > 255) return null
    for (let bit = 7; bit >= 0; bit -= 1) {
      const on = ((value >> bit) & 1) === 1
      if (seenZero && on) return null
      if (on) prefix += 1
      else seenZero = true
    }
  }
  return prefix
}

/** 只认 RFC1918 三段私网地址；APIPA 与公网地址不算。 */
export function isPrivateIpv4(address: string): boolean {
  if (isIP(address) !== 4) return false
  const parts = address.split('.').map(Number)
  const a = parts[0] ?? 0
  const b = parts[1] ?? 0
  if (a === 10) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  return false
}

/** 常见虚拟网卡（VPN / 虚拟机 / 容器）按名称识别。 */
export function interfaceLooksVirtual(interfaceName: string): boolean {
  return VIRTUAL_INTERFACE.test(interfaceName)
}

/** Wi-Fi / 以太网且不是虚拟网卡时视为首选。 */
export function interfaceLooksPreferred(interfaceName: string): boolean {
  return PREFERRED_INTERFACE.test(interfaceName) && !interfaceLooksVirtual(interfaceName)
}

/** 手机通常在同一 Wi-Fi，优先 Wi-Fi，其次有线，最后其他物理网卡。 */
function interfacePriority(interfaceName: string): number {
  if (interfaceLooksVirtual(interfaceName)) return 3
  if (/Wi-?Fi|WLAN|Wireless/i.test(interfaceName)) return 0
  if (/以太网|Ethernet/i.test(interfaceName)) return 1
  return 2
}

/**
 * 从 `os.networkInterfaces()` 的结果里挑出可用的局域网 IPv4。
 * 只保留 RFC1918 地址，排除回环、APIPA 与常见虚拟网卡；Wi-Fi / 以太网排前。
 */
export function pickLanAddresses(
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>,
): readonly LanAddress[] {
  const candidates: LanAddress[] = []
  const seen = new Set<string>()

  for (const [interfaceName, infos] of Object.entries(interfaces)) {
    if (infos === undefined) continue
    for (const info of infos) {
      const family = String(info.family)
      if (family !== 'IPv4' || info.internal) continue
      if (!isPrivateIpv4(info.address)) continue
      if (interfaceLooksVirtual(interfaceName)) continue
      if (seen.has(info.address)) continue

      const prefixLength =
        info.cidr === null ? netmaskToPrefixLength(info.netmask) : parseCidrPrefix(info.cidr)
      if (prefixLength === null) continue

      seen.add(info.address)
      candidates.push({
        address: info.address,
        interfaceName,
        prefixLength,
        label: `${interfaceName} · ${info.address}`,
        preferred: interfaceLooksPreferred(interfaceName),
      })
    }
  }

  candidates.sort((left, right) => {
    const priority = interfacePriority(left.interfaceName) - interfacePriority(right.interfaceName)
    if (priority !== 0) return priority
    if (left.preferred !== right.preferred) return left.preferred ? -1 : 1
    return compareIpv4(left.address, right.address)
  })
  return candidates
}

function parseCidrPrefix(cidr: string): number | null {
  const slash = cidr.lastIndexOf('/')
  if (slash < 0) return null
  const prefix = Number(cidr.slice(slash + 1))
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null
  return prefix
}

function compareIpv4(left: string, right: string): number {
  const a = left.split('.').map(Number)
  const b = right.split('.').map(Number)
  for (let index = 0; index < 4; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/** 去掉 IPv4-mapped IPv6 前缀，得到统一的点分地址。 */
export function normalizeRemoteAddress(address: string): string {
  return address.startsWith('::ffff:') ? address.slice('::ffff:'.length) : address
}

/** 回环放行；其余必须是任一候选网卡的网段。 */
export function isAllowedRemote(remoteAddress: string, addresses: readonly LanAddress[]): boolean {
  const address = normalizeRemoteAddress(remoteAddress)
  if (address === '127.0.0.1' || address === '::1') return true
  if (isIP(address) !== 4) return false
  if (addresses.length === 0) return false
  const list = new BlockList()
  for (const candidate of addresses) {
    list.addSubnet(candidate.address, candidate.prefixLength, 'ipv4')
  }
  return list.check(address, 'ipv4')
}

/** 生成 Windows 安全文件名：去控制字符与保留字符、避开设备名、保留扩展名截断。 */
export function sanitizeFileName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? ''
  const withoutControls = [...base]
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0
      return code >= 0x20 && code !== 0x7f
    })
    .join('')
  let cleaned = withoutControls
    .replace(/[<>:"/\\|?*]/g, '_')
    .trim()
    .replace(/[. ]+$/g, '')

  if (cleaned === '' || cleaned === '.' || cleaned === '..') cleaned = '未命名'
  const stem = cleaned.split('.')[0] ?? ''
  if (RESERVED_NAME.test(stem)) cleaned = `_${cleaned}`

  if (cleaned.length > MAX_FILE_NAME_LENGTH) {
    const dot = cleaned.lastIndexOf('.')
    const extension = dot > 0 ? cleaned.slice(dot) : ''
    const basePart = dot > 0 ? cleaned.slice(0, dot) : cleaned
    const keep = Math.max(1, MAX_FILE_NAME_LENGTH - extension.length)
    cleaned = `${basePart.slice(0, keep).replace(/[. ]+$/g, '')}${extension}`
  }
  return cleaned
}

/** 同名文件追加 ` (1)`、` (2)`，扩展名保持在最后。 */
export function buildCandidateName(name: string, index: number): string {
  if (index <= 0) return name
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return `${name} (${index})`
  return `${name.slice(0, dot)} (${index})${name.slice(dot)}`
}

export type RangeResult =
  | { readonly kind: 'none' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'satisfiable'; readonly start: number; readonly end: number }

/** 只接受单段 Range；多段按非法处理，避免实现复杂度与资源放大。 */
export function parseRange(header: string | undefined, size: number): RangeResult {
  if (header === undefined || header.trim() === '') return { kind: 'none' }
  if (size <= 0) return { kind: 'invalid' }
  if (!header.startsWith('bytes=')) return { kind: 'invalid' }

  const spec = header.slice('bytes='.length)
  if (spec.includes(',')) return { kind: 'invalid' }
  const match = /^(\d*)-(\d*)$/.exec(spec)
  if (match === null) return { kind: 'invalid' }

  const [, rawStart = '', rawEnd = ''] = match
  if (rawStart === '' && rawEnd === '') return { kind: 'invalid' }

  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { kind: 'invalid' }
    return { kind: 'satisfiable', start: Math.max(0, size - suffix), end: size - 1 }
  }

  const start = Number(rawStart)
  if (!Number.isSafeInteger(start) || start < 0 || start >= size) return { kind: 'invalid' }
  if (rawEnd === '') return { kind: 'satisfiable', start, end: size - 1 }

  const end = Number(rawEnd)
  if (!Number.isSafeInteger(end) || end < start) return { kind: 'invalid' }
  return { kind: 'satisfiable', start, end: Math.min(end, size - 1) }
}

/** 在线设备只显示「设备 · 浏览器」，不展示完整 UA。 */
export function parseUserAgentLabel(userAgent: string | undefined): string {
  const ua = userAgent ?? ''
  const device = /iPhone|iPod/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua))
      ? 'iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Macintosh|Mac OS X/i.test(ua)
            ? 'Mac'
            : '浏览器'

  const browser = /EdgiOS|Edg\//i.test(ua)
    ? 'Edge'
    : /CriOS|Chrome\//i.test(ua)
      ? 'Chrome'
      : /FxiOS|Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : '浏览器'

  return `${device} · ${browser}`
}
