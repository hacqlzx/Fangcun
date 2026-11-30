import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateImages } from '../client'
import type { AiEndpoints } from '../config'

/** 生图请求层单测：只 mock fetch，不碰 Electron 与真实网络。 */

const endpoints: AiEndpoints = {
  baseUrl: 'https://relay.example/v1',
  chatUrl: 'https://relay.example/v1/chat/completions',
  modelsUrl: 'https://relay.example/v1/models',
  imagesUrl: 'https://relay.example/v1/images/generations',
  imagesEditsUrl: 'https://relay.example/v1/images/edits',
  usageUrl: null,
}

const options = { apiKey: 'sk-test', preset: 'custom' as const }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function requestBody(call: unknown): Record<string, unknown> {
  const init = (call as [string, RequestInit])[1]
  return JSON.parse(String(init.body)) as Record<string, unknown>
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('generateImages', () => {
  it('解析 b64_json，并在 gpt-image 模型上不发送 response_format', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        model: 'gpt-image-1',
        data: [{ b64_json: 'AAAA', revised_prompt: 'a cat' }],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateImages(endpoints, options, {
      model: 'gpt-image-1',
      prompt: 'cat',
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.images).toEqual([{ mime: 'image/png', data: 'AAAA' }])
    expect(result.data.revisedPrompt).toBe('a cat')
    expect(requestBody(fetchMock.mock.calls[0])).toMatchObject({
      model: 'gpt-image-1',
      prompt: 'cat',
      n: 1,
    })
    expect(requestBody(fetchMock.mock.calls[0]).response_format).toBeUndefined()
  })

  it('服务返回 url 时立即下载并保留 MIME', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ data: [{ url: 'https://cdn.example/1.webp' }] }))
      .mockResolvedValueOnce(
        new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/webp' } }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateImages(endpoints, options, {
      model: 'dall-e-3',
      prompt: 'cat',
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.images).toEqual([
      { mime: 'image/webp', data: Buffer.from(bytes).toString('base64') },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://cdn.example/1.webp')
  })

  it('response_format 被 400 拒绝时去掉字段重试一次', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ error: { message: 'Unknown parameter: response_format' } }, 400),
      )
      .mockResolvedValueOnce(jsonResponse({ data: [{ b64_json: 'BBBB' }] }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateImages(endpoints, options, {
      model: 'dall-e-3',
      prompt: 'cat',
    })

    expect(result.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(requestBody(fetchMock.mock.calls[0]).response_format).toBe('b64_json')
    expect(requestBody(fetchMock.mock.calls[1]).response_format).toBeUndefined()
  })

  it('有参考图时走 multipart /images/edits', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: [{ b64_json: 'CCCC' }] }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateImages(endpoints, options, {
      model: 'gpt-image-1',
      prompt: 'cat',
      background: 'transparent',
      references: [
        {
          name: 'ref.png',
          mime: 'image/png',
          data: Buffer.from([1, 2, 3]).toString('base64'),
        },
      ],
    })

    expect(result.ok).toBe(true)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(endpoints.imagesEditsUrl)
    expect(init.headers).not.toHaveProperty('Content-Type')
    const form = init.body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(form.get('model')).toBe('gpt-image-1')
    expect(form.get('background')).toBe('transparent')
    expect(form.get('image')).toBeInstanceOf(Blob)
  })

  it('服务没有返回图片时按失败处理', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ data: [] })))
    const result = await generateImages(endpoints, options, {
      model: 'gpt-image-1',
      prompt: 'cat',
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toBe('服务没有返回图片')
  })

  it('非 2xx 响应把服务端信息带回调用方', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ error: { message: 'quota exceeded' } }, 429)),
    )
    const result = await generateImages(endpoints, options, {
      model: 'gpt-image-1',
      prompt: 'cat',
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toContain('请求过于频繁或额度已用尽')
    expect(result.message).toContain('quota exceeded')
  })
})
