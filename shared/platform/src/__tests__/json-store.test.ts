import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readJsonFile, writeJsonFile } from '../json-store'

let dir: string | null = null

async function tempDir(): Promise<string> {
  dir = await mkdtemp(join(tmpdir(), 'fangcun-json-'))
  return dir
}

afterEach(async () => {
  if (dir !== null) await rm(dir, { recursive: true, force: true })
  dir = null
})

describe('readJsonFile', () => {
  it('文件不存在时返回 fallback', async () => {
    const base = await tempDir()
    await expect(readJsonFile(join(base, 'missing.json'), { ok: true })).resolves.toEqual({
      ok: true,
    })
  })

  it('内容损坏时返回 fallback', async () => {
    const base = await tempDir()
    const file = join(base, 'broken.json')
    await writeFile(file, '{ not json', 'utf8')
    await expect(readJsonFile(file, [])).resolves.toEqual([])
  })

  it('正常读取 JSON', async () => {
    const base = await tempDir()
    const file = join(base, 'ok.json')
    await writeFile(file, '{"host":"pi.local","port":22}', 'utf8')
    await expect(readJsonFile(file, null)).resolves.toEqual({ host: 'pi.local', port: 22 })
  })
})

describe('writeJsonFile', () => {
  it('自动创建父目录并写入可读回的 JSON', async () => {
    const base = await tempDir()
    const file = join(base, 'nested', 'config.local.json')
    await writeJsonFile(file, { profile: 'default', lastProfileId: 'default' })

    const raw = await readFile(file, 'utf8')
    expect(raw.endsWith('\n')).toBe(true)
    expect(JSON.parse(raw)).toEqual({ profile: 'default', lastProfileId: 'default' })
  })

  it('覆盖写入后不残留临时文件', async () => {
    const base = await tempDir()
    const file = join(base, 'config.local.json')
    await writeJsonFile(file, { version: 1 })
    await writeJsonFile(file, { version: 2 })

    await expect(readJsonFile(file, null)).resolves.toEqual({ version: 2 })
    await expect(readdir(base)).resolves.toEqual(['config.local.json'])
  })
})
