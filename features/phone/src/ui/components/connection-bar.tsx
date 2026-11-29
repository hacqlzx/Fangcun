/** 手机页顶部连接栏：设备选择、状态、查找/设置/更多与投屏控制。 */

import type { PhoneDevice, PhoneSession } from '@fangcun/contracts'
import { Button, IconButton, Tag } from '@fangcun/ui'
import { PhoneIcon } from '../icons'

interface ConnectionBarProps {
  readonly stageMode: 'empty' | 'ready' | 'stream'
  readonly devicePopOpen: boolean
  readonly selectedDevice: PhoneDevice | null
  readonly deviceName: string
  readonly devicesCount: number
  readonly deviceMeta: string
  readonly chip: {
    readonly text: string
    readonly tone: 'muted' | 'good' | 'warn' | 'bad'
    readonly live: boolean
  }
  readonly barMeta: string
  readonly refreshing: boolean
  readonly session: PhoneSession | null
  readonly busy: string | null
  readonly onDeviceClick: () => void
  readonly onRefresh: () => void
  readonly onOpenSettings: () => void
  readonly onToggleMore: () => void
  readonly onTogglePopout: () => void
  readonly onStop: () => void
}

export function ConnectionBar({
  stageMode,
  devicePopOpen,
  selectedDevice,
  deviceName,
  devicesCount,
  deviceMeta,
  chip,
  barMeta,
  refreshing,
  session,
  busy,
  onDeviceClick,
  onRefresh,
  onOpenSettings,
  onToggleMore,
  onTogglePopout,
  onStop,
}: ConnectionBarProps) {
  return (
    <div className="phone-bar">
      <button
        type="button"
        className="phone-device-block"
        aria-haspopup="dialog"
        aria-expanded={devicePopOpen}
        title="选择设备"
        data-phone-pop-trigger
        onClick={onDeviceClick}
      >
        <span className="phone-device-ico">
          <PhoneIcon name="phone" size={18} />
        </span>
        <span className="phone-device-copy">
          <span className="phone-device-name">
            <span className="phone-device-name-text">
              {selectedDevice === null
                ? devicesCount > 0
                  ? '选择设备'
                  : '未发现设备'
                : deviceName}
            </span>
            {stageMode !== 'empty' ? <PhoneIcon name="chevron-down" size={12} /> : null}
          </span>
          <span className="phone-device-meta">{deviceMeta}</span>
        </span>
      </button>

      {stageMode !== 'empty' ? <span className="phone-bar-div" aria-hidden="true" /> : null}
      <Tag
        tone={chip.tone === 'muted' ? 'neutral' : chip.tone}
        dot={chip.tone !== 'bad'}
        live={chip.live}
        className="phone-state-chip"
      >
        <span className="phone-state-text">{stageMode === 'empty' ? '未连接' : chip.text}</span>
      </Tag>
      <span className="phone-bar-meta">
        {stageMode === 'empty' ? 'USB 或无线连接后自动发现' : barMeta}
      </span>

      <div className="phone-bar-actions">
        {stageMode === 'empty' ? null : stageMode === 'ready' ? (
          <>
            <Button variant="ghost" onClick={onRefresh} disabled={refreshing}>
              <PhoneIcon name="refresh" size={15} />
              <span>查找设备</span>
            </Button>
            <Button variant="ghost" onClick={onOpenSettings}>
              <PhoneIcon name="sliders" size={15} />
              <span>设置</span>
            </Button>
            <IconButton label="更多操作" size="lg" data-phone-pop-trigger onClick={onToggleMore}>
              <PhoneIcon name="more" size={17} />
            </IconButton>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              onClick={onTogglePopout}
              disabled={session?.popoutOpen === true}
            >
              <PhoneIcon name="pip" size={15} />
              <span>{session?.popoutOpen ? '小窗中' : '小窗'}</span>
            </Button>
            <Button variant="ghost" onClick={onOpenSettings}>
              <PhoneIcon name="sliders" size={15} />
              <span>设置</span>
            </Button>
            <Button
              variant="danger"
              className="phone-stop"
              onClick={onStop}
              disabled={busy === 'session'}
            >
              <PhoneIcon name="stop" size={15} />
              <span>{session?.state === 'connecting' ? '取消连接' : '停止投屏'}</span>
            </Button>
            <IconButton label="更多操作" size="lg" data-phone-pop-trigger onClick={onToggleMore}>
              <PhoneIcon name="more" size={17} />
            </IconButton>
          </>
        )}
      </div>
    </div>
  )
}
