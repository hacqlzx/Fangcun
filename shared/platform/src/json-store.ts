/** JSON 文件读写：读取容错、写入原子化，避免半截文件覆盖用户配置。 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** 读 JSON：文件缺失或内容损坏都回落到 fallback，不把异常抛给调用方。 */
export async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await readFile(filePath, 'utf8')
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

/**
 * 原子写 JSON：先写同目录临时文件再 rename。
 * 进程在写一半时被杀掉，也不会留下半个 JSON 覆盖掉用户原配置。
 */
export async function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  const dir = dirname(filePath)
  await mkdir(dir, { recursive: true })

  const tempPath = join(dir, `.${randomUUID()}.tmp`)
  try {
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await rename(tempPath, filePath)
  } catch (error) {
    await rm(tempPath, { force: true })
    throw error
  }
}
