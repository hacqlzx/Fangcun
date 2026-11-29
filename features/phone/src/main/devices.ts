/** adb 设备输出解析、列表组装与 USB / 无线端点去重。 */

import type { PhoneDevice, PhoneDeviceState } from '@fangcun/contracts'
import { runProcess } from './process'

export interface RawAdbDevice {
  readonly serial: string
  readonly state: PhoneDeviceState
  readonly model: string
}

const KNOWN_STATES = new Set([
  'device',
  'unauthorized',
  'authorizing',
  'connecting',
  'offline',
  'bootloader',
  'recovery',
  'sideload',
  'host',
  'disconnected',
])

/**
 * 解析一行设备状态。`adb devices` 的 `no permissions (…)` 是多词状态，
 * 需要单独识别；未知状态只要带 `usb:` / `transport_id:` 字段也保留，
 * 宁可显示「未知状态」也不能让已连接的手机从列表里消失。
 */
function parseState(tokens: readonly string[]): PhoneDeviceState | null {
  const state = tokens[1]
  if (state === undefined) return null
  if (state === 'no' && tokens[2]?.startsWith('permissions') === true) return 'no-permissions'
  if (KNOWN_STATES.has(state)) return state as PhoneDeviceState
  const looksLikeDevice = tokens.some(
    (token) => token.startsWith('usb:') || token.startsWith('transport_id:'),
  )
  return looksLikeDevice ? 'unknown' : null
}

/** 解析 `adb devices -l`：忽略表头、`*` 噪声行与空行。 */
export function parseAdbDevices(output: string): RawAdbDevice[] {
  const devices: RawAdbDevice[] = []
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('List of devices') || trimmed.startsWith('*')) {
      continue
    }
    const tokens = trimmed.split(/\s+/)
    const serial = tokens[0]
    const state = parseState(tokens)
    if (serial === undefined || state === null) continue

    let model = ''
    for (const token of tokens.slice(2)) {
      const [key, value] = token.split(':')
      if (key === 'model' && value !== undefined) model = value.replace(/_/g, ' ')
    }
    devices.push({ serial, state, model })
  }
  return devices
}

/** `adb shell getprop` 输出 → 键值表。 */
export function parseGetProp(output: string): Record<string, string> {
  const props: Record<string, string> = {}
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\[([^\]]+)\]:\s*\[(.*)\]$/)
    if (match === null) continue
    const key = match[1]
    const value = match[2]
    if (key !== undefined && value !== undefined) props[key] = value
  }
  return props
}

const FRIENDLY_NAME_KEYS = [
  'ro.product.device_name',
  'ro.product.bluetooth_name',
  'ro.config.marketing_name',
  'ro.product.marketname',
  'ro.product.model',
]

/** 友好名优先；都缺时回退 `adb devices -l` 的型号，再回退序列号。 */
export function pickFriendlyName(
  props: Record<string, string>,
  fallbackModel: string,
  serial: string,
): string {
  for (const key of FRIENDLY_NAME_KEYS) {
    const value = props[key]
    if (value !== undefined && value.trim() !== '') return value.trim()
  }
  if (fallbackModel !== '') return fallbackModel
  return serial
}

const STATE_LABELS: Record<PhoneDeviceState, string> = {
  device: '在线',
  unauthorized: '未授权',
  authorizing: '等待授权',
  connecting: '连接中',
  'no-permissions': '无权限',
  offline: '离线',
  bootloader: '引导模式',
  recovery: '恢复模式',
  sideload: '侧载',
  host: '主机',
  disconnected: '已断开',
  unknown: '未知状态',
}

function connectionTypeOf(serial: string): 'usb' | 'wifi' {
  return serial.includes(':') ? 'wifi' : 'usb'
}

/**
 * 硬件序列号：USB 序列号与 `adb connect` 的无线端点指向同一台手机时，
 * `ro.serialno` 相同，作为设备列表去重的物理身份。
 */
export function pickHardwareId(props: Record<string, string>): string {
  for (const key of ['ro.serialno', 'ro.boot.serialno']) {
    const value = props[key]?.trim()
    if (value !== undefined && value !== '' && value !== 'unknown') return value
  }
  return ''
}

