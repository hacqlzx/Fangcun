/** 阅读器小窗几何：默认一列竖版阅读宽度，靠近主窗并夹紧到当前工作区。 */
export const READER_POPOUT_DEFAULT_WIDTH = 760
export const READER_POPOUT_DEFAULT_HEIGHT = 840
export const READER_POPOUT_MIN_WIDTH = 420
export const READER_POPOUT_MIN_HEIGHT = 320

export interface PopoutWorkArea {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface PopoutBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const EDGE_GAP = 16
const ANCHOR_GAP = 48
const MIN_VISIBLE_WIDTH = 360
const MIN_VISIBLE_HEIGHT = 280

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** 无主窗时居中；有主窗时错开 48px，并保证标题栏与正文都落在工作区内。 */
export function resolveReaderPopoutBounds(
  workArea: PopoutWorkArea,
  anchor: PopoutBounds | null = null,
): PopoutBounds {
  const maxWidth = Math.max(MIN_VISIBLE_WIDTH, workArea.width - EDGE_GAP * 2)
  const maxHeight = Math.max(MIN_VISIBLE_HEIGHT, workArea.height - EDGE_GAP * 2)
  const width = Math.round(Math.min(READER_POPOUT_DEFAULT_WIDTH, maxWidth))
  const height = Math.round(Math.min(READER_POPOUT_DEFAULT_HEIGHT, maxHeight))

  const desiredX =
    anchor === null
      ? workArea.x + (workArea.width - width) / 2
      : anchor.x + Math.min(ANCHOR_GAP, Math.max(EDGE_GAP, anchor.width / 4))
  const desiredY =
    anchor === null
      ? workArea.y + (workArea.height - height) / 2
      : anchor.y + Math.min(ANCHOR_GAP, Math.max(EDGE_GAP, anchor.height / 6))

  return {
    x: Math.round(
      clamp(desiredX, workArea.x + EDGE_GAP, workArea.x + workArea.width - width - EDGE_GAP),
    ),
    y: Math.round(
      clamp(desiredY, workArea.y + EDGE_GAP, workArea.y + workArea.height - height - EDGE_GAP),
    ),
    width,
    height,
  }
}
