/** 条目编辑侧板：网站 / 服务器 / 安全笔记共用一套表单，字段随类型切换。 */

import {
  type VaultItem,
  type VaultItemDraft,
  type VaultItemKind,
  type VaultProtocol,
  vaultKindLabels,
  vaultProtocolDefaultPort,
  vaultProtocolLabels,
} from '@fangcun/contracts'
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Field,
  Input,
  Segmented,
  Select,
  SidePanel,
} from '@fangcun/ui'
import { useEffect, useState } from 'react'
import {
  defaultPort,
  emptyDraft,
  normalizeUrl,
  parseHostPort,
  tagsFromInput,
} from '../shared/model'
import { VaultIcon } from './icons'

const KIND_OPTIONS = (['login', 'server', 'note'] as const).map((value) => ({
  value,
  label: vaultKindLabels[value],
}))

const PROTOCOL_OPTIONS = (['ssh', 'rdp', 'smb', 'ftp', 'mysql', 'other'] as const).map((value) => ({
  value,
  label: vaultProtocolLabels[value],
}))

export interface ItemEditorProps {
  readonly open: boolean
  readonly item: VaultItem | null
  readonly busy: boolean
  readonly onClose: () => void
  readonly onSave: (draft: VaultItemDraft) => Promise<boolean>
  readonly onGenerate: () => Promise<string | null>
}

