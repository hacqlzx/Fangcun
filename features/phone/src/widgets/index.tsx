/** 手机工作台卡：1×1 设备摘要，2×1 设备与投屏会话列表。 */

import type { FeatureWidgetContext, WidgetStatus } from '@fangcun/contracts'
import {
  Button,
  WidgetEmpty,
  WidgetFoot,
  WidgetHead,
  WidgetIconButton,
  WidgetLink,
} from '@fangcun/ui'
import { PhoneIcon } from '../ui/icons'
import { phoneStatus } from './status'
import { usePhoneOverview } from './use-phone-overview'
import './widgets.css'

const connectionLabels = {
  usb: 'USB',
  wifi: '无线',
  hdc: 'HDC',
} as const

function deviceStateText(
  device: {
    readonly isReady: boolean
    readonly state: string
  },
  streaming: boolean,
  video: { readonly width: number; readonly height: number } | null,
): string {
  if (streaming) {
    return video === null ? '投屏中' : `投屏中 · ${video.width}×${video.height}`
  }
  if (device.isReady) return '已就绪'
  if (device.state === 'unauthorized') return '等待授权'
  if (device.state === 'offline') return '离线'
  return '不可用'
}

interface CompactProps {
  readonly tool: FeatureWidgetContext['tool']
  readonly status: WidgetStatus
  readonly deviceCount: number
  readonly streamingCount: number
  readonly firstName: string | null
  readonly failed: boolean
  readonly openTool: () => void
}

/** 1×1：设备数量、投屏数量与第一台设备。 */
function PhoneCompact({
  tool,
  status,
  deviceCount,
  streamingCount,
  firstName,
  failed,
  openTool,
}: CompactProps) {
  return (
    <section className={`wb-card wb-phone is-compact palette-${tool.palette}`} data-size="1x1">
      <header className="wb-phone-compact-head">
        <span className={`wb-glyph tone-${tool.tone}`}>
          <PhoneIcon name="phone" />
        </span>
        <strong>{tool.name}</strong>
        <span className={`wb-status wb-status-${status.kind ?? 'muted'}`}>
          <span className="wb-status-dot" />
          {status.label}
        </span>
      </header>

      <div className="wb-phone-compact-body">
        <strong>{failed ? '—' : deviceCount}</strong>
        <span>台设备</span>
        <span className="wb-phone-compact-note">
          {failed
            ? '无法读取手机列表'
            : deviceCount === 0
              ? '还没有发现手机'
              : streamingCount > 0
                ? `${streamingCount} 台投屏中`
                : '当前没有投屏'}
        </span>
      </div>

      <footer className="wb-phone-compact-foot">
        <span>{firstName ?? '打开后查找设备'}</span>
        <WidgetLink label="打开" onClick={openTool} />
      </footer>
    </section>
  )
}

/** 手机控制：设备与投屏会话，所有动作交给工具页，避免首页伪造投屏。 */
export function PhoneWidget({ tool, size, openTool }: FeatureWidgetContext) {
  const { devices, sessions, failed, refresh } = usePhoneOverview()
  const status = failed
    ? { label: '读取失败', kind: 'warn' as const }
    : phoneStatus(devices, sessions)
  const streamingCount = sessions.filter((session) => session.state === 'streaming').length
  const shown = devices.slice(0, 2)

  if (size === '1x1') {
    return (
      <PhoneCompact
        tool={tool}
        status={status}
        deviceCount={devices.length}
        streamingCount={streamingCount}
        firstName={shown[0]?.displayName ?? null}
        failed={failed}
        openTool={openTool}
      />
    )
  }

  return (
    <section className={`wb-card wb-phone palette-${tool.palette}`} data-size={size}>
      <WidgetHead
        tone={tool.tone}
        icon={<PhoneIcon name="phone" />}
        title={tool.name}
        subtitle="ADB / HDC · 投屏"
        status={status}
        actions={
          <WidgetIconButton label="重新查找手机" onClick={refresh}>
            <PhoneIcon name="refresh" />
          </WidgetIconButton>
        }
      />

      {failed || shown.length === 0 ? (
        <WidgetEmpty
          icon={<PhoneIcon name="phone" />}
          title={failed ? '无法读取手机列表' : '还没有发现手机'}
          body={
            failed
              ? '打开手机控制页重新查找设备。'
              : '用 USB 连接并允许调试，或确认手机与电脑在同一 Wi-Fi。'
          }
        >
          <Button variant="primary" onClick={openTool}>
            打开手机控制
          </Button>
        </WidgetEmpty>
      ) : (
        <div className="wb-phone-body">
          <div className="wb-phone-list">
            {shown.map((device) => {
              const session = sessions.find((item) => item.serial === device.serial)
              const streaming = session?.state === 'streaming'
              return (
                <div className="wb-device" key={device.serial}>
                  <span className="wb-device-icon">
                    <PhoneIcon name="phone" />
                  </span>
                  <div className="wb-device-copy">
                    <strong>{device.displayName}</strong>
                    <span>{connectionLabels[device.connectionType]}</span>
                  </div>
                  <span className={streaming ? 'wb-device-state is-live' : 'wb-device-state'}>
                    {deviceStateText(device, streaming, session?.videoSize ?? null)}
                  </span>
                </div>
              )
            })}
          </div>
          {devices.length > shown.length ? (
            <div className="wb-phone-more">另有 {devices.length - shown.length} 台设备</div>
          ) : null}
        </div>
      )}

      <WidgetFoot
        note={streamingCount > 0 ? `${streamingCount} 台设备正在投屏` : '截图、按键与画质在工具页'}
      >
        <WidgetLink label="打开控制" onClick={openTool} />
      </WidgetFoot>
    </section>
  )
}
