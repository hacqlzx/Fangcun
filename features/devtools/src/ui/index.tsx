/** 开发者工具页：顶栏切换工具，当前交付 JSON 查看器与 Base64 / URL。 */

import './styles.css'
import { Tag } from '@fangcun/ui'
import { useState } from 'react'
import { Base64UrlTool } from './base64-url'
import { DevtoolsIcon, type DevtoolsIconName } from './icons'
import { JsonViewer } from './json-viewer'

type DevtoolId = 'json' | 'base64' | 'convert' | 'regex' | 'diff'

interface DevtoolTab {
  readonly id: DevtoolId
  readonly name: string
  readonly icon: DevtoolsIconName
  readonly ready: boolean
}

const TOOLS: readonly DevtoolTab[] = [
  { id: 'json', name: 'JSON 查看器', icon: 'braces', ready: true },
  { id: 'base64', name: 'Base64 / URL', icon: 'link', ready: true },
  { id: 'convert', name: '时间戳 / 进制', icon: 'clock', ready: false },
  { id: 'regex', name: '正则测试', icon: 'regex', ready: false },
  { id: 'diff', name: '文本差异', icon: 'diff', ready: false },
]

/** 开发者工具：顶栏切换各小工具，未交付的工具保留入口但不可用。 */
export function DevtoolsPage() {
  const [tool, setTool] = useState<DevtoolId>('json')

  return (
    <div className="devtools-page">
      <div className="devtools-topbar">
        <div className="devtools-tabs" role="tablist" aria-label="开发者工具">
          {TOOLS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className="devtools-tab"
              aria-selected={tool === item.id}
              disabled={!item.ready}
              onClick={() => setTool(item.id)}
            >
              <DevtoolsIcon name={item.icon} />
              {item.name}
              {item.ready ? null : <span className="devtools-soon">规划中</span>}
            </button>
          ))}
        </div>
        <span className="devtools-topbar-spacer" />
        <Tag size="sm" dot>
          本地处理 · 不联网
        </Tag>
      </div>
      <div className="devtools-body">
        {tool === 'json' ? <JsonViewer /> : null}
        {tool === 'base64' ? <Base64UrlTool /> : null}
      </div>
    </div>
  )
}
