/** 工作台动作：快捷操作卡使用的按钮定义。 */

import type { IconName } from '../icons'

export interface WorkbenchAction {
  readonly id: string
  readonly label: string
  readonly icon: IconName
  readonly run: () => void
  readonly disabled?: boolean
}
