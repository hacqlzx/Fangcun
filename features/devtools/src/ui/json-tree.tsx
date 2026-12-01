/** JSON 树形查看：可折叠节点、类型着色、复制路径与值，并对超大容器分页展开。 */

import { Button, IconButton } from '@fangcun/ui'
import { useEffect, useState } from 'react'
import { copyValueText, type JsonValue, nodePath } from '../shared/json'
import { DevtoolsIcon } from './icons'

/** 单个容器一次最多渲染的子项数，避免巨型数组一次铺满 DOM。 */
const CHILD_LIMIT = 120
/** 默认展开到第二层：配置文件通常一眼能看完。 */
const DEFAULT_EXPAND_DEPTH = 2

export interface JsonTreeProps {
  readonly value: JsonValue
  readonly sortKeys: boolean
  readonly onCopy: (text: string, message: string) => void
}

interface NodeProps {
  readonly node: JsonValue
  readonly name: string | number | null
  readonly path: string
  readonly depth: number
  readonly sortKeys: boolean
  readonly overrides: ReadonlyMap<string, boolean>
  readonly showAll: ReadonlySet<string>
  readonly onToggle: (path: string, expanded: boolean) => void
  readonly onShowRemaining: (path: string) => void
  readonly onCopy: (text: string, message: string) => void
}

function entriesOf(
  node: JsonValue,
  sortKeys: boolean,
): readonly (readonly [string | number, JsonValue])[] {
  if (Array.isArray(node)) return node.map((item, index) => [index, item] as const)
  if (node !== null && typeof node === 'object') {
    const keys = Object.keys(node)
    if (sortKeys) keys.sort()
    return keys.map((key) => [key, node[key] ?? null] as const)
  }
  return []
}

function kindOf(value: JsonValue): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function previewOf(value: JsonValue): string {
  const text = typeof value === 'string' ? JSON.stringify(value) : String(value)
  return text.length > 160 ? `${text.slice(0, 160)}…` : text
}

/** 遍历所有容器路径，供展开 / 折叠全部使用。 */
function forEachContainer(node: JsonValue, path: string, visit: (path: string) => void): void {
  if (Array.isArray(node)) {
    for (let index = 0; index < node.length; index += 1) {
      forEachContainer(node[index] ?? null, nodePath(path, index), visit)
    }
    visit(path)
    return
  }
  if (node !== null && typeof node === 'object') {
    for (const key of Object.keys(node)) {
      forEachContainer(node[key] ?? null, nodePath(path, key), visit)
    }
    visit(path)
  }
}

/** 单行节点：容器显示子项数，原始值按类型着色。 */
function JsonNode({
  node,
  name,
  path,
  depth,
  sortKeys,
  overrides,
  showAll,
  onToggle,
  onShowRemaining,
  onCopy,
}: NodeProps) {
  const entries = entriesOf(node, sortKeys)
  const expanded = overrides.get(path) ?? depth < DEFAULT_EXPAND_DEPTH
  const visible = showAll.has(path) ? entries : entries.slice(0, CHILD_LIMIT)
  const isArray = Array.isArray(node)
  const hasChildren = entries.length > 0

  return (
    <>
      <div
        className="json-row"
        role="treeitem"
        tabIndex={-1}
        aria-level={depth + 1}
        aria-expanded={hasChildren ? expanded : undefined}
        style={{ paddingLeft: 6 + depth * 14 }}
      >
        <span className="json-caret-slot">
          {hasChildren ? (
            <button
              type="button"
              className={`json-caret${expanded ? ' is-open' : ''}`}
              aria-label={expanded ? '折叠' : '展开'}
              onClick={() => onToggle(path, expanded)}
            >
              <DevtoolsIcon name="chevron" />
            </button>
          ) : null}
        </span>
        {name === null ? (
          <span className="json-root">$</span>
        ) : typeof name === 'number' ? (
          <span className="json-index">{name}</span>
        ) : (
          <span className="json-key">{JSON.stringify(name)}</span>
        )}
        <span className="json-punc">:</span>
        {hasChildren ? (
          <>
            <span className="json-punc">{isArray ? '[' : '{'}</span>
            <span className="json-count">{entries.length} 项</span>
            <span className="json-punc">{isArray ? ']' : '}'}</span>
          </>
        ) : isArray || (node !== null && typeof node === 'object') ? (
          <span className="json-punc">{isArray ? '[ ]' : '{ }'}</span>
        ) : (
          <span
            className={`json-value json-value-${kindOf(node)}`}
            title={typeof node === 'string' ? node : undefined}
          >
            {previewOf(node)}
          </span>
        )}
        <span className="json-row-actions">
          <IconButton label="复制路径" size="sm" onClick={() => onCopy(path, '已复制路径')}>
            <DevtoolsIcon name="link" />
          </IconButton>
          <IconButton
            label="复制值"
            size="sm"
            onClick={() => onCopy(copyValueText(node), '已复制值')}
          >
            <DevtoolsIcon name="copy" />
          </IconButton>
        </span>
      </div>
      {expanded ? (
        <>
          {visible.map(([key, child]) => (
            <JsonNode
              key={String(key)}
              node={child}
              name={key}
              path={nodePath(path, key)}
              depth={depth + 1}
              sortKeys={sortKeys}
              overrides={overrides}
              showAll={showAll}
              onToggle={onToggle}
              onShowRemaining={onShowRemaining}
              onCopy={onCopy}
            />
          ))}
          {entries.length > visible.length ? (
            <button
              type="button"
              className="json-more"
              style={{ marginLeft: 20 + (depth + 1) * 14 }}
              onClick={() => onShowRemaining(path)}
            >
              显示剩余 {entries.length - visible.length} 项
            </button>
          ) : null}
        </>
      ) : null}
    </>
  )
}

/** 树形查看：展开状态只保存在本页，重新解析后回到默认层级。 */
export function JsonTree({ value, sortKeys, onCopy }: JsonTreeProps) {
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(() => new Map())
  const [showAll, setShowAll] = useState<ReadonlySet<string>>(() => new Set())

  // 输入变化会产生新的 value，旧路径上的折叠状态不再适用。
  useEffect(() => {
    setOverrides(new Map())
    setShowAll(new Set())
  }, [value])

  const handleToggle = (path: string, expanded: boolean) => {
    setOverrides((current) => new Map(current).set(path, !expanded))
  }

  const handleShowRemaining = (path: string) => {
    setShowAll((current) => new Set(current).add(path))
  }

  const toggleEveryContainer = (expand: boolean) => {
    const next = new Map<string, boolean>()
    forEachContainer(value, '$', (path) => next.set(path, expand))
    setOverrides(next)
  }

  return (
    <div className="json-tree" role="tree" aria-label="JSON 树形结构">
      <div className="json-tree-toolbar">
        <span className="devtools-meta">展开到第二层，可逐项折叠</span>
        <span className="devtools-spacer" />
        <Button size="sm" variant="ghost" onClick={() => toggleEveryContainer(true)}>
          <DevtoolsIcon name="expand" />
          展开全部
        </Button>
        <Button size="sm" variant="ghost" onClick={() => toggleEveryContainer(false)}>
          <DevtoolsIcon name="collapse" />
          折叠全部
        </Button>
      </div>
      <div className="json-tree-body">
        <JsonNode
          node={value}
          name={null}
          path="$"
          depth={0}
          sortKeys={sortKeys}
          overrides={overrides}
          showAll={showAll}
          onToggle={handleToggle}
          onShowRemaining={handleShowRemaining}
          onCopy={onCopy}
        />
      </div>
    </div>
  )
}
