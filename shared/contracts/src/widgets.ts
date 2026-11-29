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

export interface FeatureWidgetContext {
  readonly tool: WidgetTool
  /** 打开该功能对应的工具页。 */
  readonly openTool: () => void
}
