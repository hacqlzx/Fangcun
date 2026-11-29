import { describe, expect, it } from 'vitest'
import { detectRuntime } from '../runtime'

function probeWith(
  files: readonly string[],
  env: NodeJS.ProcessEnv = {},
  extra: { appPath?: string; resourceDir?: string } = {},
) {
  return detectRuntime({
    appPath: extra.appPath ?? 'D:/Code/Projects/Fangcun/apps/desktop',
    ...(extra.resourceDir === undefined ? {} : { resourceDir: extra.resourceDir }),
    env: { PATH: '', ...env },
    exists: (path) =>
      files.some((file) => path.replaceAll('\\', '/').endsWith(file.replaceAll('\\', '/'))),
  })
}

describe('detectRuntime', () => {
  it('只有 adb、没有 scrcpy-server 时：发现可用但投屏不可用，并给出原因', () => {
    const status = probeWith(['platform-tools/adb.exe'], {
      PATH: 'C:/Users/x/AppData/Local/Android/Sdk/platform-tools',
    })
    expect(status.adbPath).toContain('adb.exe')
    expect(status.serverPath).toBeNull()
    expect(status.android).toBe(false)
    expect(status.reason).toContain('scrcpy-server')
  })

  it('环境变量指向完整运行时即就绪（不再要求 scrcpy.exe）', () => {
    const status = probeWith(['runtime/adb.exe', 'runtime/scrcpy-server'], {
      FCAN_PHONE_ADB: 'X:/runtime/adb.exe',
      FCAN_SCRCPY_RUNTIME: 'X:/runtime',
    })
    expect(status.android).toBe(true)
    expect(status.serverPath).toContain('scrcpy-server')
  })

  it('随包 resources/android 优先命中', () => {
    const status = probeWith(
      ['resources/android/adb.exe', 'resources/android/scrcpy-server'],
      {},
      {
        resourceDir: 'D:/Code/Projects/Fangcun/apps/desktop/resources/android',
      },
    )
    expect(status.android).toBe(true)
    expect(status.adbPath).toContain('resources')
  })

  it('迁移期可从旧仓库 vendor 目录找到运行时', () => {
    const status = probeWith([
      'PersonalToolbox/features/PhoneControl/vendor/scrcpy/win-x64/adb.exe',
      'PersonalToolbox/features/PhoneControl/vendor/scrcpy/win-x64/scrcpy-server',
    ])
    expect(status.android).toBe(true)
  })

  it('鸿蒙运行时明确标记为不可用（一期只做 Android）', () => {
    const status = probeWith([])
    expect(status.harmony).toBe(false)
  })
})
