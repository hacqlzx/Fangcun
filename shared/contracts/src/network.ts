/**
 * 网络工具箱契约：本机网卡信息、局域网设备扫描与 Ping 结果。
 * 探测全部在主进程完成，渲染层只拿纯数据；不包含凭据或原始命令输出。
 */

import { z } from 'zod'

/** 网络工具箱通道；主进程与渲染进程共用，避免字符串漂移。 */
export const networkChannels = {
  info: 'network:info',
  scan: 'network:scan',
  pingStart: 'network:ping:start',
  pingCancel: 'network:ping:cancel',
  pingEvent: 'network:ping:event',
} as const

export const networkErrorCodeSchema = z.enum([
  'NO_INTERFACE',
  'SUBNET_TOO_LARGE',
  'SCAN_FAILED',
  'PING_BUSY',
  'PING_INVALID_TARGET',
  'PING_UNAVAILABLE',
  'PING_NOT_RUNNING',
  'PING_FAILED',
])
export type NetworkErrorCode = z.infer<typeof networkErrorCodeSchema>

export const networkErrorText: Record<NetworkErrorCode, string> = {
  NO_INTERFACE: '没有找到可扫描的局域网网卡，请先连接 Wi-Fi 或网线。',
  SUBNET_TOO_LARGE: '网段过大，暂时只支持扫描 1024 台以内主机的局域网。',
  SCAN_FAILED: '局域网扫描未完成，请稍后重试。',
  PING_BUSY: '已有 Ping 正在进行，请先停止。',
  PING_INVALID_TARGET: '目标地址不合法，请输入域名或 IPv4 地址。',
  PING_UNAVAILABLE: '找不到系统 ping 命令，无法发起 Ping。',
  PING_NOT_RUNNING: '当前没有正在进行的 Ping。',
  PING_FAILED: 'Ping 未能完成，请稍后重试。',
}

export const networkErrorSchema = z.object({
  code: networkErrorCodeSchema,
  message: z.string(),
  detail: z.string().optional(),
})
export type NetworkError = z.infer<typeof networkErrorSchema>

export const networkInterfaceInfoSchema = z.object({
  name: z.string(),
  address: z.string(),
  netmask: z.string(),
  /** 网卡物理地址；系统不提供时为 null。 */
  mac: z.string().nullable(),
  prefixLength: z.number().int().min(0).max(32),
  /** 可扫描的主机数（去掉网络地址与广播地址）。 */
  hostCount: z.number().int().nonnegative(),
  /** Wi-Fi / 以太网且非虚拟网卡时为 true。 */
  preferred: z.boolean(),
})
export type NetworkInterfaceInfo = z.infer<typeof networkInterfaceInfoSchema>

export const networkInfoSchema = z.object({
  hostname: z.string(),
  interfaces: z.array(networkInterfaceInfoSchema),
  /** 默认路由网关；读取失败时为 null。 */
  gateway: z.string().nullable(),
  /** 默认路由所在的本机地址；读取失败时为 null。 */
  defaultAddress: z.string().nullable(),
})
export type NetworkInfo = z.infer<typeof networkInfoSchema>

export const networkDeviceRoleSchema = z.enum([
  'gateway',
  'self',
  'printer',
  'phone',
  'nas',
  'computer',
  'server',
  'unknown',
])
export type NetworkDeviceRole = z.infer<typeof networkDeviceRoleSchema>

export const networkDeviceSchema = z.object({
  ip: z.string(),
  mac: z.string().nullable(),
  hostname: z.string().nullable(),
  /** 最小可达耗时；仅 ARP 邻居表命中、TCP 无响应时为 null。 */
  latencyMs: z.number().nonnegative().nullable(),
  openPorts: z.array(z.number().int().min(1).max(65535)),
  role: networkDeviceRoleSchema,
  isSelf: z.boolean(),
  isGateway: z.boolean(),
})
export type NetworkDevice = z.infer<typeof networkDeviceSchema>

export const networkScanInputSchema = z.object({
  /** 指定要扫描的本机地址（网卡按其地址唯一）；null 表示使用默认网卡。 */
  address: z.string().min(1).nullable(),
})
export type NetworkScanInput = z.infer<typeof networkScanInputSchema>

