import { describe, expect, it } from 'vitest'
import {
  describeHttpError,
  parseChatPayload,
  parseModelsPayload,
  parseUsagePayload,
} from '../client'

describe('parseModelsPayload', () => {
  it('兼容 OpenAI data、models 与裸数组，并按 id 去重', () => {
    expect(
      parseModelsPayload({
        data: [{ id: 'kimi-k3' }, { id: 'glm-5.3' }, { id: 'kimi-k3' }],
      }),
    ).toEqual(['kimi-k3', 'glm-5.3'])
    expect(parseModelsPayload({ models: [{ name: 'qwen3.8-max' }, 'kimi-k3'] })).toEqual([
      'qwen3.8-max',
      'kimi-k3',
    ])
    expect(parseModelsPayload(['a', 'b', 'a'])).toEqual(['a', 'b'])
  })

  it('无法识别的结构返回空列表', () => {
    expect(parseModelsPayload(null)).toEqual([])
    expect(parseModelsPayload({ data: 'oops' })).toEqual([])
    expect(parseModelsPayload({ data: [{}] })).toEqual([])
  })
})

describe('parseChatPayload', () => {
  it('读取字符串内容、模型与用量', () => {
    expect(
      parseChatPayload(
        {
          model: 'kimi-k3',
          choices: [{ message: { content: 'pong' } }],
          usage: { prompt_tokens: 12, completion_tokens: 2 },
        },
        'fallback',
      ),
    ).toEqual({
      content: 'pong',
      reasoning: '',
      finishReason: null,
      model: 'kimi-k3',
      usage: { promptTokens: 12, completionTokens: 2 },
    })
  })

  it('兼容分段 content 与旧 completion 文本', () => {
    expect(
      parseChatPayload(
        {
          choices: [
            {
              message: {
                content: [
                  { type: 'text', text: 'po' },
                  { type: 'text', text: 'ng' },
                ],
              },
            },
          ],
        },
        'fallback',
      ),
    ).toMatchObject({ content: 'pong', model: 'fallback', usage: null })
    expect(parseChatPayload({ choices: [{ text: 'legacy' }] }, 'fallback')).toMatchObject({
      content: 'legacy',
    })
  })

  it('识别推理内容与 finish_reason，用于诊断空回复', () => {
    expect(
      parseChatPayload(
        {
          choices: [
            {
              message: { content: '', reasoning_content: '先想一下再回答……' },
              finish_reason: 'length',
            },
          ],
        },
        'deepseek-v4.1-flash',
      ),
    ).toMatchObject({
      content: '',
      reasoning: '先想一下再回答……',
      finishReason: 'length',
      model: 'deepseek-v4.1-flash',
    })
  })
})

describe('parseUsagePayload', () => {
  it('解析 Go 的 rolling / weekly / monthly 额度', () => {
    const meters = parseUsagePayload({
      usage: {
        rolling: { status: 'ok', percent: 30, resetsAt: '2026-11-21T15:00:00.000Z' },
        weekly: { status: 'rate-limited', percent: 100, resetsAt: '2026-11-23T00:00:00.000Z' },
        monthly: { status: 'ok', percent: 50, resetsAt: '2026-12-01T00:00:00.000Z' },
      },
    })
    expect(meters).toEqual([
      {
        id: 'rolling',
        label: '5 小时',
        percent: 30,
        status: 'ok',
        resetsAt: '2026-11-21T15:00:00.000Z',
      },
      {
        id: 'weekly',
        label: '每周',
        percent: 100,
        status: 'rate-limited',
        resetsAt: '2026-11-23T00:00:00.000Z',
      },
      {
        id: 'monthly',
        label: '每月',
        percent: 50,
        status: 'ok',
        resetsAt: '2026-12-01T00:00:00.000Z',
      },
    ])
  })

  it('缺字段时只返回存在的计量器', () => {
    expect(parseUsagePayload({ usage: { monthly: { percent: 5 } } })).toEqual([
      { id: 'monthly', label: '每月', percent: 5, status: '', resetsAt: null },
    ])
    expect(parseUsagePayload(null)).toEqual([])
  })
})

describe('describeHttpError', () => {
  it('把常见状态码翻译为可行动提示，并保留服务端 message', () => {
    expect(describeHttpError(401, '')).toBe('API Key 无效或已过期（HTTP 401）')
    expect(
      describeHttpError(
        403,
        JSON.stringify({
          type: 'error',
          error: { type: 'EntitlementError', message: 'OpenCode Go subscription required.' },
        }),
      ),
    ).toBe('没有权限使用该服务（HTTP 403）：OpenCode Go subscription required.')
    expect(describeHttpError(404, 'not found')).toBe(
      '接口地址或模型不可用，请检查 Base URL 与模型名（HTTP 404）：not found',
    )
    expect(describeHttpError(429, '')).toContain('额度已用尽')
  })
})
