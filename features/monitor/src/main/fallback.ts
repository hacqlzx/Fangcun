/**
 * Node 降级采样：随包 helper 缺失时只提供 CPU / 内存 / 磁盘容量。
 * GPU、进程列表、网速与帧率需要原生能力，这里一律置空并用 capabilities 标记。
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import type { MonitorSample } from '@fangcun/contracts'

interface CpuTimes {
  readonly user: number
  readonly nice: number
  readonly sys: number
  readonly idle: number
  readonly irq: number
}

function sum(times: CpuTimes): number {
  return times.user + times.nice + times.sys + times.idle + times.irq
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function sumIdle(times: CpuTimes): number {
  return times.idle
}

/** 只在 helper 不可用时启用的最小采样器；保持与 helper 相同的快照结构。 */
export class NodeSampler {
  private previous: CpuTimes[] = []

  async sample(): Promise<MonitorSample> {
    const cpus = os.cpus()
    const perCore: number[] = []
    let idleDelta = 0
    let totalDelta = 0
    for (const [index, cpu] of cpus.entries()) {
      const previous = this.previous[index]
      if (previous === undefined) {
        perCore.push(0)
        continue
      }
      const tick = sum(cpu.times) - sum(previous)
      const idle = sumIdle(cpu.times) - sumIdle(previous)
      totalDelta += tick
      idleDelta += idle
      perCore.push(tick > 0 ? round(Math.min(100, Math.max(0, ((tick - idle) / tick) * 100))) : 0)
    }
    this.previous = cpus.map((cpu) => cpu.times)
    const usage =
      totalDelta > 0 ? Math.min(100, Math.max(0, ((totalDelta - idleDelta) / totalDelta) * 100)) : 0

    const memory = this.memory()
    const disks = await this.disks()
    const speed = cpus[0]?.speed ?? 0
    return {
      at: Date.now(),
      source: 'node',
      cpu: {
        usage: round(usage),
        perCore,
        cores: Math.max(1, cpus.length),
        speedGhz: speed > 0 ? Math.round(speed) / 1000 : null,
      },
      memory,
      gpu: {
        name: null,
        usage: null,
        memoryUsedBytes: null,
        memoryTotalBytes: null,
        temperatureC: null,
      },
      disks,
      diskIo: null,
      network: null,
      system: {
        os: 'Windows',
        hostname: os.hostname(),
        uptimeSec: Math.round(os.uptime()),
      },
      processes: [],
      processCount: 0,
      foreground: null,
      fps: null,
      fpsAvg: null,
      fpsLow: null,
      fpsSource: null,
      capabilities: {
        gpu: false,
        gpuMemory: false,
        temperature: false,
        fps: false,
        diskIo: false,
        process: false,
      },
    }
  }

  private memory(): MonitorSample['memory'] {
    if (typeof process.getSystemMemoryInfo === 'function') {
      const info = process.getSystemMemoryInfo()
      const total = info.total * 1024
      const available = info.free * 1024
      return {
        usedBytes: Math.max(0, total - available),
        totalBytes: total,
        availableBytes: available,
      }
    }
    const total = os.totalmem()
    const available = os.freemem()
    return {
      usedBytes: Math.max(0, total - available),
      totalBytes: total,
      availableBytes: available,
    }
  }

  private async disks(): Promise<MonitorSample['disks']> {
    const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
    const disks: MonitorSample['disks'] = []
    for (const letter of letters) {
      try {
        const stats = await fs.statfs(`${letter}:/`)
        const totalBytes = stats.blocks * stats.bsize
        if (totalBytes <= 0) continue
        disks.push({
          name: `${letter}:`,
          label: '',
          totalBytes,
          freeBytes: stats.bavail * stats.bsize,
          format: '',
        })
      } catch {
        // 不存在的盘符直接跳过。
      }
    }
    return disks
  }
}
