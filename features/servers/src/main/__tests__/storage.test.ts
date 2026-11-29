import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it } from 'vitest'
import { ServersOperationError } from '../errors'
import type { CapacityInfo, DirEntryInfo, FileStatInfo, SftpFileSystem } from '../fs-types'
import { ServersStorage } from '../storage'

const ROOT = '/srv/storage'

interface MemoryEntry {
  readonly stat: FileStatInfo
  readonly data?: Buffer
}

class MemoryFs implements SftpFileSystem {
  readonly entries = new Map<string, MemoryEntry>()

  constructor() {
    for (const path of ['/', '/srv', ROOT]) this.dir(path)
  }

  dir(path: string): void {
    this.entries.set(path, {
      stat: { isDirectory: true, isSymbolicLink: false, isFile: false, size: 0, mtimeMs: 0 },
    })
  }

  file(path: string, content: string | Buffer): void {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    this.entries.set(path, {
      stat: {
        isDirectory: false,
        isSymbolicLink: false,
        isFile: true,
        size: data.byteLength,
        mtimeMs: 1_700_000_000_000,
      },
      data,
    })
  }

  symlink(path: string): void {
    this.entries.set(path, {
      stat: { isDirectory: false, isSymbolicLink: true, isFile: false, size: 0, mtimeMs: 0 },
    })
  }

  async lstat(path: string): Promise<FileStatInfo> {
    const entry = this.entries.get(path)
    if (entry === undefined) throw new ServersOperationError('NOT_FOUND')
    return entry.stat
  }

  async readdir(path: string): Promise<DirEntryInfo[]> {
    const entry = this.entries.get(path)
    if (entry === undefined || !entry.stat.isDirectory) throw new ServersOperationError('NOT_FOUND')
    const prefix = path === '/' ? '/' : `${path}/`
    const result: DirEntryInfo[] = []
    for (const [key, value] of this.entries) {
      if (!key.startsWith(prefix)) continue
      const rest = key.slice(prefix.length)
      if (rest === '' || rest.includes('/')) continue
      result.push({ name: rest, stat: value.stat })
    }
    return result
  }

  async mkdir(path: string): Promise<void> {
    this.dir(path)
  }

  async rename(from: string, to: string): Promise<void> {
    const entry = this.entries.get(from)
    if (entry === undefined) throw new ServersOperationError('NOT_FOUND')
    if (this.entries.has(to)) throw new ServersOperationError('ALREADY_EXISTS')
    this.entries.delete(from)
    this.entries.set(to, entry)
  }

  async unlink(path: string): Promise<void> {
    if (!this.entries.delete(path)) throw new ServersOperationError('NOT_FOUND')
  }

  async rmdir(path: string): Promise<void> {
    for (const key of this.entries.keys()) {
      if (key.startsWith(`${path}/`)) throw new ServersOperationError('PERMISSION_DENIED')
    }
    this.entries.delete(path)
  }

  async statvfs(): Promise<CapacityInfo | null> {
    return { totalBytes: 1_000_000, availableBytes: 400_000 }
  }

  createReadStream(path: string, options?: { start?: number; end?: number }) {
    const entry = this.entries.get(path)
    const stream = new PassThrough()
    process.nextTick(() => {
      if (entry?.data === undefined) {
        stream.destroy(new ServersOperationError('NOT_FOUND'))
        return
      }
      const start = options?.start ?? 0
      const end = options?.end === undefined ? undefined : options.end + 1
      stream.end(entry.data.subarray(start, end))
    })
    return stream
  }

  createWriteStream(path: string) {
    const chunks: Buffer[] = []
    const stream = new PassThrough()
    stream.on('data', (chunk: Buffer) => chunks.push(chunk))
    stream.on('finish', () => this.file(path, Buffer.concat(chunks)))
    return stream
  }
}

let workspace: string | null = null

async function localDir(): Promise<string> {
  workspace = await mkdtemp(join(tmpdir(), 'fangcun-files-'))
  return workspace
}

afterEach(async () => {
  if (workspace !== null) await rm(workspace, { recursive: true, force: true })
  workspace = null
})

function createStorage(): { fs: MemoryFs; storage: ServersStorage } {
  const fs = new MemoryFs()
  return { fs, storage: new ServersStorage(fs, ROOT) }
}

