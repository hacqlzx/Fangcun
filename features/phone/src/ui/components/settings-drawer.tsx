/** 手机设置抽屉：画质预设、高级画质、声音与屏幕。 */

import type { PhoneDevice, PhoneSession, PhoneVideoSettings } from '@fangcun/contracts'
import { Button, IconButton, Select, Switch } from '@fangcun/ui'
import type { Dispatch, SetStateAction } from 'react'
import { backendLabel, connectionLabel, PRESETS } from '../format'
import { PhoneIcon } from '../icons'

const FPS_CHOICES: readonly number[] = [15, 30, 60, 120, 0]
const MBPS_CHOICES: readonly number[] = [4, 8, 16, 32]

interface PhoneSettingsDrawerProps {
  readonly open: boolean
  readonly title: string
  readonly note: string
  readonly applyLabel: string
  readonly selectedDevice: PhoneDevice | null
  readonly deviceName: string
  readonly draft: PhoneVideoSettings | null
  readonly presetId: string
  readonly invalid: boolean
  readonly streaming: boolean
  readonly session: PhoneSession | null
  readonly busy: string | null
  readonly selected: string | null
  readonly onClose: () => void
  readonly onDraftChange: Dispatch<SetStateAction<PhoneVideoSettings | null>>
  readonly onReset: () => void
  readonly onApply: () => void
  readonly onToggleAudio: (enabled: boolean) => void
  readonly onToggleScreen: () => void
  readonly onTogglePopout: () => void
}

