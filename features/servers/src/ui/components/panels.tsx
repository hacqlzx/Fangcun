/** 服务器页的三块侧板：连接设置、文本预览与新建文件夹。 */

import type { ServersPreviewResult, ServersProfileSummary } from '@fangcun/contracts'
import { Button, Checkbox, Field, Icon, Input, Segmented, SidePanel } from '@fangcun/ui'
import { formatBytes } from '../format'
import type { SettingsDraft } from '../settings'

interface ServersSettingsPanelProps {
  readonly open: boolean
  readonly draft: SettingsDraft | null
  readonly draftProfile: ServersProfileSummary | null
  readonly busy: boolean
  readonly onClose: () => void
  readonly onChange: (patch: Partial<SettingsDraft>) => void
  readonly onPickKey: () => void
  readonly onSave: (connectAfterSave: boolean) => void
  readonly onNew: () => void
  readonly onRemove: () => void
}

export function ServersSettingsPanel({
  open,
  draft,
  draftProfile,
  busy,
  onClose,
  onChange,
  onPickKey,
  onSave,
  onNew,
  onRemove,
}: ServersSettingsPanelProps) {
  const privateKeyAuth = draft?.authMethod === 'privateKey'
  return (
    <SidePanel open={open} title="服务器设置" onClose={onClose}>
      {draft === null ? null : (
        <div className="files-settings">
          <Field label="服务器名称">
            <Input
              value={draft.name}
              placeholder="例如 NAS"
              onChange={(event) => onChange({ name: event.target.value })}
            />
          </Field>
          <Field label="主机">
            <Input
              value={draft.host}
              placeholder="192.168.1.10"
              onChange={(event) => onChange({ host: event.target.value })}
            />
          </Field>
          <Field label="端口">
            <Input
              value={draft.port}
              inputMode="numeric"
              onChange={(event) => onChange({ port: event.target.value })}
            />
          </Field>
          <Field label="用户名">
            <Input
              value={draft.username}
              onChange={(event) => onChange({ username: event.target.value })}
            />
          </Field>
          <Field
            label="文件根目录"
            hint="服务器上的绝对路径；填 / 表示从整个文件系统开始，例如 /home/user/share"
          >
            <Input
              value={draft.rootPath}
              onChange={(event) => onChange({ rootPath: event.target.value })}
            />
          </Field>
          <Field label="主机指纹" hint="形如 SHA256:…；首次连接前请先向服务器确认">
            <Input
              value={draft.fingerprint}
              onChange={(event) => onChange({ fingerprint: event.target.value })}
            />
          </Field>
          <Field label="认证方式">
            <Segmented
              ariaLabel="认证方式"
              value={draft.authMethod}
              onChange={(authMethod) => onChange({ authMethod })}
              options={[
                { value: 'password', label: '密码' },
                { value: 'privateKey', label: '私钥' },
              ]}
            />
          </Field>
          {privateKeyAuth ? (
            <>
              <Field
                label="私钥文件"
                hint="支持 OpenSSH / PEM 私钥；文件只在本机读取，不经过网络。"
              >
                <div className="files-key-row">
                  <Input
                    value={draft.privateKeyPath}
                    placeholder="C:\Users\你\.ssh\id_ed25519"
                    onChange={(event) => onChange({ privateKeyPath: event.target.value })}
                  />
                  <Button onClick={onPickKey} disabled={busy}>
                    <Icon name="folder" size={16} />
                    选择文件
                  </Button>
                </div>
              </Field>
              <Field
                label="私钥口令"
                hint={
                  draftProfile?.hasSavedPassphrase === true
                    ? '已保存口令，留空表示沿用；未加密私钥无需填写。'
                    : '私钥未加密时留空。'
                }
              >
                <Input
                  type="password"
                  autoComplete="off"
                  value={draft.passphrase}
                  onChange={(event) => onChange({ passphrase: event.target.value })}
                />
              </Field>
            </>
          ) : (
            <Field
              label="密码"
              hint={
                draftProfile?.hasLegacyPassword === true
                  ? '旧版保存的密码无法在新版本解密，请重新输入。'
                  : draftProfile?.hasSavedPassword === true
                    ? '已保存密码，留空表示沿用。'
                    : undefined
              }
            >
              <Input
                type="password"
                autoComplete="off"
                value={draft.password}
                onChange={(event) => onChange({ password: event.target.value })}
              />
            </Field>
          )}
          <Checkbox
            label={privateKeyAuth ? '记住私钥口令' : '记住密码'}
            checked={draft.remember}
            onChange={(event) => onChange({ remember: event.target.checked })}
          />
          <Checkbox
            label="采集服务器状态"
            checked={draft.statusEnabled}
            onChange={(event) => onChange({ statusEnabled: event.target.checked })}
          />
          <p className="files-hint">
            关闭后概览只显示连接信息，不执行任何状态命令；文件页照常可用。
          </p>
          <div className="files-settings-actions">
            <Button variant="primary" onClick={() => onSave(true)} disabled={busy}>
              <Icon name="plug" size={16} />
              保存并连接
            </Button>
            <Button onClick={() => onSave(false)} disabled={busy}>
              <Icon name="save" size={16} />
              仅保存
            </Button>
            {draft.profileId === null ? null : (
              <Button onClick={onNew} disabled={busy}>
                <Icon name="plus" size={16} />
                新建服务器
              </Button>
            )}
            {draft.profileId === null ? null : (
              <Button onClick={onRemove} disabled={busy}>
                <Icon name="trash" size={16} />
                删除服务器
              </Button>
            )}
          </div>
          <p className="files-hint">
            密码与私钥口令只在主进程内使用；配置保存在本机，删除服务器不会删除远端文件。
          </p>
        </div>
      )}
    </SidePanel>
  )
}

interface PreviewPanelProps {
  readonly open: boolean
  readonly preview: ServersPreviewResult | null
  readonly wrap: boolean
  readonly onWrapChange: (wrap: boolean) => void
  readonly onClose: () => void
}

export function PreviewPanel({ open, preview, wrap, onWrapChange, onClose }: PreviewPanelProps) {
  return (
    <SidePanel open={open} title="文本预览" onClose={onClose}>
      {preview === null ? null : (
        <div className="files-preview">
          <div className="files-preview-meta">
            <p className="files-hint">
              {preview.encodingName} · {formatBytes(preview.byteCount)}
            </p>
            <Checkbox
              label="自动换行"
              checked={wrap}
              onChange={(event) => onWrapChange(event.target.checked)}
            />
          </div>
          <pre className={`files-preview-content${wrap ? '' : ' is-nowrap'}`}>
            {preview.content}
          </pre>
        </div>
      )}
    </SidePanel>
  )
}

interface MkdirPanelProps {
  readonly open: boolean
  readonly name: string
  readonly onNameChange: (name: string) => void
  readonly onCreate: () => void
  readonly onClose: () => void
}

export function MkdirPanel({ open, name, onNameChange, onCreate, onClose }: MkdirPanelProps) {
  return (
    <SidePanel open={open} title="新建文件夹" onClose={onClose}>
      <div className="files-settings">
        <Field label="目录名" hint="不能包含斜杠、控制字符或超过 255 字节">
          <Input value={name} onChange={(event) => onNameChange(event.target.value)} />
        </Field>
        <div className="files-settings-actions">
          <Button variant="primary" onClick={onCreate}>
            <Icon name="folderPlus" size={16} />
            创建
          </Button>
        </div>
      </div>
    </SidePanel>
  )
}
