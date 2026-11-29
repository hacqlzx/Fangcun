/**
 * 小窗几何：按视频比例计算画面区，再把标题栏与内边距补回窗口尺寸。
 * 尺寸与 window/styles.css 对应：标题栏 36px，画面区四周各 4px。
 */
export const POPOUT_CHROME_WIDTH = 8
export const POPOUT_CHROME_HEIGHT = 44
export const POPOUT_MIN_WIDTH = 300
export const POPOUT_MIN_HEIGHT = 260
export const POPOUT_DEFAULT_WIDTH = 380
export const POPOUT_DEFAULT_HEIGHT = 760

const MIN_CONTENT_WIDTH = POPOUT_MIN_WIDTH - POPOUT_CHROME_WIDTH
const MIN_CONTENT_HEIGHT = POPOUT_MIN_HEIGHT - POPOUT_CHROME_HEIGHT
const PORTRAIT_CONTENT_HEIGHT = 716
const LANDSCAPE_CONTENT_WIDTH = 960

export interface WorkAreaSize {
  readonly width: number
  readonly height: number
}

export interface PopoutContentSize {
  readonly width: number
  readonly height: number
}

/**
 * 按视频比例算画面区尺寸并夹到工作区。
 * 只有极窄或极宽比例在最小 / 最大尺寸处无法保持比例时才允许出现黑边。
 */
export function fitPopoutContent(
  ratio: number,
  width: number,
  height: number,
  workArea: WorkAreaSize,
): PopoutContentSize {
  const maxWidth = Math.max(MIN_CONTENT_WIDTH, workArea.width - 40 - POPOUT_CHROME_WIDTH)
  const maxHeight = Math.max(MIN_CONTENT_HEIGHT, workArea.height - 60 - POPOUT_CHROME_HEIGHT)
  let contentWidth = Math.max(1, width)
  let contentHeight = Math.max(1, height)
  if (contentWidth / contentHeight < ratio) contentHeight = Math.round(contentWidth / ratio)
  else contentWidth = Math.round(contentHeight * ratio)
  if (contentWidth > maxWidth) {
    contentWidth = maxWidth
    contentHeight = Math.round(contentWidth / ratio)
  }
  if (contentHeight > maxHeight) {
    contentHeight = maxHeight
    contentWidth = Math.round(contentHeight / ratio)
  }
  if (contentWidth < MIN_CONTENT_WIDTH) {
    contentWidth = MIN_CONTENT_WIDTH
    contentHeight = Math.round(contentWidth / ratio)
  }
  if (contentHeight < MIN_CONTENT_HEIGHT) {
    contentHeight = MIN_CONTENT_HEIGHT
    contentWidth = Math.round(contentHeight * ratio)
  }
  return {
    width: Math.max(1, Math.min(contentWidth, maxWidth)),
    height: Math.max(1, Math.min(contentHeight, maxHeight)),
  }
}

/** 打开小窗时的初始画面区：竖屏按高度、横屏按宽度铺开。 */
export function initialPopoutContent(ratio: number, workArea: WorkAreaSize): PopoutContentSize {
  if (ratio <= 1) {
    return fitPopoutContent(
      ratio,
      Math.round(PORTRAIT_CONTENT_HEIGHT * ratio),
      PORTRAIT_CONTENT_HEIGHT,
      workArea,
    )
  }
  return fitPopoutContent(
    ratio,
    LANDSCAPE_CONTENT_WIDTH,
    Math.round(LANDSCAPE_CONTENT_WIDTH / ratio),
    workArea,
  )
}
