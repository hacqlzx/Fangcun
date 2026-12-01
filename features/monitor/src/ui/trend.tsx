/** 趋势展示：卡片内迷你曲线与 CPU / 内存双线趋势图。 */

import { useId } from 'react'
import { formatClock } from './format'
import type { MonitorPoint } from './use-monitor'

export type TrendRange = '1m' | '5m' | '15m' | '1h' | '24h'

const RANGE_MS: Record<TrendRange, number> = {
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '24h': 24 * 60 * 60_000,
}

/** 迷你曲线：归一化到 0–max，无数据时留一条基线。 */
export function Sparkline({
  values,
  max = 100,
  className,
}: {
  readonly values: readonly number[]
  readonly max?: number
  readonly className?: string
}) {
  const gradientId = `spark-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const data = values.slice(-48)
  const safeMax = max > 0 ? max : 1
  const points = data.map((value, index) => {
    const x = data.length <= 1 ? 0 : (index / (data.length - 1)) * 100
    const ratio = Math.min(1, Math.max(0, value / safeMax))
    return `${x.toFixed(2)},${(26 - ratio * 24).toFixed(2)}`
  })
  const line = points.length === 0 ? 'M0,26 L100,26' : `M${points.join(' L')}`
  return (
    <svg
      className={className === undefined ? 'monitor-spark' : `monitor-spark ${className}`}
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L100,28 L0,28 Z`} fill={`url(#${gradientId})`} stroke="none" />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function downsample(points: readonly MonitorPoint[], limit: number): MonitorPoint[] {
  if (points.length <= limit) return [...points]
  const step = points.length / limit
  return Array.from({ length: limit }, (_, index) => points[Math.floor(index * step)]).filter(
    (point): point is MonitorPoint => point !== undefined,
  )
}

/** CPU / 内存双线趋势；横轴按所选时间窗裁剪，超过宽度的点等距抽样。 */
export function TrendChart({
  history,
  range,
}: {
  readonly history: readonly MonitorPoint[]
  readonly range: TrendRange
}) {
  const cutoff = Date.now() - RANGE_MS[range]
  const visible = history.filter((point) => point.at >= cutoff)
  const points = downsample(visible, 240)
  const width = 600
  const height = 150
  const pad = 6
  const yOf = (value: number) =>
    height - pad - (Math.min(100, Math.max(0, value)) / 100) * (height - pad * 2)
  const xOf = (index: number) => (points.length <= 1 ? 0 : (index / (points.length - 1)) * width)
  const lineOf = (key: 'cpu' | 'memory') =>
    points
      .map(
        (point, index) =>
          `${index === 0 ? 'M' : 'L'}${xOf(index).toFixed(1)},${yOf(point[key]).toFixed(1)}`,
      )
      .join(' ')
  const cpuPeak = visible.reduce((peak, point) => Math.max(peak, point.cpu), 0)
  const cpuMean =
    visible.length === 0 ? 0 : visible.reduce((sum, point) => sum + point.cpu, 0) / visible.length
  const first = visible[0]?.at
  const last = visible[visible.length - 1]?.at

  return (
    <div className="monitor-trend">
      <svg
        className="monitor-trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="CPU 与内存占用趋势"
      >
        {[25, 50, 75, 100].map((value) => (
          <line
            key={value}
            x1={0}
            x2={width}
            y1={yOf(value)}
            y2={yOf(value)}
            className="monitor-trend-grid"
          />
        ))}
        {points.length < 2 ? null : (
          <>
            <path d={lineOf('memory')} className="monitor-trend-line is-memory" />
            <path d={lineOf('cpu')} className="monitor-trend-line is-cpu" />
          </>
        )}
      </svg>
      <div className="monitor-trend-legend">
        <span className="is-cpu">CPU</span>
        <span className="is-memory">内存</span>
        <span className="monitor-trend-time">
          {first === undefined
            ? '等待采样'
            : `${formatClock(first)} – ${formatClock(last ?? first)}`}
        </span>
      </div>
      <p className="monitor-trend-note">
        {visible.length < 2
          ? '采样数据还不够，再等几秒。'
          : `CPU 近 ${range === '1m' ? '1 分钟' : range === '5m' ? '5 分钟' : range === '15m' ? '15 分钟' : range === '1h' ? '1 小时' : '24 小时'}均值 ${cpuMean.toFixed(1)}%，峰值 ${cpuPeak.toFixed(1)}%`}
      </p>
    </div>
  )
}
