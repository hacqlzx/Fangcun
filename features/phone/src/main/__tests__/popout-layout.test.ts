import { describe, expect, it } from 'vitest'
import {
  fitPopoutContent,
  initialPopoutContent,
  POPOUT_CHROME_HEIGHT,
  POPOUT_CHROME_WIDTH,
} from '../popout-layout'

const workArea = { width: 2560, height: 1440 }

describe('initialPopoutContent', () => {
  it('竖屏手机按高度铺开，画面区比例与视频一致', () => {
    const content = initialPopoutContent(1080 / 2400, workArea)
    expect(content.height).toBe(716)
    expect(content.width).toBe(322)
    expect(Math.abs(content.width / content.height - 1080 / 2400)).toBeLessThan(0.01)
  })

  it('横屏按宽度铺开', () => {
    const content = initialPopoutContent(2400 / 1080, workArea)
    expect(content.width).toBe(960)
    expect(content.height).toBe(432)
  })

  it('小屏工作区会把画面区夹到可用范围，窗口尺寸补偿标题栏与内边距', () => {
    const small = { width: 1024, height: 640 }
    const content = initialPopoutContent(1080 / 2400, small)
    expect(content.height).toBeLessThanOrEqual(small.height - 60 - POPOUT_CHROME_HEIGHT)
    expect(content.width).toBeLessThanOrEqual(small.width - 40 - POPOUT_CHROME_WIDTH)
  })
})

describe('fitPopoutContent', () => {
  it('缩放后保持视频比例，沿用当前窗口的受限边', () => {
    const content = fitPopoutContent(1080 / 2400, 372, 716, workArea)
    expect(content.height).toBe(716)
    expect(content.width).toBe(322)
  })

  it('同一比例重复调用不会让窗口继续收缩', () => {
    const once = fitPopoutContent(1080 / 2400, 372, 716, workArea)
    const twice = fitPopoutContent(1080 / 2400, once.width, once.height, workArea)
    expect(twice).toEqual(once)
  })

  it('横屏画面在较窄的窗口里长到最小高度，比例不变', () => {
    const content = fitPopoutContent(2400 / 1080, 322, 716, workArea)
    expect(content.height).toBe(216)
    expect(content.width).toBe(480)
  })
})