/** 编辑侧板：提交前在页面内校验，错误留在表单下方。 */
export function ItemEditor({ open, item, busy, onClose, onSave, onGenerate }: ItemEditorProps) {
  const [draft, setDraft] = useState<VaultItemDraft>(emptyDraft('login'))
  const [portText, setPortText] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const next = item ?? emptyDraft('login')
    setDraft({ ...next, tags: [...next.tags] })
    setPortText(next.port === null ? '' : String(next.port))
    setTagsText(next.tags.join(', '))
    setError(null)
    setDirty(false)
    setDiscardOpen(false)
  }, [item, open])

  const patch = <K extends keyof VaultItemDraft>(key: K, value: VaultItemDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setDirty(true)
  }

  const requestClose = () => {
    if (dirty) setDiscardOpen(true)
    else onClose()
  }

  const changeKind = (kind: VaultItemKind) => {
    setDraft((current) => {
      if (kind === 'server') {
        return {
          ...current,
          kind,
          url: '',
          host: current.host === '' ? '' : current.host,
          protocol: current.protocol ?? 'ssh',
          port: current.port ?? defaultPort(current.protocol ?? 'ssh'),
        }
      }
      if (kind === 'login') {
        return { ...current, kind, host: '', port: null, protocol: null }
      }
      return {
        ...current,
        kind,
        username: '',
        password: '',
        url: '',
        host: '',
        port: null,
        protocol: null,
      }
    })
    setPortText(kind === 'server' ? String(defaultPort('ssh') ?? '') : '')
    setError(null)
    setDirty(true)
  }

  const submit = async () => {
    const title = draft.title.trim()
    if (title === '') {
      setError('名称不能为空。')
      return
    }

    let nextUrl = ''
    if (draft.kind === 'login' && draft.url.trim() !== '') {
      const normalized = normalizeUrl(draft.url)
      if (normalized === null) {
        setError('网址只支持 http / https。')
        return
      }
      nextUrl = normalized
    }

    let nextHost = ''
    let nextPort: number | null = null
    if (draft.kind === 'server') {
      const parsed = parseHostPort(draft.host)
      if (parsed.host === '') {
        setError('服务器地址不能为空。')
        return
      }
      nextHost = parsed.host
      nextPort =
        parsed.port ?? (portText.trim() === '' ? defaultPort(draft.protocol) : Number(portText))
      if (nextPort !== null && (!Number.isInteger(nextPort) || nextPort < 1 || nextPort > 65_535)) {
        setError('端口必须是 1–65535 之间的整数。')
        return
      }
    }

    const next: VaultItemDraft = {
      ...draft,
      title,
      username: draft.kind === 'note' ? '' : draft.username.trim(),
      password: draft.kind === 'note' ? '' : draft.password,
      url: draft.kind === 'login' ? nextUrl : '',
      host: draft.kind === 'server' ? nextHost : '',
      port: draft.kind === 'server' ? nextPort : null,
      protocol: draft.kind === 'server' ? (draft.protocol ?? 'ssh') : null,
      tags: tagsFromInput(tagsText),
    }

    setSaving(true)
    const saved = await onSave(next)
    setSaving(false)
    if (saved) onClose()
  }
  const generate = async () => {
    setGenerating(true)
    const password = await onGenerate()
    setGenerating(false)
    if (password !== null) patch('password', password)
  }

  return (
    <>
      <SidePanel open={open} title={item === null ? '新建条目' : '编辑条目'} onClose={requestClose}>
        <div className="vault-editor">
          <Field label="类型">
            <Segmented
              options={KIND_OPTIONS}
              value={draft.kind}
              onChange={changeKind}
              ariaLabel="条目类型"
            />
          </Field>

          <Field label="名称" htmlFor="vault-editor-title" hint="必填">
            <Input
              id="vault-editor-title"
              value={draft.title}
              onChange={(event) => patch('title', event.target.value)}
              placeholder="例如 GitHub、生产服务器"
            />
          </Field>

          {draft.kind === 'login' ? (
            <Field label="网址" htmlFor="vault-editor-url" hint="只支持 http / https">
              <Input
                id="vault-editor-url"
                value={draft.url}
                onChange={(event) => patch('url', event.target.value)}
                placeholder="https://…"
              />
            </Field>
          ) : null}

          {draft.kind === 'server' ? (
            <>
              <Field label="主机 / IP" htmlFor="vault-editor-host" hint="host:port 可自动拆分">
                <Input
                  id="vault-editor-host"
                  className="vault-mono"
                  value={draft.host}
                  onChange={(event) => patch('host', event.target.value)}
                  placeholder="10.0.0.8"
                />
              </Field>
              <div className="vault-editor-row">
                <Field label="端口" htmlFor="vault-editor-port" hint="留空按协议默认">
                  <Input
                    id="vault-editor-port"
                    className="vault-mono"
                    value={portText}
                    onChange={(event) => {
                      setPortText(event.target.value)
                      setDirty(true)
                    }}
                    inputMode="numeric"
                    placeholder={String(vaultProtocolDefaultPort.ssh)}
                  />
                </Field>
                <Field label="协议">
                  <Select
                    options={PROTOCOL_OPTIONS}
                    value={draft.protocol ?? 'ssh'}
                    onChange={(value) => {
                      const protocol = value as VaultProtocol
                      patch('protocol', protocol)
                      if (portText.trim() === '') setPortText(String(defaultPort(protocol) ?? ''))
                    }}
                    ariaLabel="协议"
                  />
                </Field>
              </div>
            </>
          ) : null}

          {draft.kind !== 'note' ? (
            <Field label="账号" htmlFor="vault-editor-username">
              <Input
                id="vault-editor-username"
                value={draft.username}
                onChange={(event) => patch('username', event.target.value)}
                placeholder="账号 / 邮箱"
              />
            </Field>
          ) : null}

          {draft.kind !== 'note' ? (
            <Field label="密码" hint="明文保存，不做 trim">
              <div className="vault-editor-password">
                <Input
                  aria-label="密码"
                  className="vault-mono"
                  type="password"
                  value={draft.password}
                  onChange={(event) => patch('password', event.target.value)}
                  placeholder="密码"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void generate()}
                  disabled={generating}
                >
                  <VaultIcon name="key" size={14} />
                  {generating ? '生成中…' : '生成'}
                </Button>
              </div>
            </Field>
          ) : null}

          <Field label="标签" htmlFor="vault-editor-tags" hint="逗号分隔，最多 20 个">
            <Input
              id="vault-editor-tags"
              value={tagsText}
              onChange={(event) => {
                setTagsText(event.target.value)
                setDirty(true)
              }}
              placeholder="工作, 运维"
            />
          </Field>

          <Field label="备注" htmlFor="vault-editor-notes">
            <textarea
              id="vault-editor-notes"
              className="fc-input vault-editor-notes"
              rows={4}
              value={draft.notes}
              onChange={(event) => patch('notes', event.target.value)}
              placeholder="连接说明、恢复码或注意事项"
            />
          </Field>

          <Checkbox
            label="收藏"
            checked={draft.favorite}
            onChange={(event) => patch('favorite', event.target.checked)}
          />

          {error === null ? null : <p className="vault-editor-error">{error}</p>}

          <div className="vault-editor-actions">
            <Button onClick={requestClose}>取消</Button>
            <Button variant="primary" onClick={() => void submit()} disabled={busy || saving}>
              <VaultIcon name="check" size={14} />
              {saving ? '保存中…' : '保存'}
            </Button>
          </div>
        </div>
      </SidePanel>

      <ConfirmDialog
        open={discardOpen}
        title="放弃修改？"
        description="当前编辑内容尚未保存，关闭后不会写入密码库。"
        confirmLabel="放弃修改"
        tone="danger"
        onConfirm={() => {
          setDiscardOpen(false)
          onClose()
        }}
        onCancel={() => setDiscardOpen(false)}
      />
    </>
  )
}
