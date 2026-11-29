/** 应用路径解析：业务配置、Electron 数据、日志与打包资源分别定位。 */

import { join } from 'node:path'
import { app } from 'electron'

/**
 * 业务配置目录：沿用旧版 `%LOCALAPPDATA%\PersonalToolbox`，
 * 迁移期两版共用同一批连接、画质与设置文件。
 */
export function configDir(): string {
  const base = process.env.LOCALAPPDATA ?? app.getPath('appData')
  return join(base, 'PersonalToolbox')
}

/** 拼接业务配置根目录下的文件名。 */
export function configPath(fileName: string): string {
  return join(configDir(), fileName)
}

/** Electron 自己的缓存与日志，和业务配置分开，清缓存不误删用户设置。 */
export function dataDir(): string {
  const base = process.env.LOCALAPPDATA ?? app.getPath('appData')
  return join(base, 'Fangcun')
}

/**
 * Electron 的 userData：Chromium 缓存、GPUCache 与单实例标记。
 * 与业务配置（PersonalToolbox）和日志（Fangcun\logs）分开放，卸载时可整体清理。
 */
export function userDataDir(): string {
  return join(dataDir(), 'electron')
}

/** 主进程日志目录。 */
export function logDir(): string {
  return join(dataDir(), 'logs')
}

/** 打包后走 resources，开发态走仓库的 resources 目录。 */
export function resolveResource(...segments: string[]): string {
  const base = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
  return join(base, ...segments)
}
