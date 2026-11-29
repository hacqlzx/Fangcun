/** 设备端 scrcpy 服务、forward 与快捷操作。 */

import { type ChildProcess, spawn } from 'node:child_process'
import { runProcess } from './process'
import { SCRCPY_SERVER_VERSION } from './protocol'

/** 服务端 jar 在设备上的固定路径：随包资源只在启动时推送一次。 */
export const DEVICE_SERVER_PATH = '/data/local/tmp/fangcun-scrcpy-server.jar'

/** 把随包的 scrcpy-server 推到设备固定路径。 */
export async function pushServer(
  adbPath: string,
  serial: string,
  serverPath: string,
): Promise<void> {
  const result = await runProcess(
    adbPath,
    ['-s', serial, 'push', serverPath, DEVICE_SERVER_PATH],
    30_000,
  )
  if (result.error !== null || result.timedOut || result.code !== 0) {
    throw new Error(result.stderr.trim() || result.error || 'adb push failed')
  }
}

/** 建立本地端口到设备 socket 的 forward。 */
export async function addForward(
  adbPath: string,
  serial: string,
  port: number,
  socketName: string,
): Promise<void> {
  const result = await runProcess(
    adbPath,
    ['-s', serial, 'forward', `tcp:${port}`, `localabstract:${socketName}`],
    8000,
  )
  if (result.error !== null || result.timedOut || result.code !== 0) {
    throw new Error(result.stderr.trim() || result.error || 'adb forward failed')
  }
}

/** 移除 forward；清理阶段的失败可以忽略。 */
export async function removeForward(adbPath: string, serial: string, port: number): Promise<void> {
  await runProcess(adbPath, ['-s', serial, 'forward', '--remove', `tcp:${port}`], 5000)
}

/** 删除设备上的服务端 jar；会话结束后的清理动作。 */
export async function removeDeviceServer(adbPath: string, serial: string): Promise<void> {
  await runProcess(adbPath, ['-s', serial, 'shell', 'rm', '-f', DEVICE_SERVER_PATH], 5000)
}

export interface ServerProcess {
  readonly child: ChildProcess
  readonly logs: string[]
  readonly exited: Promise<number | null>
}

/**
 * 启动设备侧 scrcpy-server。
 * 注意：服务端会先打印 `INFO: Device:` 再建立 socket，调用方应等待该日志后再连接。
 */
export function startServerProcess(
  adbPath: string,
  serial: string,
  options: readonly string[],
): ServerProcess {
  const logs: string[] = []
  const child = spawn(
    adbPath,
    [
      '-s',
      serial,
      'shell',
      `CLASSPATH=${DEVICE_SERVER_PATH}`,
      'app_process',
      '/',
      'com.genymobile.scrcpy.Server',
      SCRCPY_SERVER_VERSION,
      ...options,
    ],
    { windowsHide: true },
  )

  const pushLog = (chunk: Buffer) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed === '') continue
      logs.push(trimmed)
      if (logs.length > 80) logs.shift()
    }
  }
  child.stdout?.on('data', pushLog)
  child.stderr?.on('data', pushLog)

  const exited = new Promise<number | null>((resolve) => {
    child.on('error', () => resolve(null))
    child.on('exit', (code) => resolve(code))
  })

  return { child, logs, exited }
}

/** 快捷操作：keyevent 直接落到设备，不依赖投屏会话。 */
export async function sendKeyevent(
  adbPath: string,
  serial: string,
  keycode: number,
  timeoutMs = 12_000,
): Promise<void> {
  const result = await runProcess(
    adbPath,
    ['-s', serial, 'shell', 'input', 'keyevent', String(keycode)],
    timeoutMs,
  )
  if (result.error !== null || result.timedOut) {
    throw new Error(result.error ?? 'timeout')
  }
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || 'adb shell input keyevent failed')
  }
}

/** 点亮并解锁屏幕；wake 快捷操作走这里。 */
export async function wakeDevice(adbPath: string, serial: string): Promise<void> {
  await sendKeyevent(adbPath, serial, 224)
  await runProcess(adbPath, ['-s', serial, 'shell', 'wm', 'dismiss-keyguard'], 8000)
}

/** 只结束本应用启动的服务端（按 scid 唯一匹配），不触碰其他 scrcpy 实例。 */
export async function killRemoteServer(
  adbPath: string,
  serial: string,
  scidHex: string,
): Promise<void> {
  await runProcess(adbPath, ['-s', serial, 'shell', 'pkill', '-f', `scid=${scidHex}`], 5000)
}
