/** 系统监控页：实时指标、CPU / 内存趋势、进程排行与悬浮窗设置。 */

import './styles.css'
import type { MonitorSettings } from '@fangcun/contracts'
import {
  monitorChannels,
  monitorSetOverlayInputSchema,
  monitorSettingsInputSchema,
  monitorSettingsSchema,
  monitorVoidResultSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { Button, IconButton, Panel, Segmented, SidePanel } from '@fangcun/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatGb, formatPercent, formatRate, formatUptime, percentOf, toneOf } from './format'
import { MonitorIcon } from './icons'
import { ProcessList, ProcessTable } from './process-table'
import { SettingsPanel } from './settings-panel'
import { SummaryCards } from './summary'
import { TrendChart, type TrendRange } from './trend'
import { useMonitor } from './use-monitor'

const RANGES = [
  { value: '1m', label: '1m' },
  { value: '5m', label: '5m' },
  { value: '15m', label: '15m' },
  { value: '1h', label: '1h' },
  { value: '24h', label: '24h' },
] as const

function intervalLabel(ms: number): string {
  return ms >= 1000 ? `${Math.round(ms / 1000)} 秒` : `${ms} 毫秒`
}

/** 系统监控：采样概览、趋势、进程排行与悬浮窗控制。 */
export function MonitorPage() {
  const [settings, setSettings] = useState<MonitorSettings | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const [range, setRange] = useState<TrendRange>('5m')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)
  const saveTimer = useRef<number | null>(null)
  const pendingSettings = useRef<MonitorSettings | null>(null)
  const saveRevision = useRef(0)
  const { sample, history, error, resetHistory } = useMonitor(settings)

  const showToast = useCallback((text: string) => {
    setToast(text)
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    },
    [],
  )

  useEffect(() => {
    let alive = true
    void call(monitorChannels.getSettings, { response: monitorSettingsSchema }).then((next) => {
      if (alive) setSettings(next)
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(
    () =>
      listen(monitorChannels.settingsChanged, monitorSettingsSchema, (next) => {
        setSettings(next)
      }),
    [],
  )

  const toggleOverlay = async () => {
    if (settings === null) return
    const enabled = !settings.overlayEnabled
    setSettings({ ...settings, overlayEnabled: enabled })
    try {
      await call(
        monitorChannels.setOverlay,
        { request: monitorSetOverlayInputSchema, response: monitorVoidResultSchema },
        { enabled },
      )
      showToast(enabled ? '悬浮窗已显示' : '悬浮窗已关闭')
    } catch (cause) {
      setSettings({ ...settings, overlayEnabled: !enabled })
      showToast(cause instanceof Error ? cause.message : '切换悬浮窗失败')
    }
  }

  /** 设置即改即生效：本地先更新，250ms 内的连续改动合并成一次落盘。 */
  const applySettings = (next: MonitorSettings) => {
    setSettings(next)
    pendingSettings.current = next
    const revision = ++saveRevision.current
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      const target = pendingSettings.current
      if (target === null) return
      void call(
        monitorChannels.saveSettings,
        { request: monitorSettingsInputSchema, response: monitorSettingsSchema },
        { settings: target },
      )
        .then((saved) => {
          if (revision === saveRevision.current) setSettings(saved)
        })
        .catch((cause: unknown) => {
          showToast(cause instanceof Error ? cause.message : '保存设置失败')
        })
    }, 250)
  }

  const clearHistory = async () => {
    try {
      await call(monitorChannels.clearHistory, { response: monitorVoidResultSchema })
      resetHistory()
      showToast('趋势记录已清空')
    } catch {
      showToast('清空趋势记录失败')
    }
  }

  const resetOverlayPosition = async () => {
    try {
      await call(monitorChannels.resetOverlayPosition, { response: monitorVoidResultSchema })
      showToast('悬浮窗已回到左上角')
    } catch {
      showToast('复位悬浮窗失败')
    }
  }

  const topProcesses = useMemo(
    () => [...(sample?.processes ?? [])].sort((left, right) => right.cpu - left.cpu).slice(0, 5),
    [sample],
  )
  const gpu = sample?.gpu
  const disks = sample?.disks ?? []
  const network = sample?.network ?? null
  const degraded = sample?.source === 'node'

  return (
    <section className="monitor-page" aria-label="系统监控">
      <div className="monitor-bar">
        <span className="monitor-live">
          <i />
          {settings === null ? '正在连接采样' : `每 ${intervalLabel(settings.intervalMs)}刷新`}
        </span>
        <span className="monitor-host">
          {sample === null
            ? '等待第一份采样'
            : `${sample.system.hostname} · ${sample.system.os} · 已运行 ${formatUptime(
                sample.system.uptimeSec,
              )}`}
        </span>
        <span className="monitor-grow" />
        <Button
          size="sm"
          variant={settings?.overlayEnabled === true ? 'primary' : 'ghost'}
          onClick={() => void toggleOverlay()}
        >
          <MonitorIcon name="overlay" size={14} />
          {settings?.overlayEnabled === true ? '关闭悬浮窗' : '悬浮窗'}
        </Button>
        <IconButton label="系统监控设置" onClick={() => setDrawerOpen(true)}>
          <MonitorIcon name="settings" size={15} />
        </IconButton>
      </div>

      {error === null ? null : <div className="monitor-banner is-error">{error}</div>}
      {degraded ? (
        <div className="monitor-banner">
          原生采集组件未就绪，当前只显示
          CPU、内存与磁盘；GPU、帧率与进程排行会在重新安装或构建后恢复。
        </div>
      ) : null}

      <SummaryCards sample={sample} history={history} />

      <div className="monitor-grid">
        <div className="monitor-main">
          <Panel
            title="CPU 与内存"
            actions={
              <Segmented
                ariaLabel="趋势时间范围"
                value={range}
                onChange={(value) => setRange(value as TrendRange)}
                options={RANGES}
              />
            }
          >
            <TrendChart history={history} range={range} />
          </Panel>
          <Panel
            title="进程 Top 5"
            actions={
              <Button size="sm" variant="ghost" onClick={() => setListOpen(true)}>
                全部进程
              </Button>
            }
            padded={false}
          >
            <ProcessTable rows={topProcesses} />
          </Panel>
        </div>

        <div className="monitor-side">
          <Panel title="系统">
            <div className="monitor-gpu">
              <span className="monitor-gpu-icon">
                <MonitorIcon name="gpu" size={17} />
              </span>
              <div className="monitor-gpu-copy">
                <strong>{gpu?.name ?? '未识别显卡'}</strong>
                <em>
                  GPU 使用率 {formatPercent(gpu?.usage)}
                  {gpu?.memoryUsedBytes === null || gpu?.memoryUsedBytes === undefined
                    ? ''
                    : ` · 显存 ${formatGb(gpu.memoryUsedBytes)}`}
                </em>
              </div>
              <span className={`monitor-gpu-value is-${toneOf(gpu?.usage)}`}>
                {formatPercent(gpu?.usage)}
              </span>
            </div>
            <div className="monitor-rows">
              <div>
                <span>系统</span>
                <strong>{sample?.system.os ?? '--'}</strong>
              </div>
              <div>
                <span>开机时间</span>
                <strong>{sample === null ? '--' : formatUptime(sample.system.uptimeSec)}</strong>
              </div>
              <div>
                <span>主机名</span>
                <strong>{sample?.system.hostname ?? '--'}</strong>
              </div>
              <div>
                <span>进程数</span>
                <strong>{sample?.processCount ?? '--'}</strong>
              </div>
            </div>
          </Panel>

          <Panel title="磁盘">
            <div className="monitor-disks">
              {disks.length === 0 ? <span className="monitor-muted">等待采样</span> : null}
              {disks.slice(0, 3).map((disk) => {
                const percent = percentOf(disk.totalBytes - disk.freeBytes, disk.totalBytes)
                return (
                  <div className="monitor-disk" key={disk.name}>
                    <div className="monitor-disk-head">
                      <strong>{disk.name}</strong>
                      <span>{percent.toFixed(0)}%</span>
                    </div>
                    <div className="monitor-meter">
                      <i style={{ width: `${percent}%` }} className={`is-${toneOf(percent)}`} />
                    </div>
                    <em>
                      可用 {formatGb(disk.freeBytes)} · 共 {formatGb(disk.totalBytes)}
                    </em>
                  </div>
                )
              })}
            </div>
          </Panel>

          <Panel title="网络">
            {network === null ? (
              <span className="monitor-muted">等待采样</span>
            ) : (
              <div className="monitor-net">
                <div className="monitor-net-head">
                  <span className="monitor-net-icon">
                    <MonitorIcon name="network" size={16} />
                  </span>
                  <div>
                    <strong>{network.name}</strong>
                    <em>{network.ipv4 ?? '无 IPv4'}</em>
                  </div>
                </div>
                <div className="monitor-net-rates">
                  <div>
                    <span>下载</span>
                    <strong>{formatRate(network.downBytesPerSec)}</strong>
                  </div>
                  <div>
                    <span>上传</span>
                    <strong>{formatRate(network.upBytesPerSec)}</strong>
                  </div>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <SettingsPanel
        open={drawerOpen}
        settings={settings}
        sample={sample}
        onClose={() => setDrawerOpen(false)}
        onChange={applySettings}
        onResetPosition={() => void resetOverlayPosition()}
        onClearHistory={() => void clearHistory()}
      />

      <SidePanel open={listOpen} title="全部进程" onClose={() => setListOpen(false)}>
        <ProcessList rows={sample?.processes ?? []} processCount={sample?.processCount ?? 0} />
      </SidePanel>

      {toast === null ? null : (
        <div className="monitor-toast" role="status">
          {toast}
        </div>
      )}
    </section>
  )
}
