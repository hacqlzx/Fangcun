/**
 * 与 Electron 无关的目录 / 磁盘检查，便于在 Node 集成测试里直接使用。
 */

import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'

/** 与 Electron 无关的目录 / 磁盘检查，便于在 Node 集成测试里直接使用。 */
export async function ensureDirWritable(dir: string): Promise<boolean> {
  const probe = join(dir, `.fc-write-test-${randomBytes(4).toString('hex')}`)
  try {
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(probe, 'ok', 'utf8')
    await fs.unlink(probe)
    return true
  } catch {
    try {
      await fs.unlink(probe)
    } catch {
      // 探测文件可能根本没创建，忽略。
    }
    return false
  }
}

/** 目录可用空间；平台不支持 statfs 时返回 null，由调用方跳过磁盘检查。 */
export async function freeDiskBytes(dir: string): Promise<number | null> {
  try {
    const stats = await fs.statfs(dir)
    return Number(stats.bsize) * Number(stats.bavail)
  } catch {
    return null
  }
}
