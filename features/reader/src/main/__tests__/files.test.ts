import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  listDirectory,
  MAX_MARKDOWN_BYTES,
  MAX_TEXT_BYTES,
  readDocument,
  readDocumentLink,
  readResource,
  toggleTask,
} from '../files'
import { ReaderPathError } from '../paths'

async function expectCode(run: () => Promise<unknown>, code: string) {
  try {
    await run()
  } catch (error) {
    expect(error).toBeInstanceOf(ReaderPathError)
    expect((error as ReaderPathError).code).toBe(code)
    return
  }
  throw new Error('期望抛出错误')
}

describe('读取器文件服务', () => {
  let root: string

  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'fangcun-reader-')))
    await fs.mkdir(path.join(root, 'sub'))
    await fs.mkdir(path.join(root, '.git'))
    await fs.mkdir(path.join(root, 'node_modules'))
    await fs.mkdir(path.join(root, '.obsidian'))
    await fs.mkdir(path.join(root, '$RECYCLE.BIN'))
    await fs.mkdir(path.join(root, 'System Volume Information'))
    await fs.writeFile(path.join(root, 'README.md'), '﻿# 标题\n\n正文')
    await fs.writeFile(path.join(root, 'notes.markdown'), '# Notes')
    await fs.writeFile(path.join(root, '.hidden.md'), '# Hidden')
    await fs.writeFile(path.join(root, 'script.txt'), 'nope')
    await fs.writeFile(path.join(root, 'image.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    await fs.writeFile(path.join(root, 'style.css'), 'body{}')
    await fs.writeFile(path.join(root, 'sub', 'nested.md'), '# Nested')
    await fs.writeFile(path.join(root, '.git', 'ignored.md'), '# ignored')
  })

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true })
  })

  it('目录树只包含目录与可阅读文件，跳过 .git / node_modules', async () => {
    const tree = await listDirectory(root, root)
    expect(tree.rootName).toBe(path.basename(root))
    expect(tree.relativePath).toBe('')
    expect(tree.entries.map((entry) => `${entry.kind}:${entry.name}`)).toEqual([
      'directory:sub',
      'file:notes.markdown',
      'file:README.md',
      'file:script.txt',
      'file:style.css',
    ])
    expect(tree.entries.find((entry) => entry.name === 'sub')?.relativePath).toBe('sub')
    expect(tree.entries.find((entry) => entry.name === 'sub')?.format).toBeNull()
    expect(tree.entries.find((entry) => entry.name === 'README.md')?.format).toBe('markdown')
    expect(tree.entries.find((entry) => entry.name === 'script.txt')?.format).toBe('text')
  })

  it('系统与点开头条目始终不出现在目录树里', async () => {
    const tree = await listDirectory(root, root)
    const names = tree.entries.map((entry) => entry.name)
    expect(names).not.toContain('$RECYCLE.BIN')
    expect(names).not.toContain('System Volume Information')
    expect(names).not.toContain('.obsidian')
    expect(names).not.toContain('.hidden.md')
    expect(names).not.toContain('.git')
    expect(names).not.toContain('node_modules')
  })

  it('读取 Markdown、文本与 PDF，并拒绝未知类型与逃逸路径', async () => {
    const markdown = await readDocument(root, path.join(root, 'README.md'))
    expect(markdown.format).toBe('markdown')
    if (markdown.format !== 'markdown') throw new Error('期望 Markdown')
    expect(markdown.name).toBe('README.md')
    expect(markdown.relativePath).toBe('README.md')
    expect(markdown.content.startsWith('# 标题')).toBe(true)

    const text = await readDocument(root, path.join(root, 'script.txt'))
    expect(text.format).toBe('text')
    if (text.format !== 'text') throw new Error('期望文本')
    expect(text.content).toBe('nope')
    expect(text.encoding).toBe('UTF-8')

    await expectCode(() => readDocument(root, path.join(root, 'image.png')), 'UNSUPPORTED_FILE')
    await expectCode(() => readDocument(root, path.join(root, '..', 'outside.md')), 'PATH_INVALID')
  })

  it('GBK 文本按 GB18030 解码', async () => {
    const filePath = path.join(root, 'gbk.txt')
    await fs.writeFile(filePath, Buffer.from([0xd6, 0xd0, 0xce, 0xc4]))
    const text = await readDocument(root, filePath)
    if (text.format !== 'text') throw new Error('期望文本')
    expect(text.content).toBe('中文')
    expect(text.encoding).toBe('GB18030')
  })

  it('PDF 原样返回二进制', async () => {
    const filePath = path.join(root, 'doc.pdf')
    const bytes = Buffer.from('%PDF-1.4\n%%EOF\n')
    await fs.writeFile(filePath, bytes)
    const pdf = await readDocument(root, filePath)
    expect(pdf.format).toBe('pdf')
    if (pdf.format !== 'pdf') throw new Error('期望 PDF')
    expect(pdf.name).toBe('doc.pdf')
    expect(Buffer.from(pdf.data).toString()).toBe(bytes.toString())
  })

  it('拒绝超过上限的 Markdown 与文本', async () => {
    const huge = path.join(root, 'huge.md')
    await fs.writeFile(huge, Buffer.alloc(MAX_MARKDOWN_BYTES + 1, 0x61))
    await expectCode(() => readDocument(root, huge), 'TOO_LARGE')
    await fs.rm(huge, { force: true })

    const hugeText = path.join(root, 'huge.txt')
    await fs.writeFile(hugeText, Buffer.alloc(MAX_TEXT_BYTES + 1, 0x61))
    await expectCode(() => readDocument(root, hugeText), 'TOO_LARGE')
    await fs.rm(hugeText, { force: true })
  })

  it('读取相对资源并返回 data URL；非图片与外部路径拒绝', async () => {
    const resource = await readResource(root, path.join(root, 'README.md'), 'image.png')
    expect(resource.mime).toBe('image/png')
    expect(resource.dataUrl.startsWith('data:image/png;base64,')).toBe(true)

    await expectCode(
      () => readResource(root, path.join(root, 'README.md'), 'style.css'),
      'UNSUPPORTED',
    )
    await expectCode(
      () => readResource(root, path.join(root, 'README.md'), '../outside.png'),
      'PATH_INVALID',
    )
  })

  it('相对链接按当前文档目录解析', async () => {
    const file = await readDocumentLink(root, path.join(root, 'README.md'), 'sub/nested.md')
    expect(file.name).toBe('nested.md')
    expect(file.relativePath).toBe('sub/nested.md')

    await expectCode(
      () => readDocumentLink(root, path.join(root, 'README.md'), 'https://example.com/a.md'),
      'UNSUPPORTED',
    )
  })

  it('任务勾选只改目标行的标记，保留 BOM、CRLF 与其他行', async () => {
    const filePath = path.join(root, 'task.md')
    await fs.writeFile(
      filePath,
      '\uFEFF- [ ] 第一项\r\n- [x] 第二项\r\n  - [ ] 子项\r\n普通段落\r\n',
      'utf8',
    )

    const toggled = await toggleTask(root, filePath, 1, false)
    expect(toggled.content.split('\n')[0]).toBe('- [x] 第一项\r')

    const raw = await fs.readFile(filePath, 'utf8')
    expect(raw.startsWith('\uFEFF- [x] 第一项\r\n')).toBe(true)
    expect(raw).toContain('- [x] 第二项\r\n')
    expect(raw).toContain('  - [ ] 子项\r\n')
    expect(raw).toContain('普通段落\r\n')

    const reverted = await toggleTask(root, filePath, 1, true)
    expect(reverted.content.split('\n')[0]).toBe('- [ ] 第一项\r')
  })

  it('任务勾选支持引用与有序列表，并拒绝非任务行、过期状态与越界行', async () => {
    const filePath = path.join(root, 'task.md')
    await fs.writeFile(filePath, '- [ ] 一\n> - [x] 二\n1. [ ] 三\n普通段落\n', 'utf8')

    const quote = await toggleTask(root, filePath, 2, true)
    expect(quote.content.split('\n')[1]).toBe('> - [ ] 二')

    const ordered = await toggleTask(root, filePath, 3, false)
    expect(ordered.content.split('\n')[2]).toBe('1. [x] 三')

    await expectCode(() => toggleTask(root, filePath, 4, false), 'NOT_TASK')
    await expectCode(() => toggleTask(root, filePath, 1, true), 'CONTENT_CHANGED')
    await expectCode(() => toggleTask(root, filePath, 99, false), 'NOT_TASK')
  })

  it('任务勾选拒绝非 Markdown 与逃逸路径', async () => {
    await expectCode(
      () => toggleTask(root, path.join(root, 'script.txt'), 1, false),
      'NOT_MARKDOWN',
    )
    await expectCode(
      () => toggleTask(root, path.join(root, '..', 'outside.md'), 1, false),
      'PATH_INVALID',
    )
  })

  it('符号链接逃逸会被拒绝；创建不了符号链接时跳过', async () => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'fangcun-reader-outside-'))
    try {
      await fs.writeFile(path.join(outside, 'secret.md'), '# secret')
      try {
        await fs.symlink(outside, path.join(root, 'escape'), 'dir')
      } catch {
        return
      }
      await expectCode(
        () => readDocument(root, path.join(root, 'escape', 'secret.md')),
        'PATH_INVALID',
      )
      const tree = await listDirectory(root, root)
      expect(tree.entries.some((entry) => entry.name === 'escape')).toBe(false)
    } finally {
      await fs.rm(outside, { recursive: true, force: true })
    }
  })
})
