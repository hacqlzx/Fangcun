/** 笔记页的弹窗渲染。 */

import { ConfirmDialog, TextPrompt } from './components/dialogs'

export type DialogState =
  | { kind: 'rename'; pageId: string; value: string }
  | { kind: 'workspace'; value: string; parentId: string | null }
  | { kind: 'workspaceRename'; workspaceId: string; value: string }
  | {
      kind: 'workspaceDelete'
      workspaceId: string
      name: string
      childCount: number
      pageCount: number
    }
  | { kind: 'delete'; pageId: string; title: string }
  | null

interface NotesDialogsProps {
  readonly dialog: DialogState
  readonly onClose: () => void
  readonly onRenamePage: (pageId: string, value: string) => void
  readonly onCreateWorkspace: (name: string, parentId: string | null) => void
  readonly onRenameWorkspace: (workspaceId: string, value: string) => void
  readonly onDeleteWorkspace: (workspaceId: string) => void
  readonly onDeletePage: (pageId: string) => void
}

/** 按当前弹窗状态渲染重命名、新建与删除确认。 */
export function NotesDialogs({
  dialog,
  onClose,
  onRenamePage,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onDeletePage,
}: NotesDialogsProps) {
  if (dialog === null) return null

  if (dialog.kind === 'rename') {
    return (
      <TextPrompt
        key={`rename-${dialog.pageId}`}
        title="重命名页面"
        label="页面标题"
        initialValue={dialog.value}
        confirmLabel="保存"
        onCancel={onClose}
        onConfirm={(value) => {
          onRenamePage(dialog.pageId, value)
          onClose()
        }}
      />
    )
  }

  if (dialog.kind === 'workspace') {
    return (
      <TextPrompt
        key={`workspace-${dialog.parentId ?? 'root'}`}
        title={dialog.parentId === null ? '新建工作区' : '新建子工作区'}
        label={dialog.parentId === null ? '工作区名称' : '子工作区名称'}
        initialValue={dialog.value}
        confirmLabel="创建"
        onCancel={onClose}
        onConfirm={(value) => {
          onCreateWorkspace(value, dialog.parentId)
          onClose()
        }}
      />
    )
  }

  if (dialog.kind === 'workspaceRename') {
    return (
      <TextPrompt
        key={`workspace-rename-${dialog.workspaceId}`}
        title="重命名工作区"
        label="工作区名称"
        initialValue={dialog.value}
        confirmLabel="保存"
        onCancel={onClose}
        onConfirm={(value) => {
          onRenameWorkspace(dialog.workspaceId, value)
          onClose()
        }}
      />
    )
  }

  if (dialog.kind === 'workspaceDelete') {
    const contents = [
      dialog.childCount > 0 ? `${dialog.childCount} 个子工作区` : '',
      dialog.pageCount > 0 ? `${dialog.pageCount} 个页面` : '',
    ]
      .filter((part) => part !== '')
      .join('、')
    return (
      <ConfirmDialog
        key={`workspace-delete-${dialog.workspaceId}`}
        title="删除工作区"
        message={`确定删除「${dialog.name}」？${
          contents === '' ? '此操作不可撤销。' : `将同时删除其中 ${contents}，此操作不可撤销。`
        }`}
        confirmLabel="删除工作区"
        onCancel={onClose}
        onConfirm={() => {
          onDeleteWorkspace(dialog.workspaceId)
          onClose()
        }}
      />
    )
  }

  return (
    <ConfirmDialog
      key={`delete-${dialog.pageId}`}
      title="删除页面"
      message={`确定删除「${dialog.title}」？此操作不可撤销。`}
      confirmLabel="删除"
      onCancel={onClose}
      onConfirm={() => {
        onDeletePage(dialog.pageId)
        onClose()
      }}
    />
  )
}
