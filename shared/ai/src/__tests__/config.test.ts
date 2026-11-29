import type { AiConfigDraft } from '@fangcun/contracts'
import { aiModelCacheTtlMs, isModelCacheStale } from '@fangcun/contracts'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  type AiRuntimeInfo,
  buildStoredConfig,
  configsEqual,
  createDefaultConfig,
  defaultInfo,
  maskSecret,
  normalizeBaseUrl,
  normalizeModels,
  parseStoredDocument,
  resolveEndpoints,
  sameModelsSource,
  statusOf,
  toConfigView,
  toEntryState,
  toSnapshot,
  uniqueConfigName,
  withModels,
} from '../config'

let sequence = 0
const nextId = () => {
  sequence += 1
  return `id-${sequence}`
}

beforeEach(() => {
  sequence = 0
})

function draft(overrides: Partial<AiConfigDraft> = {}): AiConfigDraft {
  return {
    id: '',
    preset: 'opencode-zen',
    name: '',
    baseUrl: '',
    modelsUrl: '',
    apiKey: 'sk-test-1234567890abcdef',
    model: 'kimi-k3',
    ...overrides,
  }
}

describe('resolveEndpoints', () => {
  it('OpenCode Go 的对话与模型端点分层', () => {
    const endpoints = resolveEndpoints(
      'opencode-go',
      'https://ignored.example/v1',
      'https://ignored.example/models',
    )
    expect(endpoints).toEqual({
      baseUrl: 'https://opencode.ai/inference/go/openai/v1',
      chatUrl: 'https://opencode.ai/inference/go/openai/v1/chat/completions',
      modelsUrl: 'https://opencode.ai/inference/go/v1/models',
      usageUrl: 'https://opencode.ai/inference/go/v1/usage',
    })
  })

  it('OpenCode Zen 与 Go 共用协议但模型端点不同，且没有额度接口', () => {
    const endpoints = resolveEndpoints('opencode-zen', '', '')
    expect(endpoints.baseUrl).toBe('https://opencode.ai/inference/openai/v1')
    expect(endpoints.modelsUrl).toBe('https://opencode.ai/inference/v1/models')
    expect(endpoints.usageUrl).toBeNull()
  })

  it('自定义服务从 Base URL 推导，支持直接填到 chat/completions', () => {
    expect(resolveEndpoints('custom', 'https://relay.example/v1', '')).toEqual({
      baseUrl: 'https://relay.example/v1',
      chatUrl: 'https://relay.example/v1/chat/completions',
      modelsUrl: 'https://relay.example/v1/models',
      usageUrl: null,
    })
    expect(
      resolveEndpoints('custom', 'https://relay.example/v1/chat/completions', ''),
    ).toMatchObject({
      chatUrl: 'https://relay.example/v1/chat/completions',
      modelsUrl: 'https://relay.example/v1/models',
    })
    expect(resolveEndpoints('custom', '', '')).toEqual({
      baseUrl: '',
      chatUrl: '',
      modelsUrl: '',
      usageUrl: null,
    })
  })
})

describe('buildStoredConfig', () => {
  it('预设忽略表单里的 Base URL，并按预设命名', () => {
    const built = buildStoredConfig(
      draft({ preset: 'opencode-go', baseUrl: 'https://wrong.example/v1', name: '' }),
      'id-new',
      '2026-11-28T00:00:00.000Z',
      [],
    )
    expect(built.ok).toBe(true)
    if (built.ok) {
      expect(built.config).toMatchObject({
        Id: 'id-new',
        Preset: 'opencode-go',
        Name: 'OpenCode Go',
        BaseUrl: 'https://opencode.ai/inference/go/openai/v1',
        UpdatedAt: '2026-11-28T00:00:00.000Z',
      })
    }
  })

  it('自定义必须填有效 Base URL，地址去掉末尾斜杠与查询参数', () => {
    const invalid = buildStoredConfig(
      draft({ preset: 'custom', baseUrl: 'relay.example' }),
      'id-new',
      null,
      [],
    )
    expect(invalid).toEqual({
      ok: false,
      message: '请填写有效的 Base URL（http:// 或 https:// 开头）。',
    })

    const built = buildStoredConfig(
      draft({
        preset: 'custom',
        name: '我的中转站',
        baseUrl: 'https://relay.example/v1/?key=1#x',
        modelsUrl: 'https://relay.example/models/',
      }),
      'id-new',
      null,
      [],
    )
    expect(built.ok).toBe(true)
    if (built.ok) {
      expect(built.config).toMatchObject({
        Id: 'id-new',
        Preset: 'custom',
        Name: '我的中转站',
        BaseUrl: 'https://relay.example/v1',
        ModelsUrl: 'https://relay.example/models',
      })
    }
  })

  it('重名自动加序号，编辑自己时不和自己比较', () => {
    const existing = [
      { ...createDefaultConfig('a'), Name: 'OpenCode Zen' },
      { ...createDefaultConfig('b'), Name: 'OpenCode Zen 2' },
    ]
    expect(uniqueConfigName('OpenCode Zen', existing)).toBe('OpenCode Zen 3')
    expect(uniqueConfigName('OpenCode Zen', existing, 'a')).toBe('OpenCode Zen')
    expect(uniqueConfigName('OpenCode Zen 2', existing, 'b')).toBe('OpenCode Zen 2')
  })
})

