/**
 * 应用壳设置：开机启动直接读写系统登录项，不另存本地副本，
 * 用户在 Windows 设置里改过启动项后界面仍显示真实状态。
 */

import type { AppSettings } from '@fangcun/contracts'
import { app } from 'electron'

/**
 * 登录项参数：打包后默认指向 exe 自身；
 * 开发态可执行文件是 electron.exe，必须显式带上应用目录，否则开机只会拉起一个空壳。
 */
function loginItemOptions(): { path?: string; args?: string[] } {
  if (app.isPackaged) return {}
  return { path: process.execPath, args: [`"${app.getAppPath()}"`] }
}

/** 读取当前登录项状态。 */
export function readAppSettings(): AppSettings {
  return { launchAtLogin: app.getLoginItemSettings(loginItemOptions()).openAtLogin }
}

/** 写入登录项状态，并返回系统实际接受的值。 */
export function writeAppSettings(next: AppSettings): AppSettings {
  app.setLoginItemSettings({ ...loginItemOptions(), openAtLogin: next.launchAtLogin })
  return readAppSettings()
}
