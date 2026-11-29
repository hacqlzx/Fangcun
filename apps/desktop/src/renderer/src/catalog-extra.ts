/** 二期工具目录占位：设计终稿已规划但尚未交付的功能包元数据，交付后由生成器接管同名 id。 */

import type { GroupId, ToolPalette, ToolTone } from '@fangcun/contracts'
import type { IconName } from './icons'

/** 与设计语言一致的五组语义色调；插画色板另见 library-art。 */
export type ToneName = ToolTone

export type PaletteName = ToolPalette

export interface ExtraTool {
  readonly id: string
  readonly name: string
  readonly desc: string
  readonly icon: IconName
  readonly group: GroupId
  readonly keywords: string
  readonly palette: PaletteName
  readonly tone: ToneName
  readonly order: number
}

/**
 * 二期工具目录：尚未交付的功能包按设计终稿进入侧栏与收藏页。
 * 点击后进入「待交付」占位页；启用对应功能包后由生成器接管同名 id 的
 * 正式页面，并从这份占位目录里移除。
 */
export const extraTools = [
  {
    id: 'clipboard',
    name: '剪贴板中心',
    desc: '历史记录、收藏与快速粘贴',
    icon: 'clipboard',
    group: 'desktop',
    keywords: '剪贴板 历史 粘贴 收藏',
    palette: 'lavender',
    tone: 'slate',
    order: 60,
  },
  {
    id: 'capture',
    name: '截图与识别',
    desc: '区域截图、标注与 OCR',
    icon: 'capture',
    group: 'desktop',
    keywords: '截图 标注 OCR 识别 区域',
    palette: 'sand',
    tone: 'sand',
    order: 70,
  },
  {
    id: 'automation',
    name: '快捷任务',
    desc: '一键执行与多步骤自动化',
    icon: 'workflow',
    group: 'desktop',
    keywords: '快捷任务 自动化 一键 多步骤',
    palette: 'lavender',
    tone: 'plum',
    order: 80,
  },
  {
    id: 'monitor',
    name: '系统监控',
    desc: '资源占用、实时网速与趋势',
    icon: 'activity',
    group: 'system',
    keywords: '系统 监控 CPU 内存 网速 趋势',
    palette: 'sage',
    tone: 'sage',
    order: 90,
  },
  {
    id: 'network',
    name: '网络工具箱',
    desc: '网络诊断、端口与设备发现',
    icon: 'network',
    group: 'system',
    keywords: '网络 诊断 端口 设备发现 ping',
    palette: 'teal',
    tone: 'blue',
    order: 100,
  },
  {
    id: 'services',
    name: '个人服务导航',
    desc: '服务聚合、健康检测与入口',
    icon: 'services',
    group: 'system',
    keywords: '服务 导航 聚合 健康检测 入口',
    palette: 'teal',
    tone: 'sage',
    order: 110,
  },
  {
    id: 'devtools',
    name: '开发者工具',
    desc: '格式化、编解码与文本处理',
    icon: 'code',
    group: 'develop',
    keywords: '开发 格式化 编码 解码 文本 JSON',
    palette: 'slate',
    tone: 'slate',
    order: 120,
  },
] as const satisfies readonly ExtraTool[]

export type ExtraToolId = (typeof extraTools)[number]['id']
