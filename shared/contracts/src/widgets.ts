/** 工作台卡片契约：功能包提供卡片组件，宿主只负责布局与挂载。 */

export type WidgetStatusKind = 'good' | 'warn' | 'bad' | 'muted'

export interface WidgetStatus {
  readonly label: string
  readonly kind?: WidgetStatusKind
}

/** 宿主注入给功能包卡片的只读工具元数据。 */
export interface WidgetTool {
  readonly id: string
  readonly name: string
  readonly desc: string
  readonly icon: string
  readonly group: string
  readonly palette: string
  readonly tone: string
  readonly status: WidgetStatus
}

/** 工作台九种卡片尺寸，按「行x列」记，单位是 3×3 网格的格；1x2 是 1 行高、2 列宽的横条。 */
export const widgetSizes = ['1x1', '1x2', '1x3', '2x1', '2x2', '2x3', '3x1', '3x2', '3x3'] as const

export type WidgetSize = (typeof widgetSizes)[number]

export interface WidgetDims {
  readonly w: 1 | 2 | 3
  readonly h: 1 | 2 | 3
}

/** 尺寸 token 到网格跨度的映射；基座、生成器与测试共用。 */
export const widgetSizeDims: Record<WidgetSize, WidgetDims> = {
  '1x1': { w: 1, h: 1 },
  '1x2': { w: 2, h: 1 },
  '1x3': { w: 3, h: 1 },
  '2x1': { w: 1, h: 2 },
  '2x2': { w: 2, h: 2 },
  '2x3': { w: 3, h: 2 },
  '3x1': { w: 1, h: 3 },
  '3x2': { w: 2, h: 3 },
  '3x3': { w: 3, h: 3 },
}

/** `panel` 由基座给边框与背景；`media` 只保留圆角与裁剪，卡片自己铺满。 */
export type WidgetFrame = 'panel' | 'media'

/** 卡片目录条目：生成器从功能包 manifest 汇总，渲染层与布局归一化共用。 */
export interface WidgetCatalogEntry {
  readonly key: string
  readonly featureId: string
  readonly widgetId: string
  readonly name: string
  readonly desc: string
  readonly sizes: readonly WidgetSize[]
  readonly defaultSize: WidgetSize
  readonly order: number
  readonly frame: WidgetFrame
}

export interface FeatureWidgetContext {
  readonly tool: WidgetTool
  /** 当前尺寸；卡片用容器查询响应，不假设像素宽度。 */
  readonly size: WidgetSize
  /** 打开该功能对应的工具页。 */
  readonly openTool: () => void
}