describe('parseStoredDocument', () => {
  it('空文件返回一套默认 Zen 配置', () => {
    const parsed = parseStoredDocument(null, nextId)
    expect(parsed.migrated).toBe(false)
    expect(parsed.document).toEqual({
      Configs: [createDefaultConfig('id-1')],
      ActiveId: 'id-1',
    })
  })

  it('旧单配置迁移成一套配置并设为当前', () => {
    const parsed = parseStoredDocument(
      {
        Preset: 'custom',
        Name: '旧中转',
        BaseUrl: 'https://relay.example/v1/',
        ModelsUrl: '',
        ApiKey: 'sk-old',
        Model: 'glm-5.3',
        UpdatedAt: '2026-11-27T00:00:00.000Z',
      },
      nextId,
    )
    expect(parsed.migrated).toBe(true)
    expect(parsed.document).toEqual({
      Configs: [
        {
          Id: 'id-1',
          Preset: 'custom',
          Name: '旧中转',
          BaseUrl: 'https://relay.example/v1',
          ModelsUrl: '',
          ApiKey: 'sk-old',
          Model: 'glm-5.3',
          Models: [],
          ModelsFetchedAt: null,
          UpdatedAt: '2026-11-27T00:00:00.000Z',
        },
      ],
      ActiveId: 'id-1',
    })
  })

  it('新格式保留多套配置；ActiveId 失效时回落到第一套', () => {
    const parsed = parseStoredDocument(
      {
        Configs: [
          { Id: 'zen', Preset: 'opencode-zen', Name: 'Zen', ApiKey: 'sk-a', Model: 'kimi-k3' },
          { Id: 'go', Preset: 'opencode-go', Name: 'Go', ApiKey: 'sk-b', Model: 'glm-5.3' },
        ],
        ActiveId: 'missing',
      },
      nextId,
    )
    expect(parsed.migrated).toBe(true)
    expect(parsed.document.ActiveId).toBe('zen')
    expect(parsed.document.Configs).toHaveLength(2)
    expect(parsed.document.Configs[1]).toMatchObject({
      Id: 'go',
      Preset: 'opencode-go',
      BaseUrl: 'https://opencode.ai/inference/go/openai/v1',
      ApiKey: 'sk-b',
    })
  })

  it('缺失 id 的条目补 id；非法条目跳过', () => {
    const parsed = parseStoredDocument(
      {
        Configs: [
          { Preset: 'opencode-zen', Name: '无 id', ApiKey: 'sk-a', Model: 'kimi-k3' },
          'bad',
        ],
        ActiveId: null,
      },
      nextId,
    )
    expect(parsed.migrated).toBe(true)
    expect(parsed.document.Configs).toHaveLength(1)
    expect(parsed.document.Configs[0]?.Id).toBe('id-1')
    expect(parsed.document.ActiveId).toBe('id-1')
  })

  it('自定义预设的非法地址读成空串，状态变为待完善', () => {
    const parsed = parseStoredDocument(
      {
        Configs: [
          {
            Id: 'bad-url',
            Preset: 'custom',
            BaseUrl: 'ftp://example.com',
            ApiKey: 'sk-x',
            Model: '',
          },
        ],
        ActiveId: 'bad-url',
      },
      nextId,
    )
    const config = parsed.document.Configs[0]
    expect(config?.BaseUrl).toBe('')
    expect(config === undefined ? null : statusOf(config)).toBe('incomplete')
  })
})

