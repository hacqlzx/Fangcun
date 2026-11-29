import type { NetworkInterfaceInfo } from 'node:os'
import { describe, expect, it } from 'vitest'
import {
  buildCandidateName,
  interfaceLooksPreferred,
  interfaceLooksVirtual,
  isAllowedRemote,
  netmaskToPrefixLength,
  parseRange,
  parseUserAgentLabel,
  pickLanAddresses,
  sanitizeFileName,
} from '../paths'

function ipv4(address: string, netmask = '255.255.255.0', internal = false): NetworkInterfaceInfo {
  return {
    address,
    netmask,
    family: 'IPv4',
    mac: '00:00:00:00:00:00',
    internal,
    cidr: `${address}/${netmaskToPrefixLength(netmask) ?? 24}`,
  }
}

describe('sanitizeFileName', () => {
  it('保留中文与 emoji，去掉路径部分', () => {
    expect(sanitizeFileName('会议纪要.md')).toBe('会议纪要.md')
    expect(sanitizeFileName('截图 2026-11-28.png')).toBe('截图 2026-11-28.png')
    expect(sanitizeFileName('🎉庆祝.txt')).toBe('🎉庆祝.txt')
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd')
    expect(sanitizeFileName('C:\\Users\\a\\报告.pdf')).toBe('报告.pdf')
  })

  it('替换 Windows 非法字符并处理保留名', () => {
    expect(sanitizeFileName('a<b>c:d"e|f?g*h.txt')).toBe('a_b_c_d_e_f_g_h.txt')
    expect(sanitizeFileName('CON')).toBe('_CON')
    expect(sanitizeFileName('con.txt')).toBe('_con.txt')
    expect(sanitizeFileName('LPT9.log')).toBe('_LPT9.log')
  })

  it('去掉结尾的点与空格，空名回退', () => {
    expect(sanitizeFileName('report.  ')).toBe('report')
    expect(sanitizeFileName('   ')).toBe('未命名')
    expect(sanitizeFileName('..')).toBe('未命名')
    expect(sanitizeFileName('/')).toBe('未命名')
  })

  it('限制长度并保留扩展名', () => {
    const long = `${'a'.repeat(200)}.md`
    const result = sanitizeFileName(long)
    expect(result.length).toBeLessThanOrEqual(120)
    expect(result.endsWith('.md')).toBe(true)
  })
})

describe('buildCandidateName', () => {
  it('追加序号并保留扩展名', () => {
    expect(buildCandidateName('report.pdf', 0)).toBe('report.pdf')
    expect(buildCandidateName('report.pdf', 1)).toBe('report (1).pdf')
    expect(buildCandidateName('report.pdf', 12)).toBe('report (12).pdf')
    expect(buildCandidateName('README', 2)).toBe('README (2)')
    expect(buildCandidateName('.env', 1)).toBe('.env (1)')
  })
})

describe('netmaskToPrefixLength', () => {
  it('支持常见掩码', () => {
    expect(netmaskToPrefixLength('255.255.255.0')).toBe(24)
    expect(netmaskToPrefixLength('255.255.0.0')).toBe(16)
    expect(netmaskToPrefixLength('255.255.255.128')).toBe(25)
    expect(netmaskToPrefixLength('255.0.0.0')).toBe(8)
  })

  it('拒绝非连续掩码与非法输入', () => {
    expect(netmaskToPrefixLength('255.0.255.0')).toBeNull()
    expect(netmaskToPrefixLength('255.255.255')).toBeNull()
    expect(netmaskToPrefixLength('abc')).toBeNull()
  })
})

