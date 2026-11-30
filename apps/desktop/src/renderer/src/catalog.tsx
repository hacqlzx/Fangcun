/** 渲染层工具目录：合并生成器已启用工具与二期占位，统一提供分组、默认顺序与查找。 */

import {
  type ToolId as ContractToolId,
  enabledToolIds,
  type GroupId,
  toolCatalog,
  toolGroups,
} from '@fangcun/contracts'
import { type ExtraToolId, extraTools, type PaletteName, type ToneName } from './catalog-extra'
import { type IconName, iconNames } from './icons'

export type { GroupId, PaletteName, ToneName }

/** 生成器里的已启用工具 + 二期目录占位；相同 id 由已启用工具接管。 */
export type ToolId = ContractToolId | ExtraToolId

export type StatusKind = 'good' | 'warn' | 'bad'

export interface ToolGroup {
  readonly id: GroupId
  readonly name: string
}

export interface ToolStatus {
  readonly label: string
  readonly kind?: StatusKind
  /** 未启用工具用分类名兜底，显示中性点。 */
  readonly category?: boolean
}

export interface ToolEntry {
  readonly id: ToolId
  readonly name: string
  readonly desc: string
  readonly icon: IconName
  readonly group: GroupId
  /** 已安装并启用；false 时进入「待交付」占位页。 */
  readonly available: boolean
  /** 卡片的默认状态。 */
  readonly status: ToolStatus
  /** 搜索命中的关键词与别名。 */
  readonly keywords: string
  readonly palette: PaletteName
  readonly tone: ToneName
  readonly order: number
}

/** 正式信息架构按用途分四类；目录包含已启用与二期占位工具。 */
export const groups: readonly ToolGroup[] = toolGroups

function iconOf(value: string): IconName {
  return (iconNames as readonly string[]).includes(value) ? (value as IconName) : 'file'
}

function groupNameOf(group: GroupId): string {
  return groups.find((item) => item.id === group)?.name ?? '工具'
}

const enabledTools: ToolEntry[] = enabledToolIds.map((id) => {
  const meta = toolCatalog[id]
  return {
    id,
    name: meta.name,
    desc: meta.desc,
    icon: iconOf(meta.icon),
    group: meta.group,
    available: true,
    status: { label: meta.status },
    keywords: meta.keywords,
    palette: meta.palette,
    tone: meta.tone,
    order: meta.order,
  }
})

const enabledSet = new Set<string>(enabledToolIds)

const upcomingTools: ToolEntry[] = extraTools
  .filter((meta) => !enabledSet.has(meta.id))
  .map((meta) => ({
    id: meta.id,
    name: meta.name,
    desc: meta.desc,
    icon: meta.icon,
    group: meta.group,
    available: false,
    status: { label: groupNameOf(meta.group), category: true },
    keywords: meta.keywords,
    palette: meta.palette,
    tone: meta.tone,
    order: meta.order,
  }))

const groupRank = new Map<GroupId, number>(groups.map((group, index) => [group.id, index]))

/** 默认排序：分类 → manifest / 占位目录的 order。 */
function compareDefault(left: ToolEntry, right: ToolEntry): number {
  const byGroup = (groupRank.get(left.group) ?? 0) - (groupRank.get(right.group) ?? 0)
  if (byGroup !== 0) return byGroup
  return left.order - right.order || left.id.localeCompare(right.id)
}

/** 设计终稿顺序：设备互联 → 桌面效率 → 系统与网络 → 开发与阅读。 */
export const tools: readonly ToolEntry[] = [...enabledTools, ...upcomingTools].sort(compareDefault)

/** 按 id 查找目录条目；未知 id 返回 undefined。 */
export function toolById(id: string): ToolEntry | undefined {
  return tools.find((tool) => tool.id === id)
}

/** 只保留当前有工具的分类，空分类不显示。 */
export function visibleGroups(): readonly ToolGroup[] {
  return groups.filter((group) => tools.some((tool) => tool.group === group.id))
}
