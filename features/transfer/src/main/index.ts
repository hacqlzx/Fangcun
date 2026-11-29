/**
 * 局域网快传装配：HTTP 会话、手机网页、电脑端队列与文本互传。
 * 服务状态通过保留主题同步给工作台，文件写入全部留在主进程。
 */

import {
  type FeatureHandle,
  type FeatureMainContext,
  transferAddPathsInputSchema,
  transferAddressInputSchema,
  transferChannels,
  transferFileIdInputSchema,
  transferOutcomeSchema,
  transferPickedFilesSchema,
  transferProgressSchema,
  transferRevisionSchema,
  transferSettingsSchema,
  transferStateSchema,
  transferStatusService,
  transferStatusTopic,
  transferTextInputSchema,
  transferTextSchema,
  transferVoidOutcomeSchema,
} from '@fangcun/contracts'
import { emit, handle } from '@fangcun/ipc/main'
import { TransferService } from './service'

/** 注册局域网快传：HTTP 会话、手机网页、电脑端队列与文本互传。 */
export async function registerTransferFeature(context: FeatureMainContext): Promise<FeatureHandle> {
  const service = new TransferService({
    context,
    hooks: {
      onStateChanged: (revision) => {
        emit(transferChannels.changed, transferRevisionSchema, { revision })
      },
      onProgress: (progress) => {
        emit(transferChannels.progress, transferProgressSchema, progress)
      },
    },
  })
  await service.init()

  const statusHandle = context.services.provide(transferStatusService, {
    get: () => service.getStatus(),
  })
  context.bus.publish(transferStatusTopic, service.getStatus(), { retain: true })

  handle(transferChannels.state, transferStateSchema, () => service.getState())
  handle(transferChannels.start, transferOutcomeSchema(transferStateSchema), () => service.start())
  handle(transferChannels.stop, transferVoidOutcomeSchema, () => service.stop())
  handle(transferChannels.settingsGet, transferSettingsSchema, () => service.getSettings())
  handle(
    transferChannels.settingsSave,
    transferSettingsSchema,
    transferOutcomeSchema(transferSettingsSchema),
    (input) => service.saveSettings(input),
  )
  handle(transferChannels.pickFiles, transferOutcomeSchema(transferPickedFilesSchema), () =>
    service.pickFiles(),
  )
  handle(transferChannels.pickDirectory, transferOutcomeSchema(transferPickedFilesSchema), () =>
    service.pickDirectory(),
  )
  handle(
    transferChannels.addPaths,
    transferAddPathsInputSchema,
    transferOutcomeSchema(transferStateSchema),
    ({ paths }) => service.addFiles(paths),
  )
  handle(
    transferChannels.removeFile,
    transferFileIdInputSchema,
    transferVoidOutcomeSchema,
    ({ id }) => service.removeFile(id),
  )
  handle(transferChannels.clearCompleted, transferVoidOutcomeSchema, () => service.clearCompleted())
  handle(transferChannels.cancel, transferFileIdInputSchema, transferVoidOutcomeSchema, ({ id }) =>
    service.cancelTransfer(id),
  )
  handle(
    transferChannels.sendText,
    transferTextInputSchema,
    transferOutcomeSchema(transferTextSchema),
    ({ text }) => service.sendText(text),
  )
  handle(
    transferChannels.setAddress,
    transferAddressInputSchema,
    transferOutcomeSchema(transferStateSchema),
    ({ address }) => service.setAddress(address),
  )
  handle(
    transferChannels.revealFile,
    transferFileIdInputSchema,
    transferVoidOutcomeSchema,
    ({ id }) => service.revealFile(id),
  )

  return {
    dispose: async () => {
      statusHandle.dispose()
      await service.dispose()
    },
  }
}
