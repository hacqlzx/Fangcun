/** 内核诊断：环形日志与计数器，供设置页的诊断快照使用。 */

import type { DiagnosticEntry, KernelDiagnostics, ServiceInfo, TopicInfo } from '@fangcun/contracts'

const MAX_MESSAGE_LENGTH = 300

/**
 * 环形诊断日志 + 计数器。只记录主题 / 方法名与错误摘要，不记录载荷内容，
 * 避免把密码、令牌或完整文件写进日志。
 */
export class Diagnostics {
  private readonly entries: DiagnosticEntry[] = []
  private readonly counters = new Map<string, number>()
  private readonly limit: number

  constructor(limit = 200) {
    this.limit = Math.max(10, limit)
  }

  record(kind: string, source: string, message: string): void {
    this.entries.push({
      at: Date.now(),
      kind: kind.slice(0, 80),
      source: source.slice(0, 80),
      message: message.slice(0, MAX_MESSAGE_LENGTH),
    })
    if (this.entries.length > this.limit) this.entries.splice(0, this.entries.length - this.limit)
  }

  count(name: string, delta = 1): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + delta)
  }

  snapshot(
    topics: readonly TopicInfo[] = [],
    services: readonly ServiceInfo[] = [],
  ): KernelDiagnostics {
    return {
      counters: Object.fromEntries(this.counters),
      entries: [...this.entries],
      topics: [...topics],
      services: [...services],
    }
  }
}
