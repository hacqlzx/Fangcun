/**
 * 网络工具箱服务：读取本机网卡与默认网关，扫描选定子网并组装设备列表。
 * 所有系统命令与网络探测都留在主进程，渲染层只收到 schema 校验过的纯数据。
 */

import { hostname as osHostname } from 'node:os'
import type {
  NetworkDevice,
  NetworkInfo,
  NetworkInterfaceInfo,
  NetworkScanOutcome,
} from '@fangcun/contracts'
import { networkFail } from '@fangcun/contracts'
import {
  classifyRole,
  compareIpv4,
  type DefaultRoute,
  type HostProbeResult,
  listLanInterfaces,
  MAX_SCAN_HOSTS,
  mapLimit,
  probeHost,
  readArpTable,
  readDefaultRoute,
  reverseHostname,
  SCAN_PORTS,
  subnetHosts,
} from './scan'

export interface NetworkServiceDeps {
  readonly listInterfaces?: () => NetworkInterfaceInfo[]
  readonly readRoute?: () => Promise<DefaultRoute | null>
  readonly readArp?: () => Promise<Record<string, string>>
  readonly probe?: (
    host: string,
    ports: readonly number[],
    timeoutMs: number,
  ) => Promise<HostProbeResult>
  readonly reverse?: (ip: string) => Promise<string | null>
  readonly hostname?: () => string
  readonly ports?: readonly number[]
  readonly concurrency?: number
  readonly timeoutMs?: number
}

/** 网络工具箱主进程服务。 */
export class NetworkService {
  private readonly listInterfaces: () => NetworkInterfaceInfo[]
  private readonly readRoute: () => Promise<DefaultRoute | null>
  private readonly readArp: () => Promise<Record<string, string>>
  private readonly probe: (
    host: string,
    ports: readonly number[],
    timeoutMs: number,
  ) => Promise<HostProbeResult>
  private readonly reverse: (ip: string) => Promise<string | null>
  private readonly hostname: () => string
  private readonly ports: readonly number[]
  private readonly concurrency: number
  private readonly timeoutMs: number

  constructor(deps: NetworkServiceDeps = {}) {
    this.listInterfaces = deps.listInterfaces ?? listLanInterfaces
    this.readRoute = deps.readRoute ?? readDefaultRoute
    this.readArp = deps.readArp ?? readArpTable
    this.probe = deps.probe ?? probeHost
    this.reverse = deps.reverse ?? reverseHostname
    this.hostname = deps.hostname ?? osHostname
    this.ports = deps.ports ?? SCAN_PORTS
    this.concurrency = deps.concurrency ?? 32
    this.timeoutMs = deps.timeoutMs ?? 380
  }

  /** 本机网卡、默认网关与默认网卡；不触发扫描。 */
  async getInfo(): Promise<NetworkInfo> {
    const interfaces = this.listInterfaces()
    const route = await this.readRoute()
    return {
      hostname: this.hostname(),
      interfaces,
      gateway: route?.gateway ?? null,
      defaultAddress: this.pickInterface(interfaces, route)?.address ?? null,
    }
  }

  /** 扫描指定本机地址所在网卡（null 用默认网卡）的局域网，返回在线设备。 */
  async scan(address: string | null): Promise<NetworkScanOutcome> {
    const started = Date.now()
    const interfaces = this.listInterfaces()
    const route = await this.readRoute()
    const target =
      address === null
        ? this.pickInterface(interfaces, route)
        : (interfaces.find((item) => item.address === address) ?? null)
    if (target === null) return networkFail('NO_INTERFACE')

    const range = subnetHosts(target.address, target.prefixLength, MAX_SCAN_HOSTS)
    if (range.kind === 'too-large') {
      return networkFail('SUBNET_TOO_LARGE', `${target.address}/${target.prefixLength}`)
    }

    const probes = await mapLimit(range.hosts, this.concurrency, (host) =>
      this.probe(host, this.ports, this.timeoutMs),
    )
    // ARP 邻居表在本轮连接之后才完整，必须放在探测结束再读。
    const arp = await this.readArp()

    const selfAddresses = new Set(interfaces.map((item) => item.address))
    const macByAddress = new Map(interfaces.map((item) => [item.address, item.mac]))
    const gateway = route?.gateway ?? null
    const hostname = this.hostname()

    // 手机的防火墙通常直接丢弃 SYN 且不回 RST，只靠 TCP 探测会把在线手机判成不可达；
    // 同网段探测必然触发一次 ARP 解析，邻居表命中同样足以证明设备在线。
    const alive = range.hosts.flatMap((ip, index) => {
      const probe = probes[index]
      if (probe === undefined) return []
      if (!probe.alive && arp[ip] === undefined) return []
      const result: HostProbeResult = probe.alive
        ? probe
        : { alive: true, latencyMs: null, openPorts: [] }
      return [
        {
          ip,
          probe: result,
          isSelf: selfAddresses.has(ip),
          isGateway: ip === gateway,
        },
      ]
    })

    const names = new Map<string, string>()
    await mapLimit(
      alive.filter((item) => !item.isSelf),
      8,
      async (item) => {
        const name = await this.reverse(item.ip)
        if (name !== null) names.set(item.ip, name)
      },
    )

    const devices: NetworkDevice[] = alive
      .map(({ ip, probe, isSelf, isGateway }) => ({
        ip,
        // 本机不会出现在 ARP 表里，用网卡自身地址补齐 MAC。
        mac: arp[ip] ?? macByAddress.get(ip) ?? null,
        hostname: isSelf ? hostname : (names.get(ip) ?? null),
        latencyMs: probe.latencyMs,
        openPorts: probe.openPorts,
        role: classifyRole({ isSelf, isGateway, openPorts: probe.openPorts }),
        isSelf,
        isGateway,
      }))
      .sort(compareDevices)

    return {
      ok: true,
      value: {
        interface: target,
        scannedAt: Date.now(),
        durationMs: Date.now() - started,
        hostCount: range.hosts.length,
        devices,
      },
    }
  }

  /** 默认网卡：优先匹配默认路由的本机地址，其次 Wi-Fi / 以太网，最后第一个可用网卡。 */
  private pickInterface(
    interfaces: readonly NetworkInterfaceInfo[],
    route: DefaultRoute | null,
  ): NetworkInterfaceInfo | null {
    if (route !== null) {
      const matched = interfaces.find((item) => item.address === route.interfaceAddress)
      if (matched !== undefined) return matched
    }
    return interfaces.find((item) => item.preferred) ?? interfaces[0] ?? null
  }
}

/** 网关排最前，其次本机，其余按 IP 升序。 */
function compareDevices(left: NetworkDevice, right: NetworkDevice): number {
  if (left.isGateway !== right.isGateway) return left.isGateway ? -1 : 1
  if (left.isSelf !== right.isSelf) return left.isSelf ? -1 : 1
  return compareIpv4(left.ip, right.ip)
}
