/** 密码箱页面状态：列表、详情、搜索由页面持有，IPC 调用与消息提示集中在这里。 */

import {
  type VaultCopyField,
  type VaultExportFormat,
  type VaultGenerateInput,
  type VaultImportPreview,
  type VaultImportSource,
  type VaultItem,
  type VaultItemDraft,
  type VaultItemSummary,
  type VaultStatus,
  vaultChannels,
  vaultCopyInputSchema,
  vaultCopyOutcomeSchema,
  vaultDeleteManyInputSchema,
  vaultDeleteManyOutcomeSchema,
  vaultExportInputSchema,
  vaultExportOutcomeSchema,
  vaultGenerateInputSchema,
  vaultGenerateOutcomeSchema,
  vaultGetInputSchema,
  vaultGetOutcomeSchema,
  vaultImportApplyInputSchema,
  vaultImportApplyOutcomeSchema,
  vaultImportPreviewInputSchema,
  vaultImportPreviewOutcomeSchema,
  vaultListOutcomeSchema,
  vaultOpenUrlInputSchema,
  vaultSaveInputSchema,
  vaultSaveOutcomeSchema,
  vaultStatusOutcomeSchema,
  vaultVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface VaultMessage {
  readonly text: string
  readonly kind: 'info' | 'error'
}

export interface VaultState {
  readonly status: VaultStatus | null
  readonly items: readonly VaultItemSummary[]
  readonly detail: VaultItem | null
  readonly selectedId: string | null
  readonly error: string | null
  readonly message: VaultMessage | null
  readonly loading: boolean
  readonly busy: string | null
  refresh(preferredId?: string | null): Promise<void>
  select(id: string): Promise<void>
  save(id: string | null, draft: VaultItemDraft): Promise<VaultItem | null>
  remove(id: string): Promise<boolean>
  removeMany(ids: readonly string[]): Promise<boolean>
  copy(id: string, field: VaultCopyField): Promise<boolean>
  generate(input: VaultGenerateInput): Promise<string | null>
  exportFile(format: VaultExportFormat): Promise<boolean>
  previewImport(source: VaultImportSource): Promise<VaultImportPreview | null>
  applyImport(token: string, skipDuplicates: boolean): Promise<boolean>
  openDataDir(): Promise<void>
  restoreBackup(): Promise<boolean>
  clear(): Promise<boolean>
  openUrl(url: string): Promise<boolean>
  dismissMessage(): void
}

/** 密码箱数据与操作 hook；所有 IPC 都在这里解包 outcome。 */
export function useVault(): VaultState {
  const [status, setStatus] = useState<VaultStatus | null>(null)
  const [items, setItems] = useState<readonly VaultItemSummary[]>([])
  const [detail, setDetail] = useState<VaultItem | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<VaultMessage | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const messageTimer = useRef<number | null>(null)

  const showMessage = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setMessage({ text, kind })
    if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    messageTimer.current = window.setTimeout(() => setMessage(null), kind === 'error' ? 5000 : 2600)
  }, [])

  useEffect(
    () => () => {
      if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    },
    [],
  )

  const loadDetail = useCallback(
    async (id: string | null) => {
      if (id === null) {
        setDetail(null)
        return
      }
      const outcome = await call(
        vaultChannels.get,
        {
          request: vaultGetInputSchema,
          response: vaultGetOutcomeSchema,
        },
        { id },
      )
      if (!outcome.ok) {
        setDetail(null)
        showMessage(outcome.error.message, 'error')
        return
      }
      setDetail(outcome.value.item)
    },
    [showMessage],
  )

  const refresh = useCallback(
    async (preferredId?: string | null) => {
      setLoading(true)
      try {
        const statusOutcome = await call(vaultChannels.status, {
          response: vaultStatusOutcomeSchema,
        })
        if (!statusOutcome.ok) {
          setStatus(null)
          setItems([])
          setDetail(null)
          setSelectedId(null)
          setError(statusOutcome.error.message)
          return
        }
        setStatus(statusOutcome.value)
        setError(null)

        const listOutcome = await call(vaultChannels.list, { response: vaultListOutcomeSchema })
        if (!listOutcome.ok) {
          setItems([])
          setDetail(null)
          setSelectedId(null)
          setError(listOutcome.error.message)
          return
        }
        setItems(listOutcome.value.items)
        const nextId =
          preferredId !== undefined &&
          preferredId !== null &&
          listOutcome.value.items.some((item) => item.id === preferredId)
            ? preferredId
            : selectedId !== null && listOutcome.value.items.some((item) => item.id === selectedId)
              ? selectedId
              : (listOutcome.value.items[0]?.id ?? null)
        setSelectedId(nextId)
        await loadDetail(nextId)
      } finally {
        setLoading(false)
      }
    },
    [loadDetail, selectedId],
  )

  useEffect(() => {
    void refresh()
    // 首次加载只跑一次；刷新由操作显式触发。
  }, [])

  const select = useCallback(
    async (id: string) => {
      setSelectedId(id)
      await loadDetail(id)
    },
    [loadDetail],
  )

  const save = useCallback(
    async (id: string | null, draft: VaultItemDraft): Promise<VaultItem | null> => {
      setBusy('save')
      try {
        const outcome = await call(
          vaultChannels.save,
          { request: vaultSaveInputSchema, response: vaultSaveOutcomeSchema },
          { id, item: draft },
        )
        if (!outcome.ok) {
          showMessage(outcome.error.message, 'error')
          return null
        }
        showMessage(id === null ? '已保存新条目' : '已保存修改')
        await refresh(outcome.value.item.id)
        return outcome.value.item
      } finally {
        setBusy(null)
      }
    },
    [refresh, showMessage],
  )

  const removeMany = useCallback(
    async (ids: readonly string[]): Promise<boolean> => {
      if (ids.length === 0) return false
      setBusy('remove')
      try {
        const outcome = await call(
          vaultChannels.removeMany,
          { request: vaultDeleteManyInputSchema, response: vaultDeleteManyOutcomeSchema },
          { ids: [...ids] },
        )
        if (!outcome.ok) {
          showMessage(outcome.error.message, 'error')
          return false
        }
        const wanted = new Set(ids)
        const remaining = items.filter((item) => !wanted.has(item.id))
        const nextId =
          selectedId !== null && !wanted.has(selectedId) ? selectedId : (remaining[0]?.id ?? null)
        setItems(remaining)
        setStatus((current) =>
          current === null
            ? current
            : {
                ...current,
                itemCount: remaining.length,
                updatedAt: outcome.value.updatedAt,
              },
        )
        setSelectedId(nextId)
        if (nextId !== selectedId) await loadDetail(nextId)
        showMessage(
          outcome.value.deleted === 1 ? '条目已删除' : `已删除 ${outcome.value.deleted} 条`,
        )
        return true
      } finally {
        setBusy(null)
      }
    },
    [items, selectedId, loadDetail, showMessage],
  )

  const remove = useCallback(async (id: string): Promise<boolean> => removeMany([id]), [removeMany])

  const copy = useCallback(
    async (id: string, field: VaultCopyField): Promise<boolean> => {
      const outcome = await call(
        vaultChannels.copy,
        { request: vaultCopyInputSchema, response: vaultCopyOutcomeSchema },
        { id, field },
      )
      if (!outcome.ok) {
        showMessage(outcome.error.message, 'error')
        return false
      }
      showMessage('已复制到剪贴板')
      return true
    },
    [showMessage],
  )

  const generate = useCallback(
    async (input: VaultGenerateInput): Promise<string | null> => {
      const outcome = await call(
        vaultChannels.generate,
        { request: vaultGenerateInputSchema, response: vaultGenerateOutcomeSchema },
        input,
      )
      if (!outcome.ok) {
        showMessage(outcome.error.message, 'error')
        return null
      }
      return outcome.value.password
    },
    [showMessage],
  )

  const exportFile = useCallback(
    async (format: VaultExportFormat): Promise<boolean> => {
      setBusy(format)
      try {
        const outcome = await call(
          vaultChannels.exportFile,
          { request: vaultExportInputSchema, response: vaultExportOutcomeSchema },
          { format },
        )
        if (!outcome.ok) {
          if (outcome.error.code !== 'DIALOG_CANCELLED') {
            showMessage(outcome.error.message, 'error')
          }
          return false
        }
        showMessage(`已导出到 ${outcome.value.path}`)
        return true
      } finally {
        setBusy(null)
      }
    },
    [showMessage],
  )

  const previewImport = useCallback(
    async (source: VaultImportSource): Promise<VaultImportPreview | null> => {
      setBusy(`import-${source}`)
      try {
        const outcome = await call(
          vaultChannels.importPreview,
          { request: vaultImportPreviewInputSchema, response: vaultImportPreviewOutcomeSchema },
          { source },
        )
        if (!outcome.ok) {
          if (outcome.error.code !== 'DIALOG_CANCELLED') {
            showMessage(outcome.error.message, 'error')
          }
          return null
        }
        return outcome.value
      } finally {
        setBusy(null)
      }
    },
    [showMessage],
  )

  const applyImport = useCallback(
    async (token: string, skipDuplicates: boolean): Promise<boolean> => {
      setBusy('import-apply')
      try {
        const outcome = await call(
          vaultChannels.importApply,
          { request: vaultImportApplyInputSchema, response: vaultImportApplyOutcomeSchema },
          { token, skipDuplicates },
        )
        if (!outcome.ok) {
          showMessage(outcome.error.message, 'error')
          return false
        }
        showMessage(
          outcome.value.skipped > 0
            ? `已导入 ${outcome.value.imported} 条，跳过 ${outcome.value.skipped} 条重复`
            : `已导入 ${outcome.value.imported} 条`,
        )
        await refresh()
        return true
      } finally {
        setBusy(null)
      }
    },
    [refresh, showMessage],
  )

  const openDataDir = useCallback(async () => {
    const outcome = await call(vaultChannels.openDataDir, { response: vaultVoidOutcomeSchema })
    if (!outcome.ok) showMessage(outcome.error.message, 'error')
  }, [showMessage])

  const restoreBackup = useCallback(async (): Promise<boolean> => {
    setBusy('restore')
    try {
      const outcome = await call(vaultChannels.restoreBackup, {
        response: vaultStatusOutcomeSchema,
      })
      if (!outcome.ok) {
        showMessage(outcome.error.message, 'error')
        return false
      }
      showMessage(`已从备份恢复 ${outcome.value.itemCount} 条`)
      await refresh()
      return true
    } finally {
      setBusy(null)
    }
  }, [refresh, showMessage])

  const clear = useCallback(async (): Promise<boolean> => {
    setBusy('clear')
    try {
      const outcome = await call(vaultChannels.clear, { response: vaultVoidOutcomeSchema })
      if (!outcome.ok) {
        showMessage(outcome.error.message, 'error')
        return false
      }
      showMessage('密码箱已清空，清空前已自动备份')
      await refresh()
      return true
    } finally {
      setBusy(null)
    }
  }, [refresh, showMessage])

  const openUrl = useCallback(
    async (url: string): Promise<boolean> => {
      const outcome = await call(
        vaultChannels.openUrl,
        { request: vaultOpenUrlInputSchema, response: vaultVoidOutcomeSchema },
        { url },
      )
      if (!outcome.ok) {
        showMessage(outcome.error.message, 'error')
        return false
      }
      return true
    },
    [showMessage],
  )

  return {
    status,
    items,
    detail,
    selectedId,
    error,
    message,
    loading,
    busy,
    refresh,
    select,
    save,
    remove,
    removeMany,
    copy,
    generate,
    exportFile,
    previewImport,
    applyImport,
    openDataDir,
    restoreBackup,
    clear,
    openUrl,
    dismissMessage: () => setMessage(null),
  }
}