/** 组装渲染侧设备项：显示名、连接方式与是否可操作。 */
export function toPhoneDevice(
  raw: RawAdbDevice,
  friendlyName: string,
  hardwareId = '',
): PhoneDevice {
  const state = raw.state
  const ready = state === 'device'
  const connectionType = connectionTypeOf(raw.serial)
  const model = friendlyName === '' ? raw.serial : friendlyName
  // USB 端点的硬件序列号就是 serial；未授权时拿不到 getprop，也先记下来，
  // 这样同一台手机的无线端点仍能与它合并成一条。
  const physicalId = hardwareId === '' && connectionType === 'usb' ? raw.serial : hardwareId
  return {
    serial: raw.serial,
    state,
    model,
    backend: 'android',
    connectionType,
    isReady: ready,
    hardwareId: physicalId,
    displayName: `${model} · ${connectionType === 'usb' ? 'USB' : 'Wi-Fi'} · ${STATE_LABELS[state]}`,
  }
}

export interface ListDevicesOptions {
  readonly adbPath: string
  readonly timeoutMs?: number
  readonly withFriendlyName?: boolean
  /** 友好名缓存：命中就不再逐台 getprop；未命中时查询并写回。 */
  readonly friendlyNames?: Map<string, string>
  /** 硬件序列号缓存，与友好名一起读写。 */
  readonly hardwareIds?: Map<string, string>
}

/** adb 把 daemon 启动提示也写到 stderr；只有真正的 error 行才算失败。 */
export function pickAdbError(stderr: string): string | null {
  for (const line of stderr.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('*')) continue
    if (/^(adb: )?error:/i.test(trimmed)) return trimmed
    if (/cannot|failed|not found/i.test(trimmed)) return trimmed
  }
  return null
}

/**
 * 读取 adb 设备列表；友好名按设备单独 `getprop`（调用方负责缓存）。
 *
 * 冷启动或旧 daemon 版本不一致时，第一次 `adb devices` 可能失败或返回空列表；
 * 这里先 `start-server` 再重试一次，仍为空且 stderr 有错误时把原始错误抛给页面，
 * 避免「连了手机却只看到空态」的静默失败。
 */
export async function listAdbDevices(options: ListDevicesOptions): Promise<PhoneDevice[]> {
  const timeoutMs = options.timeoutMs ?? 8000
  let result = await runProcess(options.adbPath, ['devices', '-l'], timeoutMs)
  if (result.error !== null || result.timedOut || result.code !== 0) {
    await runProcess(options.adbPath, ['start-server'], Math.min(timeoutMs, 8000))
    result = await runProcess(options.adbPath, ['devices', '-l'], timeoutMs)
  }
  if (result.error !== null || result.timedOut || result.code !== 0) {
    const stderr = result.stderr.trim()
    const detail =
      pickAdbError(result.stderr) ??
      (stderr !== '' ? stderr : null) ??
      (result.error !== null && result.error !== '' ? result.error : null) ??
      'adb devices failed'
    throw new Error(detail)
  }
  const raws = parseAdbDevices(result.stdout)
  if (raws.length === 0) {
    const detail = pickAdbError(result.stderr)
    if (detail !== null) throw new Error(detail)
  }
  const devices: PhoneDevice[] = []
  for (const raw of raws) {
    let friendlyName = raw.model
    // 离线 / 未授权的端点不再 getprop，但沿用缓存里的硬件序列号，
    // 这样无线端点掉线后仍能和 USB 合并成一条。
    let hardwareId = options.hardwareIds?.get(raw.serial) ?? ''
    // 未授权/离线的设备不查询 getprop：命令会等到超时，拖慢 3 秒轮询。
    if (options.withFriendlyName !== false && raw.state === 'device') {
      const cachedName = options.friendlyNames?.get(raw.serial)
      const cachedHardware = options.hardwareIds?.get(raw.serial)
      if (
        cachedName !== undefined &&
        (options.hardwareIds === undefined || cachedHardware !== undefined)
      ) {
        friendlyName = cachedName
        hardwareId = cachedHardware ?? ''
      } else {
        const props = await readProps(options.adbPath, raw.serial, options.timeoutMs)
        friendlyName = pickFriendlyName(props, raw.model, raw.serial)
        hardwareId = pickHardwareId(props)
        options.friendlyNames?.set(raw.serial, friendlyName)
        options.hardwareIds?.set(raw.serial, hardwareId)
      }
    }
    devices.push(toPhoneDevice(raw, friendlyName, hardwareId))
  }
  return devices
}

