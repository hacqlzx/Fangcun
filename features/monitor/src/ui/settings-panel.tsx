/** 系统监控设置：所有选项即改即生效，没有保存按钮。 */

import type { MonitorSample, MonitorSettings } from '@fangcun/contracts'
import { Button, Segmented, SidePanel, Switch } from '@fangcun/ui'
import { MonitorIcon } from './icons'

interface SettingsPanelProps {
  readonly open: boolean
  readonly settings: MonitorSettings | null
  readonly sample: MonitorSample | null
  readonly onClose: () => void
  readonly onChange: (settings: MonitorSettings) => void
  readonly onResetPosition: () => void
  readonly onClearHistory: () => void
}

const INTERVALS = [
  { value: '1000', label: '1 秒' },
  { value: '2000', label: '2 秒' },
  { value: '5000', label: '5 秒' },
] as const

const HISTORY_HOURS = [
  { value: '1', label: '1 小时' },
  { value: '6', label: '6 小时' },
  { value: '24', label: '24 小时' },
] as const

const STAT_ITEMS = [
  { key: 'fps', label: '帧率' },
  { key: 'cpu', label: 'CPU' },
  { key: 'gpu', label: 'GPU' },
  { key: 'memory', label: '内存' },
  { key: 'network', label: '网络' },
  { key: 'disk', label: '磁盘' },
] as const

function CapabilityRow({
  label,
  available,
}: {
  readonly label: string
  readonly available: boolean
}) {
  return (
    <div className="monitor-cap-row">
      <span>{label}</span>
      <span className={available ? 'monitor-cap is-on' : 'monitor-cap'}>
        {available ? '可用' : '不可用'}
      </span>
    </div>
  )
}

