/** 密码箱设置侧板：数据位置、导入导出、备份恢复与清空。 */

import type { VaultExportFormat, VaultImportSource, VaultStatus } from '@fangcun/contracts'
import { Button, Dialog, Field, Input, SidePanel, Tag } from '@fangcun/ui'
import { useState } from 'react'
import { VaultIcon } from './icons'

export interface SettingsPanelProps {
  readonly open: boolean
  readonly status: VaultStatus | null
  readonly busy: string | null
  readonly onClose: () => void
  readonly onExport: (format: VaultExportFormat) => Promise<boolean>
  readonly onPreviewImport: (source: VaultImportSource) => Promise<void>
  readonly onOpenDataDir: () => Promise<void>
  readonly onRestoreBackup: () => Promise<boolean>
  readonly onClear: () => Promise<boolean>
}

function updatedLabel(iso: string | undefined): string {
  if (iso === undefined || iso === '') return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** 设置侧板：导入导出与清空都带明确说明，清空需要输入确认词。 */
export function SettingsPanel({
  open,
  status,
  busy,
  onClose,
  onExport,
  onPreviewImport,
  onOpenDataDir,
  onRestoreBackup,
  onClear,
}: SettingsPanelProps) {
  const [clearOpen, setClearOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const disabled = busy !== null

  const closeClear = () => {
    setClearOpen(false)
    setConfirmText('')
  }

  const clear = async () => {
    if (confirmText.trim() !== '清空') return
    const cleared = await onClear()
    if (cleared) closeClear()
  }

  return (
    <>
      <SidePanel open={open} title="密码箱设置" onClose={onClose}>
        <div className="vault-settings">
          <section className="vault-settings-block">
            <h3>本机存储</h3>
            <p>
              数据以明文 JSON 保存在当前 Windows
              账户下，不会上传。任何能访问该文件的程序都可以读取， 包括服务器密码。
            </p>
            <code className="vault-path">{status?.path ?? '正在读取…'}</code>
            <div className="vault-settings-row">
              <span>
                <strong>{status?.itemCount ?? 0} 个条目</strong>
                <em>最近更新 {updatedLabel(status?.updatedAt)}</em>
              </span>
              <Button size="sm" onClick={() => void onOpenDataDir()} disabled={disabled}>
                <VaultIcon name="folder" size={14} />
                打开文件夹
              </Button>
            </div>
          </section>

          <section className="vault-settings-block">
            <h3>
              导入 <Tag size="sm">Google 密码箱</Tag>
            </h3>
            <p>支持 Google Password Manager 导出的 CSV：name, url, username, password, note。</p>
            <div className="vault-settings-actions">
              <Button
                variant="primary"
                size="sm"
                onClick={() => void onPreviewImport('google-csv')}
                disabled={disabled}
              >
                <VaultIcon name="google" size={14} />
                选择 Google CSV
              </Button>
              <Button size="sm" onClick={() => void onPreviewImport('json')} disabled={disabled}>
                <VaultIcon name="upload" size={14} />
                导入 JSON 备份
              </Button>
              <Button size="sm" onClick={() => void onPreviewImport('csv')} disabled={disabled}>
                <VaultIcon name="upload" size={14} />
                导入通用 CSV
              </Button>
            </div>
            <p className="vault-settings-hint">
              导入前会先预览：检测到多少条、将导入多少条、跳过多少重复。导入不会覆盖现有条目。
            </p>
          </section>

          <section className="vault-settings-block">
            <h3>导出与备份</h3>
            <p>JSON 用于完整恢复；CSV 是明文文件，方便表格查看，但更容易被转发。</p>
            <div className="vault-settings-actions">
              <Button size="sm" onClick={() => void onExport('json')} disabled={disabled}>
                <VaultIcon name="download" size={14} />
                导出 JSON
              </Button>
              <Button size="sm" onClick={() => void onExport('csv')} disabled={disabled}>
                <VaultIcon name="download" size={14} />
                导出 CSV
              </Button>
              <Button size="sm" onClick={() => void onRestoreBackup()} disabled={disabled}>
                <VaultIcon name="refresh" size={14} />
                从最近备份恢复
              </Button>
            </div>
          </section>

          <section className="vault-settings-block vault-settings-danger">
            <h3>清空全部数据</h3>
            <p>清空前会自动生成一份备份；写入空文档后列表不可恢复，除非用备份恢复。</p>
            <Button
              variant="danger"
              size="sm"
              onClick={() => setClearOpen(true)}
              disabled={disabled}
            >
              <VaultIcon name="trash" size={14} />
              清空全部数据
            </Button>
          </section>
        </div>
      </SidePanel>

      <Dialog
        open={clearOpen}
        title="清空全部数据"
        onClose={closeClear}
        footer={
          <>
            <Button onClick={closeClear}>取消</Button>
            <Button
              variant="danger"
              onClick={() => void clear()}
              disabled={confirmText.trim() !== '清空' || disabled}
            >
              确认清空
            </Button>
          </>
        }
      >
        <p className="vault-dialog-text">
          这会删除当前密码箱里的全部条目。请先在下方输入「清空」，确认后会先自动生成一份备份。
        </p>
        <Field label="输入「清空」确认" htmlFor="vault-clear-confirm">
          <Input
            id="vault-clear-confirm"
            value={confirmText}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder="清空"
          />
        </Field>
      </Dialog>
    </>
  )
}
