import type { PhoneDevice } from '@fangcun/contracts'
import { phoneDevicesSchema } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  parseAdbDevices,
  parseGetProp,
  pickAdbError,
  pickFriendlyName,
  pickHardwareId,
  sortPhoneDevices,
  toPhoneDevice,
  withDisconnectedDevices,
} from '../adb'

describe('parseAdbDevices', () => {
  it('解析状态与型号，忽略表头、噪声与空行', () => {
    const output = [
      'List of devices attached',
      '87GYD23516203731       device product:DBY2-W00 model:DBY2_W00 device:HWDBY2 transport_id:1',
      '192.168.1.40:5555      device product:foo model:Pixel_7 transport_id:2',
      'R58M1234               unauthorized',
      '* daemon not running; starting now at tcp:5037',
      '',
    ].join('\r\n')

    const devices = parseAdbDevices(output)
    expect(devices).toHaveLength(3)
    expect(devices[0]).toEqual({
      serial: '87GYD23516203731',
      state: 'device',
      model: 'DBY2 W00',
    })
    expect(devices[1]?.model).toBe('Pixel 7')
    expect(devices[2]?.state).toBe('unauthorized')
  })

  it('空输出返回空列表，不报错', () => {
    expect(parseAdbDevices('List of devices attached\n\n')).toEqual([])
  })

  it('保留 no permissions / authorizing / 未知状态，连了手机不能从列表里消失', () => {
    const output = [
      'List of devices attached',
      'R58M1234\tno permissions (user in plugdev group); see [http://developer.android.com/tools/device.html]',
      'R59M5678\tauthorizing usb:1-2 transport_id:3',
      'R60M9012\tbootloader',
      'R61M3456\tweird_state usb:1-3 transport_id:4',
    ].join('\n')
    expect(parseAdbDevices(output).map((item) => [item.serial, item.state])).toEqual([
      ['R58M1234', 'no-permissions'],
      ['R59M5678', 'authorizing'],
      ['R60M9012', 'bootloader'],
      ['R61M3456', 'unknown'],
    ])
  })

  it('不把 adb 的提示行当成设备', () => {
    const output = [
      'List of devices attached',
      "adb server version (41) doesn't match this client (40); killing...",
      'adb: error: failed to get feature set',
      'R58M1234\tdevice usb:1-1 transport_id:2',
    ].join('\n')
    expect(parseAdbDevices(output).map((item) => item.serial)).toEqual(['R58M1234'])
  })
})

describe('pickAdbError', () => {
  it('daemon 启动提示不算错误', () => {
    expect(
      pickAdbError('* daemon not running; starting now at tcp:5037\n* daemon started successfully'),
    ).toBeNull()
  })

  it('真正的错误行取出来交给页面', () => {
    expect(
      pickAdbError(
        '* daemon not running; starting now at tcp:5037\nadb: error: failed to get feature set: no devices/emulators found',
      ),
    ).toContain('no devices/emulators found')
    expect(
      pickAdbError(
        'error: could not install *smartsocket* listener: cannot bind to 127.0.0.1:5037',
      ),
    ).toContain('cannot bind')
  })
})

describe('parseGetProp 与友好名', () => {
  const props = parseGetProp(
    [
      '[ro.product.model]: [DBY2-W00]',
      '[ro.config.marketing_name]: [HUAWEI MatePad Air]',
      'garbage',
    ].join('\n'),
  )

  it('解析键值表', () => {
    expect(props['ro.product.model']).toBe('DBY2-W00')
    expect(props['ro.config.marketing_name']).toBe('HUAWEI MatePad Air')
  })

  it('友好名按优先级取 marketing_name', () => {
    expect(pickFriendlyName(props, 'DBY2 W00', '87GY')).toBe('HUAWEI MatePad Air')
  })

  it('没有友好名时回退型号，再回退序列号', () => {
    expect(pickFriendlyName({ 'ro.product.model': 'DBY2-W00' }, '', '87GY')).toBe('DBY2-W00')
    expect(pickFriendlyName({}, '', '87GY')).toBe('87GY')
  })

  it('硬件序列号取 ro.serialno，缺失或 unknown 时回退 ro.boot.serialno', () => {
    expect(pickHardwareId({ 'ro.serialno': '87GYD23516203731' })).toBe('87GYD23516203731')
    expect(pickHardwareId({ 'ro.serialno': 'unknown', 'ro.boot.serialno': 'R58M1234' })).toBe(
      'R58M1234',
    )
    expect(pickHardwareId({})).toBe('')
  })
})

describe('toPhoneDevice', () => {
  it('在线设备可用，显示名不含序列号', () => {
    const device = toPhoneDevice(
      { serial: '87GY', state: 'device', model: 'DBY2 W00' },
      'HUAWEI MatePad Air',
    )
    expect(device.isReady).toBe(true)
    expect(device.displayName).toBe('HUAWEI MatePad Air · USB · 在线')
    expect(device.displayName).not.toContain('87GY')
  })

  it('Wi-Fi 序列号含端口；未授权设备不可用', () => {
    const wifi = toPhoneDevice(
      { serial: '192.168.1.40:5555', state: 'device', model: 'Pixel' },
      'Pixel',
    )
    expect(wifi.connectionType).toBe('wifi')

    const unauthorized = toPhoneDevice({ serial: 'R58', state: 'unauthorized', model: '' }, 'R58')
    expect(unauthorized.isReady).toBe(false)
    expect(unauthorized.displayName).toContain('未授权')
    // USB 未授权时拿不到 getprop，也先用 serial 作为物理身份，便于和无线端点合并。
    expect(unauthorized.hardwareId).toBe('R58')
  })

  it('带上硬件序列号，供列表合并 USB / 无线端点', () => {
    const device = toPhoneDevice({ serial: 'R58', state: 'device', model: 'Pixel' }, 'Pixel', 'R58')
    expect(device.hardwareId).toBe('R58')
  })
})

