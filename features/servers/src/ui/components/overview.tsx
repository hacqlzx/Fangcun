/** 服务器概览：状态提示、指标卡与负载趋势。 */

import type {
  ServersMetricSnapshot,
  ServersProfileSummary,
  ServersStatus,
} from '@fangcun/contracts'
import { Button, Status } from '@fangcun/ui'
import { barWidth, formatBytes, formatLoad, formatRate, formatUptime, percent } from '../format'

type ConnectionState = 'connected' | 'connecting' | 'disconnected'
type StatusKind = 'good' | 'warn' | 'muted'

interface ServersOverviewProps {
  readonly profile: ServersProfileSummary
  readonly activeStatus: ServersStatus
  readonly snapshot: ServersMetricSnapshot | null
  readonly connection: ConnectionState
  readonly connectionKind: StatusKind
  readonly spark: string | null
  readonly peakLoad: number | null
  readonly loadSpark: string | null
  readonly loadArea: string | null
  readonly diskPercent: number | null
  readonly onRefresh: () => void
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
  peakLoad,
  loadSpark,
  loadArea,
  diskPercent,
  onRefresh,
  onOpenSettings,
  onOpenFiles,
}: ServersOverviewProps) {
  return (
    <div className="servers-overview">
      {!profile.statusEnabled ? (
        <div className="servers-status-note">
          <strong>状态采集已关闭</strong>
          <span>打开设置里的「采集服务器状态」，概览会每 5 秒读取 CPU、内存、磁盘与网络。</span>
          <Button onClick={onOpenSettings}>打开设置</Button>
        </div>
      ) : activeStatus.state === 'error' ? (
        <div className="servers-status-note is-error">
          <strong>暂时无法读取状态</strong>
          <span>{activeStatus.message ?? '请检查 SSH 连接与密码后重试。'}</span>
          <Button onClick={onRefresh}>重试</Button>
        </div>
      ) : activeStatus.state === 'unavailable' ? (
        <div className="servers-status-note">
          <strong>状态采集不可用</strong>
          <span>{activeStatus.message ?? '需要 Linux 与 /proc。文件页仍可正常使用。'}</span>
          <Button onClick={onRefresh}>重试</Button>
          <Button onClick={onOpenFiles}>打开文件页</Button>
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

      <section className="servers-load-card" aria-label="负载趋势">
        <header>
          <span className="servers-load-title">负载趋势</span>
          <span className="servers-load-note">最近 2 分钟 · 峰值 {formatLoad(peakLoad)}</span>
        </header>
        <div className="servers-load-values">
          <div>
            <span>1 分钟</span>
            <strong>{formatLoad(snapshot?.load?.[0] ?? null)}</strong>
          </div>
          <div>
            <span>5 分钟</span>
            <strong>{formatLoad(snapshot?.load?.[1] ?? null)}</strong>
          </div>
          <div>
            <span>15 分钟</span>
            <strong>{formatLoad(snapshot?.load?.[2] ?? null)}</strong>
          </div>
        </div>
        <svg
          className="servers-load-spark"
          viewBox="0 0 600 58"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <g className="servers-load-grid">
            <line x1="0" y1="16.5" x2="600" y2="16.5" />
            <line x1="0" y1="29" x2="600" y2="29" />
            <line x1="0" y1="41.5" x2="600" y2="41.5" />
          </g>
          {loadSpark === null ? (
            <line x1="0" y1="54" x2="600" y2="54" className="servers-spark-wait" />
          ) : (
            <>
              <path d={loadArea ?? undefined} className="servers-load-area" />
              <path d={loadSpark} className="servers-spark-line" />
            </>
          )}
        </svg>
        <footer>
          <span>按 1 分钟负载绘制，纵轴自适应</span>
          <span>
            {snapshot?.cores === null || snapshot?.cores === undefined
              ? '—'
              : `${snapshot.cores} 核`}{' '}
            · 5 秒采样
          </span>
        </footer>
      </section>

      <p className="servers-footnote">
        状态通过只读 SSH 命令采集，5 秒刷新，离开概览或最小化时暂停；文件页不受状态失败影响。
      </p>
    </div>
  )
}
