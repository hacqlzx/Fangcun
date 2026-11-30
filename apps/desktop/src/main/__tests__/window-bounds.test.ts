import { describe, expect, it } from 'vitest'
import { MAIN_WINDOW_MIN, MAIN_WINDOW_TARGET, mainWindowSize } from '../window-bounds'

describe('mainWindowSize', () => {
  it('1920×1080 工作区使用设计基准 1440×900', () => {
    expect(mainWindowSize({ width: 1920, height: 1040 })).toEqual({ width: 1440, height: 900 })
  })

  it('1440×900 屏按四周 40px 收敛为 1360×780', () => {
    expect(mainWindowSize({ width: 1440, height: 860 })).toEqual({ width: 1360, height: 780 })
  })

  it('1366×768 屏按留白收敛到 1286×720，仍可显示三列', () => {
    expect(mainWindowSize({ width: 1366, height: 728 })).toEqual({ width: 1286, height: 720 })
  })

  it('大屏不会超过设计基准', () => {
    expect(mainWindowSize({ width: 2560, height: 1400 })).toEqual(MAIN_WINDOW_TARGET)
  })

  it('极小工作区回落到最小尺寸', () => {
    expect(mainWindowSize({ width: 800, height: 500 })).toEqual(MAIN_WINDOW_MIN)
  })
})