function device(
  serial: string,
  model: string,
  backend: PhoneDevice['backend'] = 'android',
  hardwareId = '',
): PhoneDevice {
  const connectionType = serial.includes(':') ? 'wifi' : 'usb'
  return {
    serial,
    state: 'device' as const,
    model,
    backend,
    connectionType: connectionType as PhoneDevice['connectionType'],
    isReady: true,
    hardwareId,
    displayName: `${model} · ${connectionType === 'usb' ? 'USB' : 'Wi-Fi'} · 在线`,
  }
}

describe('phoneDeviceSchema', () => {
  it('缺少 hardwareId 的旧载荷补空串，不因整批校验失败而让列表为空', () => {
    const parsed = phoneDevicesSchema.parse([
      {
        serial: 'R58',
        state: 'device',
        model: 'Pixel',
        backend: 'android',
        connectionType: 'usb',
        isReady: true,
        displayName: 'Pixel · USB · 在线',
      },
    ])
    expect(parsed[0]?.hardwareId).toBe('')
  })
})

describe('sortPhoneDevices', () => {
  it('同序列号去重；后端分组；同型号 USB 优先；再按型号与序列号', () => {
    const sorted = sortPhoneDevices([
      device('192.168.1.9:5555', 'Pixel'),
      device('R58', 'Pixel'),
      device('H1', 'MatePad', 'harmony'),
      device('R58', 'Pixel'),
      device('A2', 'Alpha'),
    ])
    expect(sorted.map((item) => item.serial)).toEqual(['A2', 'R58', '192.168.1.9:5555', 'H1'])
  })

  it('同一台手机的 USB 与无线端点只留一条，USB 优先', () => {
    const sorted = sortPhoneDevices([
      device('192.168.1.9:5555', 'Pixel', 'android', 'R58'),
      device('R58', 'Pixel', 'android', 'R58'),
    ])
    expect(sorted.map((item) => item.serial)).toEqual(['R58'])
    expect(sorted[0]?.connectionType).toBe('usb')
  })

  it('USB 未授权时仍优先展示 USB，符合同一设备只留 USB 的规则', () => {
    const unauthorized: PhoneDevice = {
      ...device('R58', 'Pixel', 'android', 'R58'),
      state: 'unauthorized',
      isReady: false,
      connectionType: 'usb',
    }
    const sorted = sortPhoneDevices([
      unauthorized,
      device('192.168.1.9:5555', 'Pixel', 'android', 'R58'),
    ])
    expect(sorted.map((item) => item.serial)).toEqual(['R58'])
    expect(sorted[0]?.connectionType).toBe('usb')
  })

  it('投屏中的无线端点优先保留，避免会话从列表消失', () => {
    const sorted = sortPhoneDevices(
      [
        device('192.168.1.9:5555', 'Pixel', 'android', 'R58'),
        device('R58', 'Pixel', 'android', 'R58'),
      ],
      { preferredSerials: new Set(['192.168.1.9:5555']) },
    )
    expect(sorted.map((item) => item.serial)).toEqual(['192.168.1.9:5555'])
  })

  it('已断开的旧 USB 端点不会盖掉在线的无线端点', () => {
    const staleUsb: PhoneDevice = {
      ...device('R58', 'Pixel', 'android', 'R58'),
      state: 'disconnected',
      isReady: false,
    }
    const sorted = sortPhoneDevices([
      staleUsb,
      device('192.168.1.9:5555', 'Pixel', 'android', 'R58'),
    ])
    expect(sorted.map((item) => item.serial)).toEqual(['192.168.1.9:5555'])
  })

  it('无线端点掉线时仍与 USB 合并，保留在线的一条', () => {
    const offline: PhoneDevice = {
      ...device('192.168.1.9:5555', 'Pixel', 'android', 'R58'),
      state: 'offline',
      isReady: false,
    }
    const sorted = sortPhoneDevices([offline, device('R58', 'Pixel', 'android', 'R58')])
    expect(sorted.map((item) => item.serial)).toEqual(['R58'])
  })

  it('硬件序列号不同的同型号手机各自保留', () => {
    const sorted = sortPhoneDevices([
      device('R58', 'Pixel', 'android', 'R58'),
      device('R59', 'Pixel', 'android', 'R59'),
      device('192.168.1.9:5555', 'Pixel', 'android', 'R58'),
    ])
    expect(sorted.map((item) => item.serial)).toEqual(['R58', 'R59'])
  })
})

describe('withDisconnectedDevices', () => {
  const known = new Map<string, PhoneDevice>([
    ['R58', device('R58', 'Pixel')],
    ['192.168.1.9:5555', device('192.168.1.9:5555', 'Pixel')],
  ])

  it('开过投屏的设备消失后保留为已断开，重新出现时用真实状态', () => {
    const result = withDisconnectedDevices(
      [device('R58', 'Pixel')],
      known,
      new Set(['R58', '192.168.1.9:5555']),
    )
    expect(result).toHaveLength(2)
    const retained = result.find((item) => item.serial === '192.168.1.9:5555')
    expect(retained?.state).toBe('disconnected')
    expect(retained?.isReady).toBe(false)
    expect(retained?.displayName).toContain('已断开')
    expect(result.find((item) => item.serial === 'R58')?.state).toBe('device')
  })

  it('没开过投屏、也没有已知信息的设备不会凭空出现', () => {
    const result = withDisconnectedDevices([], new Map(), new Set(['未知设备']))
    expect(result).toEqual([])
  })
})
