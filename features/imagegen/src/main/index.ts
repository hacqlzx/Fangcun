/**
 * 生图主进程装配：IPC 通道、配置 / 历史读取与 `fangcun-image` 图片协议。
 * 生图请求经基座 `ai.config` 服务代理，Key 与接口地址不出主进程。
 */

import {
  aiConfigService,
  type FeatureHandle,
  type FeatureMainContext,
  imagegenChannels,
  imagegenClipboardSchema,
  imagegenConfigInputSchema,
  imagegenConfigSaveResultSchema,
  imagegenConfigSchema,
  imagegenGenerateInputSchema,
  imagegenGenerateValueSchema,
  imagegenHistorySchema,
  imagegenIdInputSchema,
  imagegenImageInputSchema,
  imagegenOutcomeSchema,
  imagegenPickDirectorySchema,
  imagegenReferenceLoadSchema,
  imagegenRemoveManyInputSchema,
  imagegenVoidOutcomeSchema,
} from '@fangcun/contracts'
import { handle } from '@fangcun/ipc/main'
import { protocol } from 'electron'
import { ImagegenService } from './service'

/** 注册生图：设置、历史、生成与本地图片协议。 */
export async function registerImagegenFeature(context: FeatureMainContext): Promise<FeatureHandle> {
  const service = new ImagegenService(
    context.services.consume(aiConfigService),
    (message, detail) => context.log.warn(message, detail),
  )
  await service.load()

  protocol.handle('fangcun-image', (request) => service.serve(request.url))

  handle(imagegenChannels.configGet, imagegenConfigSchema, () => service.getConfig())

  handle(
    imagegenChannels.configSave,
    imagegenConfigInputSchema,
    imagegenConfigSaveResultSchema,
    (input) => service.saveConfig(input),
  )

  handle(imagegenChannels.pickDirectory, imagegenPickDirectorySchema, () =>
    service.pickDirectory().then((path) => ({ path })),
  )

  handle(imagegenChannels.history, imagegenHistorySchema, () => service.getHistory())

  handle(
    imagegenChannels.generate,
    imagegenGenerateInputSchema,
    imagegenOutcomeSchema(imagegenGenerateValueSchema),
    (input) => service.generate(input),
  )

  handle(imagegenChannels.cancel, imagegenVoidOutcomeSchema, () => service.cancel())

  handle(
    imagegenChannels.remove,
    imagegenIdInputSchema,
    imagegenOutcomeSchema(imagegenHistorySchema),
    ({ id }) => service.remove(id),
  )

  handle(
    imagegenChannels.removeMany,
    imagegenRemoveManyInputSchema,
    imagegenOutcomeSchema(imagegenHistorySchema),
    ({ ids }) => service.removeMany(ids),
  )

  handle(imagegenChannels.openDir, imagegenVoidOutcomeSchema, () => service.openDir())

  handle(imagegenChannels.clipboard, imagegenClipboardSchema, () => service.readClipboard())

  handle(
    imagegenChannels.referenceLoad,
    imagegenImageInputSchema,
    imagegenReferenceLoadSchema,
    ({ id, index }) => service.loadReference(id, index),
  )

  handle(
    imagegenChannels.openImage,
    imagegenImageInputSchema,
    imagegenVoidOutcomeSchema,
    ({ id, index }) => service.openFile(id, index),
  )

  handle(
    imagegenChannels.revealImage,
    imagegenImageInputSchema,
    imagegenVoidOutcomeSchema,
    ({ id, index }) => service.revealFile(id, index),
  )

  return {
    dispose: () => {
      service.cancel()
      protocol.unhandle('fangcun-image')
    },
  }
}
