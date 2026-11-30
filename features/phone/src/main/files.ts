/**
 * 拖入文件传输：普通文件推到手机 Download 并触发媒体扫描，APK 直接安装。
 * 只在主进程执行 adb；路径在边界校验过存在性后才进入，单个文件失败不影响其余文件。
 */

import { stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { PhonePushFileResult } from '@fangcun/contracts'
import { runProcess } from './process'

/** 拖入的普通文件统一落到系统下载目录，手机自带的文件管理能直接看到。 */
export const DEVICE_UPLOAD_DIR = '/sdcard/Download'

/** 传输超时随文件大小放大：USB 2.0 或无线连接下大文件会远超固定超时。 */
function transferTimeoutMs(size: number): number {
  return Math.min(15 * 60_000, 60_000 + Math.ceil(size / (1024 * 1024)) * 2_000)
}

/**
 * 逐个推送文件：APK 走 `adb install -r` 直接安装，其余落在 Download 并通知媒体库。
 * 结果按输入顺序返回，调用方据此汇总提示。
 */
export async function pushFilesToDevice(
  adbPath: string,
  serial: string,
  paths: readonly string[],
  onProgress?: (index: number, total: number, name: string) => void,
): Promise<PhonePushFileResult[]> {
  // 目录不存在时 push 会失败；mkdir -p 幂等，失败交给逐个文件报错。
  await runProcess(adbPath, ['-s', serial, 'shell', 'mkdir', '-p', DEVICE_UPLOAD_DIR], 8000)
  const results: PhonePushFileResult[] = []
  for (const [index, path] of paths.entries()) {
    const name = basename(path)
    onProgress?.(index + 1, paths.length, name)
    results.push(await pushOne(adbPath, serial, path, name))
  }
  return results
}

async function pushOne(
  adbPath: string,
  serial: string,
  path: string,
  name: string,
): Promise<PhonePushFileResult> {
  let size: number
  try {
    const info = await stat(path)
    if (!info.isFile()) return { name, ok: false, message: '只能传输文件' }
    size = info.size
  } catch {
    return { name, ok: false, message: '文件不存在或无法读取' }
  }

  if (extname(name).toLowerCase() === '.apk') {
    const install = await runProcess(
      adbPath,
      ['-s', serial, 'install', '-r', path],
      Math.max(transferTimeoutMs(size), 180_000),
    )
    const output = `${install.stdout}\n${install.stderr}`.trim()
    if (install.code === 0 && /success/i.test(output)) return { name, ok: true, installed: true }
    if (install.timedOut) return { name, ok: false, message: '安装超时' }
    return { name, ok: false, message: output === '' ? '安装失败' : output }
  }

  const remote = `${DEVICE_UPLOAD_DIR}/${name}`
  const push = await runProcess(
    adbPath,
    ['-s', serial, 'push', path, remote],
    transferTimeoutMs(size),
  )
  if (push.error !== null || push.timedOut || push.code !== 0) {
    if (push.timedOut) return { name, ok: false, message: '传输超时' }
    const detail = push.stderr.trim() || push.error || ''
    return { name, ok: false, message: detail === '' ? '传输失败' : detail }
  }
  // Android 11+ 媒体库不会自动发现 adb 推入的文件，显式通知扫描一次，
  // 否则相册 / 音乐里要等系统自己重建索引才能看到。
  await runProcess(
    adbPath,
    [
      '-s',
      serial,
      'shell',
      'am',
      'broadcast',
      '-a',
      'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
      '-d',
      `file://${DEVICE_UPLOAD_DIR}/${encodeURIComponent(name)}`,
    ],
    8000,
  )
  return { name, ok: true }
}
