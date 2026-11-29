/** AI 配置操作区：保存、检测、设为当前与删除。 */

import { Button } from '@fangcun/ui'
import type { StatusKind } from './model'

interface AiActionsProps {
  readonly busy: boolean
  readonly saving: boolean
  readonly testing: boolean
  readonly dirty: boolean
  readonly canActivate: boolean
  readonly showActivate: boolean
  readonly showDelete: boolean
  readonly confirmDelete: boolean
  readonly message: { readonly kind: StatusKind; readonly text: string } | null
  readonly onSave: () => void
  readonly onTest: () => void
  readonly onActivate: () => void
  readonly onRemove: () => void
}

export function AiActions({
  busy,
  saving,
  testing,
  dirty,
  canActivate,
  showActivate,
  showDelete,
  confirmDelete,
  message,
  onSave,
  onTest,
  onActivate,
  onRemove,
}: AiActionsProps) {
  return (
    <div className="ai-actions">
      <Button variant="primary" onClick={onSave} disabled={busy}>
        {saving ? '保存中…' : '保存配置'}
      </Button>
      <Button onClick={onTest} disabled={busy}>
        {testing ? '检测中…' : '检测连接'}
      </Button>
      {showActivate ? (
        <Button
          onClick={onActivate}
          disabled={busy || dirty || !canActivate}
          title={
            !canActivate
              ? '先补全 API Key 和模型'
              : dirty
                ? '请先保存修改，再设为当前配置'
                : '让其他模块使用这套配置'
          }
        >
          设为当前
        </Button>
      ) : null}
      {showDelete ? (
        <Button
          className="ai-delete"
          onClick={onRemove}
          disabled={busy}
          title={confirmDelete ? '再点一次确认删除' : '删除这套配置'}
        >
          {confirmDelete ? '确认删除' : '删除'}
        </Button>
      ) : null}
      {message === null ? null : (
        <span className={`ai-message ai-message-${message.kind}`}>{message.text}</span>
      )}
    </div>
  )
}