describe('ServersStorage.list', () => {
  it('列目录：过滤临时文件、目录在前、路径带相对前缀', async () => {
    const { fs, storage } = createStorage()
    fs.dir(`${ROOT}/docs`)
    fs.file(`${ROOT}/b.txt`, 'b')
    fs.file(`${ROOT}/a.txt`, 'a')
    fs.file(`${ROOT}/.toolbox-${'a'.repeat(32)}.part`, 'tmp')

    const result = await storage.list('')
    expect(result.path).toBe('')
    expect(result.entries.map((entry) => entry.name)).toEqual(['docs', 'a.txt', 'b.txt'])
    expect(result.entries[0]?.isDirectory).toBe(true)
    expect(result.entries[1]?.path).toBe('a.txt')
  })

  it('经过符号链接或普通文件的路径被拒绝', async () => {
    const { fs, storage } = createStorage()
    fs.symlink(`${ROOT}/link`)
    fs.file(`${ROOT}/plain.txt`, 'x')

    await expect(storage.list('link')).rejects.toMatchObject({ code: 'SYMLINK_REJECTED' })
    await expect(storage.list('plain.txt')).rejects.toMatchObject({ code: 'SYMLINK_REJECTED' })
  })

  it('目录不存在时给出可操作提示', async () => {
    const { storage } = createStorage()
    await expect(storage.list('missing')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('越界路径在归一化阶段被拒', async () => {
    const { storage } = createStorage()
    await expect(storage.list('../etc')).rejects.toMatchObject({ code: 'PATH_INVALID' })
  })
})

describe('ServersStorage.mkdir', () => {
  it('新建目录；同名已存在被拒', async () => {
    const { fs, storage } = createStorage()
    const entry = await storage.mkdir('', '新目录')
    expect(entry.path).toBe('新目录')
    expect(fs.entries.has(`${ROOT}/新目录`)).toBe(true)

    await expect(storage.mkdir('', '新目录')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' })
    await expect(storage.mkdir('', 'a/b')).rejects.toMatchObject({ code: 'PATH_INVALID' })
  })
})

describe('ServersStorage.upload', () => {
  it('写到临时名后 rename 发布，进度从头到尾，临时文件不残留', async () => {
    const { fs, storage } = createStorage()
    fs.dir(`${ROOT}/docs`)
    const dir = await localDir()
    const localPath = join(dir, '报告 2026.txt')
    await writeFile(localPath, 'hello 世界')

    const progress: Array<{ completed: number; total: number }> = []
    await storage.upload(localPath, 'docs', (info) => progress.push(info))

    const remote = fs.entries.get(`${ROOT}/docs/报告 2026.txt`)
    expect(remote?.data?.toString('utf8')).toBe('hello 世界')
    expect(progress[0]).toEqual({ completed: 0, total: Buffer.byteLength('hello 世界') })
    expect(progress.at(-1)?.completed).toBe(Buffer.byteLength('hello 世界'))
    expect([...fs.entries.keys()].some((key) => key.includes('.part'))).toBe(false)
  })

  it('远端同名文件已存在时拒绝，原文件不被破坏', async () => {
    const { fs, storage } = createStorage()
    fs.file(`${ROOT}/same.txt`, 'original')
    const dir = await localDir()
    const localPath = join(dir, 'same.txt')
    await writeFile(localPath, 'new content')

    await expect(storage.upload(localPath, '')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' })
    expect(fs.entries.get(`${ROOT}/same.txt`)?.data?.toString('utf8')).toBe('original')
    expect([...fs.entries.keys()].some((key) => key.includes('.part'))).toBe(false)
  })

  it('上传目录被拒；本地文件不存在给出明确错误', async () => {
    const { storage } = createStorage()
    const dir = await localDir()
    await expect(storage.upload(dir, '')).rejects.toMatchObject({ code: 'NOT_REGULAR_FILE' })

    const missing = join(dir, 'missing.txt')
    await expect(storage.upload(missing, '')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('ServersStorage.download', () => {
  it('经本地临时文件落地，内容一致且不留 .part', async () => {
    const { fs, storage } = createStorage()
    fs.dir(`${ROOT}/docs`)
    fs.file(`${ROOT}/docs/a.txt`, '下载内容')
    const dir = await localDir()
    const target = join(dir, 'a.txt')

    await storage.download('docs/a.txt', target)
    expect(await readFile(target, 'utf8')).toBe('下载内容')
    expect((await readdir(dir)).filter((name) => name.includes('.part'))).toEqual([])
  })

  it('符号链接与目录不能下载', async () => {
    const { fs, storage } = createStorage()
    fs.symlink(`${ROOT}/link.txt`)
    fs.dir(`${ROOT}/docs`)
    const dir = await localDir()

    await expect(storage.download('link.txt', join(dir, 'x'))).rejects.toMatchObject({
      code: 'NOT_REGULAR_FILE',
    })
    await expect(storage.download('docs', join(dir, 'y'))).rejects.toMatchObject({
      code: 'NOT_REGULAR_FILE',
    })
  })
})

describe('ServersStorage.preview 与 capacity', () => {
  it('文本预览返回内容与编码；超限与二进制分别报错', async () => {
    const { fs, storage } = createStorage()
    fs.file(`${ROOT}/a.txt`, '你好\r\n')
    const preview = await storage.preview('a.txt')
    expect(preview.content).toBe('你好\r\n')
    expect(preview.encodingName).toBe('UTF-8')

    fs.file(`${ROOT}/big.txt`, 'x')
    const big = fs.entries.get(`${ROOT}/big.txt`)
    if (big !== undefined) {
      fs.entries.set(`${ROOT}/big.txt`, {
        stat: { ...big.stat, size: 1024 * 1024 + 1 },
        ...(big.data === undefined ? {} : { data: big.data }),
      })
    }
    await expect(storage.preview('big.txt')).rejects.toMatchObject({ code: 'TOO_LARGE' })

    fs.file(`${ROOT}/bin.png`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    await expect(storage.preview('bin.png')).rejects.toMatchObject({ code: 'NOT_TEXT' })

    fs.symlink(`${ROOT}/link.txt`)
    await expect(storage.preview('link.txt')).rejects.toMatchObject({ code: 'NOT_REGULAR_FILE' })
  })

  it('容量读取成功；不支持时降级为 null', async () => {
    const { fs, storage } = createStorage()
    await expect(storage.capacity()).resolves.toEqual({
      totalBytes: 1_000_000,
      availableBytes: 400_000,
    })

    fs.statvfs = async () => null
    await expect(storage.capacity()).resolves.toBeNull()
  })
})