export function PhoneSettingsDrawer({
  open,
  title,
  note,
  applyLabel,
  selectedDevice,
  deviceName,
  draft,
  presetId,
  invalid,
  streaming,
  session,
  busy,
  selected,
  onClose,
  onDraftChange,
  onReset,
  onApply,
  onToggleAudio,
  onToggleScreen,
  onTogglePopout,
}: PhoneSettingsDrawerProps) {
  return (
    <>
      <div
        className={open ? 'phone-drawer-scrim is-open' : 'phone-drawer-scrim'}
        aria-hidden="true"
        onClick={onClose}
      />

      <aside
        className={open ? 'phone-drawer is-open' : 'phone-drawer'}
        aria-label="画面与设备设置"
        inert={!open}
      >
        <div className="phone-drawer-inner">
          <header className="phone-drawer-head">
            <div>
              <h2>{title}</h2>
              <p>
                {selectedDevice === null
                  ? '未选择设备'
                  : `${deviceName} · ${backendLabel(selectedDevice)} · ${connectionLabel(
                      selectedDevice,
                    )}`}
              </p>
            </div>
            <IconButton label="收起设置" size="lg" onClick={onClose}>
              <PhoneIcon name="x" size={16} />
            </IconButton>
          </header>

          <div className="phone-drawer-scroll">
            <section className="phone-drawer-sec">
              <div className="phone-sec-head">
                <h3>画质预设</h3>
                <span>按场景一键切换</span>
              </div>
              <div className="phone-preset-grid">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={presetId === preset.id ? 'phone-preset is-active' : 'phone-preset'}
                    disabled={draft === null}
                    onClick={() =>
                      onDraftChange((current) =>
                        current === null
                          ? current
                          : {
                              ...current,
                              maxFps: preset.fps,
                              videoBitRateMbps: preset.mbps,
                            },
                      )
                    }
                  >
                    <PhoneIcon name="check" size={12} />
                    <span>{preset.name}</span>
                    <strong>{preset.fps} fps</strong>
                    <em>{preset.mbps} Mbps</em>
                  </button>
                ))}
              </div>
            </section>

            <section className="phone-drawer-sec">
              <div className="phone-sec-head">
                <h3>高级画质</h3>
                <span>按设备独立保存</span>
              </div>

              <div className="phone-drawer-field">
                <div className="phone-field-top">
                  <span>最大帧率</span>
                  <em>0 = 不限制</em>
                </div>
                <div className="phone-field-line">
                  <div className="phone-chips">
                    {FPS_CHOICES.map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        className={
                          draft?.maxFps === fps ? 'phone-chip-btn is-active' : 'phone-chip-btn'
                        }
                        disabled={draft === null}
                        onClick={() =>
                          onDraftChange((current) =>
                            current === null ? current : { ...current, maxFps: fps },
                          )
                        }
                      >
                        {fps === 0 ? '不限' : fps}
                      </button>
                    ))}
                  </div>
                  <div className="phone-num-wrap">
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={draft?.maxFps ?? 60}
                      aria-label="最大帧率"
                      disabled={draft === null}
                      onChange={(event) =>
                        onDraftChange((current) =>
                          current === null
                            ? current
                            : { ...current, maxFps: Number(event.target.value) },
                        )
                      }
                    />
                    <span>fps</span>
                  </div>
                </div>
              </div>

              <div className="phone-drawer-field">
                <div className="phone-field-top">
                  <span>视频码率</span>
                  <em>1–50 Mbps</em>
                </div>
                <div className="phone-field-line">
                  <div className="phone-chips">
                    {MBPS_CHOICES.map((mbps) => (
                      <button
                        key={mbps}
                        type="button"
                        className={
                          draft?.videoBitRateMbps === mbps
                            ? 'phone-chip-btn is-active'
                            : 'phone-chip-btn'
                        }
                        disabled={draft === null}
                        onClick={() =>
                          onDraftChange((current) =>
                            current === null ? current : { ...current, videoBitRateMbps: mbps },
                          )
                        }
                      >
                        {mbps}
                      </button>
                    ))}
                  </div>
                  <div className="phone-num-wrap">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={draft?.videoBitRateMbps ?? 8}
                      aria-label="视频码率"
                      disabled={draft === null}
                      onChange={(event) =>
                        onDraftChange((current) =>
                          current === null
                            ? current
                            : { ...current, videoBitRateMbps: Number(event.target.value) },
                        )
                      }
                    />
                    <span>Mbps</span>
                  </div>
                </div>
              </div>

              <div className="phone-row">
                <div className="phone-row-copy">
                  <span>视频编码</span>
                  <em>H.265 更省带宽，需设备支持</em>
                </div>
                <Select
                  className="phone-codec-select"
                  ariaLabel="视频编码"
                  options={[
                    { value: 'h264', label: 'H.264' },
                    { value: 'h265', label: 'H.265' },
                    { value: 'av1', label: 'AV1' },
                  ]}
                  value={draft?.videoCodec ?? 'h264'}
                  disabled={draft === null}
                  onChange={(value) =>
                    onDraftChange((current) =>
                      current === null
                        ? current
                        : {
                            ...current,
                            videoCodec: value as PhoneVideoSettings['videoCodec'],
                          },
                    )
                  }
                  minPanelWidth={140}
                  maxPanelWidth={220}
                />
              </div>

              <div className="phone-row">
                <span className="phone-row-copy">
                  <span>投屏时保持设备唤醒</span>
                  <em>避免长时间投屏时手机自动锁屏</em>
                </span>
                <Switch
                  aria-label="投屏时保持设备唤醒"
                  checked={draft?.keepAwake ?? false}
                  disabled={draft === null}
                  onChange={(event) =>
                    onDraftChange((current) =>
                      current === null ? current : { ...current, keepAwake: event.target.checked },
                    )
                  }
                />
              </div>

              {draft !== null && invalid ? (
                <span className="phone-field-error">帧率需 0–120，码率需 1–50。</span>
              ) : null}
            </section>

            <section className="phone-drawer-sec">
              <div className="phone-sec-head">
                <h3>声音与屏幕</h3>
              </div>
              <div className="phone-row">
                <span className="phone-row-copy">
                  <span>电脑播放声音</span>
                  <em>手机声音从电脑输出</em>
                </span>
                <Switch
                  aria-label="电脑播放声音"
                  checked={session?.audioEnabled ?? true}
                  disabled={!streaming}
                  onChange={(event) => onToggleAudio(event.target.checked)}
                />
              </div>
              <div className="phone-row">
                <span className="phone-row-copy">
                  <span>控制时关闭屏幕</span>
                  <em>手机熄屏，投屏与控制不受影响</em>
                </span>
                <Switch
                  aria-label="控制时关闭屏幕"
                  checked={session?.screenOff ?? false}
                  disabled={!streaming}
                  onChange={onToggleScreen}
                />
              </div>
              <div className="phone-row">
                <span className="phone-row-copy">
                  <span>小窗模式</span>
                  <em>置顶小窗，边看边做别的事</em>
                </span>
                <Button size="sm" disabled={!streaming} onClick={onTogglePopout}>
                  {session?.popoutOpen ? '收回小窗' : '打开小窗'}
                </Button>
              </div>
            </section>
          </div>

          <footer className="phone-drawer-foot">
            <p className="phone-drawer-note">
              <PhoneIcon name="info" size={12} />
              <span>{note}</span>
            </p>
            <div className="phone-drawer-buttons">
              <Button variant="ghost" disabled={draft === null} onClick={onReset}>
                恢复默认
              </Button>
              <Button
                variant="primary"
                disabled={draft === null || invalid || busy === 'settings' || selected === null}
                onClick={onApply}
              >
                {applyLabel}
              </Button>
            </div>
          </footer>
        </div>
      </aside>
    </>
  )
}
