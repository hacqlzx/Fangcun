/** 手机页浮层：设备选择、无线连接与更多操作。 */

import type { PhoneDevice, PhoneSession } from '@fangcun/contracts'
import { Button, IconButton, MenuItem, MenuSeparator } from '@fangcun/ui'
import type { RefObject } from 'react'
import { backendLabel, connectionLabel, deviceStateLabel } from '../format'
import { PhoneIcon } from '../icons'

interface DevicePopoverProps {
  readonly open: boolean
  readonly devices: readonly PhoneDevice[]
  readonly sessions: Readonly<Record<string, PhoneSession>>
  readonly selected: string | null
  readonly refreshing: boolean
  readonly busyAll: boolean
  readonly onRefresh: () => void
  readonly onSelect: (device: PhoneDevice) => void
  readonly onOpenWifi: () => void
  readonly onStartAll: () => void
}

export function DevicePopover({
  open,
  devices,
  sessions,
  selected,
  refreshing,
  busyAll,
  onRefresh,
  onSelect,
  onOpenWifi,
  onStartAll,
}: DevicePopoverProps) {
  return (
    <div
      className="phone-pop phone-device-pop"
      role="dialog"
      aria-label="选择设备"
      data-open={open}
      data-phone-pop
    >
      <div className="phone-pop-head">
        <strong>已连接设备</strong>
        <span className="phone-pop-count">{devices.length} 台</span>
        <IconButton label="刷新设备列表" onClick={onRefresh} disabled={refreshing}>
          <PhoneIcon name="refresh" size={14} />
        </IconButton>
      </div>
      {devices.length === 0 ? (
        <p className="phone-pop-empty">还没有发现设备。用 USB 连接，或填写手机 IP 无线连接。</p>
      ) : (
        devices.map((device) => {
          const active = device.serial === selected
          const sessionOf = sessions[device.serial]
          const suffix =
            sessionOf?.state === 'streaming'
              ? ' · 投屏中'
              : sessionOf?.state === 'connecting'
                ? ' · 连接中'
                : ''
          return (
            <button
              key={device.serial}
              type="button"
              className="phone-dev-row"
              aria-pressed={active}
              onClick={() => onSelect(device)}
            >
              <span className="phone-device-ico">
                <PhoneIcon name={device.connectionType === 'wifi' ? 'wifi' : 'phone'} size={16} />
              </span>
              <span className="phone-dev-row-copy">
                <span className="phone-dev-row-title">
                  {device.displayName.split(' · ')[0]}
                  <span className={active ? 'phone-mini-chip' : 'phone-mini-chip is-idle'}>
                    {active ? '已选择' : `${deviceStateLabel(device)}${suffix}`}
                  </span>
                </span>
                <span className="phone-dev-row-meta">
                  {backendLabel(device)} · {connectionLabel(device)} · {device.serial}
                </span>
              </span>
              <PhoneIcon name="check" size={17} />
            </button>
          )
        })
      )}
      <div className="phone-pop-note">
        <PhoneIcon name="info" size={12} />
        <span>USB 与无线设备都会自动出现在这里</span>
      </div>
      <div className="phone-pop-foot">
        <Button variant="link" className="phone-text-btn" onClick={onOpenWifi}>
          无线连接
        </Button>
        <Button size="sm" onClick={onStartAll} disabled={busyAll || devices.length === 0}>
          <PhoneIcon name="grid" size={14} />
          全部投屏
        </Button>
      </div>
    </div>
  )
}

interface WifiPopoverProps {
  readonly open: boolean
  readonly inputRef: RefObject<HTMLInputElement | null>
  readonly address: string
  readonly error: boolean
  readonly busy: boolean
  readonly onChange: (value: string) => void
  readonly onConnect: () => void
  readonly onClose: () => void
}

export function WifiPopover({
  open,
  inputRef,
  address,
  error,
  busy,
  onChange,
  onConnect,
  onClose,
}: WifiPopoverProps) {
  return (
    <div
      className="phone-pop phone-wifi-pop"
      role="dialog"
      aria-label="无线连接"
      data-open={open}
      data-phone-pop
    >
      <div className="phone-pop-head">
        <strong>无线连接</strong>
        <IconButton label="关闭" onClick={onClose}>
          <PhoneIcon name="x" size={14} />
        </IconButton>
      </div>
      <div className="phone-wifi-body">
        <label htmlFor="phone-wifi-address">手机 IP 或 IP:5555</label>
        <input
          ref={inputRef}
          id="phone-wifi-address"
          className={error ? 'phone-wifi-input is-error' : 'phone-wifi-input'}
          type="text"
          value={address}
          placeholder="192.168.1.42"
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onConnect()
          }}
        />
        <p className="phone-wifi-hint">
          {error
            ? '请输入手机 IP，例如 192.168.1.42'
            : '手机与电脑需在同一网络；Android 11+ 可直接无线调试。'}
        </p>
        <div className="phone-wifi-actions">
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={onConnect} disabled={busy}>
            <PhoneIcon name="wifi" size={15} />
            {busy ? '连接中' : '连接'}
          </Button>
        </div>
      </div>
    </div>
  )
}

interface MorePopoverProps {
  readonly open: boolean
  readonly busyAll: boolean
  readonly refreshing: boolean
  readonly hasSelection: boolean
  readonly onStartAll: () => void
  readonly onPopoutAll: () => void
  readonly onRefresh: () => void
  readonly onStopAll: () => void
  readonly onDiagnostics: () => void
}

export function MorePopover({
  open,
  busyAll,
  refreshing,
  hasSelection,
  onStartAll,
  onPopoutAll,
  onRefresh,
  onStopAll,
  onDiagnostics,
}: MorePopoverProps) {
  return (
    <div
      className="phone-pop phone-more-pop"
      role="menu"
      aria-label="更多操作"
      data-open={open}
      data-phone-pop
    >
      <MenuItem
        role="menuitem"
        icon={<PhoneIcon name="grid" size={15} />}
        onClick={onStartAll}
        disabled={busyAll}
      >
        全部投屏
      </MenuItem>
      <MenuItem role="menuitem" icon={<PhoneIcon name="pip" size={15} />} onClick={onPopoutAll}>
        全部小窗
      </MenuItem>
      <MenuItem
        role="menuitem"
        icon={<PhoneIcon name="refresh" size={15} />}
        onClick={onRefresh}
        disabled={refreshing}
      >
        查找设备
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        role="menuitem"
        icon={<PhoneIcon name="x" size={15} />}
        danger
        onClick={onStopAll}
        disabled={busyAll}
      >
        全部断开
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        role="menuitem"
        icon={<PhoneIcon name="log" size={15} />}
        onClick={onDiagnostics}
        disabled={!hasSelection}
      >
        诊断日志
      </MenuItem>
    </div>
  )
}
