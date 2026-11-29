/** adb 子进程执行：统一超时、合并输出，不抛异常。 */

import { spawn } from 'node:child_process'
import {
  type ConnectAttempt,
  type MdnsEndpoint,
  parseConnectOutput,
  parseMdnsServices,
} from './wireless'

export interface CommandResult {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
  readonly timedOut: boolean
  readonly error: string | null
}

/** 统一的子进程执行：带超时、合并输出，不抛异常（由调用方判 code/error）。 */
export function runProcess(
  file: string,
  args: readonly string[],
  timeoutMs = 8000,
): Promise<CommandResult> {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false
    let child: ReturnType<typeof spawn>

    const finish = (code: number | null, error: string | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr, timedOut, error })
    }

    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
      finish(null, 'timeout')
    }, timeoutMs)

    try {
      child = spawn(file, [...args], { windowsHide: true })
    } catch (error) {
      finish(null, error instanceof Error ? error.message : String(error))
      return
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => finish(null, error.message))
    child.on('close', (code) => finish(code, null))
  })
}

/** `adb version` 第一行，用于连接诊断展示。 */
export async function readAdbVersion(adbPath: string, timeoutMs = 5000): Promise<string> {
  const result = await runProcess(adbPath, ['version'], timeoutMs)
  if (result.code !== 0) return ''
  const line = result.stdout
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.startsWith('Android Debug Bridge'))
  return line ?? ''
}

/**
 * 用户主动触发的「重启 ADB 服务」：结束本机 daemon 再拉起。
 * 只应在诊断面板里显式调用，不在应用启动/退出时自动执行。
 */
export async function restartAdbServer(adbPath: string): Promise<void> {
  await runProcess(adbPath, ['kill-server'], 5000)
  const result = await runProcess(adbPath, ['start-server'], 8000)
  if (result.error !== null || result.timedOut || result.code !== 0) {
    throw new Error(result.stderr.trim() || result.error || 'adb start-server failed')
  }
}

/** `adb mdns services`：只取无线调试服务，失败返回空列表（不影响 USB 发现）。 */
export async function listMdnsEndpoints(
  adbPath: string,
  timeoutMs = 5000,
): Promise<MdnsEndpoint[]> {
  const result = await runProcess(adbPath, ['mdns', 'services'], timeoutMs)
  if (result.error !== null || result.timedOut || result.code !== 0) return []
  return parseMdnsServices(result.stdout)
}

/** `adb connect <endpoint>`：成功与否看输出文案，不看退出码。 */
export async function connectAdb(
  adbPath: string,
  endpoint: string,
  timeoutMs = 5000,
): Promise<ConnectAttempt> {
  const result = await runProcess(adbPath, ['connect', endpoint], timeoutMs)
  if (result.error !== null || result.timedOut) {
    return { endpoint, connected: false, reason: result.error ?? 'timeout' }
  }
  return parseConnectOutput(endpoint, `${result.stdout}\n${result.stderr}`)
}
