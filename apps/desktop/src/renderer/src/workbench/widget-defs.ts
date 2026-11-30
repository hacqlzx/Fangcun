/** 工作台卡片定义：合并生成器产出的功能卡与基座核心卡，供卡片库和布局共用。 */

import {
  enabledWidgetKeys,
  type FeatureWidgetContext,
  type WidgetFrame,
  type WidgetSize,
  widgetCatalog,
} from '@fangcun/contracts'
import type { ComponentType, LazyExoticComponent } from 'react'
import { type ToolEntry, toolById } from '../catalog'
import { widgetComponents } from '../widgets.generated'
import type { WorkbenchLayoutMeta } from './layout'

interface BaseWidgetDefinition {
  readonly key: string
  readonly name: string
  readonly desc: string
  /** 卡片库分组名：功能卡用工具名，核心卡用「通用」。 */
  readonly group: string
  readonly sizes: readonly WidgetSize[]
  readonly defaultSize: WidgetSize
  readonly order: number
  readonly frame: WidgetFrame
}

export interface FeatureWidgetDefinition extends BaseWidgetDefinition {
  readonly kind: 'feature'
  readonly featureId: string
  readonly tool: ToolEntry
  readonly component: LazyExoticComponent<ComponentType<FeatureWidgetContext>>
}

export interface QuickActionsWidgetDefinition extends BaseWidgetDefinition {
  readonly kind: 'quick-actions'
}

export interface RecentWidgetDefinition extends BaseWidgetDefinition {
  readonly kind: 'recent'
}

export type WorkbenchWidgetDefinition =
  | FeatureWidgetDefinition
  | QuickActionsWidgetDefinition
  | RecentWidgetDefinition

export interface WidgetGroup {
  readonly name: string
  readonly definitions: readonly WorkbenchWidgetDefinition[]
}

const coreDefinitions: readonly WorkbenchWidgetDefinition[] = [
  {
    kind: 'quick-actions',
    key: 'core:quick-actions',
    name: '快捷操作',
    desc: '全部工具与各工具入口',
    group: '通用',
    sizes: ['1x1', '1x2'],
    defaultSize: '1x1',
    order: 200,
    frame: 'panel',
  },
  {
    kind: 'recent',
    key: 'core:recent',
    name: '最近打开',
    desc: '最近使用过的工具',
    group: '通用',
    sizes: ['1x1', '1x2', '1x3'],
    defaultSize: '1x2',
    order: 210,
    frame: 'panel',
  },
]

const enabledKeys = new Set(enabledWidgetKeys)

const featureDefinitions: readonly FeatureWidgetDefinition[] = widgetCatalog.flatMap((entry) => {
  if (!enabledKeys.has(entry.key)) return []
  const tool = toolById(entry.featureId)
  const component = widgetComponents[entry.key]
  if (tool === undefined || component === undefined) return []
  return [
    {
      kind: 'feature' as const,
      key: entry.key,
      featureId: entry.featureId,
      name: entry.name,
      desc: entry.desc,
      group: tool.name,
      sizes: entry.sizes,
      defaultSize: entry.defaultSize,
      order: entry.order,
      frame: entry.frame,
      tool,
      component,
    },
  ]
})

/** 全部可用卡片，按卡片 order 排序；核心卡排在功能卡之后。 */
export const widgetDefinitions: readonly WorkbenchWidgetDefinition[] = [
  ...featureDefinitions,
  ...coreDefinitions,
].sort((left, right) => left.order - right.order || left.key.localeCompare(right.key))

export const widgetDefinitionByKey: ReadonlyMap<string, WorkbenchWidgetDefinition> = new Map(
  widgetDefinitions.map((definition) => [definition.key, definition]),
)

/** 归一化只需要 key、尺寸与默认尺寸。 */
export const widgetLayoutMetas: readonly WorkbenchLayoutMeta[] = widgetDefinitions.map(
  (definition) => ({
    key: definition.key,
    sizes: definition.sizes,
    defaultSize: definition.defaultSize,
  }),
)

/** 按工具分组；顺序沿用卡片定义顺序，核心卡最后。 */
export function groupedWidgetDefinitions(): readonly WidgetGroup[] {
  const groups = new Map<string, WorkbenchWidgetDefinition[]>()
  for (const definition of widgetDefinitions) {
    const existing = groups.get(definition.group)
    if (existing === undefined) groups.set(definition.group, [definition])
    else existing.push(definition)
  }
  return [...groups].map(([name, definitions]) => ({ name, definitions }))
}
