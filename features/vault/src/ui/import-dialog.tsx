/** 导入预览：Google 密码箱 CSV / JSON / 通用 CSV 的计数、样例与重复跳过。 */

import { type VaultImportPreview, vaultKindLabels } from '@fangcun/contracts'
import { Button, Checkbox, Dialog, Tag } from '@fangcun/ui'
import { useEffect, useState } from 'react'
import { VaultIcon } from './icons'

const SOURCE_LABELS: Record<VaultImportPreview['source'], string> = {
  'google-csv': 'Google 密码箱 CSV',
  csv: '通用 CSV',
  json: 'JSON 备份',
}

export interface ImportDialogProps {
  readonly preview: VaultImportPreview | null
  readonly busy: boolean
  readonly onClose: () => void
  readonly onApply: (skipDuplicates: boolean) => Promise<boolean>
}

/** 导入确认弹窗：先给计数与样例，再决定是否跳过重复。 */
export function ImportDialog({ preview, busy, onClose, onApply }: ImportDialogProps) {
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    setSkipDuplicates(true)
  }, [preview?.token])

  if (preview === null) return null

  const apply = async () => {
    setImporting(true)
    const applied = await onApply(skipDuplicates)
    setImporting(false)
    if (applied) onClose()
  }

  return (
    <Dialog
      open
      title="导入预览"
      width={720}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant="primary"
            onClick={() => void apply()}
            disabled={busy || importing || preview.importable === 0}
          >
            <VaultIcon name="upload" size={14} />
            {importing ? '导入中…' : `导入 ${preview.importable} 条`}
          </Button>
        </>
      }
    >
      <div className="vault-import">
        <div className="vault-import-head">
          <div>
            <strong>{preview.fileName}</strong>
            <span>
              {SOURCE_LABELS[preview.source]} · 检测到 {preview.total} 条
            </span>
          </div>
          <Tag tone={preview.importable > 0 ? 'good' : 'warn'} size="sm">
            {preview.importable > 0 ? '可导入' : '没有新条目'}
          </Tag>
        </div>

        <div className="vault-import-counts">
          <span>
            检测到 <b>{preview.total}</b>
          </span>
          <span className="good">
            将导入 <b>{preview.importable}</b>
          </span>
          <span className="warn">
            跳过重复 <b>{preview.duplicates}</b>
          </span>
          <span>
            无效 / 缺少名称 <b>{preview.invalid}</b>
          </span>
        </div>

        {preview.source === 'google-csv' ? (
          <div className="vault-import-map">
            <code>name</code> → 名称
            <code>url</code> → 网址
            <code>username</code> → 账号
            <code>password</code> → 密码
            <code>note</code> → 备注
          </div>
        ) : null}

        {preview.sample.length === 0 ? (
          <p className="vault-import-empty">没有可预览的条目。</p>
        ) : (
          <div className="vault-import-table-wrap">
            <table className="vault-import-table">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>类型</th>
                  <th>账号</th>
                  <th>网址 / 主机</th>
                </tr>
              </thead>
              <tbody>
                {preview.sample.map((item) => (
                  <tr key={`${item.title}:${item.username}:${item.url}:${item.host}`}>
                    <td>{item.title}</td>
                    <td>{vaultKindLabels[item.kind]}</td>
                    <td>{item.username === '' ? '—' : item.username}</td>
                    <td className="fc-mono">
                      {item.url !== ''
                        ? item.url
                        : `${item.host}${item.port === null ? '' : `:${item.port}`}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Checkbox
          label="跳过名称 + 账号 + 密码完全相同的重复条目"
          checked={skipDuplicates}
          onChange={(event) => setSkipDuplicates(event.target.checked)}
        />

        <p className="vault-import-note">
          Google CSV 只有网站地址，不会自动识别服务器凭据；导入后可在条目里把类型改为「服务器」，
          补主机、端口与协议。CSV 是明文文件，导入完成后建议删除源文件。
        </p>
      </div>
    </Dialog>
  )
}
