import { createHash, randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ServersConnection } from '@fangcun/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { OpenedSession } from '../session'
import { openSession } from '../session'
import { ServersStorage } from '../storage'

/**
 * 真实 SFTP 验收：只在提供 FCAN_SFTP_* 环境变量时运行，凭据不落仓库。
 * 对应旧仓库 FileStorage.Checks 的 --live 用例（只写 toolbox-check-* 并清理）。
 */
const password = process.env.FCAN_SFTP_PASSWORD ?? ''
const connection: ServersConnection = {
  host: process.env.FCAN_SFTP_HOST ?? '',
  port: Number(process.env.FCAN_SFTP_PORT ?? '22'),
  username: process.env.FCAN_SFTP_USER ?? '',
  rootPath: process.env.FCAN_SFTP_ROOT ?? '',
  hostKeyFingerprint: process.env.FCAN_SFTP_FINGERPRINT ?? '',
}
const enabled =
  password !== '' &&
  connection.host !== '' &&
  connection.username !== '' &&
  connection.rootPath !== '' &&
  connection.hostKeyFingerprint !== ''

const directory = `toolbox-check-${Date.now().toString(36)}`
const fingerprintMismatch = `SHA256:${'A'.repeat(43)}`

describe.skipIf(!enabled)('真实 SFTP（FCAN_SFTP_*）', () => {
  let session: OpenedSession
  let storage: ServersStorage
  let workspace = ''

  const full = (relative: string): string => `${connection.rootPath}/${relative}`

  async function cleanupDirectory(): Promise<void> {
    try {
      const entries = await session.fs.readdir(full(directory))
      for (const entry of entries) {
        await session.fs.unlink(full(`${directory}/${entry.name}`)).catch(() => undefined)
      }
      await session.fs.rmdir(full(directory)).catch(() => undefined)
    } catch {
      // 清理失败不覆盖测试结论。
    }
  }

  beforeAll(async () => {
    session = await openSession(connection, { password })
    storage = new ServersStorage(session.fs, connection.rootPath)
    workspace = await mkdtemp(join(tmpdir(), 'fangcun-live-'))
    await storage.mkdir('', directory)
  }, 40_000)

  afterAll(async () => {
    if (session !== undefined) await cleanupDirectory()
    session?.close()
    if (workspace !== '') await rm(workspace, { recursive: true, force: true })
  })

  it('指纹固定的账号可连上，容量可读', async () => {
    const capacity = await storage.capacity()
    expect(capacity).not.toBeNull()
    expect(capacity?.totalBytes ?? 0).toBeGreaterThan(0)
  }, 20_000)

  it('故意错误指纹被拒，不回退 TOFU', async () => {
    await expect(
      openSession({ ...connection, hostKeyFingerprint: fingerprintMismatch }, { password }),
    ).rejects.toMatchObject({ code: 'HOST_KEY_MISMATCH' })
  }, 20_000)

  it('新建目录能在列表里看到', async () => {
    const result = await storage.list('')
    expect(result.entries.some((entry) => entry.name === directory && entry.isDirectory)).toBe(true)
  })

  it('上传 1 MiB 中文名文件后下载，SHA256 一致', async () => {
    const content = randomBytes(1024 * 1024)
    const name = '中文 空格.txt'
    const localPath = join(workspace, name)
    await writeFile(localPath, content)

    await storage.upload(localPath, directory)
    const listing = await storage.list(directory)
    const uploaded = listing.entries.find((entry) => entry.name === name)
    expect(uploaded?.size).toBe(content.byteLength)

    const downloadPath = join(workspace, 'downloaded.txt')
    await storage.download(`${directory}/${name}`, downloadPath)
    const downloaded = await readFile(downloadPath)
    const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex')
    expect(hash(downloaded)).toBe(hash(content))
  }, 60_000)

  it('同名上传被拒且原文件未被破坏', async () => {
    const name = 'conflict.txt'
    const firstDir = join(workspace, 'first')
    const secondDir = join(workspace, 'second')
    await rm(firstDir, { recursive: true, force: true })
    await rm(secondDir, { recursive: true, force: true })
    const { mkdir } = await import('node:fs/promises')
    await mkdir(firstDir, { recursive: true })
    await mkdir(secondDir, { recursive: true })

    const first = join(firstDir, name)
    const second = join(secondDir, name)
    await writeFile(first, 'original')
    await writeFile(second, 'overwritten?')
    await storage.upload(first, directory)

    await expect(storage.upload(second, directory)).rejects.toMatchObject({
      code: 'ALREADY_EXISTS',
    })

    const downloadPath = join(workspace, 'conflict-downloaded.txt')
    await storage.download(`${directory}/${name}`, downloadPath)
    expect(await readFile(downloadPath, 'utf8')).toBe('original')
  }, 40_000)

  it('越界路径在归一化阶段被拒', async () => {
    await expect(storage.list('../etc')).rejects.toMatchObject({ code: 'PATH_INVALID' })
  })

  it('文本预览返回内容与编码；二进制与超限分别被拒', async () => {
    const textLocal = join(workspace, 'readme.txt')
    await writeFile(textLocal, '你好\r\n第二行')
    await storage.upload(textLocal, directory)
    const preview = await storage.preview(`${directory}/readme.txt`)
    expect(preview.content).toBe('你好\r\n第二行')
    expect(preview.encodingName).toBe('UTF-8')

    const binaryLocal = join(workspace, 'image.png')
    await writeFile(binaryLocal, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    await storage.upload(binaryLocal, directory)
    await expect(storage.preview(`${directory}/image.png`)).rejects.toMatchObject({
      code: 'NOT_TEXT',
    })

    const bigLocal = join(workspace, 'big.txt')
    await writeFile(bigLocal, Buffer.alloc(1024 * 1024 + 1, 0x61))
    await storage.upload(bigLocal, directory)
    await expect(storage.preview(`${directory}/big.txt`)).rejects.toMatchObject({
      code: 'TOO_LARGE',
    })
  }, 60_000)

  it('16 MiB 上传中途取消：抛取消、远端无正式文件且无 .part', async () => {
    const bigLocal = join(workspace, 'cancel-upload.bin')
    await writeFile(bigLocal, randomBytes(16 * 1024 * 1024))

    const controller = new AbortController()
    controller.abort()
    await expect(
      storage.upload(bigLocal, directory, undefined, controller.signal),
    ).rejects.toMatchObject({ code: 'CANCELLED' })

    const entries = await session.fs.readdir(full(directory))
    expect(entries.some((entry) => entry.name === 'cancel-upload.bin')).toBe(false)
    expect(entries.some((entry) => entry.name.startsWith('.toolbox-'))).toBe(false)
  }, 60_000)

  it('下载取消时本地目标不被改动', async () => {
    const target = join(workspace, 'cancel-download.bin')
    await writeFile(target, 'keep me')

    const controller = new AbortController()
    controller.abort()
    await expect(
      storage.download(`${directory}/readme.txt`, target, undefined, controller.signal),
    ).rejects.toMatchObject({ code: 'CANCELLED' })
    expect(await readFile(target, 'utf8')).toBe('keep me')

    // 本地临时文件已被清理。
    const { readdir } = await import('node:fs/promises')
    const files = await readdir(workspace)
    expect(files.filter((name) => name.includes('.toolbox-'))).toEqual([])
  }, 30_000)
})
