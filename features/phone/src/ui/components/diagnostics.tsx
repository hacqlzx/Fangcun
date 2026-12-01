/** 手机连接诊断面板：adb 原始输出、USB 观察与快速修复入口。 */

import type { PhoneDiagnostics } from '@fangcun/contracts'
import { Button, IconButton } from '@fangcun/ui'
import { diagnosticsHint, hasForeignAdbServer } from '../format'
import { PhoneIcon } from '../icons'

interface PhoneDiagnosticsPanelProps {
  readonly open: boolean
  readonly diag: PhoneDiagnostics | null
  readonly diagAt: string | null
  readonly diagBusy: boolean
  readonly onClose: () => void
  readonly onCopy: () => void
  readonly onRestart: () => void
  readonly onRefresh: () => void
}

export function PhoneDiagnosticsPanel({
  open,
  diag,
  diagAt,
  diagBusy,
  onClose,
  onCopy,
  onRestart,
  onRefresh,
}: PhoneDiagnosticsPanelProps) {
  if (!open) return null
  return (
    <>
      <div className="phone-diag-scrim" aria-hidden="true" onClick={onClose} />
      <div className="phone-diag" role="dialog" aria-modal="true" aria-label="连接诊断">
        <header className="phone-diag-head">
          <strong>连接诊断</strong>
          {diagBusy ? <span className="phone-diag-busy">读取中…</span> : null}
          <IconButton label="关闭" onClick={onClose}>
            <PhoneIcon name="x" size={14} />
          </IconButton>
        </header>
        {diag === null ? (
          <p className="phone-pop-empty">正在读取 adb 状态…</p>
        ) : (
          <div className="phone-diag-body">
            <p className="phone-diag-hint">{diagnosticsHint(diag)}</p>
            {diagAt === null ? null : <p className="phone-diag-time">读取于 {diagAt}</p>}
            <div className="phone-diag-block">
              <span>adb</span>
              <pre>{diag.adbPath ?? '未找到 adb'}</pre>
            </div>
            <div className="phone-diag-block">
              <span>adb devices -l</span>
              <pre>
                {diag.devicesOutput === '' && diag.devicesError === ''
                  ? '（没有输出）'
                  : [diag.devicesOutput, diag.devicesError]
                      .filter((item) => item !== '')
                      .join('\n')}
              </pre>
            </div>
            <div className="phone-diag-block">
              <span>Windows 识别到的 USB 设备</span>
              <pre>
                {diag.usbDevices.length === 0
                  ? '（没有 Android 相关设备）'
                  : diag.usbDevices.join('\n')}
              </pre>
            </div>
            {hasForeignAdbServer(diag) ? (
              <div className="phone-diag-block">
                <span>占用 5037 端口的 adb 服务</span>
                <pre>{diag.serverOwner}</pre>
              </div>
            ) : null}
            {diag.envOverrides.length === 0 ? null : (
              <div className="phone-diag-block">
                <span>影响 adb 连接的环境变量</span>
                <pre>{diag.envOverrides.join('\n')}</pre>
              </div>
            )}
          </div>
        )}
        <footer className="phone-diag-foot">
          <Button variant="ghost" size="sm" disabled={diag === null} onClick={onCopy}>
            <PhoneIcon name="copy" size={14} />
            复制诊断信息
          </Button>
          <Button variant="ghost" size="sm" disabled={diagBusy} onClick={onRestart}>
            <PhoneIcon name="refresh" size={14} />
            重启 ADB 服务
          </Button>
          <Button variant="primary" size="sm" disabled={diagBusy} onClick={onRefresh}>
            <PhoneIcon name="search" size={14} />
            重新查找
          </Button>
        </footer>
      </div>
    </>
  )
}
