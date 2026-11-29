import path from 'node:path'
import type { ReaderEntry } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  isHiddenEntryName,
  isInsideRoot,
  isMarkdownFile,
  ReaderPathError,
  readerFormatOf,
  resolveRelativeFile,
  sortReaderEntries,
} from '../paths'

function entry(name: string, kind: 'directory' | 'file'): ReaderEntry {
  return {
    name,
    path: `/root/${name}`,
    relativePath: name,
    kind,
    format: kind === 'file' ? 'text' : null,
    size: 0,
    mtime: 0,
  }
}

function expectCode(run: () => unknown, code: string) {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(ReaderPathError)
    expect((error as ReaderPathError).code).toBe(code)
    return
  }
  throw new Error('期望抛出错误')
}

describe('isMarkdownFile', () => {
  it('只接受 md / markdown，忽略大小写', () => {
    expect(isMarkdownFile('README.md')).toBe(true)
    expect(isMarkdownFile('notes.markdown')).toBe(true)
    expect(isMarkdownFile('UPPER.MD')).toBe(true)
    expect(isMarkdownFile('readme.txt')).toBe(false)
    expect(isMarkdownFile('readme.md.txt')).toBe(false)
    expect(isMarkdownFile('md')).toBe(false)
  })
})

describe('readerFormatOf', () => {
  it('识别 Markdown、PDF 与常见文本 / 代码扩展名', () => {
    expect(readerFormatOf('README.md')).toBe('markdown')
    expect(readerFormatOf('NOTES.MARKDOWN')).toBe('markdown')
    expect(readerFormatOf('manual.pdf')).toBe('pdf')
    expect(readerFormatOf('report.PDF')).toBe('pdf')
    expect(readerFormatOf('app.log')).toBe('text')
    expect(readerFormatOf('app.ts')).toBe('text')
    expect(readerFormatOf('config.yaml')).toBe('text')
    expect(readerFormatOf('Dockerfile')).toBe('text')
    expect(readerFormatOf('README')).toBe('text')
  })

  it('图片与未知格式不进入阅读器', () => {
    expect(readerFormatOf('image.png')).toBeNull()
    expect(readerFormatOf('archive.zip')).toBeNull()
    expect(readerFormatOf('app.exe')).toBeNull()
  })
})

describe('isHiddenEntryName', () => {
  it('点开头、美元开头与已知 Windows 系统目录默认隐藏', () => {
    expect(isHiddenEntryName('.git')).toBe(true)
    expect(isHiddenEntryName('.obsidian')).toBe(true)
    expect(isHiddenEntryName('.hidden.md')).toBe(true)
    expect(isHiddenEntryName('$RECYCLE.BIN')).toBe(true)
    expect(isHiddenEntryName('$WinREAgent')).toBe(true)
    expect(isHiddenEntryName('System Volume Information')).toBe(true)
    expect(isHiddenEntryName('system volume information')).toBe(true)
    expect(isHiddenEntryName('Config.Msi')).toBe(true)
    expect(isHiddenEntryName('RECYCLER')).toBe(true)
  })

  it('普通目录与 Markdown 文件不受影响', () => {
    expect(isHiddenEntryName('Code')).toBe(false)
    expect(isHiddenEntryName('Docs')).toBe(false)
    expect(isHiddenEntryName('README.md')).toBe(false)
    expect(isHiddenEntryName('System')).toBe(false)
    expect(isHiddenEntryName('Recovery Notes')).toBe(false)
  })
})

describe('isInsideRoot', () => {
  it('根目录与子路径通过，逃逸与相邻目录拒绝', () => {
    expect(isInsideRoot('/docs', '/docs')).toBe(true)
    expect(isInsideRoot('/docs', '/docs/a.md')).toBe(true)
    expect(isInsideRoot('/docs', '/docs/sub/a.md')).toBe(true)
    expect(isInsideRoot('/docs', '/docs/../etc/passwd')).toBe(false)
    expect(isInsideRoot('/docs', '/docs2/a.md')).toBe(false)
    expect(isInsideRoot('/docs', '/etc/passwd')).toBe(false)
  })
})

describe('resolveRelativeFile', () => {
  const root = path.resolve('/docs')
  const documentPath = path.join(root, 'sub', 'a.md')

  it('相对链接按当前文档目录解析，根相对链接按根目录解析', () => {
    expect(resolveRelativeFile(root, documentPath, '../img.png')).toBe(path.join(root, 'img.png'))
    expect(resolveRelativeFile(root, documentPath, 'b.md?x=1#part')).toBe(
      path.join(root, 'sub', 'b.md'),
    )
    expect(resolveRelativeFile(root, documentPath, '/assets/logo.png')).toBe(
      path.join(root, 'assets', 'logo.png'),
    )
    expect(resolveRelativeFile(root, documentPath, '%E4%B8%AD%E6%96%87.md')).toBe(
      path.join(root, 'sub', '中文.md'),
    )
  })

  it('拒绝逃逸、外部协议与空链接', () => {
    expectCode(() => resolveRelativeFile(root, documentPath, '../../../etc/passwd'), 'PATH_INVALID')
    expectCode(
      () => resolveRelativeFile(root, documentPath, 'https://example.com/a.md'),
      'UNSUPPORTED',
    )
    expectCode(() => resolveRelativeFile(root, documentPath, 'data:text/html,hi'), 'UNSUPPORTED')
    expectCode(() => resolveRelativeFile(root, documentPath, '#anchor'), 'PATH_INVALID')
    expectCode(() => resolveRelativeFile(root, documentPath, ''), 'PATH_INVALID')
  })
})

describe('sortReaderEntries', () => {
  it('目录优先，其次按名称自然排序', () => {
    const sorted = sortReaderEntries([
      entry('b.md', 'file'),
      entry('A.md', 'file'),
      entry('10.md', 'file'),
      entry('2.md', 'file'),
      entry('sub', 'directory'),
      entry('docs', 'directory'),
    ])
    expect(sorted.map((item) => `${item.kind}:${item.name}`)).toEqual([
      'directory:docs',
      'directory:sub',
      'file:2.md',
      'file:10.md',
      'file:A.md',
      'file:b.md',
    ])
  })
})
