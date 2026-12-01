import type { NetworkInterfaceInfo } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  classifyRole,
  compareIpv4,
  hostCountOfPrefix,
  listLanInterfaces,
  netmaskToPrefixLength,
  parseArpTable,
  parseDefaultRoute,
  subnetHosts,
} from '../scan'
import { NetworkService } from '../service'

const fakeInterface = (address: string, netmask = '255.255.255.0'): NetworkInterfaceInfo => ({
  name: 'Wi-Fi',
  address,
  netmask,
  mac: null,
  prefixLength: netmaskToPrefixLength(netmask) ?? 0,
  hostCount: hostCountOfPrefix(netmaskToPrefixLength(netmask) ?? 0),
  preferred: true,
})

describe('netmaskToPrefixLength', () => {
  it('识别常见掩码，拒绝不连续掩码', () => {
    expect(netmaskToPrefixLength('255.255.255.0')).toBe(24)
    expect(netmaskToPrefixLength('255.255.0.0')).toBe(16)
    expect(netmaskToPrefixLength('255.255.255.255')).toBe(32)
    expect(netmaskToPrefixLength('255.0.255.0')).toBeNull()
    expect(netmaskToPrefixLength('24')).toBeNull()
  })
})

describe('subnetHosts', () => {
  it('/24 展开 254 个可用地址', () => {
    const result = subnetHosts('192.168.1.23', 24)
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    expect(result.hosts).toHaveLength(254)
    expect(result.hosts[0]).toBe('192.168.1.1')
    expect(result.hosts.at(-1)).toBe('192.168.1.254')
  })

  it('网段过大或前缀无主机时不误扫', () => {
    expect(subnetHosts('10.0.0.5', 8).kind).toBe('too-large')
    expect(subnetHosts('192.168.1.5', 31)).toEqual({ kind: 'ok', hosts: [] })
    expect(subnetHosts('192.168.1.5', 32)).toEqual({ kind: 'ok', hosts: [] })
  })
})

describe('listLanInterfaces', () => {
  it('只保留私网 IPv4，虚拟网卡仍列出但不优先', () => {
    const interfaces = {
      'Wi-Fi': [
        {
          address: '192.168.1.23',
          netmask: '255.255.255.0',
          family: 'IPv4' as const,
          mac: '00:11:22:33:44:55',
          internal: false,
          cidr: '192.168.1.23/24',
        },
      ],
      'vEthernet (WSL)': [
        {
          address: '172.23.0.1',
          netmask: '255.255.240.0',
          family: 'IPv4' as const,
          mac: '00:11:22:33:44:66',
          internal: false,
          cidr: '172.23.0.1/20',
        },
      ],
      Loopback: [
        {
          address: '127.0.0.1',
          netmask: '255.0.0.0',
          family: 'IPv4' as const,
          mac: '00:00:00:00:00:00',
          internal: true,
          cidr: '127.0.0.1/8',
        },
      ],
      Public: [
        {
          address: '8.8.8.8',
          netmask: '255.255.255.0',
          family: 'IPv4' as const,
          mac: '00:11:22:33:44:77',
          internal: false,
          cidr: '8.8.8.8/24',
        },
      ],
    }

    const result = listLanInterfaces(interfaces)
    expect(result.map((item) => item.name)).toEqual(['Wi-Fi', 'vEthernet (WSL)'])
    expect(result[0]?.preferred).toBe(true)
    expect(result[1]?.preferred).toBe(false)
  })
})

describe('parseDefaultRoute', () => {
  it('读取 Windows 默认路由的网关与本机地址', () => {
    const output = [
      'IPv4 路由表',
      '网络目标        网络掩码          网关       接口   跃点数',
      '          0.0.0.0          0.0.0.0      192.168.1.1    192.168.1.23     25',
      '        192.168.1.0    255.255.255.0        在链路上     192.168.1.23    281',
    ].join('\n')
    expect(parseDefaultRoute(output)).toEqual({
      gateway: '192.168.1.1',
      interfaceAddress: '192.168.1.23',
    })
  })

  it('没有默认路由或网关为 0.0.0.0 时返回 null', () => {
    expect(parseDefaultRoute('')).toBeNull()
    expect(
      parseDefaultRoute('          0.0.0.0          0.0.0.0      0.0.0.0    192.168.1.23     25'),
    ).toBeNull()
  })
})

describe('parseArpTable', () => {
  it('统一 MAC 格式，跳过组播与全广播条目', () => {
    const output = [
      '接口: 192.168.1.23 --- 0x8',
      '  Internet 地址         物理地址              类型',
      '  192.168.1.1           00-11-22-33-44-55     动态',
      '  192.168.1.255         ff-ff-ff-ff-ff-ff     静态',
      '  224.0.0.22            01-00-5e-00-00-16     静态',
      '  192.168.1.10          00:aa:bb:cc:dd:ee     动态',
    ].join('\n')
    expect(parseArpTable(output)).toEqual({
      '192.168.1.1': '00:11:22:33:44:55',
      '192.168.1.10': '00:AA:BB:CC:DD:EE',
    })
  })
})

