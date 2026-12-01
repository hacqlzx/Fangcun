/** 密码箱页：顶部快速录入、搜索筛选、列表 + 详情、编辑侧板与导入导出。 */

import type { VaultItem, VaultItemDraft, VaultItemKind } from '@fangcun/contracts'
import { Button, ConfirmDialog, Tag } from '@fangcun/ui'
import { useMemo, useRef, useState } from 'react'
import './styles.css'
import { filterItems, type VaultFilter } from '../shared/search'
import { VaultIcon } from './icons'
import { ImportDialog } from './import-dialog'
import { ItemDetail } from './item-detail'
import { ItemEditor } from './item-editor'
import { ItemList } from './item-list'
import { QuickAdd } from './quick-add'
import { SettingsPanel } from './settings-panel'
import { useVault } from './use-vault'

const GENERATE_OPTIONS = {
  length: 20,
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true,
}

function duplicateOf(
  draft: VaultItemDraft,
  items: readonly { kind: VaultItemKind; title: string; username: string; host: string }[],
): boolean {
  return items.some(
    (item) =>
      item.kind === draft.kind &&
      item.title === draft.title.trim() &&
      item.username === draft.username.trim() &&
      item.host === draft.host.trim(),
  )
}

/** 密码箱页：本地明文记录本，所有数据操作经 useVault 走 IPC。 */
export function VaultPage() {
  const vault = useVault()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<VaultFilter>('all')
  const [quickAddKey, setQuickAddKey] = useState(0)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<VaultItem | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [importPreview, setImportPreview] =
    useState<Awaited<ReturnType<typeof vault.previewImport>>>(null)
  const [deleteTarget, setDeleteTarget] = useState<VaultItem | null>(null)
  const [pendingDraft, setPendingDraft] = useState<VaultItemDraft | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set())
  const [multiDeleteOpen, setMultiDeleteOpen] = useState(false)
  const [quickSeed, setQuickSeed] = useState<{ readonly host: string } | null>(null)
  const quickAddRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(
    () => filterItems(vault.items, query, filter),
    [vault.items, query, filter],
  )

  const focusQuickAdd = () => {
    quickAddRef.current?.querySelector('input')?.focus()
    quickAddRef.current?.scrollIntoView({ block: 'nearest' })
  }

  const startQuickAdd = () => {
    setQuickSeed(null)
    setQuickAddKey((value) => value + 1)
    window.setTimeout(focusQuickAdd, 0)
  }

  const addAccount = (host: string) => {
    setQuickSeed({ host })
    setQuickAddKey((value) => value + 1)
    window.setTimeout(focusQuickAdd, 0)
  }

  const toggleSelectGroup = (ids: readonly string[]) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      const allSelected = ids.length > 0 && ids.every((id) => next.has(id))
      for (const id of ids) {
        if (allSelected) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  const openEditor = (item: VaultItem | null) => {
    setEditingItem(item)
    setEditorOpen(true)
  }

  const submitQuickAdd = async (draft: VaultItemDraft): Promise<boolean> => {
    if (duplicateOf(draft, vault.items)) {
      setPendingDraft(draft)
      return false
    }
    const saved = await vault.save(null, draft)
    return saved !== null
  }

  const confirmDuplicate = async () => {
    if (pendingDraft === null) return
    const draft = pendingDraft
    setPendingDraft(null)
    const saved = await vault.save(null, draft)
    if (saved !== null) setQuickAddKey((value) => value + 1)
  }

  const saveEditor = async (draft: VaultItemDraft): Promise<boolean> => {
    const saved = await vault.save(editingItem?.id ?? null, draft)
    return saved !== null
  }

  const openImport = async (source: 'google-csv' | 'csv' | 'json') => {
    const preview = await vault.previewImport(source)
    if (preview !== null) setImportPreview(preview)
  }

  const confirmDelete = async () => {
    if (deleteTarget === null) return
    const id = deleteTarget.id
    setDeleteTarget(null)
    const deleted = await vault.remove(id)
    if (deleted) {
      setSelectedIds((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
    }
  }

  const toggleSelecting = () => {
    if (selecting) {
      setSelectedIds(new Set())
      setSelecting(false)
    } else {
      setSelecting(true)
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAllVisible = () => {
    setSelectedIds((current) => {
      const next = new Set(current)
      for (const item of filtered) {
        if (next.size >= 500) break
        next.add(item.id)
      }
      return next
    })
  }

  const confirmDeleteSelected = async () => {
    const ids = [...selectedIds]
    setMultiDeleteOpen(false)
    if (ids.length === 0) return
    const deleted = await vault.removeMany(ids)
    if (deleted) {
      setSelectedIds(new Set())
      setSelecting(false)
    }
  }

  return (
    <div className="vault-page">
      <div className="vault-toolbar">
        <div className="vault-toolbar-copy">
          <strong>{vault.status?.itemCount ?? 0} 个条目</strong>
          <span>本机 JSON · 明文存储 · 不会上传</span>
        </div>
        <div className="vault-toolbar-actions">
          <Tag tone="warn" size="sm" dot>
            明文存储
          </Tag>
          <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)}>
            <VaultIcon name="download" size={14} />
            导入 / 导出
          </Button>
        </div>
      </div>

      {vault.error !== null && vault.status === null ? (
        <div className="vault-error-panel">
          <VaultIcon name="alert" size={30} />
          <h2>密码箱无法读取</h2>
          <p>{vault.error}</p>
          <div className="vault-error-actions">
            <Button onClick={() => void vault.refresh()}>
              <VaultIcon name="refresh" size={16} />
              重试
            </Button>
            <Button onClick={() => void vault.restoreBackup()} disabled={vault.busy !== null}>
              <VaultIcon name="refresh" size={16} />
              从最近备份恢复
            </Button>
            <Button onClick={() => void vault.openDataDir()}>
              <VaultIcon name="folder" size={16} />
              打开数据文件夹
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div ref={quickAddRef}>
            <QuickAdd
              key={quickAddKey}
              seed={quickSeed}
              busy={vault.busy !== null}
              onSubmit={submitQuickAdd}
            />
          </div>
          <div className="vault-grid">
            <ItemList
              items={filtered}
              allItems={vault.items}
              selectedId={vault.selectedId}
              query={query}
              filter={filter}
              loading={vault.loading}
              selecting={selecting}
              selectedIds={selectedIds}
              onQueryChange={setQuery}
              onFilterChange={setFilter}
              onSelect={(id) => void vault.select(id)}
              onNew={startQuickAdd}
              onToggleSelecting={toggleSelecting}
              onToggleSelect={toggleSelect}
              onSelectAllVisible={selectAllVisible}
              onClearSelection={() => setSelectedIds(new Set())}
              onDeleteSelected={() => {
                if (selectedIds.size > 0) setMultiDeleteOpen(true)
              }}
              onToggleSelectGroup={toggleSelectGroup}
              onAddAccount={addAccount}
            />
            <ItemDetail
              item={vault.detail}
              onCopy={vault.copy}
              onEdit={openEditor}
              onDelete={setDeleteTarget}
              onOpenUrl={vault.openUrl}
            />
          </div>
        </>
      )}

      {vault.message === null ? null : (
        <div className={`vault-toast ${vault.message.kind}`} role="status">
          <VaultIcon name={vault.message.kind === 'error' ? 'alert' : 'check'} size={14} />
          <span>{vault.message.text}</span>
          <button type="button" onClick={vault.dismissMessage} aria-label="关闭提示">
            <VaultIcon name="x" size={12} />
          </button>
        </div>
      )}

      <ItemEditor
        open={editorOpen}
        item={editingItem}
        busy={vault.busy !== null}
        onClose={() => setEditorOpen(false)}
        onSave={saveEditor}
        onGenerate={() => vault.generate(GENERATE_OPTIONS)}
      />

      <SettingsPanel
        open={settingsOpen}
        status={vault.status}
        busy={vault.busy}
        onClose={() => setSettingsOpen(false)}
        onExport={vault.exportFile}
        onPreviewImport={openImport}
        onOpenDataDir={vault.openDataDir}
        onRestoreBackup={vault.restoreBackup}
        onClear={vault.clear}
      />

      <ImportDialog
        preview={importPreview}
        busy={vault.busy !== null}
        onClose={() => setImportPreview(null)}
        onApply={(skipDuplicates) =>
          importPreview === null
            ? Promise.resolve(false)
            : vault.applyImport(importPreview.token, skipDuplicates)
        }
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除条目"
        description={`确定删除「${deleteTarget?.title ?? ''}」吗？删除后无法恢复。`}
        confirmLabel="删除"
        tone="danger"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={pendingDraft !== null}
        title="已有同名凭据"
        description="列表里已有名称与账号相同的条目。仍然保存这一条吗？"
        confirmLabel="仍然保存"
        onConfirm={() => void confirmDuplicate()}
        onCancel={() => setPendingDraft(null)}
      />

      <ConfirmDialog
        open={multiDeleteOpen}
        title={`删除 ${selectedIds.size} 条`}
        description="选中的条目会从密码库中删除，删除后无法恢复。确定继续吗？"
        confirmLabel="删除"
        tone="danger"
        onConfirm={() => void confirmDeleteSelected()}
        onCancel={() => setMultiDeleteOpen(false)}
      />
    </div>
  )
}
