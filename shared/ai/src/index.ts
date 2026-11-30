/**
 * AI 功能的装配层：把运行时接到固定 IPC 与 `ai.config` 服务上。
 * Key 与端点解析都留在主进程，渲染侧只拿到脱敏快照。
 */

import {
  type AiChatRequest,
  type AiConfigSnapshot,
  type AiImagesRequest,
  aiChannels,
  aiConfigChangedTopic,
  aiConfigDraftSchema,
  aiConfigIdInputSchema,
  aiConfigService,
  aiConfigViewSchema,
  aiModelsResultSchema,
  aiMutationResultSchema,
  aiSaveResultSchema,
  aiTestReportSchema,
} from '@fangcun/contracts'
import { handle } from '@fangcun/ipc/main'
import type { Kernel } from '@fangcun/kernel'
import { log } from '@fangcun/platform'
import { AiRuntime } from './runtime'

/** AI 运行时句柄：持有实例并在卸载时注销服务注册。 */
export interface AiRuntimeHandle {
  readonly runtime: AiRuntime
  dispose(): void
}

/**
 * 装配 AI 配置：设置页走固定 IPC，功能包走 `ai.config` 服务，
 * 当前配置变化通过 `ai.config.changed` 保留主题广播脱敏快照。
 */
export async function registerAiRuntime(kernel: Kernel): Promise<AiRuntimeHandle> {
  const publish = (snapshot: AiConfigSnapshot): void => {
    const error = kernel.bus.publish(aiConfigChangedTopic, snapshot, { source: 'core' })
    if (error !== null) {
      log('ai', 'AI 配置广播失败', { code: error.code, message: error.message })
    }
  }

  const runtime = await AiRuntime.load({
    publish,
    logger: (message, detail) => log('ai', message, detail),
  })

  const provided = kernel.services.provide(
    aiConfigService,
    {
      get: () => runtime.snapshot(),
      list: () => runtime.list(),
      chat: (request: unknown, context) => runtime.chat(request as AiChatRequest, context.signal),
      images: (request: unknown, context) =>
        runtime.generateImages(request as AiImagesRequest, context.signal),
    },
    { source: 'core' },
  )
  if (!provided.ok) {
    log('ai', 'AI 服务注册失败', { code: provided.error.code, message: provided.error.message })
  }

  handle(aiChannels.configGet, aiConfigViewSchema, () => runtime.view())
  handle(aiChannels.configSave, aiConfigDraftSchema, aiSaveResultSchema, (draft) =>
    runtime.save(draft),
  )
  handle(aiChannels.configTest, aiConfigDraftSchema, aiTestReportSchema, (draft) =>
    runtime.test(draft),
  )
  handle(aiChannels.configModels, aiConfigIdInputSchema, aiModelsResultSchema, ({ id }) =>
    runtime.refreshModels(id),
  )
  handle(aiChannels.configDelete, aiConfigIdInputSchema, aiMutationResultSchema, ({ id }) =>
    runtime.delete(id),
  )
  handle(aiChannels.configActivate, aiConfigIdInputSchema, aiMutationResultSchema, ({ id }) =>
    runtime.activate(id),
  )

  runtime.announce()

  return {
    runtime,
    dispose: () => {
      if (provided.ok) provided.disposable.dispose()
    },
  }
}