describe('classifyRole', () => {
  it('本机与网关优先，其次按端口推断设备类型', () => {
    expect(classifyRole({ isSelf: true, isGateway: true, openPorts: [] })).toBe('self')
    expect(classifyRole({ isSelf: false, isGateway: true, openPorts: [80] })).toBe('gateway')
    expect(classifyRole({ isSelf: false, isGateway: false, openPorts: [9100] })).toBe('printer')
    expect(classifyRole({ isSelf: false, isGateway: false, openPorts: [62078] })).toBe('phone')
    expect(classifyRole({ isSelf: false, isGateway: false, openPorts: [22, 445] })).toBe('nas')
    expect(classifyRole({ isSelf: false, isGateway: false, openPorts: [3389] })).toBe('computer')
    expect(classifyRole({ isSelf: false, isGateway: false, openPorts: [443] })).toBe('server')
    expect(classifyRole({ isSelf: false, isGateway: false, openPorts: [] })).toBe('unknown')
  })
})

describe('compareIpv4', () => {
  it('按数值排序而不是字符串排序', () => {
    expect(compareIpv4('192.168.1.2', '192.168.1.10')).toBeLessThan(0)
  })
})

describe('NetworkService', () => {
  const interfaces = [fakeInterface('192.168.1.23')]

  it('没有可用网卡时返回 NO_INTERFACE', async () => {
    const service = new NetworkService({ listInterfaces: () => [], readRoute: async () => null })
    const result = await service.scan(null)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('NO_INTERFACE')
  })

  it('过大网段直接拒绝', async () => {
    const service = new NetworkService({
      listInterfaces: () => [fakeInterface('10.0.0.5', '255.0.0.0')],
      readRoute: async () => null,
    })
    const result = await service.scan(null)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('SUBNET_TOO_LARGE')
  })

  it('只保留在线主机，标记本机与网关并按网关优先排序', async () => {
    const service = new NetworkService({
      listInterfaces: () => interfaces,
      readRoute: async () => ({ gateway: '192.168.1.1', interfaceAddress: '192.168.1.23' }),
      readArp: async () => ({ '192.168.1.1': '00:11:22:33:44:55' }),
      hostname: () => 'DESKTOP-TEST',
      reverse: async (ip) => (ip === '192.168.1.1' ? 'router.lan' : null),
      probe: async (host) => {
        if (host === '192.168.1.1') return { alive: true, latencyMs: 1, openPorts: [80] }
        if (host === '192.168.1.23') return { alive: true, latencyMs: 2, openPorts: [] }
        if (host === '192.168.1.10') return { alive: true, latencyMs: 4, openPorts: [445] }
        return { alive: false, latencyMs: null, openPorts: [] }
      },
    })

    const result = await service.scan(null)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.value.hostCount).toBe(254)
    expect(result.value.devices.map((device) => device.ip)).toEqual([
      '192.168.1.1',
      '192.168.1.23',
      '192.168.1.10',
    ])
    expect(result.value.devices[0]).toMatchObject({
      isGateway: true,
      role: 'gateway',
      mac: '00:11:22:33:44:55',
      hostname: 'router.lan',
    })
    expect(result.value.devices[1]).toMatchObject({
      isSelf: true,
      role: 'self',
      hostname: 'DESKTOP-TEST',
    })
    expect(result.value.devices[2]?.role).toBe('computer')
  })

  it('仅 ARP 邻居表命中的设备也算在线，网段外的条目忽略', async () => {
    const service = new NetworkService({
      listInterfaces: () => interfaces,
      readRoute: async () => ({ gateway: '192.168.1.1', interfaceAddress: '192.168.1.23' }),
      readArp: async () => ({
        '192.168.1.4': '72:DD:58:89:58:23',
        '100.82.160.65': 'AA:BB:CC:DD:EE:01',
      }),
      hostname: () => 'DESKTOP-TEST',
      reverse: async (ip) => (ip === '192.168.1.4' ? 'PLA-AL10' : null),
      probe: async () => ({ alive: false, latencyMs: null, openPorts: [] }),
    })

    const result = await service.scan(null)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.value.devices.map((device) => device.ip)).toEqual(['192.168.1.4'])
    expect(result.value.devices[0]).toMatchObject({
      mac: '72:DD:58:89:58:23',
      hostname: 'PLA-AL10',
      latencyMs: null,
      openPorts: [],
      role: 'unknown',
      isSelf: false,
    })
  })

  it('按本机地址选择扫描目标', async () => {
    const service = new NetworkService({
      listInterfaces: () => [
        fakeInterface('192.168.1.23'),
        { ...fakeInterface('10.0.0.5'), name: 'Ethernet' },
      ],
      readRoute: async () => null,
      readArp: async () => ({}),
      probe: async () => ({ alive: false, latencyMs: null, openPorts: [] }),
      reverse: async () => null,
    })
    const result = await service.scan('10.0.0.5')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.interface.name).toBe('Ethernet')
    expect(result.value.interface.address).toBe('10.0.0.5')
  })
})
