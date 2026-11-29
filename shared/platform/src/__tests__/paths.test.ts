import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { getAppDataPath } = vi.hoisted(() => ({
  getAppDataPath: vi.fn(() => '/fallback'),
}))

vi.mock('electron', () => ({ app: { getPath: getAppDataPath } }))

import { configDir, dataDir, logDir, userDataDir } from '../paths'

afterEach(() => {
  vi.unstubAllEnvs()
  getAppDataPath.mockClear()
})

describe('平台路径', () => {
  it('业务配置沿用旧版 PersonalToolbox 目录', () => {
    vi.stubEnv('LOCALAPPDATA', '/local')
    expect(configDir()).toBe(join('/local', 'PersonalToolbox'))
  })

  it('Electron userData 与业务数据、日志分目录', () => {
    vi.stubEnv('LOCALAPPDATA', '/local')
    expect(dataDir()).toBe(join('/local', 'Fangcun'))
    expect(userDataDir()).toBe(join('/local', 'Fangcun', 'electron'))
    expect(logDir()).toBe(join('/local', 'Fangcun', 'logs'))
  })

  it('没有 LOCALAPPDATA 时回退到 appData', () => {
    vi.stubEnv('LOCALAPPDATA', undefined)
    expect(configDir()).toBe(join('/fallback', 'PersonalToolbox'))
    expect(getAppDataPath).toHaveBeenCalledWith('appData')
  })
})
