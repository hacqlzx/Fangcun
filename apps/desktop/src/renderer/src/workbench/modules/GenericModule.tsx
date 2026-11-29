/** 工作台通用工具卡：没有专属卡片的工具用描述与入口占位。 */

import { WidgetFoot, WidgetHead, WidgetLink } from '@fangcun/ui'
import type { ToolEntry } from '../../catalog'
import { Icon } from '../../icons'

/** 任何新启用、尚未提供专属卡片的工具都会落到这张通用卡。 */
export function GenericModule({ tool, openTool }: { tool: ToolEntry; openTool: () => void }) {
  return (
    <section className={`wb-card wb-generic palette-${tool.palette}`}>
      <WidgetHead
        tone={tool.tone}
        icon={<Icon name={tool.icon} />}
        title={tool.name}
        subtitle={tool.desc}
        status={{
          label: tool.status.label,
          kind: tool.status.kind ?? 'muted',
        }}
      />
      <div className="wb-generic-body">
        <span className="tool-icon wb-generic-icon">
          <Icon name={tool.icon} />
        </span>
        <p>{tool.desc}</p>
        <span className="wb-generic-hint">打开工具查看完整状态与操作。</span>
      </div>
      <WidgetFoot note="通用模块">
        <WidgetLink label="打开" onClick={openTool} />
      </WidgetFoot>
    </section>
  )
}
