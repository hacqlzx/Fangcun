/** 桌面悬浮监控窗：透明、等宽字体的多列硬件 OSD。 */

import type { MonitorSample, MonitorSettings } from '@fangcun/contracts'
import {
  monitorChannels,
  monitorSampleOutcomeSchema,
  monitorSampleSchema,
  monitorSetOverlayInputSchema,
  monitorSettingsSchema,
  monitorVoidResultSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react'

type OverlayColumn = 2 | 3 | 4 | 5
type LabelTone = 'fps' | 'cpu' | 'gpu' | 'ram' | 'api'
type ValueTone = 'orange' | 'white'

interface OverlayCell {
  readonly column: OverlayColumn
  readonly value: string
  readonly tone: ValueTone
  readonly secondary?: boolean
}

function percent(value: number | null): string {
  return value === null ? '-- %' : `${Math.round(value)} %`
}

function memoryMegabytes(bytes: number | null): string {
  return bytes === null ? '-- MB' : `${Math.round(bytes / 1024 ** 2)} MB`
}

function frameTime(fps: number | null): string {
  return fps === null || fps <= 0 ? '-- ms' : `${(1000 / fps).toFixed(1)} ms`
}

function OsdRow({
  label,
  labelTone,
  cells,
  trailing,
}: {
  readonly label: string
  readonly labelTone: LabelTone
  readonly cells: readonly OverlayCell[]
  readonly trailing?: ReactNode
}) {
  return (
    <div className="mo-row">
      <span className={`mo-label is-${labelTone}`}>{label}</span>
      {cells.map((cell) => (
        <span
          key={cell.column}
          className={`mo-cell mo-col-${cell.column} is-${cell.tone}${cell.secondary ? ' is-secondary' : ''}`}
        >
          {cell.value}
        </span>
      ))}
      {trailing}
    </div>
  )
}

/** 悬浮窗根组件：数据由主进程推送，数据缺失的硬件传感器显示 --。 */
export function MonitorOverlay() {
  const [settings, setSettings] = useState<MonitorSettings | null>(null)
  const [sample, setSample] = useState<MonitorSample | null>(null)

  useEffect(() => {
    let alive = true
    void call(monitorChannels.getSettings, { response: monitorSettingsSchema }).then((next) => {
      if (alive) setSettings(next)
    })
    void call(monitorChannels.snapshot, { response: monitorSampleOutcomeSchema }).then((result) => {
      if (alive && result.ok) setSample(result.value)
    })
    const offSample = listen(monitorChannels.sample, monitorSampleSchema, (next) => setSample(next))
    const offSettings = listen(monitorChannels.settingsChanged, monitorSettingsSchema, (next) =>
      setSettings(next),
    )
    return () => {
      alive = false
      offSample()
      offSettings()
    }
  }, [])

  const hide = () => {
    void call(
      monitorChannels.setOverlay,
      { request: monitorSetOverlayInputSchema, response: monitorVoidResultSchema },
      { enabled: false },
    ).catch(() => undefined)
  }

  if (settings === null) return null

  const stats = settings.overlayStats
  const fps = sample?.fps ?? null
  const fpsLabel = fps === null ? '-- FPS' : `${Math.round(fps)} FPS`
  const gpuCells: OverlayCell[] = stats.gpu
    ? [
        {
          column: 2,
          value:
            sample?.gpu.temperatureC === null || sample?.gpu.temperatureC === undefined
              ? '-- °C'
              : `${Math.round(sample.gpu.temperatureC)} °C`,
          tone: 'orange',
          secondary: true,
        },
        {
          column: 3,
          value: percent(sample?.gpu.usage ?? null),
          tone: 'orange',
        },
      ]
    : []
  const cpuCells: OverlayCell[] = [
    { column: 2, value: '-- °C', tone: 'orange', secondary: true },
    { column: 3, value: percent(sample?.cpu.usage ?? null), tone: 'orange' },
    {
      column: 4,
      value:
        sample?.cpu.speedGhz === null || sample?.cpu.speedGhz === undefined
          ? '-- MHz'
          : `${Math.round(sample.cpu.speedGhz * 1000)} MHz`,
      tone: 'orange',
    },
    { column: 5, value: '-- W', tone: 'orange', secondary: true },
  ]
  const ramCell: OverlayCell = {
    column: 2,
    value: memoryMegabytes(sample?.memory.usedBytes ?? null),
    tone: 'orange',
  }
  const fpsCells: OverlayCell[] = [
    { column: 2, value: fpsLabel, tone: 'white' },
    { column: 3, value: frameTime(fps), tone: 'white', secondary: true },
  ]

  return (
    <div
      className="mo-root"
      data-compact={settings.overlayCompact ? 'true' : 'false'}
      data-locked={settings.overlayLocked ? 'true' : 'false'}
      data-background={settings.overlayBackground}
      style={
        {
          '--mo-value': settings.overlayValueColor,
          '--mo-scale': settings.overlayFontScale,
        } as CSSProperties
      }
    >
      <div className="mo-osd">
        {stats.fps || stats.gpu ? (
          <OsdRow
            label={stats.fps ? fpsLabel : 'GPU'}
            labelTone={stats.fps ? 'fps' : 'gpu'}
            cells={gpuCells}
            trailing={
              <button type="button" className="mo-hide" aria-label="关闭悬浮窗" onClick={hide}>
                ×
              </button>
            }
          />
        ) : null}
        {stats.cpu ? <OsdRow label="CPU" labelTone="cpu" cells={cpuCells} /> : null}
        {stats.memory ? <OsdRow label="RAM" labelTone="ram" cells={[ramCell]} /> : null}
        {stats.fps ? <OsdRow label="D3D11" labelTone="api" cells={fpsCells} /> : null}
      </div>
    </div>
  )
}
