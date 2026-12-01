/** 顶部快速录入：按网站 / 服务器 / 安全笔记切换字段，回车或按钮保存。 */

import {
  type VaultItemDraft,
  type VaultItemKind,
  type VaultProtocol,
  vaultKindLabels,
  vaultProtocolDefaultPort,
  vaultProtocolLabels,
} from '@fangcun/contracts'
import { Button, Checkbox, Input, Segmented, Select } from '@fangcun/ui'
import { type FormEvent, useState } from 'react'
import { defaultPort, normalizeUrl, parseHostPort, tagsFromInput } from '../shared/model'
import { VaultIcon } from './icons'

const KIND_OPTIONS = (['login', 'server', 'note'] as const).map((value) => ({
  value,
  label: vaultKindLabels[value],
}))

const PROTOCOL_OPTIONS = (['ssh', 'rdp', 'smb', 'ftp', 'mysql', 'other'] as const).map((value) => ({
  value,
  label: vaultProtocolLabels[value],
}))

export interface QuickAddProps {
  readonly busy: boolean
  /** 从服务器组「添加账号」进入时预填主机，并默认切到服务器类型。 */
  readonly seed?: { readonly host: string } | null
  /** 返回 true 时清空表单；父组件负责重复提示与保存。 */
  readonly onSubmit: (draft: VaultItemDraft) => Promise<boolean>
}

