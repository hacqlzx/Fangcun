import { describe, expect, it } from 'vitest'
import { adbEnvOverrides, parseUsbDeviceNames } from '../diagnostics'

describe('parseUsbDeviceNames', () => {
  it('解析数组与单值，并只保留 Android 相关设备', () => {
    expect(parseUsbDeviceNames('["HUAWEI MTP Device","USB Composite Device"]')).toEqual([
      'HUAWEI MTP Device',
    ])
    expect(parseUsbDeviceNames('"Android Composite ADB Interface"')).toEqual([
      'Android Composite ADB Interface',
    ])
  })

  it('去重并忽略空白项', () => {
    expect(parseUsbDeviceNames('["小米手机 MTP","小米手机 MTP","  "]')).toEqual(['小米手机 MTP'])
  })

  it('空输出与坏 JSON 返回空数组', () => {
    expect(parseUsbDeviceNames('')).toEqual([])
    expect(parseUsbDeviceNames('not json')).toEqual([])
    expect(parseUsbDeviceNames('[]')).toEqual([])
  })
})

describe('adbEnvOverrides', () => {
  it('只报告会改变 adb 连接目标的环境变量', () => {
    expect(adbEnvOverrides({})).toEqual([])
    expect(adbEnvOverrides({ PATH: 'C:\\Windows' })).toEqual([])
    expect(
      adbEnvOverrides({ ADB_SERVER_SOCKET: 'tcp:5038', ANDROID_ADB_SERVER_PORT: ' 5039 ' }),
    ).toEqual(['ADB_SERVER_SOCKET=tcp:5038', 'ANDROID_ADB_SERVER_PORT=5039'])
    expect(adbEnvOverrides({ ADB_SERVER_SOCKET: '   ' })).toEqual([])
  })
})
