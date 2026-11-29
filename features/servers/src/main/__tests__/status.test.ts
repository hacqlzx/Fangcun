import { describe, expect, it } from 'vitest'
import {
  cpuPercentBetween,
  isExecUnavailable,
  parseCpuSample,
  parseMeminfo,
  parseNetdev,
  parseOsName,
  parseStatus,
  parseUptimeSeconds,
} from '../status'

const stat = `cpu  100 0 100 800 0 0 0 0 0 0
cpu0 50 0 50 400 0 0 0 0 0 0`

const meminfo = `MemTotal:       16384000 kB
MemFree:         2048000 kB
MemAvailable:    8192000 kB
Buffers:          100000 kB
Cached:          2000000 kB`

const netdev = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 1000 0 0 0 0 0 0 0 1000 0 0 0 0 0 0 0
  eth0: 2000 0 0 0 0 0 0 0 500 0 0 0 0 0 0 0
  wlan0: 3000 0 0 0 0 0 0 0 700 0 0 0 0 0 0 0`

const raw = {
  stat,
  meminfo,
  loadavg: '0.42 0.38 0.31 1/128 4242',
  uptime: '987654.00 1234.00',
  netdev,
  osRelease: 'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\nNAME="Debian GNU/Linux"',
  uname: 'Linux 6.6.51 x86_64',
  cores: '4\n',
  processes: '128\n',
  users: '2\n',
}

describe('状态解析', () => {
  it('内存与负载读取', () => {
    const memory = parseMeminfo(meminfo)
    expect(memory.totalBytes).toBe(16384000 * 1024)
    expect(memory.usedBytes).toBe((16384000 - 8192000) * 1024)
    expect(memory.percent).toBeCloseTo(50)
    expect(parseUptimeSeconds(raw.uptime)).toBe(987654)
  })

  it('CPU 百分比用两次采样差值', () => {
    const first = parseCpuSample(stat)
    expect(first).toEqual({ total: 1000, idle: 800 })
    const second = { total: 1200, idle: 900 }
    expect(first === null ? null : cpuPercentBetween(first, second)).toBe(50)
  })

  it('网络汇总忽略 lo', () => {
    expect(parseNetdev(netdev)).toEqual({ rx: 5000, tx: 1200 })
  })

  it('系统名称与内核', () => {
    expect(parseOsName(raw.osRelease)).toBe('Debian GNU/Linux 12 (bookworm)')
    expect(raw.uname.trim()).toBe('Linux 6.6.51 x86_64')
  })

  it('首次采样标记 sampling，第二次起给出 CPU 与速率', () => {
    const first = parseStatus(raw, { usedBytes: 50, totalBytes: 100, percent: 50 }, null, 1000)
    expect(first?.sampling).toBe(true)
    expect(first?.snapshot.cpuPercent).toBeNull()
    expect(first?.snapshot.netRxBytesPerSecond).toBeNull()
    expect(first?.snapshot.processes).toBe(128)
    expect(first?.snapshot.users).toBe(2)
    expect(first?.snapshot.diskPercent).toBe(50)

    const secondStat = raw.stat.replace('cpu  100 0 100 800', 'cpu  150 0 150 900')
    const second = parseStatus(
      { ...raw, stat: secondStat, netdev: netdev.replace('eth0: 2000', 'eth0: 7000') },
      null,
      first?.baseline ?? null,
      3000,
    )
    expect(second?.sampling).toBe(false)
    expect(second?.snapshot.cpuPercent).toBeCloseTo(50, 2)
    expect(second?.snapshot.netRxBytesPerSecond).toBeCloseTo(2500)
  })

  it('识别只开 SFTP 的账号', () => {
    expect(isExecUnavailable(new Error('(SSH) Channel open failure: open failed'))).toBe(true)
    expect(isExecUnavailable(new Error('exec request failed on channel 0'))).toBe(true)
    expect(isExecUnavailable(new Error('连接超时'))).toBe(false)
  })

  it('非 Linux 返回 null', () => {
    expect(
      parseStatus({ ...raw, stat: '', netdev: '', uname: 'Windows_NT' }, null, null),
    ).toBeNull()
  })
})
