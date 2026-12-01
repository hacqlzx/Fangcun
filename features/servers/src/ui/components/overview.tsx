/** 服务器概览：状态提示、指标卡与最近日志摘要。 */

import type {
  ServersLogResult,
  ServersMetricSnapshot,
  ServersProfileSummary,
  ServersStatus,
} from '@fangcun/contracts'
import { Button, Icon, Status } from '@fangcun/ui'
import { useEffect, useRef } from 'react'
import { barWidth, formatBytes, formatClock, formatRate, formatUptime, percent } from '../format'
import { ServersLogLines } from './logs'

type ConnectionState = 'connected' | 'connecting' | 'disconnected'
type StatusKind = 'good' | 'warn' | 'muted'

/** 概览摘要展示的日志条数；完整 300 行在「日志」页签查看。 */
const LOG_PREVIEW_LIMIT = 100

interface ServersOverviewProps {
  readonly profile: ServersProfileSummary
  readonly activeStatus: ServersStatus
  readonly snapshot: ServersMetricSnapshot | null
  readonly connection: ConnectionState
  readonly connectionKind: StatusKind
  readonly spark: string | null
  readonly diskPercent: number | null
  readonly log: ServersLogResult | null
  readonly logLoading: boolean
  readonly onRefresh: () => void
  readonly onRefreshLog: () => void
  readonly onOpenLogs: () => void
  readonly onOpenSettings: () => void
  readonly onOpenFiles: () => void
}

