/** 工作台卡片类型：宿主只保存布局与渲染闭包，功能数据留在功能包内部。 */

import type { ReactNode } from 'react'
import type { ToolEntry } from '../catalog'
import type { IconName } from '../icons'

export interface WorkbenchAction {
  readonly id: string
  readonly label: string
  readonly icon: IconName
  readonly run: () => void
  readonly disabled?: boolean
}

export interface WorkbenchCard {
  readonly id: string
  readonly tool: ToolEntry
  readonly span: 4 | 8
  readonly rowSpan?: 2
  readonly order: number
  readonly render: () => ReactNode
}
