/**
 * 密码箱装配：文件读写、条目 CRUD、Google CSV 导入预览、导出与备份恢复。
 * Electron 能力只留在这一层，服务本身不直接依赖窗口、剪贴板或文件对话框。
 */

import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import {
  type FeatureHandle,
  type FeatureMainContext,
  type VaultExportFormat,
  type VaultImportSource,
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
  vaultIconInputSchema,
  vaultIconResultSchema,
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
import { handle } from '@fangcun/ipc/main'
import { configDir, configPath } from '@fangcun/platform'
import { app, clipboard, dialog, shell } from 'electron'
import { VaultIconService } from './icons'
import { VaultService } from './service'
import { VAULT_FILE_NAME } from './store'

function importFilters(source: VaultImportSource): Electron.FileFilter[] {
  if (source === 'google-csv') return [{ name: 'Google 密码箱 CSV', extensions: ['csv'] }]
  if (source === 'json') return [{ name: 'JSON 备份', extensions: ['json'] }]
  return [{ name: 'CSV / JSON', extensions: ['csv', 'json'] }]
}

async function pickImportFile(source: VaultImportSource) {
  const result = await dialog.showOpenDialog({
    title: '选择要导入的密码文件',
    properties: ['openFile'],
    filters: importFilters(source),
  })
  const path = result.filePaths[0]
  if (result.canceled || path === undefined) return null
  try {
    return { path, fileName: basename(path), content: await readFile(path, 'utf8') }
  } catch {
    throw new Error('IMPORT_INVALID')
  }
}

async function pickExportFile(format: VaultExportFormat, suggestedName: string) {
  const result = await dialog.showSaveDialog({
    title: format === 'json' ? '导出密码箱 JSON' : '导出密码箱 CSV',
    defaultPath: join(app.getPath('documents'), suggestedName),
    filters:
      format === 'json'
        ? [{ name: 'JSON 备份', extensions: ['json'] }]
        : [{ name: 'CSV', extensions: ['csv'] }],
  })
  return result.canceled ? null : (result.filePath ?? null)
}

/** 注册密码箱：所有通道走统一 outcome，UI 不需要解析异常。 */
export async function registerVaultFeature(context: FeatureMainContext): Promise<FeatureHandle> {
  const filePath = configPath(VAULT_FILE_NAME)
  const service = new VaultService({
    filePath,
    writeClipboard: (text) => clipboard.writeText(text),
    openExternal: (url) => shell.openExternal(url),
    async openDataDir(path) {
      const error = await shell.openPath(dirname(path))
      if (error !== '') throw new Error(error)
    },
    pickImportFile,
    pickExportFile,
  })
  await service.init()
  const icons = new VaultIconService(join(configDir(), 'vault-icons'))

  handle(vaultChannels.status, vaultStatusOutcomeSchema, () => service.status())
  handle(vaultChannels.list, vaultListOutcomeSchema, () => service.list())
  handle(vaultChannels.get, vaultGetInputSchema, vaultGetOutcomeSchema, ({ id }) => service.get(id))
  handle(vaultChannels.save, vaultSaveInputSchema, vaultSaveOutcomeSchema, (input) =>
    service.save(input.id, input.item),
  )
  handle(vaultChannels.remove, vaultGetInputSchema, vaultVoidOutcomeSchema, ({ id }) =>
    service.remove(id),
  )
  handle(
    vaultChannels.removeMany,
    vaultDeleteManyInputSchema,
    vaultDeleteManyOutcomeSchema,
    ({ ids }) => service.removeMany(ids),
  )
  handle(vaultChannels.copy, vaultCopyInputSchema, vaultCopyOutcomeSchema, (input) =>
    service.copy(input.id, input.field),
  )
  handle(vaultChannels.icon, vaultIconInputSchema, vaultIconResultSchema, ({ url }) =>
    icons.get(url),
  )
  handle(vaultChannels.generate, vaultGenerateInputSchema, vaultGenerateOutcomeSchema, (input) =>
    service.generate(input),
  )
  handle(vaultChannels.exportFile, vaultExportInputSchema, vaultExportOutcomeSchema, ({ format }) =>
    service.exportFile(format),
  )
  handle(
    vaultChannels.importPreview,
    vaultImportPreviewInputSchema,
    vaultImportPreviewOutcomeSchema,
    ({ source }) => service.previewImport(source),
  )
  handle(
    vaultChannels.importApply,
    vaultImportApplyInputSchema,
    vaultImportApplyOutcomeSchema,
    (input) => service.applyImport(input.token, input.skipDuplicates),
  )
  handle(vaultChannels.openDataDir, vaultVoidOutcomeSchema, () => service.openDataDir())
  handle(vaultChannels.restoreBackup, vaultStatusOutcomeSchema, () => service.restoreBackup())
  handle(vaultChannels.clear, vaultVoidOutcomeSchema, () => service.clear())
  handle(vaultChannels.openUrl, vaultOpenUrlInputSchema, vaultVoidOutcomeSchema, ({ url }) =>
    service.openUrl(url),
  )

  context.log.info('密码箱已注册', { path: filePath })
  return { dispose: () => service.dispose() }
}
