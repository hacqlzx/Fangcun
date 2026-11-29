import { describe, expect, it } from 'vitest'
import {
  READER_POPOUT_DEFAULT_HEIGHT,
  READER_POPOUT_DEFAULT_WIDTH,
  resolveReaderPopoutBounds,
} from '../popout-layout'

const workArea = { x: 0, y: 0, width: 1920, height: 1080 }

describe('resolveReaderPopoutBounds', () => {
  it('没有主窗时居中，并使用默认阅读尺寸', () => {
    const bounds = resolveReaderPopoutBounds(workArea)
    expect(bounds.width).toBe(READER_POPOUT_DEFAULT_WIDTH)
    expect(bounds.height).toBe(READER_POPOUT_DEFAULT_HEIGHT)
    expect(bounds.x).toBe(Math.round((1920 - READER_POPOUT_DEFAULT_WIDTH) / 2))
    expect(bounds.y).toBe(Math.round((1080 - READER_POPOUT_DEFAULT_HEIGHT) / 2))
  })

  it('靠近主窗左上角时错开，不贴住主窗', () => {
    const bounds = resolveReaderPopoutBounds(workArea, { x: 80, y: 80, width: 1100, height: 700 })
    expect(bounds.x).toBeGreaterThan(80)
    expect(bounds.y).toBeGreaterThan(80)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(workArea.width)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(workArea.height)
  })

  it('主窗贴近右下角时夹紧到工作区', () => {
    const bounds = resolveReaderPopoutBounds(workArea, { x: 900, y: 500, width: 980, height: 560 })
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(workArea.width)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(workArea.height)
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.y).toBeGreaterThanOrEqual(0)
  })

  it('工作区较小时缩小窗口但仍保留可见区域', () => {
    const bounds = resolveReaderPopoutBounds({ x: 0, y: 0, width: 800, height: 600 })
    expect(bounds.width).toBeLessThanOrEqual(800)
    expect(bounds.height).toBeLessThanOrEqual(600)
    expect(bounds.width).toBeGreaterThan(0)
    expect(bounds.height).toBeGreaterThan(0)
  })
})
