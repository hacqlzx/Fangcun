/** 进程排行：总览里的 Top 5 与侧栏里的完整列表共用同一张表。 */

import type { MonitorProcess } from '@fangcun/contracts'
import { Segmented, Table, type TableColumn } from '@fangcun/ui'
import { useMemo, useState } from 'react'
import { formatBytes, formatPercent } from './format'
import { MonitorIcon } from './icons'

const TONES = ['sage', 'blue', 'sand', 'slate'] as const

function toneOfName(name: string): (typeof TONES)[number] {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return TONES[hash % TONES.length] ?? 'sage'
}

function nameCell(row: MonitorProcess) {
  return (
    <span className="monitor-proc-name">
      <i className={`is-${toneOfName(row.name)}`}>{row.name.slice(0, 1).toUpperCase()}</i>
      <span className="monitor-proc-text" title={`${row.name} (${row.pid})`}>
        {row.name}
      </span>
    </span>
  )
}

function columns(withFps: boolean): readonly TableColumn<MonitorProcess>[] {
  const list: TableColumn<MonitorProcess>[] = [
    { key: 'name', header: '进程', render: nameCell },
    {
      key: 'cpu',
      header: 'CPU',
      width: 64,
      align: 'right',
      render: (row) => formatPercent(row.cpu),
    },
    {
      key: 'memory',
      header: '内存',
      width: 76,
      align: 'right',
      render: (row) => formatBytes(row.memoryBytes),
    },
    {
      key: 'gpu',
      header: 'GPU',
      width: 56,
      align: 'right',
      render: (row) => (row.gpu === null ? '--' : formatPercent(row.gpu)),
    },
  ]
  if (withFps) {
    list.push({
      key: 'fps',
      header: '帧率',
      width: 56,
      align: 'right',
      render: (row) => (row.fps === null ? '--' : `${Math.round(row.fps)}`),
    })
  }
  list.push({
    key: 'pid',
    header: 'PID',
    width: 64,
    align: 'right',
    render: (row) => row.pid,
  })
  return list
}

/** 总览 Top 5：只读、按 CPU 排序，点「全部进程」再进完整列表。 */
export function ProcessTable({ rows }: { readonly rows: readonly MonitorProcess[] }) {
  return (
    <Table
      ariaLabel="进程占用排行"
      columns={columns(false)}
      rows={rows}
      rowKey={(row) => String(row.pid)}
      empty="等待采样"
    />
  )
}

type SortKey = 'cpu' | 'memory'

/** 完整进程列表：搜索 + CPU / 内存排序，最多展示 50 行。 */
export function ProcessList({
  rows,
  processCount,
}: {
  readonly rows: readonly MonitorProcess[]
  readonly processCount: number
}) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('cpu')
  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const matched =
      keyword === ''
        ? rows
        : rows.filter(
            (row) => row.name.toLowerCase().includes(keyword) || String(row.pid).includes(keyword),
          )
    return [...matched]
      .sort((left, right) =>
        sort === 'cpu' ? right.cpu - left.cpu : right.memoryBytes - left.memoryBytes,
      )
      .slice(0, 50)
  }, [rows, query, sort])

  return (
    <div className="monitor-proc-list">
      <div className="monitor-proc-tools">
        <label className="monitor-search">
          <MonitorIcon name="search" size={13} />
          <input
            aria-label="搜索进程或 PID"
            placeholder="搜索进程或 PID"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span className="monitor-proc-count">共 {processCount} 个进程</span>
        <Segmented
          ariaLabel="进程排序"
          value={sort}
          onChange={(value) => setSort(value as SortKey)}
          options={[
            { value: 'cpu', label: '按 CPU' },
            { value: 'memory', label: '按内存' },
          ]}
        />
      </div>
      <Table
        fill
        ariaLabel="全部进程"
        columns={columns(true)}
        rows={filtered}
        rowKey={(row) => String(row.pid)}
        empty="没有匹配的进程"
      />
    </div>
  )
}
