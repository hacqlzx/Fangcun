/**
 * 快传设置：只持久化保存目录，写入采用临时文件 + rename 的原子方式。
 */

import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  type TransferResult,
  type TransferSettings,
  transferFail,
  transferOk,
  transferSettingsSchema,
} from '@fangcun/contracts'
import { app } from 'electron'
import { ensureDirWritable } from './fs-utils'

/** `transfer.local.json` 只存保存目录；其余行为用默认值。 */
export class TransferSettingsStore {
  constructor(private readonly filePath: string) {}

  async load(): Promise<TransferSettings> {
    try {
      const raw = JSON.parse(await fs.readFile(this.filePath, 'utf8')) as unknown
      const parsed = transferSettingsSchema.safeParse(raw)
      if (parsed.success) return parsed.data
    } catch {
      // 缺失或损坏都回落到默认目录。
    }
    return { saveDir: defaultSaveDir() }
  }

  async save(input: TransferSettings): Promise<TransferResult<TransferSettings>> {
    const parsed = transferSettingsSchema.safeParse(input)
    if (!parsed.success) {
      return transferFail('SAVE_DIR_INVALID')
    }
    const writable = await ensureDirWritable(parsed.data.saveDir)
    if (!writable) {
      return transferFail('SAVE_DIR_NOT_WRITABLE')
    }
    try {
      await fs.mkdir(dirname(this.filePath), { recursive: true })
      const tempPath = `${this.filePath}.${randomBytes(4).toString('hex')}.tmp`
      await fs.writeFile(tempPath, `${JSON.stringify(parsed.data, null, 2)}\n`, 'utf8')
      await fs.rename(tempPath, this.filePath)
      return transferOk(parsed.data)
    } catch (error) {
      return transferFail(
        'SAVE_DIR_NOT_WRITABLE',
        error instanceof Error ? error.message : undefined,
      )
    }
  }
}

/** 默认保存目录：系统下载目录下的「方寸快传」。 */
export function defaultSaveDir(): string {
  return join(app.getPath('downloads'), '方寸快传')
}
