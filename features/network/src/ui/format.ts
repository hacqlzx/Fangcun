/** 网络工具箱的展示文案与格式化：设备角色、延迟、时间与扫描耗时。 */

import type { NetworkDevice, NetworkDeviceRole } from '@fangcun/contracts'
import type { NetworkIconName } from './icons'

export const roleText: Record<NetworkDeviceRole, string> = {
  gateway: '网关',
  self: '本机',
  printer: '打印机',
  phone: '手机 / 平板',
  nas: 'NAS',
  computer: '电脑',
  server: '服务器',
  unknown: '设备',
}

const roleIcons: Record<NetworkDeviceRole, NetworkIconName> = {
  gateway: 'router',
  self: 'monitor',
  printer: 'printer',
  phone: 'phone',
  nas: 'database',
  computer: 'monitor',
  server: 'server',
  unknown: 'device',
}

export function roleIcon(role: NetworkDeviceRole): NetworkIconName {
  return roleIcons[role]
}

/** 优先显示反向解析的主机名；没有名称时用角色称呼兜底。 */
export function deviceTitle(device: NetworkDevice): string {
  if (device.hostname !== null) return device.hostname
  if (device.isGateway) return '默认网关'
  return roleText[device.role]
}

export function formatLatency(ms: number | null): string {
  return ms === null ? '—' : `${ms} ms`
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatTime(at: number): string {
  const date = new Date(at)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} 毫秒` : `${(ms / 1000).toFixed(1)} 秒`
}
