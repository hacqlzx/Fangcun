import { describe, expect, it } from 'vitest'
import { phoneStatus } from '../status'

describe('手机卡片状态', () => {
  it('空列表不伪造在线', () => {
    expect(phoneStatus([], [])).toEqual({ label: '未连接设备', kind: 'muted' })
  })

  it('在线设备优先于未连接', () => {
    expect(
      phoneStatus(
        [
          {
            serial: 'a',
            displayName: 'Pixel',
            state: 'device',
            isReady: true,
            model: '',
            backend: 'android',
            hardwareId: '',
            connectionType: 'usb',
          },
        ],
        [],
      ),
    ).toEqual({ label: '1 台在线', kind: 'good' })
  })
})