describe('pickLanAddresses', () => {
  it('只保留私有 IPv4，过滤虚拟网卡并优先 Wi-Fi', () => {
    const addresses = pickLanAddresses({
      'vEthernet (WSL)': [ipv4('172.20.0.1')],
      'VMware Network Adapter VMnet8': [ipv4('192.168.56.1')],
      以太网: [ipv4('192.168.1.10')],
      'Wi-Fi': [ipv4('192.168.1.23')],
      Loopback: [ipv4('127.0.0.1', '255.0.0.0', true)],
      公网网卡: [ipv4('8.8.8.8')],
      自动地址: [ipv4('169.254.1.2')],
    })
    expect(addresses.map((item) => item.address)).toEqual(['192.168.1.23', '192.168.1.10'])
    expect(addresses[0]?.preferred).toBe(true)
    expect(addresses[0]?.prefixLength).toBe(24)
  })

  it('没有候选时返回空数组', () => {
    expect(pickLanAddresses({})).toEqual([])
  })
})

describe('isAllowedRemote', () => {
  const addresses = pickLanAddresses({
    'Wi-Fi': [ipv4('192.168.1.23')],
  })

  it('放行同网段与回环', () => {
    expect(isAllowedRemote('192.168.1.42', addresses)).toBe(true)
    expect(isAllowedRemote('::ffff:192.168.1.42', addresses)).toBe(true)
    expect(isAllowedRemote('127.0.0.1', addresses)).toBe(true)
    expect(isAllowedRemote('::1', addresses)).toBe(true)
  })

  it('拒绝跨网段与 IPv6', () => {
    expect(isAllowedRemote('192.168.2.5', addresses)).toBe(false)
    expect(isAllowedRemote('10.0.0.8', addresses)).toBe(false)
    expect(isAllowedRemote('fe80::1', addresses)).toBe(false)
  })
})

describe('parseRange', () => {
  it('解析闭区间、开放区间与后缀', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ kind: 'satisfiable', start: 0, end: 99 })
    expect(parseRange('bytes=100-', 1000)).toEqual({
      kind: 'satisfiable',
      start: 100,
      end: 999,
    })
    expect(parseRange('bytes=-100', 1000)).toEqual({
      kind: 'satisfiable',
      start: 900,
      end: 999,
    })
    expect(parseRange('bytes=990-2000', 1000)).toEqual({
      kind: 'satisfiable',
      start: 990,
      end: 999,
    })
  })

  it('无 Range 与非法 Range', () => {
    expect(parseRange(undefined, 1000)).toEqual({ kind: 'none' })
    expect(parseRange('', 1000)).toEqual({ kind: 'none' })
    expect(parseRange('items=0-1', 1000)).toEqual({ kind: 'invalid' })
    expect(parseRange('bytes=0-1,5-6', 1000)).toEqual({ kind: 'invalid' })
    expect(parseRange('bytes=1000-', 1000)).toEqual({ kind: 'invalid' })
    expect(parseRange('bytes=10-5', 1000)).toEqual({ kind: 'invalid' })
    expect(parseRange('bytes=-0', 1000)).toEqual({ kind: 'invalid' })
    expect(parseRange('bytes=0-1', 0)).toEqual({ kind: 'invalid' })
  })
})

describe('parseUserAgentLabel', () => {
  it('识别常见手机与桌面浏览器', () => {
    expect(
      parseUserAgentLabel(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('iPhone · Safari')
    expect(
      parseUserAgentLabel(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe('Android · Chrome')
    expect(
      parseUserAgentLabel(
        'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('iPad · Chrome')
    expect(parseUserAgentLabel(undefined)).toBe('浏览器 · 浏览器')
  })
})

describe('interface 名称判断', () => {
  it('虚拟网卡与优先网卡', () => {
    expect(interfaceLooksVirtual('vEthernet (WSL)')).toBe(true)
    expect(interfaceLooksVirtual('Tailscale')).toBe(true)
    expect(interfaceLooksPreferred('Wi-Fi')).toBe(true)
    expect(interfaceLooksPreferred('以太网')).toBe(true)
    expect(interfaceLooksPreferred('vEthernet (WSL)')).toBe(false)
  })
})