/** 快速录入条：四个主字段优先，标签与备注收进「更多字段」。 */
export function QuickAdd({ busy, seed = null, onSubmit }: QuickAddProps) {
  const seededHost = seed?.host ?? ''
  const [kind, setKind] = useState<VaultItemKind>(seededHost === '' ? 'login' : 'server')
  const [title, setTitle] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [url, setUrl] = useState('')
  const [host, setHost] = useState(seededHost)
  const [port, setPort] = useState(
    seededHost === '' ? '' : String(vaultProtocolDefaultPort.ssh ?? ''),
  )
  const [protocol, setProtocol] = useState<VaultProtocol>('ssh')
  const [notes, setNotes] = useState('')
  const [tags, setTags] = useState('')
  const [favorite, setFavorite] = useState(false)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const changeKind = (next: VaultItemKind) => {
    setKind(next)
    setError(null)
    if (next === 'server') {
      setProtocol('ssh')
      setPort(String(vaultProtocolDefaultPort.ssh ?? ''))
    }
    if (next === 'login') setPort('')
  }

  const reset = () => {
    setTitle('')
    setUsername('')
    setPassword('')
    setUrl('')
    setHost(seededHost)
    setPort(kind === 'server' ? String(defaultPort(protocol) ?? '') : '')
    setNotes('')
    setTags('')
    setFavorite(false)
    setMore(false)
    setError(null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmedTitle = title.trim()
    if (trimmedTitle === '') {
      setError('名称不能为空。')
      return
    }

    let nextHost = ''
    let nextPort: number | null = null
    if (kind === 'server') {
      const parsed = parseHostPort(host)
      if (parsed.host === '') {
        setError('服务器地址不能为空。')
        return
      }
      const portText = port.trim()
      nextPort = parsed.port ?? (portText === '' ? defaultPort(protocol) : Number(portText))
      if (nextPort !== null && (!Number.isInteger(nextPort) || nextPort < 1 || nextPort > 65_535)) {
        setError('端口必须是 1–65535 之间的整数。')
        return
      }
      nextHost = parsed.host
    }

    let nextUrl = ''
    if (kind === 'login' && url.trim() !== '') {
      const normalized = normalizeUrl(url)
      if (normalized === null) {
        setError('网址只支持 http / https。')
        return
      }
      nextUrl = normalized
    }

    const draft: VaultItemDraft = {
      kind,
      title: trimmedTitle,
      username: kind === 'note' ? '' : username,
      password: kind === 'note' ? '' : password,
      url: kind === 'login' ? nextUrl : '',
      host: kind === 'server' ? nextHost : '',
      port: kind === 'server' ? nextPort : null,
      protocol: kind === 'server' ? protocol : null,
      notes,
      tags: tagsFromInput(tags),
      favorite,
    }

    setSaving(true)
    const saved = await onSubmit(draft)
    setSaving(false)
    if (saved) reset()
  }

  return (
    <form className="vault-quick-add" onSubmit={submit}>
      <div className="vault-quick-kind">
        <Segmented options={KIND_OPTIONS} value={kind} onChange={changeKind} ariaLabel="条目类型" />
      </div>

      <div className="vault-quick-field vault-quick-title">
        <span>名称 *</span>
        <Input
          aria-label="名称"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="例如 GitHub、生产服务器"
          autoComplete="off"
        />
      </div>

      {kind === 'login' ? (
        <>
          <div className="vault-quick-field">
            <span>账号</span>
            <Input
              aria-label="账号"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="账号 / 邮箱"
              autoComplete="off"
            />
          </div>
          <div className="vault-quick-field">
            <span>密码</span>
            <Input
              aria-label="密码"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="密码"
              autoComplete="new-password"
            />
          </div>
          <div className="vault-quick-field vault-quick-grow">
            <span>网址</span>
            <Input
              aria-label="网址"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://…"
              autoComplete="off"
            />
          </div>
        </>
      ) : null}

      {kind === 'server' ? (
        <>
          <div className="vault-quick-field">
            <span>主机 / IP</span>
            <Input
              aria-label="主机或 IP"
              className="fc-mono"
              value={host}
              onChange={(event) => setHost(event.target.value)}
              placeholder="10.0.0.8 或 [::1]:22"
              autoComplete="off"
            />
          </div>
          <div className="vault-quick-field vault-quick-port">
            <span>端口</span>
            <Input
              aria-label="端口"
              className="fc-mono"
              value={port}
              onChange={(event) => setPort(event.target.value)}
              placeholder="22"
              inputMode="numeric"
            />
          </div>
          <div className="vault-quick-field vault-quick-protocol">
            <span>协议</span>
            <Select
              options={PROTOCOL_OPTIONS}
              value={protocol}
              onChange={(value) => {
                const next = value as VaultProtocol
                setProtocol(next)
                setPort((current) =>
                  current.trim() === '' ||
                  current === String(vaultProtocolDefaultPort[protocol] ?? '')
                    ? String(vaultProtocolDefaultPort[next] ?? '')
                    : current,
                )
              }}
              ariaLabel="协议"
            />
          </div>
          <div className="vault-quick-field">
            <span>账号</span>
            <Input
              aria-label="账号"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="root"
              autoComplete="off"
            />
          </div>
          <div className="vault-quick-field">
            <span>密码</span>
            <Input
              aria-label="密码"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="密码"
              autoComplete="new-password"
            />
          </div>
        </>
      ) : null}

      {kind === 'note' ? (
        <div className="vault-quick-field vault-quick-grow">
          <span>备注 / 内容</span>
          <Input
            aria-label="备注或内容"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="记录恢复码、许可证或说明"
          />
        </div>
      ) : null}

      <div className="vault-quick-actions">
        <Button type="button" variant="ghost" size="sm" onClick={() => setMore((value) => !value)}>
          更多字段
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={busy || saving}>
          <VaultIcon name="check" size={14} />
          {saving ? '保存中…' : '保存'}
        </Button>
      </div>

      {more ? (
        <div className="vault-quick-more">
          {kind !== 'note' ? (
            <div className="vault-quick-field vault-quick-grow">
              <span>备注</span>
              <Input
                aria-label="备注"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="可选；会随密码库明文保存"
              />
            </div>
          ) : null}
          <div className="vault-quick-field">
            <span>标签</span>
            <Input
              aria-label="标签"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="工作, 运维"
            />
          </div>
          <Checkbox
            label="收藏"
            checked={favorite}
            onChange={(event) => setFavorite(event.target.checked)}
          />
        </div>
      ) : null}

      {error === null ? null : <p className="vault-quick-error">{error}</p>}
    </form>
  )
}
