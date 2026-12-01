/** 生图页的选项与尺寸换算；Composer、历史与结果面板共用。 */

export interface QualityOption {
  readonly value: string
  readonly label: string
}

/** 质量档位：前三项覆盖 gpt-image，后三项覆盖 DALL·E；空串表示交给服务端。 */
export const QUALITY_OPTIONS: readonly QualityOption[] = [
  { value: '', label: '自动' },
  { value: 'standard', label: '标准' },
  { value: 'hd', label: '高清' },
  { value: 'high', label: '高' },
  { value: 'medium', label: '中' },
  { value: 'low', label: '低' },
]

export interface ResolutionOption {
  readonly value: string
  readonly label: string
  readonly base: number
}

export const RESOLUTION_OPTIONS: readonly ResolutionOption[] = [
  { value: '1024', label: '1k', base: 1024 },
  { value: '2048', label: '2k', base: 2048 },
  { value: '4096', label: '4k', base: 4096 },
  { value: '0', label: '自动', base: 0 },
]

export interface RatioOption {
  readonly value: string
  readonly label: string
  readonly width: number
  readonly height: number
}

export const RATIO_OPTIONS: readonly RatioOption[] = [
  { value: '1:1', label: '1:1', width: 1, height: 1 },
  { value: '2:3', label: '2:3', width: 2, height: 3 },
  { value: '3:2', label: '3:2', width: 3, height: 2 },
  { value: '4:3', label: '4:3', width: 4, height: 3 },
  { value: '3:4', label: '3:4', width: 3, height: 4 },
  { value: '16:9', label: '16:9', width: 16, height: 9 },
  { value: '9:16', label: '9:16', width: 9, height: 16 },
  { value: '21:9', label: '21:9', width: 21, height: 9 },
  { value: '9:21', label: '9:21', width: 9, height: 21 },
  { value: 'auto', label: '自动', width: 0, height: 0 },
]

/** 从 `1024x1024` 解析宽高；无法解析时回到 1024 方形。 */
export function parseSize(size: string): { readonly width: number; readonly height: number } {
  const match = /^(\d{2,5})x(\d{2,5})$/i.exec(size.trim())
  if (match === null) return { width: 1024, height: 1024 }
  const width = Number(match[1])
  const height = Number(match[2])
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1024, height: 1024 }
  }
  return { width, height }
}

/** 手动输入宽高时夹紧到 64–8192；开启对齐后取最近的 16 的倍数。 */
export function alignDimension(value: number, align16: boolean): number {
  const clamped = Math.min(Math.max(Math.round(value), 64), 8192)
  return align16 ? Math.min(8192, Math.max(16, Math.round(clamped / 16) * 16)) : clamped
}

/** 按宽高比与基准分辨率算出一组尺寸；自动比例保持当前基准方形。 */
export function sizeFromRatio(
  ratio: RatioOption,
  base: number,
  align16: boolean,
): { readonly width: number; readonly height: number } {
  const safeBase = base > 0 ? base : 1024
  if (ratio.width === 0 || ratio.height === 0) {
    return { width: alignDimension(safeBase, align16), height: alignDimension(safeBase, align16) }
  }
  const landscape = ratio.width >= ratio.height
  const width = landscape ? safeBase : Math.round((safeBase * ratio.width) / ratio.height)
  const height = landscape ? Math.round((safeBase * ratio.height) / ratio.width) : safeBase
  return { width: alignDimension(width, align16), height: alignDimension(height, align16) }
}

/** 找到与当前宽高最接近的比例；误差超过 4% 时不选中任何比例。 */
export function ratioOf(width: number, height: number): string {
  if (width <= 0 || height <= 0) return 'auto'
  const value = width / height
  let best = 'auto'
  let bestDiff = 0.04
  for (const option of RATIO_OPTIONS) {
    if (option.width === 0) continue
    const diff = Math.abs(value - option.width / option.height)
    if (diff < bestDiff) {
      best = option.value
      bestDiff = diff
    }
  }
  return best
}

/** 找到与当前长边最接近的分辨率档位；差超过 20% 时按「自动」。 */
export function resolutionOf(width: number, height: number): string {
  const longSide = Math.max(width, height)
  for (const option of RESOLUTION_OPTIONS) {
    if (option.base === 0) continue
    if (Math.abs(longSide - option.base) / option.base <= 0.2) return option.value
  }
  return '0'
}

/** 历史与结果卡片里的尺寸文案。 */
export function sizeText(size: string): string {
  if (size === '') return '自动尺寸'
  const { width, height } = parseSize(size)
  return `${width} × ${height}`
}

/** 历史与结果卡片里的质量文案。 */
export function qualityText(quality: string): string {
  if (quality === '') return '默认质量'
  return QUALITY_OPTIONS.find((item) => item.value === quality)?.label ?? quality
}

/** 记录列表里的生成耗时。 */
export function formatDuration(ms: number | null): string {
  if (ms === null) return '—'
  return ms < 1000 ? `${ms}ms` : `${Math.round(ms / 1000)}秒`
}

/** 记录列表里的短时间，只保留月/日与时分。 */
export function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}
