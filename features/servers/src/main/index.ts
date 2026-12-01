/**
 * 服务器功能装配：多服务器目录、SFTP 文件传输、只读状态采集与工作台摘要。
 * 业务逻辑在 ServersService，handler 只负责契约解析和事件转发。
 */

import {
  type FeatureMainContext,
  serversCancelInputSchema,
  serversCapacitySchema,
  serversChannels,
  serversConnectInputSchema,
  serversConnectionTopic,
  serversConnectResultSchema,
  serversDownloadInputSchema,
  serversDownloadResultSchema,
  serversEntrySchema,
  serversListInputSchema,
  serversListResultSchema,
  serversLogInputSchema,
  serversLogResultSchema,
  serversMkdirInputSchema,
  serversOk,
  serversOutcomeSchema,
  serversPickPrivateKeyResultSchema,
  serversPickPrivateKeySchema,
  serversPickSaveInputSchema,
  serversPickSaveResultSchema,
  serversPickUploadResultSchema,
  serversPickUploadSchema,
  serversPreviewInputSchema,
  serversPreviewResultSchema,
  serversProfileDeleteInputSchema,
  serversProfileSaveInputSchema,
  serversProfilesViewSchema,
  serversSetActiveInputSchema,
  serversStateSchema,
  serversStateService,
  serversStatusGetInputSchema,
  serversStatusRefreshInputSchema,
  serversStatusSchema,
  serversStatusSetActiveInputSchema,
  serversStatusTopic,
  serversUploadInputSchema,
  serversUploadResultSchema,
  serversVoidOutcomeSchema,
} from '@fangcun/contracts'
import { emit, handle } from '@fangcun/ipc/main'
import { ServersService } from './service'

export interface ServersFeatureHandle {
  /** 窗口显示 / 隐藏、最小化 / 还原时同步；隐藏后暂停状态轮询。 */
  setWindowActive(active: boolean): void
  dispose(): void
}

/** 注册服务器功能：多服务器目录、文件传输、只读状态采集与工作台摘要。 */
export async function registerServersFeature(
  context: FeatureMainContext,
): Promise<ServersFeatureHandle> {
  const service = new ServersService({
    onState: (state) => context.bus.publish(serversConnectionTopic, state, { retain: true }),
    onStatus: (status) => {
      context.bus.publish(serversStatusTopic, status, { retain: true })
      emit(serversChannels.statusChanged, serversStatusSchema, status)
    },
  })
  await service.init()

  context.disposables.add(
    context.services.provide(serversStateService, {
      get: () => service.getSummary(),
      refresh: ({ serverId }) => {
        service.refreshStatus(serverId)
        return { ok: true as const }
      },
      setOverviewActive: ({ serverId, active }) => {
        service.setOverviewActive(serverId, active)
        return { ok: true as const }
      },
    }),
  )

  handle(serversChannels.profilesList, serversProfilesViewSchema, () => service.getProfiles())
  handle(serversChannels.state, serversStateSchema, () => service.getState())

  handle(
    serversChannels.profileSave,
    serversProfileSaveInputSchema,
    serversOutcomeSchema(serversProfilesViewSchema),
    (input) => service.saveProfile(input),
  )

  handle(
    serversChannels.profileDelete,
    serversProfileDeleteInputSchema,
    serversOutcomeSchema(serversProfilesViewSchema),
    ({ profileId }) => service.deleteProfile(profileId),
  )

  handle(
    serversChannels.connect,
    serversConnectInputSchema,
    serversOutcomeSchema(serversConnectResultSchema),
    (input) => service.connect(input),
  )

  handle(serversChannels.disconnect, serversVoidOutcomeSchema, () => service.disconnect())

  handle(
    serversChannels.setActive,
    serversSetActiveInputSchema,
    serversStateSchema,
    ({ serverId }) => service.setActive(serverId),
  )

  handle(
    serversChannels.list,
    serversListInputSchema,
    serversOutcomeSchema(serversListResultSchema),
    ({ path }) => service.list(path),
  )

  handle(serversChannels.capacity, serversOutcomeSchema(serversCapacitySchema), () =>
    serversOk(service.getCapacityCache()),
  )

  handle(
    serversChannels.mkdir,
    serversMkdirInputSchema,
    serversOutcomeSchema(serversEntrySchema),
    ({ parent, name }) => service.mkdir(parent, name),
  )

  handle(
    serversChannels.upload,
    serversUploadInputSchema,
    serversOutcomeSchema(serversUploadResultSchema),
    ({ localPaths, remoteDirectory }) => service.upload(localPaths, remoteDirectory),
  )

  handle(
    serversChannels.download,
    serversDownloadInputSchema,
    serversOutcomeSchema(serversDownloadResultSchema),
    ({ entryPath, localPath }) => service.download(entryPath, localPath),
  )

  handle(
    serversChannels.preview,
    serversPreviewInputSchema,
    serversOutcomeSchema(serversPreviewResultSchema),
    ({ path }) => service.preview(path),
  )

  handle(
    serversChannels.cancel,
    serversCancelInputSchema,
    serversVoidOutcomeSchema,
    ({ operationId }) => service.cancel(operationId),
  )

  handle(
    serversChannels.pickUpload,
    serversPickUploadSchema,
    serversOutcomeSchema(serversPickUploadResultSchema),
    ({ multi }) => service.pickUpload(multi),
  )

  handle(
    serversChannels.pickPrivateKey,
    serversPickPrivateKeySchema,
    serversOutcomeSchema(serversPickPrivateKeyResultSchema),
    () => service.pickPrivateKey(),
  )

  handle(
    serversChannels.pickSaveTarget,
    serversPickSaveInputSchema,
    serversOutcomeSchema(serversPickSaveResultSchema),
    ({ suggestedName }) => service.pickSaveTarget(suggestedName),
  )

  handle(
    serversChannels.statusGet,
    serversStatusGetInputSchema,
    serversStatusSchema,
    ({ serverId }) => service.getStatus(serverId),
  )

  handle(
    serversChannels.statusRefresh,
    serversStatusRefreshInputSchema,
    serversVoidOutcomeSchema,
    ({ serverId }) => {
      service.refreshStatus(serverId)
      return { ok: true as const }
    },
  )

  handle(
    serversChannels.statusSetActive,
    serversStatusSetActiveInputSchema,
    serversVoidOutcomeSchema,
    ({ serverId, active }) => {
      service.setOverviewActive(serverId, active)
      return { ok: true as const }
    },
  )

  handle(
    serversChannels.logFetch,
    serversLogInputSchema,
    serversOutcomeSchema(serversLogResultSchema),
    ({ source, lines }) => service.fetchLog(source, lines),
  )

  return {
    setWindowActive: (active) => service.setWindowActive(active),
    dispose: () => service.dispose(),
  }
}
