/**
 * 投屏运行时探测：优先随包资源，其次迁移期旧仓库，最后系统 PATH。
 * 只要求 adb 与 scrcpy-server，不再依赖 scrcpy.exe（视频由 WebCodecs 解码）。
 */

import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { PhoneRuntimeStatus } from '@fangcun/contracts'
import { resolveResource } from '@fangcun/platform'

/** 运行时探测只依赖这些注入点，便于单测不同安装布局。 */
export interface RuntimeProbe {
  readonly exists?: (path: string) => boolean
  readonly env?: NodeJS.ProcessEnv
  readonly appPath?: string
  readonly resourceDir?: string
}

const ADB_NAMES = ['adb.exe', 'adb']
const SERVER_NAMES = ['scrcpy-server', 'scrcpy-server.jar']

function firstExisting(
  candidates: readonly string[],
  exists: (path: string) => boolean,
): string | null {
  return candidates.find((candidate) => exists(candidate)) ?? null
}

function onPath(
  name: string,
  exists: (path: string) => boolean,
  env: NodeJS.ProcessEnv,
): string | null {
  const dirs = (env.PATH ?? env.Path ?? '').split(';').filter((dir) => dir !== '')
  for (const dir of dirs) {
    const candidate = join(dir, name)
    if (exists(candidate)) return candidate
  }
  return null
}

/** 从应用目录向上找旧仓库 vendor，仅用于迁移期开发回退。 */
function legacyVendorDirs(appPath: string): string[] {
  const dirs: string[] = []
  let current = appPath
  for (let depth = 0; depth < 6; depth += 1) {
    dirs.push(
      join(current, 'PersonalToolbox', 'features', 'PhoneControl', 'vendor', 'scrcpy', 'win-x64'),
    )
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  return dirs
}

function bundledDir(probe: RuntimeProbe): string[] {
  if (probe.resourceDir !== undefined) return [probe.resourceDir]
  const dirs: string[] = []
  try {
    dirs.push(resolveResource('android'))
  } catch {
    // 主进程未就绪（单测）时跳过。
  }
  return dirs
}

/**
 * 探测投屏运行时：优先随包资源，其次迁移期旧仓库，最后系统 PATH。
 * 只要求 adb 与 scrcpy-server；不再依赖 scrcpy.exe（视频由 WebCodecs 解码）。
 */
export function detectRuntime(probe: RuntimeProbe = {}): PhoneRuntimeStatus {
  const env = probe.env ?? process.env
  const exists = probe.exists ?? existsSync
  const appPath = probe.appPath ?? process.cwd()
  const bundled = bundledDir(probe)
  const vendors = legacyVendorDirs(appPath)

  const adbCandidates: string[] = []
  if (env.FCAN_PHONE_ADB !== undefined && env.FCAN_PHONE_ADB !== '') {
    adbCandidates.push(env.FCAN_PHONE_ADB)
  }
  if (env.PERSONALTOOLBOX_PHONE_RUNTIME !== undefined) {
    adbCandidates.push(join(env.PERSONALTOOLBOX_PHONE_RUNTIME, 'adb.exe'))
  }
  for (const dir of bundled) {
    for (const name of ADB_NAMES) adbCandidates.push(join(dir, name))
  }
  for (const dir of vendors) {
    for (const name of ADB_NAMES) adbCandidates.push(join(dir, name))
  }
  for (const name of ADB_NAMES) {
    const fromPath = onPath(name, exists, env)
    if (fromPath !== null) adbCandidates.push(fromPath)
  }
  const adbPath = firstExisting(adbCandidates, exists)

  const serverCandidates: string[] = []
  if (env.FCAN_SCRCPY_SERVER !== undefined && env.FCAN_SCRCPY_SERVER !== '') {
    serverCandidates.push(env.FCAN_SCRCPY_SERVER)
  }
  if (env.FCAN_SCRCPY_RUNTIME !== undefined && env.FCAN_SCRCPY_RUNTIME !== '') {
    for (const name of SERVER_NAMES) serverCandidates.push(join(env.FCAN_SCRCPY_RUNTIME, name))
  }
  for (const dir of bundled) {
    for (const name of SERVER_NAMES) serverCandidates.push(join(dir, name))
  }
  for (const dir of vendors) {
    for (const name of SERVER_NAMES) serverCandidates.push(join(dir, name))
  }
  const serverPath = firstExisting(serverCandidates, exists)

  let reason: string | undefined
  if (adbPath === null && serverPath === null) {
    reason = '未找到 adb 与 scrcpy-server，请重新构建或安装工具箱。'
  } else if (adbPath === null) {
    reason = '未找到 adb，请安装 Android platform-tools 后重启应用。'
  } else if (serverPath === null) {
    reason = '未找到 scrcpy-server，请重新构建或安装工具箱。'
  }

  return {
    android: adbPath !== null && serverPath !== null,
    harmony: false,
    adbPath,
    serverPath,
    ...(reason === undefined ? {} : { reason }),
  }
}
