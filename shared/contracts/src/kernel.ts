import { z } from 'zod'
import { busErrorSchema, eventMetaSchema } from './communication'
import { featureStatusSchema } from './core'

/** 基座 IPC 网关的固定通道与信封；不为每个主题 / 服务单开通道。 */
export const kernelChannels = {
  busPublish: 'fangcun:bus:publish',
  busSubscribe: 'fangcun:bus:subscribe',
  busUnsubscribe: 'fangcun:bus:unsubscribe',
  busEvent: 'fangcun:bus:event',
  serviceCall: 'fangcun:service:call',
  serviceCancel: 'fangcun:service:cancel',
  serviceDescribe: 'fangcun:service:describe',
  kernelFeatures: 'fangcun:kernel:features',
  kernelDiagnostics: 'fangcun:kernel:diagnostics',
} as const

export const busPublishInputSchema = z.object({
  /** 编译期功能自报 id；独立窗口由 webContents 绑定覆盖。 */
  featureId: z.string().optional(),
  topic: z.string().min(1),
  payload: z.unknown(),
  retain: z.boolean().optional(),
})
export type BusPublishInput = z.infer<typeof busPublishInputSchema>

export const busPublishResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: busErrorSchema }),
])
export type BusPublishResult = z.infer<typeof busPublishResultSchema>

export const busSubscribeInputSchema = z.object({
  featureId: z.string().optional(),
  subscriptionId: z.string().min(1),
  topic: z.string().min(1),
})
export type BusSubscribeInput = z.infer<typeof busSubscribeInputSchema>

export const busSubscribeResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: busErrorSchema }),
])
export type BusSubscribeResult = z.infer<typeof busSubscribeResultSchema>

export const busUnsubscribeInputSchema = z.object({
  featureId: z.string().optional(),
  subscriptionId: z.string().min(1),
})
export type BusUnsubscribeInput = z.infer<typeof busUnsubscribeInputSchema>

export const busEventSchema = z.object({
  subscriptionId: z.string(),
  topic: z.string(),
  payload: z.unknown(),
  meta: eventMetaSchema,
})
export type BusEventEnvelope = z.infer<typeof busEventSchema>

export const serviceCallInputSchema = z.object({
  featureId: z.string().optional(),
  callId: z.string().min(1),
  service: z.string().min(1),
  method: z.string().min(1),
  payload: z.unknown(),
  timeoutMs: z.number().int().positive().max(30_000).optional(),
  correlationId: z.string().optional(),
})
export type ServiceCallInput = z.infer<typeof serviceCallInputSchema>

export const serviceCallResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), value: z.unknown() }),
  z.object({ ok: z.literal(false), error: busErrorSchema }),
])
export type ServiceCallResult = z.infer<typeof serviceCallResultSchema>

export const serviceCancelInputSchema = z.object({
  featureId: z.string().optional(),
  callId: z.string().min(1),
})
export type ServiceCancelInput = z.infer<typeof serviceCancelInputSchema>

export const serviceDescribeInputSchema = z.object({
  featureId: z.string().optional(),
  service: z.string().min(1),
})
export type ServiceDescribeInput = z.infer<typeof serviceDescribeInputSchema>

export const serviceDescribeResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    available: z.boolean(),
    version: z.number().nullable(),
  }),
  z.object({ ok: z.literal(false), error: busErrorSchema }),
])
export type ServiceDescribeResult = z.infer<typeof serviceDescribeResultSchema>

export const kernelFeaturesSchema = z.object({
  features: z.array(featureStatusSchema),
})
export type KernelFeatures = z.infer<typeof kernelFeaturesSchema>

export const diagnosticEntrySchema = z.object({
  at: z.number(),
  kind: z.string(),
  source: z.string(),
  message: z.string(),
})
export type DiagnosticEntry = z.infer<typeof diagnosticEntrySchema>

export const topicInfoSchema = z.object({
  name: z.string(),
  subscribers: z.number().int().nonnegative(),
  retained: z.boolean(),
})
export type TopicInfo = z.infer<typeof topicInfoSchema>

export const serviceInfoSchema = z.object({
  name: z.string(),
  version: z.number(),
  available: z.boolean(),
})
export type ServiceInfo = z.infer<typeof serviceInfoSchema>

export const kernelDiagnosticsSchema = z.object({
  counters: z.record(z.string(), z.number()),
  entries: z.array(diagnosticEntrySchema),
  topics: z.array(topicInfoSchema),
  services: z.array(serviceInfoSchema),
})
export type KernelDiagnostics = z.infer<typeof kernelDiagnosticsSchema>

export const kernelOkSchema = z.object({ ok: z.literal(true) })