export function ServersOverview({
  profile,
  activeStatus,
  snapshot,
  connection,
  connectionKind,
  spark,
  diskPercent,
  log,
  logLoading,
  onRefresh,
  onRefreshLog,
  onOpenLogs,
  onOpenSettings,
  onOpenFiles,
}: ServersOverviewProps) {
  // 日志按时间倒序展示，最新一条在顶部；重新读取后回到顶部。
  const logBody = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = logBody.current
    if (element !== null) element.scrollTop = 0
  }, [log?.fetchedAt])

  return (
    <div className="servers-overview">
      {!profile.statusEnabled ? (
        <div className="servers-status-note">
          <strong>状态采集已关闭</strong>
          <span>打开设置里的「采集服务器状态」，概览会每 5 秒读取 CPU、内存、磁盘与网络。</span>
          <Button onClick={onOpenSettings}>
            <Icon name="settings" size={16} />
            打开设置
          </Button>
        </div>
      ) : activeStatus.state === 'error' ? (
        <div className="servers-status-note is-error">
          <strong>暂时无法读取状态</strong>
          <span>{activeStatus.message ?? '请检查 SSH 连接与密码后重试。'}</span>
          <Button onClick={onRefresh}>
            <Icon name="refresh" size={16} />
            重试
          </Button>
        </div>
      ) : activeStatus.state === 'unavailable' ? (
        <div className="servers-status-note">
          <strong>状态采集不可用</strong>
          <span>{activeStatus.message ?? '需要 Linux 与 /proc。文件页仍可正常使用。'}</span>
          <Button onClick={onRefresh}>
            <Icon name="refresh" size={16} />
            重试
          </Button>
          <Button onClick={onOpenFiles}>
            <Icon name="folder" size={16} />
            打开文件页
          </Button>
        </div>
      ) : null}

      <div className="servers-cards">
        <article className="servers-card">
          <header>
            <span>CPU</span>
            <span>{activeStatus.state === 'sampling' ? '采样中' : '最近 5 秒'}</span>
          </header>
          <div className="servers-card-value">
            <strong>{percent(snapshot?.cpuPercent ?? null)}</strong>
            <span>
              {snapshot?.cores === null || snapshot?.cores === undefined
                ? ''
                : `${snapshot.cores} 核`}
            </span>
          </div>
          <svg
            className="servers-spark"
            viewBox="0 0 260 46"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {spark === null ? (
              <line x1="0" y1="40" x2="260" y2="40" className="servers-spark-wait" />
            ) : (
              <path d={spark} className="servers-spark-line" />
            )}
          </svg>
          <footer>
            <span>采样</span>
            <span>每 5 秒</span>
          </footer>
        </article>

        <article className="servers-card">
          <header>
            <span>内存</span>
            <span>物理内存</span>
          </header>
          <div className="servers-card-value">
            <strong>{percent(snapshot?.memoryPercent ?? null)}</strong>
            <span>
              {formatBytes(snapshot?.memoryUsedBytes ?? null)} /{' '}
              {formatBytes(snapshot?.memoryTotalBytes ?? null)}
            </span>
          </div>
          <div className="servers-bar">
            <i style={{ width: barWidth(snapshot?.memoryPercent ?? null) }} />
          </div>
          <footer>
            <span>可用</span>
            <span className="mono">
              {formatBytes(
                snapshot?.memoryTotalBytes !== null &&
                  snapshot?.memoryTotalBytes !== undefined &&
                  snapshot.memoryUsedBytes !== null
                  ? snapshot.memoryTotalBytes - snapshot.memoryUsedBytes
                  : null,
              )}
            </span>
          </footer>
        </article>

        <article className="servers-card">
          <header>
            <span>磁盘</span>
            <span>{profile.connection.rootPath}</span>
          </header>
          <div className="servers-card-value">
            <strong>{percent(snapshot?.diskPercent ?? diskPercent)}</strong>
            <span>
              {formatBytes(snapshot?.diskUsedBytes ?? null)} /{' '}
              {formatBytes(snapshot?.diskTotalBytes ?? null)}
            </span>
          </div>
          <div className="servers-bar">
            <i style={{ width: barWidth(snapshot?.diskPercent ?? diskPercent) }} />
          </div>
          <footer>
            <span>容量来源</span>
            <span>SFTP statvfs</span>
          </footer>
        </article>

        <article className="servers-card">
          <header>
            <span>系统</span>
            <span>只读</span>
          </header>
          <div className="servers-card-value">
            <strong>{formatUptime(snapshot?.uptimeSeconds ?? null)}</strong>
            <span>{snapshot?.osName || 'Linux'}</span>
          </div>
          <div className="servers-kv">
            <span>内核</span>
            <span className="mono">{snapshot?.kernel || '—'}</span>
          </div>
          <footer>
            <span>进程</span>
            <span>
              {snapshot?.processes === null || snapshot?.processes === undefined
                ? '—'
                : `${snapshot.processes} 个`}
            </span>
          </footer>
        </article>

        <article className="servers-card">
          <header>
            <span>网络</span>
            <span>全部网卡</span>
          </header>
          <div className="servers-net">
            <div>
              <span>下载</span>
              <strong>{formatRate(snapshot?.netRxBytesPerSecond ?? null)}</strong>
            </div>
            <div>
              <span>上传</span>
              <strong>{formatRate(snapshot?.netTxBytesPerSecond ?? null)}</strong>
            </div>
          </div>
          <div className="servers-kv">
            <span>来源</span>
            <span className="mono">/proc/net/dev</span>
          </div>
          <footer>
            <span>首次采样</span>
            <span>只显示速率差值</span>
          </footer>
        </article>

        <article className="servers-card">
          <header>
            <span>连接</span>
            <span>{connection === 'connected' ? 'SFTP 已连接' : 'SFTP 未连接'}</span>
          </header>
          <div className="servers-conn">
            <Status kind={connectionKind}>
              {connection === 'connected' ? '已连接' : '未连接'}
            </Status>
            <span className="mono">
              {profile.connection.username}@{profile.connection.host}
            </span>
          </div>
          <div className="servers-kv">
            <span>主机指纹</span>
            <span>SHA256 · 已固定</span>
          </div>
          <footer>
            <span>登录用户</span>
            <span>
              {snapshot?.users === null || snapshot?.users === undefined
                ? '—'
                : `${snapshot.users} 人`}
            </span>
          </footer>
        </article>
      </div>

      <section className="servers-log-preview" aria-label="最近日志">
        <header>
          <span className="servers-log-preview-title">最近日志</span>
          <span className="servers-log-preview-note">
            {connection !== 'connected'
              ? '连接后显示系统日志'
              : log === null
                ? logLoading
                  ? '读取中'
                  : '尚未读取'
                : `系统日志 · ${Math.min(log.lines.length, LOG_PREVIEW_LIMIT)} 条 · ${formatClock(log.fetchedAt)}`}
          </span>
          <span className="files-spacer" />
          <Button
            variant="link"
            className="servers-log-preview-action"
            onClick={onRefreshLog}
            disabled={connection !== 'connected' || logLoading}
          >
            <Icon name="refresh" size={14} />
            刷新
          </Button>
          <Button variant="link" className="servers-log-preview-action" onClick={onOpenLogs}>
            <Icon name="arrow" size={14} />
            查看全部
          </Button>
        </header>
        <div className="servers-log-preview-body" ref={logBody}>
          {connection !== 'connected' ? (
            <p className="servers-log-preview-empty">连接后可查看最近的系统日志。</p>
          ) : log === null ? (
            <p className="servers-log-preview-empty">
              {logLoading ? '正在读取日志…' : '还没有读取日志。'}
            </p>
          ) : log.lines.length === 0 ? (
            <p className="servers-log-preview-empty">没有读到日志行。</p>
          ) : (
            <ServersLogLines lines={log.lines.slice(-LOG_PREVIEW_LIMIT).reverse()} />
          )}
        </div>
      </section>
    </div>
  )
}
