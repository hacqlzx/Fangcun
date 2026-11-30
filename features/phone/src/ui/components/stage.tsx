/** 手机投屏舞台：空态、就绪浮层、投屏画面与快捷操作坞。 */

import type { PhoneDevice, PhoneKey, PhoneSession, PhoneVideoSettings } from '@fangcun/contracts'
import { Button } from '@fangcun/ui'
import { PhoneViewer } from '../../internal/viewer'
import { CODEC_LABELS, sizeText } from '../format'
import { PhoneIcon, type PhoneIconName } from '../icons'
import { DemoPhone } from './demo-phone'

const DOCK_KEYS: readonly {
  readonly key: PhoneKey
  readonly label: string
  readonly icon: PhoneIconName
}[] = [
  { key: 'back', label: '返回', icon: 'back' },
  { key: 'home', label: '主页', icon: 'home' },
  { key: 'app-switch', label: '最近任务', icon: 'tasks' },
  { key: 'volume-down', label: '音量 −', icon: 'volume-down' },
  { key: 'volume-up', label: '音量 ＋', icon: 'volume-up' },
  { key: 'wake', label: '唤醒', icon: 'sun' },
]

interface PhoneStageProps {
  readonly stageMode: 'empty' | 'ready' | 'stream'
  readonly selectedDevice: PhoneDevice | null
  readonly session: PhoneSession | null
  readonly draft: PhoneVideoSettings | null
  readonly barMeta: string
  readonly discoveryError: string | null
  readonly refreshing: boolean
  readonly viewerActive: boolean
  readonly canStart: boolean
  readonly readyTitle: string
  readonly readySpec: string
  readonly onRefresh: () => void
  readonly onOpenWifi: () => void
  readonly onOpenDiagnostics: () => void
  readonly onStart: () => void
  readonly onSelectDevice: () => void
  readonly onOpenSettings: () => void
  readonly onPress: (key: PhoneKey) => void
  readonly onPaste: () => void
  readonly onRotate: () => void
  readonly onTogglePopout: () => void
  readonly onViewerSession: (session: PhoneSession) => void
  readonly onDecoderError: (message: string) => void
  readonly onDropFiles: (paths: readonly string[]) => void
}

