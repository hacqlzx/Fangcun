/**
 * 连接诊断：adb 版本、设备原始输出、mDNS、Windows USB 观察与环境覆盖。
 * 用来区分「电脑没看到手机」与「看到了但 adb 没接上」两类问题。
 */

import type { PhoneDiagnostics } from '@fangcun/contracts'
import { readAdbVersion, runProcess } from './adb'

/** 判断一个 Windows USB 友好名是否像 Android 设备（含厂商与通用 USB 名称）。 */
const ANDROID_USB_NAME =
  /android|adb|mtp|ptp|phone|手机|huawei|honor|xiaomi|redmi|poco|oppo|vivo|iqoo|oneplus|samsung|meizu|魅族|realme|nubia|zte|lenovo|motorola|sony|google pixel/i

/**
 * 解析 PowerShell 输出的 USB 友好名 JSON。
 * `ConvertTo-Json` 在单条结果时会给字符串而不是数组，这里统一成数组。
 */
export function parseUsbDeviceNames(stdout: string): string[] {
  const trimmed = stdout.trim()
  if (trimmed === '') return []
  try {
    const parsed: unknown = JSON.parse(trimmed)
    const list = Array.isArray(parsed) ? parsed : [parsed]
    const names = list
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item !== '')
    return [...new Set(names.filter((name) => ANDROID_USB_NAME.test(name)))]
  } catch {
    // PowerShell 输出不是合法 JSON 时视为没有设备。
    return []
  }
}

/**
 * 枚举 Windows 当前识别到的 Android 相关 USB 设备。
 * 用来区分两种情况：电脑根本没看到手机（线/口问题），还是看到了但 adb 没接上（调试授权/驱动）。
 */
export async function probeWindowsUsbDevices(timeoutMs = 6000): Promise<string[]> {
  if (process.platform !== 'win32') return []
  const script = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    "$names = Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like 'USB\\VID_*' -and $_.FriendlyName } | Select-Object -ExpandProperty FriendlyName -Unique",
    'ConvertTo-Json -InputObject @($names) -Compress',
  ].join('; ')
  const result = await runProcess(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    timeoutMs,
  )
  if (result.code !== 0) return []
  return parseUsbDeviceNames(result.stdout)
}

/** 枚举会改变 adb 连接目标的环境变量，用于诊断「连到了别的 daemon」。 */
export function adbEnvOverrides(env: NodeJS.ProcessEnv): string[] {
  const overrides: string[] = []
  for (const name of ['ADB_SERVER_SOCKET', 'ANDROID_ADB_SERVER_PORT']) {
    const value = env[name]
    if (value !== undefined && value.trim() !== '') overrides.push(`${name}=${value.trim()}`)
  }
  return overrides
}

/**
 * 查询 5037 端口上监听的进程路径。
 * 返回空串表示没有 adb daemon 在监听；返回路径说明有另一个 adb 占着端口（例如旧版工具箱残留）。
 */
export async function probeAdbServerOwner(timeoutMs = 6000): Promise<string> {
  if (process.platform !== 'win32') return ''
  const script = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$conn = Get-NetTCPConnection -LocalPort 5037 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1',
    'if ($conn) { $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue; if ($proc) { $proc.Path } }',
  ].join('; ')
  const result = await runProcess(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    timeoutMs,
  )
  if (result.code !== 0) return ''
  return result.stdout.trim()
}

/** 汇总连接诊断：adb 版本、设备原始输出、mDNS、Windows USB 观察、daemon 归属与环境覆盖。 */
export async function collectPhoneDiagnostics(adbPath: string | null): Promise<PhoneDiagnostics> {
  const [adbVersion, devices, mdns, usbDevices] = await Promise.all([
    adbPath === null ? Promise.resolve('') : readAdbVersion(adbPath),
    adbPath === null ? Promise.resolve(null) : runProcess(adbPath, ['devices', '-l'], 8000),
    adbPath === null ? Promise.resolve(null) : runProcess(adbPath, ['mdns', 'services'], 5000),
    probeWindowsUsbDevices(),
  ])

  // daemon 只在 `adb devices` 之后才一定存在，放在后面查 5037 归属，避免读到空。
  const serverOwner = adbPath === null ? '' : await probeAdbServerOwner()

  const devicesError = [devices?.stderr.trim() ?? '', devices?.error ?? '']
    .filter((item) => item !== '')
    .join('\n')

  return {
    adbPath,
    adbVersion,
    devicesOutput: devices?.stdout.trim() ?? '',
    devicesError,
    mdnsOutput: mdns?.stdout.trim() ?? '',
    usbDevices,
    serverOwner,
    envOverrides: adbEnvOverrides(process.env),
  }
}