describe('状态、脱敏与快照', () => {
  it('未填 Key 是未配置，缺模型是待完善', () => {
    expect(statusOf({ ...createDefaultConfig('a'), ApiKey: '', Model: 'x' })).toBe('unconfigured')
    expect(statusOf({ ...createDefaultConfig('a'), ApiKey: 'sk-x', Model: '' })).toBe('incomplete')
    expect(statusOf({ ...createDefaultConfig('a'), ApiKey: 'sk-x', Model: 'glm-5.3' })).toBe(
      'configured',
    )
  })

  it('遮罩保留首尾，短 Key 全部遮掉；快照不含明文，视图才带 Key', () => {
    expect(maskSecret('')).toBe('')
    expect(maskSecret('short')).toBe('••••••')
    expect(maskSecret('sk-1234567890')).toBe('••••••')
    expect(maskSecret('sk-1234567890abcdef')).toBe('sk-1…cdef')

    const zen = { ...createDefaultConfig('zen'), ApiKey: 'sk-1234567890abcdef', Model: 'kimi-k3' }
    const go = {
      ...createDefaultConfig('go'),
      Name: 'Go',
      ApiKey: 'sk-go-1234567890abcdef',
      Model: 'glm-5.3',
    }
    const document = { Configs: [zen, go], ActiveId: 'go' }
    const infos = new Map<string, AiRuntimeInfo>([
      ['zen', defaultInfo('configured')],
      [
        'go',
        {
          status: 'ok' as const,
          lastCheckedAt: '2026-11-28T00:00:00.000Z',
          latencyMs: 812,
          error: null,
        },
      ],
    ])

    const snapshot = toSnapshot(document, infos)
    expect(snapshot.activeId).toBe('go')
    expect(snapshot.active).toMatchObject({
      id: 'go',
      name: 'Go',
      status: 'ok',
      latencyMs: 812,
      keyMasked: 'sk-g…cdef',
      hasApiKey: true,
    })
    expect(snapshot.active !== null && 'apiKey' in snapshot.active).toBe(false)

    const view = toConfigView(document, infos)
    expect(view.activeId).toBe('go')
    expect(view.configs.map((entry) => entry.id)).toEqual(['zen', 'go'])
    expect(view.configs[0]?.apiKey).toBe('sk-1234567890abcdef')
    expect(view.configs[1]?.status).toBe('ok')
  })

  it('单条状态包含 id 与检测信息', () => {
    const config = {
      ...createDefaultConfig('zen'),
      ApiKey: 'sk-1234567890abcdef',
      Model: 'kimi-k3',
    }
    const state = toEntryState(config, {
      status: 'ok',
      lastCheckedAt: '2026-11-28T00:00:00.000Z',
      latencyMs: 812,
      error: null,
    })
    expect(state).toMatchObject({
      id: 'zen',
      hasApiKey: true,
      keyMasked: 'sk-1…cdef',
      status: 'ok',
      latencyMs: 812,
    })
  })

  it('比较配置包含 id，忽略名称与更新时间', () => {
    const base = createDefaultConfig('a')
    expect(configsEqual(base, { ...base, Name: '另一个名字' })).toBe(true)
    expect(configsEqual(base, { ...base, Model: 'glm-5.3' })).toBe(false)
    expect(configsEqual(base, { ...base, Id: 'b' })).toBe(false)
  })

  it('normalizeBaseUrl 只接受 http(s)', () => {
    expect(normalizeBaseUrl('https://a.example/v1/')).toBe('https://a.example/v1')
    expect(normalizeBaseUrl('http://localhost:8080/v1')).toBe('http://localhost:8080/v1')
    expect(normalizeBaseUrl('ftp://a.example')).toBeNull()
    expect(normalizeBaseUrl('')).toBeNull()
  })
})

describe('模型缓存', () => {
  it('模型列表去重、去空并限量', () => {
    expect(normalizeModels(['kimi-k3', ' kimi-k3 ', '', 'glm-5.3', 42])).toEqual([
      'kimi-k3',
      'glm-5.3',
    ])
    expect(
      normalizeModels(Array.from({ length: 520 }, (_, index) => `model-${index}`)),
    ).toHaveLength(500)
  })

  it('新格式读取模型列表与更新时间，并带到设置页视图', () => {
    const parsed = parseStoredDocument(
      {
        Configs: [
          {
            Id: 'zen',
            Preset: 'opencode-zen',
            ApiKey: 'sk-a',
            Model: 'kimi-k3',
            Models: ['kimi-k3', 'glm-5.3', 'kimi-k3'],
            ModelsFetchedAt: '2026-11-28T00:00:00.000Z',
          },
        ],
        ActiveId: 'zen',
      },
      nextId,
    )
    const config = parsed.document.Configs[0]
    expect(config?.Models).toEqual(['kimi-k3', 'glm-5.3'])
    expect(config?.ModelsFetchedAt).toBe('2026-11-28T00:00:00.000Z')
    const view = toConfigView(parsed.document, new Map())
    expect(view.configs[0]?.models).toEqual(['kimi-k3', 'glm-5.3'])
    expect(view.configs[0]?.modelsFetchedAt).toBe('2026-11-28T00:00:00.000Z')
  })

  it('模型缓存只跟端点与 Key 有关，名称和默认模型不影响', () => {
    const base = createDefaultConfig('a')
    expect(sameModelsSource(base, { ...base, Name: '另一个名字', Model: 'glm-5.3' })).toBe(true)
    expect(sameModelsSource(base, { ...base, BaseUrl: 'https://relay.example/v1' })).toBe(false)
    expect(sameModelsSource(base, { ...base, ApiKey: 'sk-new' })).toBe(false)
    const cached = withModels(base, ['kimi-k3'], '2026-11-28T00:00:00.000Z')
    expect(cached.Models).toEqual(['kimi-k3'])
    expect(cached.ModelsFetchedAt).toBe('2026-11-28T00:00:00.000Z')
  })

  it('超过 24 小时或没有时间戳时判定为过期', () => {
    const now = Date.parse('2026-11-29T12:00:00.000Z')
    expect(isModelCacheStale(null, now)).toBe(true)
    expect(isModelCacheStale('not-a-date', now)).toBe(true)
    expect(isModelCacheStale('2026-11-28T12:00:00.000Z', now)).toBe(true)
    expect(isModelCacheStale('2026-11-28T12:00:01.000Z', now)).toBe(false)
    expect(aiModelCacheTtlMs).toBe(24 * 60 * 60 * 1000)
  })
})
