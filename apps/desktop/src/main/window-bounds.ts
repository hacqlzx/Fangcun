/**
 * 主窗尺寸策略：设计基准 1440×900 DIP（≥1360 才是完整 12 列 bento），
 * 小屏按工作区四周留 40px 收敛；下限保持 860×600，保证工具页仍可用。
 * 纯函数，不依赖 Electron，便于单测。
 */

export interface WindowSize {
  readonly width: number
  readonly height: number
}

export interface WorkAreaSize {
  readonly width: number
  readonly height: number
}

export const MAIN_WINDOW_TARGET: WindowSize = { width: 1440, height: 900 }
export const MAIN_WINDOW_MIN: WindowSize = { width: 860, height: 600 }
/** 窗口与工作区边缘的单边留白。 */
export const MAIN_WINDOW_MARGIN = 40

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** 按工作区算出默认窗口尺寸；工作区过小时回落到最小尺寸。 */
export function mainWindowSize(workArea: WorkAreaSize): WindowSize {
  return {
    width: clamp(
      workArea.width - MAIN_WINDOW_MARGIN * 2,
      MAIN_WINDOW_MIN.width,
      MAIN_WINDOW_TARGET.width,
    ),
    height: clamp(
      workArea.height - MAIN_WINDOW_MARGIN * 2,
      MAIN_WINDOW_MIN.height,
      MAIN_WINDOW_TARGET.height,
    ),
  }
}