/** 设置抽屉：改动直接回写主进程，关掉抽屉不会丢配置。 */
export function SettingsPanel({
  open,
  settings,
  sample,
  onClose,
  onChange,
  onResetPosition,
  onClearHistory,
}: SettingsPanelProps) {
  if (settings === null) return null
  const capabilities = sample?.capabilities

  return (
    <SidePanel open={open} title="系统监控设置" onClose={onClose}>
      <div className="monitor-settings">
        <section className="monitor-settings-sec">
          <div className="monitor-sec-head">
            <h3>采样</h3>
            <span>改动即时生效</span>
          </div>
          <div className="monitor-field">
            <span className="monitor-field-label">刷新间隔</span>
            <Segmented
              ariaLabel="刷新间隔"
              value={String(settings.intervalMs) as '1000' | '2000' | '5000'}
              onChange={(value) => onChange({ ...settings, intervalMs: Number(value) })}
              options={INTERVALS}
            />
          </div>
          <p className="monitor-field-note">页面隐藏时自动降到 10 秒一次。</p>
          <div className="monitor-switch-row">
            <div>
              <strong>采集进程排行</strong>
              <em>关闭后进程列表为空，采样开销更低</em>
            </div>
            <Switch
              aria-label="采集进程排行"
              checked={settings.collectProcesses}
              onChange={(event) =>
                onChange({ ...settings, collectProcesses: event.target.checked })
              }
            />
          </div>
          <div className="monitor-field">
            <span className="monitor-field-label">趋势保留</span>
            <Segmented
              ariaLabel="趋势保留时长"
              value={String(settings.historyHours) as '1' | '6' | '24'}
              onChange={(value) =>
                onChange({ ...settings, historyHours: Number(value) as 1 | 6 | 24 })
              }
              options={HISTORY_HOURS}
            />
          </div>
          <div className="monitor-switch-row">
            <div>
              <strong>清空趋势记录</strong>
              <em>删除本机已保存的历史采样点</em>
            </div>
            <Button size="sm" variant="ghost" onClick={onClearHistory}>
              <MonitorIcon name="trash" size={14} />
              清空
            </Button>
          </div>
        </section>

        <section className="monitor-settings-sec">
          <div className="monitor-sec-head">
            <h3>悬浮窗</h3>
            <span>置顶显示在桌面左上角</span>
          </div>
          <div className="monitor-switch-row">
            <div>
              <strong>显示悬浮窗</strong>
              <em>玩游戏时在最上层查看占用与帧率</em>
            </div>
            <Switch
              aria-label="显示悬浮窗"
              checked={settings.overlayEnabled}
              onChange={(event) => onChange({ ...settings, overlayEnabled: event.target.checked })}
            />
          </div>
          <div className="monitor-switch-row">
            <div>
              <strong>锁定位置</strong>
              <em>锁定后位置固定、鼠标点击穿透到游戏，在这里解锁</em>
            </div>
            <Switch
              aria-label="锁定悬浮窗位置"
              checked={settings.overlayLocked}
              onChange={(event) => onChange({ ...settings, overlayLocked: event.target.checked })}
            />
          </div>
          <div className="monitor-field">
            <span className="monitor-field-label">布局</span>
            <Segmented
              ariaLabel="悬浮窗布局"
              value={settings.overlayCompact ? 'compact' : 'normal'}
              onChange={(value) => onChange({ ...settings, overlayCompact: value === 'compact' })}
              options={[
                { value: 'normal', label: '详情' },
                { value: 'compact', label: '简易' },
              ]}
            />
          </div>
          <div className="monitor-field">
            <span className="monitor-field-label">背景</span>
            <Segmented
              ariaLabel="悬浮窗背景"
              value={settings.overlayBackground}
              onChange={(value) =>
                onChange({
                  ...settings,
                  overlayBackground: value as MonitorSettings['overlayBackground'],
                })
              }
              options={[
                { value: 'none', label: '透明' },
                { value: 'soft', label: '淡色' },
                { value: 'dark', label: '深色' },
              ]}
            />
          </div>
          <div className="monitor-field">
            <span className="monitor-field-label">标签颜色</span>
            <Segmented
              ariaLabel="悬浮窗标签颜色"
              value={settings.overlayLabels}
              onChange={(value) =>
                onChange({
                  ...settings,
                  overlayLabels: value as MonitorSettings['overlayLabels'],
                })
              }
              options={[
                { value: 'color', label: '彩色' },
                { value: 'mono', label: '单色' },
              ]}
            />
          </div>
          <div className="monitor-field">
            <span className="monitor-field-label">数值颜色</span>
            <label className="monitor-color">
              <input
                type="color"
                aria-label="悬浮窗数值颜色"
                value={settings.overlayValueColor}
                onChange={(event) =>
                  onChange({ ...settings, overlayValueColor: event.target.value })
                }
              />
              <em>{settings.overlayValueColor.toUpperCase()}</em>
            </label>
          </div>
          <label className="monitor-range">
            <span className="monitor-field-label">字体大小</span>
            <input
              type="range"
              min={80}
              max={150}
              step={5}
              value={Math.round(settings.overlayFontScale * 100)}
              aria-label="悬浮窗字体大小"
              onChange={(event) =>
                onChange({ ...settings, overlayFontScale: Number(event.target.value) / 100 })
              }
            />
            <em>{Math.round(settings.overlayFontScale * 100)}%</em>
          </label>
          <div className="monitor-stat-grid">
            {STAT_ITEMS.map((item) => (
              <div className="monitor-stat-toggle" key={item.key}>
                <span>{item.label}</span>
                <Switch
                  aria-label={`悬浮窗显示${item.label}`}
                  checked={settings.overlayStats[item.key]}
                  onChange={(event) =>
                    onChange({
                      ...settings,
                      overlayStats: { ...settings.overlayStats, [item.key]: event.target.checked },
                    })
                  }
                />
              </div>
            ))}
          </div>
          <Button size="sm" variant="ghost" onClick={onResetPosition}>
            <MonitorIcon name="overlay" size={14} />
            复位悬浮窗位置
          </Button>
        </section>

        <section className="monitor-settings-sec">
          <div className="monitor-sec-head">
            <h3>能力探测</h3>
            <span>{sample?.source === 'helper' ? '原生采集' : 'Node 降级'}</span>
          </div>
          <CapabilityRow label="GPU 使用率" available={capabilities?.gpu === true} />
          <CapabilityRow label="显存占用" available={capabilities?.gpuMemory === true} />
          <CapabilityRow label="帧率" available={capabilities?.fps === true} />
          <CapabilityRow label="磁盘 IO" available={capabilities?.diskIo === true} />
          <CapabilityRow label="温度传感器" available={capabilities?.temperature === true} />
          <p className="monitor-field-note">
            只读取本机性能计数器与 Present 事件，不安装驱动、不上传数据。
          </p>
        </section>
      </div>
    </SidePanel>
  )
}
