import { IMAGEGEN_MAX_COUNT, IMAGEGEN_MAX_HISTORY } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  appendGeneration,
  appendPrompt,
  extensionForMime,
  generationDirectoryName,
  imageUrl,
  mergeConfig,
  parseConfig,
  parseHistory,
  referenceUrl,
  toGeneration,
} from '../store'

describe('parseConfig', () => {
  it('空文件使用默认模型、尺寸与保存目录', () => {
    expect(parseConfig(null, 'D:/pictures/fangcun')).toEqual({
      AiConfigId: '',
      Model: 'gpt-image-1',
      Size: '1024x1024',
      Quality: '',
      Background: false,
      Align16: true,
      Count: 1,
      SaveDir: 'D:/pictures/fangcun',
      PromptHistory: [],
    })
  })

  it('保留空尺寸 / 空质量，并夹紧张数', () => {
    const config = parseConfig(
      {
        Model: 'dall-e-3',
        Size: '',
        Quality: '',
        Count: 99,
        SaveDir: '',
        PromptHistory: [' 一只猫 ', '一只猫', ''],
      },
      'D:/pictures/fangcun',
    )
    expect(config.Model).toBe('dall-e-3')
    expect(config.Size).toBe('')
    expect(config.Quality).toBe('')
    expect(config.Count).toBe(IMAGEGEN_MAX_COUNT)
    expect(config.SaveDir).toBe('D:/pictures/fangcun')
    expect(config.PromptHistory).toEqual(['一只猫'])
  })

  it('损坏的字段回落默认值', () => {
    const config = parseConfig(
      { Model: 42, Size: 3, Quality: null, Count: 'x', SaveDir: [], PromptHistory: 'nope' },
      'D:/out',
    )
    expect(config).toEqual({
      AiConfigId: '',
      Model: 'gpt-image-1',
      Size: '1024x1024',
      Quality: '',
      Background: false,
      Align16: true,
      Count: 1,
      SaveDir: 'D:/out',
      PromptHistory: [],
    })
  })
})

describe('parseHistory', () => {
  const valid = {
    Id: 'abc',
    Prompt: '一只猫',
    RevisedPrompt: 'a cat',
    Model: 'gpt-image-1',
    Size: '1024x1024',
    Quality: 'high',
    Files: [{ Path: 'D:/out/1.png', Mime: 'image/png' }],
    LatencyMs: 1_234,
    CreatedAt: '2026-11-30T10:00:00.000Z',
  }

  it('跳过损坏条目并保留有效记录', () => {
    const history = parseHistory({ Items: [valid, { Id: '', Prompt: 'x' }, null] })
    expect(history.Items).toHaveLength(1)
    expect(history.Items[0]?.Id).toBe('abc')
  })

  it('空历史与损坏文件都回到空列表', () => {
    expect(parseHistory(null).Items).toEqual([])
    expect(parseHistory({ Items: 'bad' }).Items).toEqual([])
  })

  it('最多保留上限条数', () => {
    const items = Array.from({ length: IMAGEGEN_MAX_HISTORY + 5 }, (_, index) => ({
      ...valid,
      Id: `id-${index}`,
    }))
    expect(parseHistory({ Items: items }).Items).toHaveLength(IMAGEGEN_MAX_HISTORY)
  })

  it('生成记录转成只含协议地址的视图', () => {
    const stored = parseHistory({ Items: [valid] }).Items[0]
    if (stored === undefined) throw new Error('缺少测试数据')
    expect(toGeneration(stored)).toMatchObject({
      id: 'abc',
      count: 1,
      latencyMs: 1_234,
      images: [{ index: 0, url: imageUrl('abc', 0) }],
    })
    expect(toGeneration(stored).images[0]?.url).toBe('fangcun-image://media/abc/0')
  })

  it('旧记录缺少配置与参考图时回落默认值', () => {
    const stored = parseHistory({ Items: [valid] }).Items[0]
    if (stored === undefined) throw new Error('缺少测试数据')
    expect(stored).toMatchObject({
      Background: false,
      Align16: true,
      RequestedCount: 1,
      References: [],
    })
  })

  it('保留透明背景、请求张数与参考图', () => {
    const stored = parseHistory({
      Items: [
        {
          ...valid,
          Background: true,
          Align16: false,
          RequestedCount: 4,
          References: [{ Path: 'D:/out/ref-1.png', Mime: 'image/png', Name: 'cat.png' }],
        },
      ],
    }).Items[0]
    if (stored === undefined) throw new Error('缺少测试数据')
    const view = toGeneration(stored)
    expect(view).toMatchObject({
      background: true,
      align16: false,
      requestedCount: 4,
      references: [{ index: 0, name: 'cat.png', mime: 'image/png', url: referenceUrl('abc', 0) }],
    })
    expect(view.references[0]?.url).toBe('fangcun-image://reference/abc/0')
  })
})

describe('mergeConfig', () => {
  it('只改用户可编辑字段，保留提示词历史', () => {
    const current = parseConfig({ PromptHistory: ['旧提示词'] }, 'D:/out')
    const next = mergeConfig(
      current,
      {
        aiConfigId: ' cfg-1 ',
        model: ' gpt-image-1 ',
        size: '',
        quality: 'hd',
        background: false,
        align16: true,
        count: 2,
        saveDir: '',
      },
      'D:/default',
    )
    expect(next).toEqual({
      AiConfigId: 'cfg-1',
      Model: 'gpt-image-1',
      Size: '',
      Quality: 'hd',
      Background: false,
      Align16: true,
      Count: 2,
      SaveDir: 'D:/default',
      PromptHistory: ['旧提示词'],
    })
  })
})

describe('appendPrompt / appendGeneration', () => {
  it('提示词去重并置顶', () => {
    expect(appendPrompt(['a', 'b'], 'b')).toEqual(['b', 'a'])
    expect(appendPrompt([], '  ')).toEqual([])
  })

  it('新生成排在最前并裁剪历史', () => {
    const history = {
      Items: Array.from({ length: IMAGEGEN_MAX_HISTORY + 2 }, (_, index) => ({
        Id: `id-${index}`,
        Prompt: 'p',
        RevisedPrompt: null,
        Model: 'm',
        Size: '',
        Quality: '',
        Background: false,
        Align16: true,
        RequestedCount: 1,
        References: [],
        Files: [{ Path: 'p', Mime: 'image/png' }],
        LatencyMs: null,
        CreatedAt: '2026-11-30T10:00:00.000Z',
      })),
    }
    const next = appendGeneration(history, {
      Id: 'new',
      Prompt: 'new',
      RevisedPrompt: null,
      Model: 'm',
      Size: '',
      Quality: '',
      Background: false,
      Align16: true,
      RequestedCount: 1,
      References: [],
      Files: [{ Path: 'p', Mime: 'image/png' }],
      LatencyMs: null,
      CreatedAt: '2026-11-30T11:00:00.000Z',
    })
    expect(next.Items).toHaveLength(IMAGEGEN_MAX_HISTORY)
    expect(next.Items[0]?.Id).toBe('new')
  })
})

describe('文件命名', () => {
  it('按 MIME 选择扩展名', () => {
    expect(extensionForMime('image/jpeg')).toBe('jpg')
    expect(extensionForMime('image/webp')).toBe('webp')
    expect(extensionForMime('image/svg+xml')).toBe('png')
  })

  it('生成目录带本地时间与短 id', () => {
    const name = generationDirectoryName(new Date(2026, 10, 30, 9, 5, 7), 'abc123')
    expect(name).toBe('20261130-090507-abc123')
  })
})
