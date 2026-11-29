import { z } from 'zod'
import { defineService, defineTopic, featureStates } from './communication'
import { navTargetSchema } from './navigation'

/** 基座核心通信契约：功能包生命周期、服务可用性与核心服务。 */

export const featureStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  state: z.enum(featureStates),
  reason: z.string().nullable(),
})

export const coreFeaturesChangedSchema = z.object({
  features: z.array(featureStatusSchema),
})
export type CoreFeaturesChanged = z.infer<typeof coreFeaturesChangedSchema>

/** 保留事件：晚打开的设置页 / 卡片立即拿到当前功能包状态。 */
export const coreFeaturesChangedTopic = defineTopic({
  name: 'core.features.changed',
  schema: coreFeaturesChangedSchema,
  retain: true,
})

export const coreServiceChangedSchema = z.object({
  name: z.string(),
  available: z.boolean(),
  version: z.number(),
})
export type CoreServiceChanged = z.infer<typeof coreServiceChangedSchema>

/** 服务可用性变化；渲染侧 useService 订阅它更新状态。 */
export const coreServiceChangedTopic = defineTopic({
  name: 'core.service.changed',
  schema: coreServiceChangedSchema,
})

export const coreNavigationService = defineService({
  name: 'core.navigation',
  version: 1,
  methods: {
    navigate: {
      request: z.object({ target: navTargetSchema }),
      response: z.object({ ok: z.literal(true) }),
    },
    showMainWindow: {
      request: z.object({}),
      response: z.object({ ok: z.literal(true) }),
    },
  },
})

export const coreNotificationsService = defineService({
  name: 'core.notifications',
  version: 1,
  methods: {
    toast: {
      request: z.object({
        level: z.enum(['info', 'warn', 'error']),
        message: z.string().min(1).max(500),
      }),
      response: z.object({ ok: z.literal(true) }),
    },
  },
})
