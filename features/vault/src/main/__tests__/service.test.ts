import type { VaultItemDraft, VaultStoredDocument } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import { VaultService } from '../service'
import type { VaultIo } from '../store'

const FILE = '/fake/vault.local.json'

function memoryIo(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial))
  const io: VaultIo = {
    async read(path) {
      return files.get(path) ?? null
    },
    async write(path, content) {
      files.set(path, content)
    },
    async copy(from, to) {
      const value = files.get(from)
      if (value === undefined) {
        const error = new Error('ENOENT') as NodeJS.ErrnoException
        error.code = 'ENOENT'
        throw error
      }
      files.set(to, value)
    },
    async remove(path) {
      files.delete(path)
    },
  }
  return { files, io }
}

function draft(overrides: Partial<VaultItemDraft> = {}): VaultItemDraft {
  return {
    kind: 'login',
    title: 'GitHub',
    username: 'octocat',
    password: 'secret',
    url: 'https://github.com',
    host: '',
    port: null,
    protocol: null,
    notes: '',
    tags: [],
    favorite: false,
    ...overrides,
  }
}

function setup() {
  const { files, io } = memoryIo()
  const clipboard: string[] = []
  const opened: string[] = []
  let nextId = 0
  let importContent = ''
  const nextItemId = () => {
    nextId += 1
    return `id-${nextId}`
  }
  const service = new VaultService({
    filePath: FILE,
    io,
    now: () => new Date('2026-12-01T08:00:00.000Z'),
    idFactory: nextItemId,
    writeClipboard: (text) => clipboard.push(text),
    openExternal: async (url) => {
      opened.push(url)
    },
    openDataDir: async () => undefined,
    pickImportFile: async () =>
      importContent === ''
        ? null
        : { path: '/fake/import.csv', fileName: 'Google 密码箱.csv', content: importContent },
    pickExportFile: async (format) => `/fake/export.${format}`,
  })
  return {
    service,
    files,
    clipboard,
    opened,
    setImport(content: string) {
      importContent = content
    },
  }
}

describe('VaultService', () => {
  it('缺失文件时是空库，保存后可查询、复制与删除', async () => {
    const { service, clipboard } = setup()
    await service.init()
    expect(service.status()).toEqual({
      ok: true,
      value: { itemCount: 0, updatedAt: '', path: FILE },
    })

    const saved = await service.save(null, draft())
    if (!saved.ok) throw new Error(saved.error.message)
    const id = saved.value.item.id
    expect(service.list()).toMatchObject({ ok: true, value: { items: [{ title: 'GitHub' }] } })

    expect(service.copy(id, 'password')).toEqual({ ok: true, value: { ok: true } })
    expect(clipboard).toEqual(['secret'])
    expect(await service.remove(id)).toEqual({ ok: true, value: { ok: true } })
    expect(service.list()).toMatchObject({ ok: true, value: { items: [] } })
  })

  it('批量删除一次提交，保留其余条目', async () => {
    const { service } = setup()
    await service.init()
    const first = await service.save(null, draft({ title: '一' }))
    const second = await service.save(null, draft({ title: '二' }))
    const third = await service.save(null, draft({ title: '三' }))
    if (!first.ok || !second.ok || !third.ok) throw new Error('保存失败')

    const result = await service.removeMany([first.value.item.id, third.value.item.id])
    expect(result).toMatchObject({ ok: true, value: { deleted: 2 } })
    expect(service.list()).toMatchObject({
      ok: true,
      value: { items: [{ title: '二' }] },
    })
    expect(service.status()).toMatchObject({ ok: true, value: { itemCount: 1 } })
  })

  it('服务器条目拆分 host:port，并生成连接串', async () => {
    const { service, clipboard } = setup()
    await service.init()
    const saved = await service.save(
      null,
      draft({
        kind: 'server',
        title: '生产服务器',
        username: 'root',
        password: 'root-pass',
        url: '',
        host: '10.0.0.8:2222',
        port: 22,
        protocol: 'ssh',
      }),
    )
    if (!saved.ok) throw new Error(saved.error.message)
    expect(saved.value.item).toMatchObject({ host: '10.0.0.8', port: 2222, protocol: 'ssh' })

    service.copy(saved.value.item.id, 'command')
    expect(clipboard).toEqual(['ssh root@10.0.0.8 -p 2222'])
  })

  it('Google CSV 预览、重复跳过与导入', async () => {
    const { service, setImport } = setup()
    await service.init()
    setImport(
      'name,url,username,password,note\r\n' +
        'GitHub,https://github.com,octocat,secret,main\r\n' +
        'Figma,https://figma.com,design@fangcun.dev,figma-secret,team\r\n',
    )

    const preview = await service.previewImport('google-csv')
    if (!preview.ok) throw new Error(preview.error.message)
    expect(preview.value).toMatchObject({
      total: 2,
      importable: 2,
      duplicates: 0,
      invalid: 0,
    })

    const applied = await service.applyImport(preview.value.token, true)
    expect(applied).toEqual({ ok: true, value: { imported: 2, skipped: 0 } })
    expect(service.list()).toMatchObject({ ok: true, value: { items: [{}, {}] } })

    const again = await service.previewImport('google-csv')
    if (!again.ok) throw new Error(again.error.message)
    expect(again.value).toMatchObject({ importable: 0, duplicates: 2 })
    const skipped = await service.applyImport(again.value.token, true)
    expect(skipped).toEqual({ ok: true, value: { imported: 0, skipped: 2 } })
  })

  it('导出 JSON 与清空', async () => {
    const { service, files } = setup()
    await service.init()
    await service.save(null, draft())
    const exported = await service.exportFile('json')
    expect(exported.ok).toBe(true)
    const exportedText = files.get('/fake/export.json') ?? ''
    const parsed = JSON.parse(exportedText) as VaultStoredDocument
    expect(parsed.Items).toHaveLength(1)

    expect(await service.clear()).toEqual({ ok: true, value: { ok: true } })
    expect(service.status()).toMatchObject({ ok: true, value: { itemCount: 0 } })
  })
})
