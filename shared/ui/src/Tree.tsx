/** 共享树控件：容器、树行与提示三个基础件，缩进由深度上下文维护。 */

import { createContext, type ReactNode, useContext } from 'react'

const TreeDepthContext = createContext(0)

export interface TreeProps {
  readonly ariaLabel: string
  /** 子级显示竖干 + 直角分支线；阅读器这类平铺树不传。 */
  readonly guides?: boolean
  readonly className?: string
  readonly children: ReactNode
}

/** 树容器：只负责 role、缩进与可选的分支线，行内容交给 TreeItem。 */
export function Tree({ ariaLabel, guides = false, className, children }: TreeProps) {
  const classes = ['fc-tree', className].filter(Boolean).join(' ')

  return (
    <div
      className={classes}
      role="tree"
      aria-label={ariaLabel}
      data-guides={guides ? 'true' : undefined}
    >
      <TreeDepthContext.Provider value={0}>{children}</TreeDepthContext.Provider>
    </div>
  )
}

export interface TreeItemProps {
  readonly label: ReactNode
  readonly icon?: ReactNode
  /** 传入箭头/文件夹图标节点；旋转由调用方决定。 */
  readonly chevron?: ReactNode
  readonly chevronPosition?: 'start' | 'end'
  readonly title?: string
  /** 不传时默认展开；与 children 一起决定是否渲染子级。 */
  readonly expanded?: boolean
  readonly onToggle?: (() => void) | undefined
  readonly onSelect?: (() => void) | undefined
  readonly onDoubleClick?: (() => void) | undefined
  readonly active?: boolean
  /** 行尾的操作按钮；overlay 模式悬停时浮在行右。 */
  readonly actions?: ReactNode
  readonly actionsMode?: 'inline' | 'overlay'
  readonly meta?: ReactNode
  readonly className?: string
  readonly children?: ReactNode
  readonly expandable?: boolean
}

/** 树行：左侧箭头、图标、标题，右侧操作；子级自动缩进并支持分支线。 */
export function TreeItem({
  label,
  icon,
  chevron,
  chevronPosition = 'start',
  title,
  expanded = true,
  onToggle,
  onSelect,
  onDoubleClick,
  active = false,
  actions,
  actionsMode = 'inline',
  meta,
  className,
  children,
  expandable,
}: TreeItemProps) {
  const depth = useContext(TreeDepthContext)
  const open = expanded && children !== undefined
  const select = onSelect ?? onToggle
  const classes = ['fc-tree-item', className].filter(Boolean).join(' ')
  const actionClasses = ['fc-tree-actions', actionsMode === 'overlay' ? 'is-overlay' : '']
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={classes}
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={expandable === true ? open : undefined}
      tabIndex={-1}
    >
      <div className={active ? 'fc-tree-row is-active' : 'fc-tree-row'}>
        <button
          type="button"
          className="fc-tree-row-main"
          title={title}
          onClick={select}
          onDoubleClick={onDoubleClick}
        >
          {chevronPosition === 'start' ? (
            <span className="fc-tree-chevron-slot">{chevron}</span>
          ) : null}
          {icon === undefined ? null : <span className="fc-tree-icon">{icon}</span>}
          <span className="fc-tree-label">{label}</span>
          {meta === undefined ? null : <span className="fc-tree-meta">{meta}</span>}
          {chevronPosition === 'end' ? (
            <span className="fc-tree-chevron-slot is-end">{chevron}</span>
          ) : null}
        </button>
        {actions === undefined ? null : <div className={actionClasses}>{actions}</div>}
      </div>
      {open ? (
        <div className="fc-tree-children">
          <TreeDepthContext.Provider value={depth + 1}>{children}</TreeDepthContext.Provider>
        </div>
      ) : null}
    </div>
  )
}

/** 树里的加载中 / 空文件夹提示，缩进与树行文字对齐。 */
export function TreeMessage({ children }: { readonly children: ReactNode }) {
  return <div className="fc-tree-message">{children}</div>
}
