import { describe, expect, it } from 'vitest'
import { logCommand, parseLogOutput } from '../log'

describe('日志读取', () => {
  it('拆分输出并去掉空行与 CR', () => {
    const result = parseLogOutput('system', 'a\r\nb\r\n\r\nc\n', 300, 123)
    expect(result).toEqual({
      source: 'system',
      lines: ['a', 'b', 'c'],
      truncated: false,
      fetchedAt: 123,
    })
  })

  it('超过上限只保留末尾并标记截断', () => {
    const output = Array.from({ length: 120 }, (_, index) => `line-${index}`).join('\n')
    const result = parseLogOutput('kernel', output, 100)
    expect(result.lines).toHaveLength(100)
    expect(result.lines[0]).toBe('line-20')
    expect(result.truncated).toBe(true)
  })

  it('空输出返回空列表', () => {
    expect(parseLogOutput('auth', '', 300)).toMatchObject({ lines: [], truncated: false })
  })

  it('命令按来源与行数档位生成', () => {
    expect(logCommand('system', 100)).toContain('journalctl -n 100')
    expect(logCommand('kernel', 500)).toContain('journalctl -k -n 500')
    expect(logCommand('auth', 1000)).toContain('tail -n 1000 /var/log/secure')
    expect(logCommand('system', 300)).not.toContain('{lines}')
  })
})
