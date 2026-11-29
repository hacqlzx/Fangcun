/** 工作台卡片：优先使用功能包声明的卡片，没有声明时回落到宿主通用卡。 */

import type { ToolEntry, ToolId } from '../catalog'
import { featureWidgets } from '../widgets.generated'
import { GenericModule } from './modules/GenericModule'
import type { WorkbenchCard } from './types'

/** 为当前可用工具生成卡片；cards.generated 只包含本次构建启用的功能。 */
export function cardsForTools(
  tools: readonly ToolEntry[],
  onOpenTool: (id: ToolId) => void,
): WorkbenchCard[] {
  return tools
    .flatMap((tool, index) => {
      const widgets = featureWidgets[tool.id]
      if (widgets === undefined || widgets.length === 0) {
        return [
          {
            id: `${tool.id}:generic`,
            tool,
            span: 4 as const,
            order: 100 + index,
            render: () => <GenericModule tool={tool} openTool={() => onOpenTool(tool.id)} />,
          },
        ]
      }

      return widgets.map((widget) => {
        const Widget = widget.component
        return {
          id: widget.id,
          tool,
          span: widget.span,
          ...(widget.rowSpan === undefined ? {} : { rowSpan: widget.rowSpan }),
          order: widget.order,
          render: () => <Widget tool={tool} openTool={() => onOpenTool(tool.id)} />,
        }
      })
    })
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
}
