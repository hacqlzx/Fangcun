/** 业务配置文件读写：统一落在 PersonalToolbox 配置目录，与 Electron 缓存分离。 */

import { join } from 'node:path'
import { readJsonFile, writeJsonFile } from './json-store'
import { configDir, configPath } from './paths'

/** 读取业务配置根目录下的单个文件。 */
export async function readConfig<T>(fileName: string, fallback: T): Promise<T> {
  return readJsonFile(configPath(fileName), fallback)
}

/** 原子写入业务配置根目录下的单个文件。 */
export async function writeConfig(fileName: string, value: unknown): Promise<void> {
  await writeJsonFile(configPath(fileName), value)
}

/** 读取业务配置根目录下带子目录的文件，例如 `PhoneControl/devices/<id>/video-settings.json`。 */
export async function readConfigAt<T>(relativePath: string, fallback: T): Promise<T> {
  return readJsonFile(join(configDir(), relativePath), fallback)
}

/** 原子写入业务配置根目录下带子目录的文件。 */
export async function writeConfigAt(relativePath: string, value: unknown): Promise<void> {
  await writeJsonFile(join(configDir(), relativePath), value)
}
