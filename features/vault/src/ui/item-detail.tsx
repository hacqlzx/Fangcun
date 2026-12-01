/** 条目详情：网站 / 服务器 / 安全笔记共用，按类型显示字段。 */

import type { VaultCopyField, VaultItem } from '@fangcun/contracts'
import { Button, IconButton, Tag } from '@fangcun/ui'
import { useEffect, useState } from 'react'
import { commandFor, kindLabel, protocolLabel } from '../shared/model'
import { Favicon } from './favicon'
import { VaultIcon } from './icons'

function updatedLabel(iso: string): string {
  if (iso === '') return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export interface ItemDetailProps {
  readonly item: VaultItem | null
  readonly onCopy: (id: string, field: VaultCopyField) => Promise<boolean>
  readonly onEdit: (item: VaultItem) => void
  readonly onDelete: (item: VaultItem) => void
  readonly onOpenUrl: (url: string) => Promise<boolean>
}

/** 详情面板：不直接发 IPC，复制、编辑、删除由页面传入。 */
export function ItemDetail({ item, onCopy, onEdit, onDelete, onOpenUrl }: ItemDetailProps) {
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    setRevealed(false)
  }, [item?.id])

  if (item === null) {
    return (
      <section className="vault-detail vault-detail-empty" aria-label="条目详情">
        <VaultIcon name="lock" size={30} />
        <strong>选择一条记录查看</strong>
        <span>左侧列表会显示名称、账号或主机；点击后在这里查看完整信息。</span>
      </section>
    )
  }

  const command = commandFor(item)
  const subtitle =
    item.kind === 'server'
      ? `${item.username === '' ? '' : `${item.username}@`}${item.host}${item.port === null ? '' : `:${item.port}`}${item.protocol === null ? '' : ` · ${protocolLabel(item.protocol)}`}`
      : `${item.username === '' ? '未填写账号' : item.username} · 更新于 ${updatedLabel(item.updatedAt)}`

  return (
    <section className="vault-detail" aria-label="条目详情">
      <header className="vault-detail-head">
        <span className={`vault-detail-icon kind-${item.kind}`}>
          <Favicon url={item.url} kind={item.kind} size={24} />
        </span>
        <div className="vault-detail-title">
          <h2>
            {item.title}
            <Tag tone="accent" size="sm">
              {kindLabel(item.kind)}
            </Tag>
          </h2>
          <p>{subtitle}</p>
        </div>
        <div className="vault-detail-actions">
          {item.password === '' ? null : (
            <Button size="sm" onClick={() => void onCopy(item.id, 'password')}>
              <VaultIcon name="copy" size={14} />
              复制密码
            </Button>
          )}
          <Button size="sm" onClick={() => onEdit(item)}>
            <VaultIcon name="edit" size={14} />
            编辑
          </Button>
          <IconButton label="删除条目" size="sm" tone="danger" onClick={() => onDelete(item)}>
            <VaultIcon name="trash" size={15} />
          </IconButton>
        </div>
      </header>

      <div className="vault-fields">
        {item.kind === 'server' ? (
          <>
            <div className="vault-field">
              <span>主机</span>
              <b className="fc-mono">{item.host}</b>
              <IconButton label="复制主机" size="sm" onClick={() => void onCopy(item.id, 'host')}>
                <VaultIcon name="copy" size={14} />
              </IconButton>
            </div>
            <div className="vault-field">
              <span>端口 / 协议</span>
              <b className="fc-mono">
                {item.port ?? '—'} · {item.protocol === null ? '—' : protocolLabel(item.protocol)}
              </b>
              <span />
            </div>
            <div className="vault-field">
              <span>账号</span>
              <b>{item.username === '' ? '—' : item.username}</b>
              <IconButton
                label="复制账号"
                size="sm"
                onClick={() => void onCopy(item.id, 'username')}
              >
                <VaultIcon name="copy" size={14} />
              </IconButton>
            </div>
            <div className="vault-field">
              <span>密码</span>
              <b className={revealed ? 'fc-mono' : 'fc-mono vault-mask'}>
                {revealed ? item.password : '••••••••••••'}
              </b>
              <span className="vault-field-buttons">
                <IconButton
                  label={revealed ? '隐藏密码' : '显示密码'}
                  size="sm"
                  onClick={() => setRevealed((value) => !value)}
                >
                  <VaultIcon name={revealed ? 'eyeOff' : 'eye'} size={15} />
                </IconButton>
                <IconButton
                  label="复制密码"
                  size="sm"
                  onClick={() => void onCopy(item.id, 'password')}
                >
                  <VaultIcon name="copy" size={14} />
                </IconButton>
              </span>
            </div>
            <div className="vault-field">
              <span>连接</span>
              <b className="fc-mono">{command === '' ? '—' : command}</b>
              <IconButton
                label="复制连接命令"
                size="sm"
                onClick={() => void onCopy(item.id, 'command')}
              >
                <VaultIcon name="terminal" size={15} />
              </IconButton>
            </div>
          </>
        ) : null}

        {item.kind === 'login' ? (
          <>
            <div className="vault-field">
              <span>账号</span>
              <b>{item.username === '' ? '—' : item.username}</b>
              <IconButton
                label="复制账号"
                size="sm"
                onClick={() => void onCopy(item.id, 'username')}
              >
                <VaultIcon name="copy" size={14} />
              </IconButton>
            </div>
            <div className="vault-field">
              <span>密码</span>
              <b className={revealed ? 'fc-mono' : 'fc-mono vault-mask'}>
                {revealed ? item.password : '••••••••••••'}
              </b>
              <span className="vault-field-buttons">
                <IconButton
                  label={revealed ? '隐藏密码' : '显示密码'}
                  size="sm"
                  onClick={() => setRevealed((value) => !value)}
                >
                  <VaultIcon name={revealed ? 'eyeOff' : 'eye'} size={15} />
                </IconButton>
                <IconButton
                  label="复制密码"
                  size="sm"
                  onClick={() => void onCopy(item.id, 'password')}
                >
                  <VaultIcon name="copy" size={14} />
                </IconButton>
              </span>
            </div>
            <div className="vault-field">
              <span>网址</span>
              {item.url === '' ? (
                <b>—</b>
              ) : (
                <button
                  type="button"
                  className="vault-link"
                  onClick={() => void onOpenUrl(item.url)}
                >
                  {item.url}
                </button>
              )}
              {item.url === '' ? (
                <span />
              ) : (
                <IconButton label="在浏览器打开" size="sm" onClick={() => void onOpenUrl(item.url)}>
                  <VaultIcon name="external" size={14} />
                </IconButton>
              )}
            </div>
          </>
        ) : null}

        <div className="vault-field">
          <span>标签</span>
          <span className="vault-tags">
            {item.tags.length === 0 ? (
              <em className="vault-dim">—</em>
            ) : (
              item.tags.map((tag) => (
                <Tag key={tag} size="sm">
                  {tag}
                </Tag>
              ))
            )}
          </span>
          <span />
        </div>

        <div className="vault-field vault-field-note">
          <span>备注</span>
          <p className="vault-note">{item.notes === '' ? '—' : item.notes}</p>
          <span />
        </div>
      </div>

      <footer className="vault-detail-foot">
        <span>创建于 {updatedLabel(item.createdAt)}</span>
        <span>更新于 {updatedLabel(item.updatedAt)}</span>
        <span className="vault-detail-path">{kindLabel(item.kind)} · 明文保存在本机</span>
      </footer>
    </section>
  )
}
