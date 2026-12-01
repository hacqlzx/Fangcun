/** 总览指标卡：CPU、内存、磁盘与网络，附最近一分钟迷你曲线。 */

import type { MonitorSample } from '@fangcun/contracts'
import { Stat } from '@fangcun/ui'
import { formatGb, formatPercent, formatRate, formatUsedOfTotal, percentOf, toneOf } from './format'
import { MonitorIcon } from './icons'
import { Sparkline } from './trend'
import type { MonitorPoint } from './use-monitor'

/** 四张总览卡：数值、补充说明、进度条与迷你趋势。 */
export function SummaryCards({
  sample,
  history,
}: {
  readonly sample: MonitorSample | null
  readonly history: readonly MonitorPoint[]
}) {
  const cpu = sample?.cpu.usage ?? null
  const cpuPeak = history.reduce((peak, point) => Math.max(peak, point.cpu), 0)
  const memoryPercent =
    sample === null ? null : percentOf(sample.memory.usedBytes, sample.memory.totalBytes)
  const disk = sample?.disks.find((item) => item.name === 'C:') ?? sample?.disks[0]
  const diskPercent =
    disk === undefined ? null : percentOf(disk.totalBytes - disk.freeBytes, disk.totalBytes)
  const network = sample?.network ?? null
  const core = sample?.cpu.cores ?? 0
  const speed = sample?.cpu.speedGhz

  return (
    <div className="monitor-cards">
      <article className="monitor-metric">
        <Stat
          label={
            <span className="monitor-metric-label">
              <MonitorIcon name="cpu" size={13} />
              CPU
            </span>
          }
          value={cpu === null ? '--' : `${Math.round(cpu)}%`}
          tone={toneOf(cpu)}
          percent={cpu}
          hint={
            sample === null
              ? '等待采样'
              : `${core} 核${speed == null ? '' : ` · ${speed.toFixed(1)} GHz`}${
                  cpuPeak > 0 ? ` · 峰值 ${Math.round(cpuPeak)}%` : ''
                }`
          }
        />
        <Sparkline values={history.map((point) => point.cpu)} />
      </article>

      <article className="monitor-metric">
        <Stat
          label={
            <span className="monitor-metric-label">
              <MonitorIcon name="memory" size={13} />
              内存
            </span>
          }
          value={
            sample === null
              ? '--'
              : formatUsedOfTotal(sample.memory.usedBytes, sample.memory.totalBytes)
          }
          tone={toneOf(memoryPercent)}
          percent={memoryPercent}
          hint={
            sample === null
              ? '等待采样'
              : `占用 ${formatPercent(memoryPercent)} · 可用 ${formatGb(sample.memory.availableBytes)}`
          }
        />
        <Sparkline values={history.map((point) => point.memory)} />
      </article>

      <article className="monitor-metric">
        <Stat
          label={
            <span className="monitor-metric-label">
              <MonitorIcon name="disk" size={13} />
              磁盘
            </span>
          }
          value={
            disk === undefined
              ? '--'
              : `${formatGb(disk.totalBytes - disk.freeBytes)} / ${formatGb(disk.totalBytes)}`
          }
          tone={toneOf(diskPercent)}
          percent={diskPercent}
          hint={
            disk === undefined
              ? sample?.source === 'node'
                ? '未读取到磁盘'
                : '等待采样'
              : `${disk.name} 已用 ${formatPercent(diskPercent)} · ${sample?.disks.length ?? 0} 个卷`
          }
        />
        <div className="monitor-metric-disk">
          {sample?.disks.slice(0, 4).map((item) => (
            <span key={item.name}>
              {item.name}{' '}
              {formatPercent(percentOf(item.totalBytes - item.freeBytes, item.totalBytes))}
            </span>
          ))}
        </div>
      </article>

      <article className="monitor-metric">
        <Stat
          label={
            <span className="monitor-metric-label">
              <MonitorIcon name="network" size={13} />
              网络
            </span>
          }
          value={network === null ? '--' : formatRate(network.downBytesPerSec)}
          hint={
            network === null
              ? '等待采样'
              : `上传 ${formatRate(network.upBytesPerSec)} · ${network.name}`
          }
        />
        <Sparkline
          values={history.map((point) => point.down)}
          max={Math.max(1, ...history.map((point) => point.down))}
        />
      </article>
    </div>
  )
}
