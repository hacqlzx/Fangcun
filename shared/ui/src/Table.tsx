/** 共享表格控件：固定表头、行悬停与面板内滚动。 */

import type { ReactNode } from 'react'

export type TableAlign = 'left' | 'right' | 'center'

export interface TableColumn<T> {
  readonly key: string
  readonly header: ReactNode
  /** 数字按 px 处理；也可以传 `auto` / `minmax(...)` 这类合法 CSS 宽度。 */
  readonly width?: number | string
  readonly align?: TableAlign
  readonly className?: string
  readonly render: (row: T) => ReactNode
}

export interface TableProps<T> {
  readonly columns: readonly TableColumn<T>[]
  readonly rows: readonly T[]
  readonly rowKey: (row: T) => string
  readonly ariaLabel?: string
  /** 空列表文案；不传时显示「暂无内容」。 */
  readonly empty?: ReactNode
  /** 面板内滚动：外层撑满剩余高度，表头固定。 */
  readonly fill?: boolean
  readonly className?: string
  readonly rowClassName?: (row: T) => string | undefined
}

function alignClass(align: TableAlign | undefined): string | undefined {
  return align === undefined || align === 'left' ? undefined : `fc-table-align-${align}`
}

/** 全站统一表格：固定表头、行悬停、面板内滚动。 */
export function Table<T>({
  columns,
  rows,
  rowKey,
  ariaLabel,
  empty = '暂无内容',
  fill = false,
  className,
  rowClassName,
}: TableProps<T>) {
  const classes = ['fc-table', fill ? 'fc-table-fill' : '', className].filter(Boolean).join(' ')

  return (
    <div className={classes}>
      <div className="fc-table-scroll">
        <table className="fc-table-grid" aria-label={ariaLabel}>
          <colgroup>
            {columns.map((column) => (
              <col
                key={column.key}
                style={
                  column.width === undefined
                    ? undefined
                    : {
                        width:
                          typeof column.width === 'number' ? `${column.width}px` : column.width,
                      }
                }
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={[alignClass(column.align), column.className].filter(Boolean).join(' ')}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="fc-table-empty" colSpan={columns.length}>
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className={rowClassName?.(row)}>
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={[alignClass(column.align), column.className]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
