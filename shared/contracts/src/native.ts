/**
 * 可生成到原生端的契约白名单：只放跨端域模型，不放 Electron IPC 信封。
 * 生成器按这里的键名产出 Kotlin / ArkTS 类型；新增字段仍需保持语言无关。
 */

import type { ZodType } from 'zod'
import { aiConfigSnapshotSchema, aiConfigViewSchema, aiSaveResultSchema } from './ai'
import { phoneDeviceSchema, phoneSessionSchema } from './phone'
import { readerEntrySchema, readerTreeSchema } from './reader'
import { serversConnectionSchema, serversStatusSchema } from './servers'
import {
  transferErrorCodeSchema,
  transferPhaseSchema,
  transferQueueItemSchema,
  transferStateSchema,
} from './transfer'

/** 原生端生成范围的唯一清单；键名即生成后的类型名。 */
export const nativeContracts = {
  TransferPhase: transferPhaseSchema,
  TransferErrorCode: transferErrorCodeSchema,
  TransferQueueItem: transferQueueItemSchema,
  TransferState: transferStateSchema,
  ServersConnection: serversConnectionSchema,
  ServersStatus: serversStatusSchema,
  PhoneDevice: phoneDeviceSchema,
  PhoneSession: phoneSessionSchema,
  ReaderEntry: readerEntrySchema,
  ReaderTree: readerTreeSchema,
  AiConfigView: aiConfigViewSchema,
  AiConfigSnapshot: aiConfigSnapshotSchema,
  AiSaveResult: aiSaveResultSchema,
} as const satisfies Record<string, ZodType>
