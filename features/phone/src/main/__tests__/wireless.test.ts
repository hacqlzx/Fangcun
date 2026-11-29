import { describe, expect, it } from 'vitest'
import {
  localIpv4Subnets,
  mapLimit,
  normalizeWifiEndpoint,
  parseConnectOutput,
  parseMdnsServices,
  scanLanForAdb,
  subnetHosts,
} from '../wireless'

describe('parseMdnsServices', () => {
  it('只保留 adb 与 adb-tls-connect，忽略配对服务与畸形行', () => {
    const output = [
      'List of discovered mdns services',
      'adb-R58M1234\t_adb._tcp\t192.168.1.5:5555',
      'adb-R58M5678\t_adb-tls-connect._tcp\t192.168.1.6:41235',
      'adb-R58M9999\t_adb-tls-pairing._tcp\t192.168.1.7:37000',
      'broken-line',
      'adb-dup\t_adb._tcp\t192.168.1.5:5555',
      'adb-extra\t_adb._tcp\t192.168.1.8:5555\textra',
      '',
    ].join('\n')

    expect(parseMdnsServices(output)).toEqual([
      { endpoint: '192.168.1.5:5555', service: 'adb' },
      { endpoint: '192.168.1.6:41235', service: 'adb-tls-connect' },
    ])
  })

  it('服务类型带尾点也能解析，空输出返回空列表', () => {
    expect(parseMdnsServices('adb-x\t_adb._tcp.\t10.0.0.2:5555\n')).toEqual([
      { endpoint: '10.0.0.2:5555', service: 'adb' },
    ])
    expect(parseMdnsServices('')).toEqual([])
  })
})

describe('normalizeWifiEndpoint', () => {
  it('裸 IP 与主机名补 5555，显式端口保留', () => {
    expect(normalizeWifiEndpoint('192.168.1.5')).toBe('192.168.1.5:5555')
    expect(normalizeWifiEndpoint(' 192.168.1.5 ')).toBe('192.168.1.5:5555')
    expect(normalizeWifiEndpoint('192.168.1.5:4444')).toBe('192.168.1.5:4444')
    expect(normalizeWifiEndpoint('phone.local:5555')).toBe('phone.local:5555')
  })

  it('拒绝协议头、空格、非法端口与非法 IPv4', () => {
    expect(normalizeWifiEndpoint('http://192.168.1.5')).toBeNull()
    expect(normalizeWifiEndpoint('192.168.1.5 5555')).toBeNull()
    expect(normalizeWifiEndpoint('192.168.1.5:0')).toBeNull()
    expect(normalizeWifiEndpoint('192.168.1.5:70000')).toBeNull()
    expect(normalizeWifiEndpoint('999.1.1.1')).toBeNull()
    expect(normalizeWifiEndpoint('')).toBeNull()
  })
})

describe('parseConnectOutput', () => {
  it('已连接与成功连接视为成功', () => {
    expect(parseConnectOutput('a:5555', 'connected to a:5555').connected).toBe(true)
    expect(parseConnectOutput('a:5555', 'already connected to a:5555').connected).toBe(true)
  })

  it('失败按原因归类', () => {
    expect(
      parseConnectOutput('a:5555', "failed to connect to 'a:5555': Connection refused").reason,
    ).toBe('refused')
    expect(parseConnectOutput('a:5555', 'cannot connect to a:5555: No route to host').reason).toBe(
      'no-route',
    )
    expect(parseConnectOutput('a:5555', 'unable to connect to a:5555').reason).toBe('unreachable')
  })
})

describe('subnetHosts', () => {
  it('/30 只含两个可用地址；/24 有 254 个', () => {
    expect(subnetHosts('192.168.1.5', '255.255.255.252')).toEqual(['192.168.1.5', '192.168.1.6'])
    expect(subnetHosts('192.168.1.5', '255.255.255.0')).toHaveLength(254)
  })

  it('跳过回环、169.254 与超过 1024 台的子网', () => {
    expect(subnetHosts('127.0.0.1', '255.255.255.0')).toEqual([])
    expect(subnetHosts('169.254.1.2', '255.255.255.0')).toEqual([])
    expect(subnetHosts('10.0.0.5', '255.255.248.0')).toEqual([])
  })

  it('非法地址与掩码返回空', () => {
    expect(subnetHosts('not-an-ip', '255.255.255.0')).toEqual([])
    expect(subnetHosts('192.168.1.5', '255.0.255.0')).toEqual([])
  })
})

describe('localIpv4Subnets', () => {
  it('过滤回环、内部网卡、IPv6 与 169.254', () => {
    const subnets = localIpv4Subnets({
      Ethernet: [
        { address: '192.168.1.20', netmask: '255.255.255.0', family: 'IPv4', internal: false },
        { address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false },
        { address: '169.254.10.1', netmask: '255.255.0.0', family: 'IPv4', internal: false },
      ] as never,
      Loopback: [
        { address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', internal: true },
      ] as never,
    })
    expect(subnets).toEqual([
      { address: '192.168.1.20', netmask: '255.255.255.0', name: 'Ethernet' },
    ])
  })
})

describe('scanLanForAdb', () => {
  it('只返回端口开放的主机，并受 maxTotalHosts 限制', async () => {
    const probed: string[] = []
    const hosts = await scanLanForAdb({
      subnets: [{ address: '192.168.1.4', netmask: '255.255.255.252', name: 'eth' }],
      concurrency: 2,
      probe: async (host) => {
        probed.push(host)
        return host.endsWith('.6')
      },
    })
    expect(probed.sort()).toEqual(['192.168.1.5', '192.168.1.6'])
    expect(hosts).toEqual(['192.168.1.6'])
  })
})

describe('mapLimit', () => {
  it('保持结果顺序并限制并发', async () => {
    let running = 0
    let peak = 0
    const results = await mapLimit([1, 2, 3, 4, 5], 2, async (item) => {
      running += 1
      peak = Math.max(peak, running)
      await new Promise((resolve) => setTimeout(resolve, 5))
      running -= 1
      return item * 2
    })
    expect(results).toEqual([2, 4, 6, 8, 10])
    expect(peak).toBeLessThanOrEqual(2)
  })
})