export const networkScanResultSchema = z.object({
  interface: networkInterfaceInfoSchema,
  scannedAt: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  hostCount: z.number().int().nonnegative(),
  devices: z.array(networkDeviceSchema),
})
export type NetworkScanResult = z.infer<typeof networkScanResultSchema>

export const networkScanOutcomeSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), value: networkScanResultSchema }),
  z.object({ ok: z.literal(false), error: networkErrorSchema }),
])
export type NetworkScanOutcome = z.infer<typeof networkScanOutcomeSchema>

/** 构造失败结果；文案按错误码取，detail 只补充上下文。 */
export function networkErrorResult(
  code: NetworkErrorCode,
  detail?: string,
): { readonly ok: false; readonly error: NetworkError } {
  return {
    ok: false,
    error: { code, message: networkErrorText[code], ...(detail === undefined ? {} : { detail }) },
  }
}

/** 构造扫描失败结果。 */
export function networkFail(code: NetworkErrorCode, detail?: string): NetworkScanOutcome {
  return networkErrorResult(code, detail)
}

export const networkVoidOutcomeSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: networkErrorSchema }),
])
export type NetworkVoidOutcome = z.infer<typeof networkVoidOutcomeSchema>

export const networkPingAttemptStatusSchema = z.enum(['reply', 'timeout', 'unreachable', 'error'])
export type NetworkPingAttemptStatus = z.infer<typeof networkPingAttemptStatusSchema>

export const networkPingAttemptSchema = z.object({
  seq: z.number().int().positive(),
  status: networkPingAttemptStatusSchema,
  address: z.string().nullable(),
  latencyMs: z.number().nonnegative().nullable(),
  ttl: z.number().int().nonnegative().nullable(),
})
export type NetworkPingAttempt = z.infer<typeof networkPingAttemptSchema>

export const networkPingSummarySchema = z.object({
  sent: z.number().int().nonnegative(),
  received: z.number().int().nonnegative(),
  lost: z.number().int().nonnegative(),
  lossPercent: z.number().min(0).max(100),
  minMs: z.number().nonnegative().nullable(),
  avgMs: z.number().nonnegative().nullable(),
  maxMs: z.number().nonnegative().nullable(),
})
export type NetworkPingSummary = z.infer<typeof networkPingSummarySchema>

export const networkPingInputSchema = z.object({
  /** 渲染侧生成，用于把事件精确投递到本次运行。 */
  runId: z.string().min(8).max(64),
  target: z.string().trim().min(1).max(255),
  count: z.number().int().min(1).max(32),
  intervalMs: z.number().int().min(200).max(5000),
  packetSize: z.number().int().min(8).max(1400),
  timeoutMs: z.number().int().min(200).max(10000),
})
export type NetworkPingInput = z.infer<typeof networkPingInputSchema>

export const networkPingRunSchema = z.object({
  runId: z.string().min(1),
  target: z.string().min(1),
})
export type NetworkPingRun = z.infer<typeof networkPingRunSchema>

export const networkPingStartOutcomeSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), value: networkPingRunSchema }),
  z.object({ ok: z.literal(false), error: networkErrorSchema }),
])
export type NetworkPingStartOutcome = z.infer<typeof networkPingStartOutcomeSchema>

export const networkPingCancelInputSchema = z.object({
  runId: z.string().min(1),
})
export type NetworkPingCancelInput = z.infer<typeof networkPingCancelInputSchema>

export const networkPingEventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('attempt'),
    runId: z.string().min(1),
    attempt: networkPingAttemptSchema,
  }),
  z.object({
    kind: z.literal('done'),
    runId: z.string().min(1),
    target: z.string().min(1),
    resolvedAddress: z.string().nullable(),
    summary: networkPingSummarySchema,
    durationMs: z.number().int().nonnegative(),
    cancelled: z.boolean(),
  }),
  z.object({
    kind: z.literal('error'),
    runId: z.string().min(1),
    error: networkErrorSchema,
  }),
])
export type NetworkPingEvent = z.infer<typeof networkPingEventSchema>
