/** 服务器日志页：来源 / 级别 / 行数切换、关键词与时间过滤、等宽日志行。 */

import type { ServersLogLineLimit, ServersLogResult, ServersLogSource } from '@fangcun/contracts'
import {
  Input,
  Panel,
  Segmented,
  type SegmentedOption,
  Select,
  type SelectOption,
} from '@fangcun/ui'
import { useMemo, useState } from 'react'
import { filterLogLines, formatClock, type LogTimeRange, parseLogLine } from '../format'

type ConnectionState = 'connected' | 'connecting' | 'disconnected'
type LogLevel = 'all' | 'important'

interface ServersLogsViewProps {
  readonly connection: ConnectionState
  readonly source: ServersLogSource
  readonly lines: ServersLogLineLimit
  readonly log: ServersLogResult | null
  readonly loading: boolean
  readonly error: string | null
  readonly onSourceChange: (source: ServersLogSource) => void
  readonly onLinesChange: (lines: ServersLogLineLimit) => void
}

const SOURCE_OPTIONS: readonly SegmentedOption<ServersLogSource>[] = [
  { value: 'system', label: '系统' },
  { value: 'kernel', label: '内核' },
  { value: 'auth', label: '认证' },
]

const LEVEL_OPTIONS: readonly SegmentedOption<LogLevel>[] = [
  { value: 'all', label: <span title="显示全部日志">全部</span> },
  {
    value: 'important',
    label: (
      <span title="只显示警告与错误：warn / error / failed / denied / timeout 等">警告与错误</span>
    ),
  },
]

const RANGE_OPTIONS: readonly SelectOption[] = [
  { value: '0', label: '全部时间' },
  { value: '1', label: '最近 1 分钟' },
  { value: '5', label: '最近 5 分钟' },
  { value: '15', label: '最近 15 分钟' },
  { value: '60', label: '最近 1 小时' },
  { value: '1440', label: '最近 24 小时' },
]

const LINE_OPTIONS: readonly SelectOption[] = [
  { value: '100', label: '100 条' },
  { value: '300', label: '300 条' },
  { value: '500', label: '500 条' },
  { value: '1000', label: '1000 条' },
]

export function ServersLogsView({
  connection,
  source,
  lines,
  log,
  loading,
  error,
  onSourceChange,
  onLinesChange,
}: ServersLogsViewProps) {
  const [keyword, setKeyword] = useState('')
  const [range, setRange] = useState<LogTimeRange>(0)
  const [level, setLevel] = useState<LogLevel>('all')
  const allLines = log?.lines ?? []
  const visible = useMemo(
    () =>
      filterLogLines(allLines, {
        keyword,
        rangeMinutes: range,
        importantOnly: level === 'important',
      }),
    [allLines, keyword, range, level],
  )

  return (
    <div className="servers-logs">
      <div className="servers-logs-bar">
        <Segmented
          options={SOURCE_OPTIONS}
          value={source}
          onChange={onSourceChange}
          ariaLabel="日志来源"
          disabled={connection !== 'connected'}
        />
        <Segmented
          options={LEVEL_OPTIONS}
          value={level}
          onChange={setLevel}
          ariaLabel="日志级别筛选"
          disabled={connection !== 'connected'}
        />
        <span className="files-spacer" />
        <Select
          className="servers-logs-range"
          options={RANGE_OPTIONS}
          value={String(range)}
          onChange={(value) => setRange(Number(value) as LogTimeRange)}
          ariaLabel="日志时间范围"
          searchable={false}
          minPanelWidth={150}
          disabled={connection !== 'connected'}
        />
        <Input
          className="servers-logs-keyword"
          value={keyword}
          placeholder="过滤关键词，如 sshd、error"
          aria-label="过滤日志关键词"
          spellCheck={false}
          disabled={connection !== 'connected'}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <Select
          className="servers-logs-limit"
          options={LINE_OPTIONS}
          value={String(lines)}
          onChange={(value) => onLinesChange(Number(value) as ServersLogLineLimit)}
          ariaLabel="日志读取条数"
          searchable={false}
          minPanelWidth={120}
          disabled={connection !== 'connected'}
        />
        <span className="servers-logs-count">
          {log === null
            ? ''
            : `${visible.length} / ${log.lines.length} 行${log.truncated ? ' · 仅显示末尾' : ''} · ${formatClock(log.fetchedAt)}`}
        </span>
      </div>
      <Panel padded={false}>
        <div className="servers-logs-body" role="log" aria-label="服务器日志">
          {connection !== 'connected' ? (
            <p className="servers-logs-empty">选择「连接」后即可读取服务器日志。</p>
          ) : log === null && loading ? (
            <p className="servers-logs-empty">正在读取日志…</p>
          ) : log === null ? (
            <p className={error === null ? 'servers-logs-empty' : 'servers-logs-empty is-error'}>
              {error ?? '还没有读取日志。'}
            </p>
          ) : allLines.length === 0 ? (
            <p className="servers-logs-empty">
              没有读到日志行；该服务器可能没有 systemd journal，也没有对应日志文件。
            </p>
          ) : visible.length === 0 ? (
            <p className="servers-logs-empty">没有匹配的日志行，换个关键词、时间范围或级别试试。</p>
          ) : (
            <ServersLogLines lines={visible} />
          )}
        </div>
      </Panel>
    </div>
  )
}

export interface ServersLogLinesProps {
  readonly lines: readonly string[]
}

/** 日志行列表：时间戳与正文分行展示并按关键词着色；日志页与概览摘要共用。 */
export function ServersLogLines({ lines }: ServersLogLinesProps) {
  return (
    <ol className="servers-logs-lines">
      {lines.map((line, index) => {
        const parsed = parseLogLine(line)
        return (
          <li
            key={index}
            className={
              parsed.tone === 'normal' ? 'servers-log-line' : `servers-log-line is-${parsed.tone}`
            }
          >
            {parsed.time === null ? null : <time>{parsed.time}</time>}
            <span className="servers-log-text">{parsed.text}</span>
          </li>
        )
      })}
    </ol>
  )
}
