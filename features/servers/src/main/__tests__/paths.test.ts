import { describe, expect, it } from 'vitest'
import {
  childPath,
  FilesPathError,
  fullPath,
  isTemporaryName,
  normalizeRelativePath,
  normalizeRootPath,
  parentPath,
  validateName,
} from '../paths'

function expectCode(run: () => unknown, code: string) {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(FilesPathError)
    expect((error as FilesPathError).code).toBe(code)
    return
  }
  throw new Error('期望抛出错误')
}

describe('normalizeRelativePath（旧检查 1-5）', () => {
  it('拒绝 ../etc、folder/../file、/etc、folder\\file、.', () => {
    expectCode(() => normalizeRelativePath('../etc'), 'PATH_INVALID')
    expectCode(() => normalizeRelativePath('folder/../file'), 'PATH_INVALID')
    expectCode(() => normalizeRelativePath('/etc'), 'PATH_INVALID')
    expectCode(() => normalizeRelativePath('folder\\file'), 'PATH_INVALID')
    expectCode(() => normalizeRelativePath('.'), 'PATH_INVALID')
  })

  it('空路径表示存储根', () => {
    expect(normalizeRelativePath('')).toBe('')
  })

  it('去除首尾与重复斜杠', () => {
    expect(normalizeRelativePath('docs/')).toBe('docs')
    expect(normalizeRelativePath('docs//a')).toBe('docs/a')
  })
})

describe('parentPath（旧检查 6）', () => {
  it('one/two → one；空路径停在根', () => {
    expect(parentPath('one/two')).toBe('one')
    expect(parentPath('one')).toBe('')
    expect(parentPath('')).toBe('')
  })
})

describe('childPath（旧检查 7）', () => {
  it('Unicode 与空格名称可用', () => {
    expect(childPath('', '中文 空格')).toBe('中文 空格')
    expect(childPath('docs', '中文 空格')).toBe('docs/中文 空格')
  })

  it('父路径也被归一化', () => {
    expect(childPath('docs/sub/', 'a.txt')).toBe('docs/sub/a.txt')
  })
})

describe('validateName', () => {
  it('拒绝空白、点、分隔符、控制字符与超长名称', () => {
    for (const name of ['', '   ', '.', '..', 'a/b', 'a\\b', 'a\u0000b', 'a\u001fb']) {
      expectCode(() => validateName(name), 'PATH_INVALID')
    }
    expectCode(() => validateName('a'.repeat(256)), 'PATH_INVALID')
  })

  it('255 字节以内（含中文）可用', () => {
    expect(validateName('a'.repeat(255))).toBe('a'.repeat(255))
    expect(validateName('中文名.txt')).toBe('中文名.txt')
  })
})

describe('normalizeRootPath', () => {
  it('必须是服务器绝对路径，允许 / 表示整个文件系统', () => {
    expect(normalizeRootPath('/home/user/ToolboxStorage')).toBe('/home/user/ToolboxStorage')
    expect(normalizeRootPath('/home/user/ToolboxStorage/')).toBe('/home/user/ToolboxStorage')
    expect(normalizeRootPath('/')).toBe('/')
    expect(normalizeRootPath('///')).toBe('/')
    expectCode(() => normalizeRootPath('home/user'), 'PATH_INVALID')
    expectCode(() => normalizeRootPath('/home/../etc'), 'PATH_INVALID')
    expectCode(() => normalizeRootPath('/home/user\\storage'), 'PATH_INVALID')
  })
})

describe('fullPath 与临时文件', () => {
  it('拼接根路径与相对路径', () => {
    expect(fullPath('/srv/storage', 'docs/a.txt')).toBe('/srv/storage/docs/a.txt')
    expect(fullPath('/srv/storage', '')).toBe('/srv/storage')
    expect(fullPath('/', 'etc/hosts')).toBe('/etc/hosts')
    expect(fullPath('/', '')).toBe('/')
    expectCode(() => fullPath('/srv/storage', '../etc/passwd'), 'PATH_INVALID')
  })

  it('识别上传临时文件', () => {
    expect(isTemporaryName('.toolbox-0123456789abcdef0123456789abcdef.part')).toBe(true)
    expect(isTemporaryName('docs')).toBe(false)
    expect(isTemporaryName('.toolbox-not-a-guid.part')).toBe(false)
  })
})