/** 读取单台设备的 getprop；失败返回空表，由调用方回退。 */
export async function readProps(
  adbPath: string,
  serial: string,
  timeoutMs = 4000,
): Promise<Record<string, string>> {
  const result = await runProcess(adbPath, ['-s', serial, 'shell', 'getprop'], timeoutMs)
  if (result.code !== 0) return {}
  return parseGetProp(result.stdout)
}

const BACKEND_ORDER: Record<PhoneDevice['backend'], number> = { android: 0, harmony: 1 }
const CONNECTION_ORDER: Record<PhoneDevice['connectionType'], number> = {
  usb: 0,
  hdc: 1,
  wifi: 2,
}

export interface SortPhoneDevicesOptions {
  /** 已有会话的序列号：合并 USB / Wi-Fi 端点时优先保留，避免投屏中的设备被隐藏。 */
  readonly preferredSerials?: ReadonlySet<string> | undefined
}

/** 物理身份：同一台手机的 USB 序列号与无线端点共用一个硬件序列号。 */
function physicalKeyOf(device: PhoneDevice): string {
  return `${device.backend}:${device.hardwareId === '' ? device.serial : device.hardwareId}`
}

/**
 * 端点优先级：投屏中的端点 > 连接方式（USB → HDC → Wi-Fi）> 就绪 > 已断开。
 * 同一台手机都空闲时只展示 USB；正在投屏的无线端点仍保留，避免会话从列表消失。
 */
function endpointRank(device: PhoneDevice, preferred: ReadonlySet<string> | undefined): number {
  const stale = device.state === 'disconnected' ? 1 : 0
  const session = preferred?.has(device.serial) === true ? 0 : 1
  const ready = device.isReady ? 0 : 1
  return stale * 1000 + session * 100 + CONNECTION_ORDER[device.connectionType] * 10 + ready
}

/**
 * 设备列表排序与去重：同一台手机同时有 USB 与无线端点时只留一条，
 * 空闲时 USB 优先；正在投屏的端点保留，避免会话从列表消失。
 * 再按后端分组 → 型号 → 连接方式 → 序列号排序。
 */
export function sortPhoneDevices(
  devices: readonly PhoneDevice[],
  options: SortPhoneDevicesOptions = {},
): PhoneDevice[] {
  const chosen = new Map<string, PhoneDevice>()
  for (const device of devices) {
    const key = physicalKeyOf(device)
    const current = chosen.get(key)
    if (
      current === undefined ||
      endpointRank(device, options.preferredSerials) <
        endpointRank(current, options.preferredSerials)
    ) {
      chosen.set(key, device)
    }
  }
  return [...chosen.values()].sort((left, right) => {
    const backend = BACKEND_ORDER[left.backend] - BACKEND_ORDER[right.backend]
    if (backend !== 0) return backend
    const model = left.model.localeCompare(right.model, 'zh-Hans-CN')
    if (model !== 0) return model
    if (left.connectionType !== right.connectionType) {
      return CONNECTION_ORDER[left.connectionType] - CONNECTION_ORDER[right.connectionType]
    }
    return left.serial.localeCompare(right.serial)
  })
}

/**
 * 合并已断开设备：只要这台设备开过投屏（panelSerials），从 adb 列表消失后
 * 仍保留一条「已断开」，重新出现时自动恢复真实状态。
 */
export function withDisconnectedDevices(
  discovered: readonly PhoneDevice[],
  known: ReadonlyMap<string, PhoneDevice>,
  panelSerials: ReadonlySet<string>,
  preferredSerials?: ReadonlySet<string>,
): PhoneDevice[] {
  const merged = new Map(discovered.map((device) => [device.serial, device]))
  for (const serial of panelSerials) {
    if (merged.has(serial)) continue
    const device = known.get(serial)
    if (device === undefined) continue
    merged.set(serial, {
      ...device,
      state: 'disconnected',
      isReady: false,
      displayName: `${device.model} · ${device.connectionType === 'usb' ? 'USB' : 'Wi-Fi'} · 已断开`,
    })
  }
  return sortPhoneDevices([...merged.values()], { preferredSerials })
}