export function PhoneStage({
  stageMode,
  selectedDevice,
  session,
  draft,
  barMeta,
  discoveryError,
  refreshing,
  viewerActive,
  canStart,
  readyTitle,
  readySpec,
  onRefresh,
  onOpenWifi,
  onOpenDiagnostics,
  onStart,
  onSelectDevice,
  onOpenSettings,
  onPress,
  onPaste,
  onRotate,
  onTogglePopout,
  onViewerSession,
  onDecoderError,
  onDropFiles,
}: PhoneStageProps) {
  return (
    <div className="phone-stage" data-mode={stageMode}>
      {stageMode === 'ready' ? (
        <div className="phone-stage-hud">
          <span className="phone-hud-chip">
            <i />
            等待投屏
          </span>
          <span className="phone-hud-text">
            {selectedDevice === null
              ? '先选择一台设备'
              : `${selectedDevice.connectionType === 'wifi' ? 'Wi-Fi' : selectedDevice.connectionType === 'hdc' ? 'HDC' : 'USB'} 已连接 · 随时可以开始`}
          </span>
          <span className="phone-hud-grow" />
          <span className="phone-hud-text">{barMeta}</span>
        </div>
      ) : stageMode === 'stream' ? (
        <div className="phone-stage-hud">
          <span className="phone-hud-chip is-live">
            <i />
            {session?.popoutOpen === true ? '投屏中 · 小窗' : '投屏中'}
          </span>
          <span className="phone-hud-text">画面可直接点击操作</span>
          <span className="phone-hud-sep" aria-hidden="true" />
          <span className="phone-hud-text phone-hud-opt">Ctrl+V 粘贴 · 拖入文件 · Alt+O 关屏</span>
          <span className="phone-hud-grow" />
          <span className="phone-hud-text">
            {sizeText(session)} · {CODEC_LABELS[draft?.videoCodec ?? 'h264']} ·{' '}
            {draft?.videoBitRateMbps ?? 8} Mbps
          </span>
        </div>
      ) : null}

      <div className="phone-stage-viewport">
        {stageMode === 'empty' ? (
          <div className="phone-empty">
            <span className="phone-empty-icon">
              <PhoneIcon name="phone" size={26} />
            </span>
            <h2>连接手机开始投屏</h2>
            <p>用 USB 连接手机，在手机上允许调试即可。</p>
            <div className="phone-empty-actions">
              <Button
                variant="primary"
                className="phone-on-dark"
                onClick={onRefresh}
                disabled={refreshing}
              >
                <PhoneIcon name="search" size={15} />
                <span>{refreshing ? '查找中…' : '查找手机'}</span>
              </Button>
              <Button variant="ghost" className="phone-on-dark" onClick={onOpenWifi}>
                <PhoneIcon name="wifi" size={15} />
                <span>无线连接</span>
              </Button>
            </div>
            <p
              className={discoveryError === null ? 'phone-empty-hint' : 'phone-empty-hint is-error'}
            >
              {discoveryError === null
                ? '识别不到手机？确认已打开「USB 调试」，并在手机弹窗里点允许。'
                : `读取设备失败：${discoveryError}`}
            </p>
            <Button variant="link" className="phone-link-btn" onClick={onOpenDiagnostics}>
              连接诊断
            </Button>
          </div>
        ) : stageMode === 'stream' && session !== null ? (
          <PhoneViewer
            serial={session.serial}
            kind="page"
            active={viewerActive}
            className="phone-stage-viewer"
            session={session}
            onSession={onViewerSession}
            onDecoderError={onDecoderError}
            onDock={onTogglePopout}
            onDropFiles={onDropFiles}
          />
        ) : (
          <>
            {selectedDevice === null ? null : <DemoPhone />}
            <div className="phone-ready-overlay">
              <span className="phone-ready-ico">
                <PhoneIcon name="phone" size={22} />
              </span>
              <strong>{readyTitle}</strong>
              <p>{readySpec}</p>
              <Button
                variant="primary"
                className="phone-on-dark phone-ready-btn"
                onClick={() => {
                  if (selectedDevice === null) {
                    onSelectDevice()
                    return
                  }
                  onStart()
                }}
                disabled={selectedDevice !== null && !canStart}
              >
                <PhoneIcon name={session?.state === 'error' ? 'refresh' : 'play'} size={15} />
                {session?.state === 'error'
                  ? '重试投屏'
                  : selectedDevice === null
                    ? '选择设备'
                    : '开始投屏'}
              </Button>
              <span className="phone-ready-note">投屏后可用底部按键操作手机</span>
            </div>
          </>
        )}
      </div>

      {stageMode === 'stream' ? (
        <div className="phone-stage-dock">
          {/* 工具栏不抢焦点：点完按键后继续在画面上打字，键盘输入仍送到手机。 */}
          <div
            className="phone-dock"
            role="toolbar"
            aria-label="快捷操作"
            onPointerDown={(event) => event.preventDefault()}
          >
            {DOCK_KEYS.slice(0, 3).map((item) => (
              <button
                key={item.key}
                type="button"
                className="phone-dock-btn"
                title={item.label}
                onClick={() => onPress(item.key)}
              >
                <PhoneIcon name={item.icon} size={17} />
                <span>{item.label}</span>
              </button>
            ))}
            <span className="phone-dock-sep" aria-hidden="true" />
            {DOCK_KEYS.slice(3).map((item) => (
              <button
                key={item.key}
                type="button"
                className="phone-dock-btn"
                title={item.label}
                onClick={() => onPress(item.key)}
              >
                <PhoneIcon name={item.icon} size={17} />
                <span>{item.label}</span>
              </button>
            ))}
            <span className="phone-dock-sep" aria-hidden="true" />
            <button
              type="button"
              className="phone-dock-btn"
              title="粘贴电脑剪贴板到手机"
              onClick={onPaste}
            >
              <PhoneIcon name="clipboard" size={17} />
              <span>粘贴</span>
            </button>
            <button
              type="button"
              className="phone-dock-btn"
              title="旋转手机屏幕"
              onClick={onRotate}
            >
              <PhoneIcon name="rotate" size={17} />
              <span>旋转</span>
            </button>
            <span className="phone-dock-sep" aria-hidden="true" />
            <button
              type="button"
              className="phone-dock-btn is-accent"
              title="画质与设备设置"
              onClick={onOpenSettings}
            >
              <PhoneIcon name="sliders" size={17} />
              <span>设置</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
