/**
 * 原生 helper 采样：一次 `metrics` 请求换一份完整快照。
 * helper 的输出在外进程边界，必须按契约校验后才能进入功能逻辑。
 */

import type { MonitorSample } from '@fangcun/contracts'
import {
  monitorCapabilitiesSchema,
  monitorCpuSchema,
  monitorDiskIoSchema,
  monitorDiskSchema,
  monitorForegroundSchema,
  monitorGpuSchema,
  monitorMemorySchema,
  monitorNetworkSchema,
  monitorProcessSchema,
  monitorSystemSchema,
} from '@fangcun/contracts'
import { NativeHelperProcess, resolveNativeHelperPath } from '@fangcun/platform'
import { z } from 'zod'

const helperMetricsSchema = z.object({
  at: z.number().int().nonnegative(),
  cpu: monitorCpuSchema,
  memory: monitorMemorySchema,
  gpu: monitorGpuSchema,
  disks: z.array(monitorDiskSchema),
  diskIo: monitorDiskIoSchema.nullable(),
  network: monitorNetworkSchema.nullable(),
  system: monitorSystemSchema,
  processes: z.array(monitorProcessSchema),
  processCount: z.number().int().nonnegative(),
  foreground: monitorForegroundSchema.nullable(),
  fps: z.number().nonnegative().nullable(),
  fpsAvg: z.number().nonnegative().nullable(),
  fpsLow: z.number().nonnegative().nullable(),
  fpsSource: z.string().nullable(),
  capabilities: monitorCapabilitiesSchema,
})

export type HelperSample = Omit<MonitorSample, 'source'>

/** 随包 helper 的采样器；启动失败或返回不合契约时返回 null，由 Node 降级。 */
export class HelperSampler {
  private readonly executable: string | null
  private process: NativeHelperProcess | null = null

  constructor(executable: string | null = resolveNativeHelperPath()) {
    this.executable = executable
  }

  get available(): boolean {
    return this.process?.running === true
  }

  async sample(collectProcesses = true): Promise<HelperSample | null> {
    const process = this.ensureProcess()
    if (process === null) return null
    let reply = await process.request({ cmd: 'metrics', processes: collectProcesses })
    // helper 启动时会先输出一行 ready；若被当成首个回复，补发一次请求。
    if (reply.metrics === undefined) {
      reply = await process.request({ cmd: 'metrics', processes: collectProcesses })
    }
    if (reply.ok !== true) return null
    const parsed = helperMetricsSchema.safeParse(reply.metrics)
    return parsed.success ? parsed.data : null
  }

  dispose(): void {
    this.process?.dispose()
    this.process = null
  }

  /** 首次采样时才启动 helper：没打开监控页就不常驻进程。 */
  private ensureProcess(): NativeHelperProcess | null {
    if (this.process?.running === true) return this.process
    if (this.executable === null) return null
    const process = new NativeHelperProcess(this.executable, 10_000)
    try {
      process.start()
    } catch {
      return null
    }
    this.process = process
    return process
  }
}
