/** 服务器工作台卡：1×1 紧凑指标，2×1 / 2×2 完整状态与容量。 */

import type { FeatureWidgetContext, WidgetStatus } from '@fangcun/contracts'
import {
  Button,
  WidgetEmpty,
  WidgetFoot,
  WidgetHead,
  WidgetIconButton,
  WidgetLink,
} from '@fangcun/ui'
import { RefreshGlyph, ServerGlyph } from './icons'
import { barWidth, formatGib, formatPercent, formatRate, serversStatus } from './status'
import { useServersOverview } from './use-servers-overview'
import './widgets.css'

interface CompactProps {
  readonly tool: FeatureWidgetContext['tool']
  readonly status: WidgetStatus
  readonly profileCount: number
  readonly snapshot: {
    readonly cpuPercent: number | null
    readonly memoryPercent: number | null
    readonly diskPercent: number | null
  } | null
  readonly connected: boolean
  readonly openTool: () => void
}

/** 1×1：状态、CPU 与内存 / 磁盘两条迷你进度。 */
function ServersCompact({
  tool,
  status,
  profileCount,
  snapshot,
  connected,
  openTool,
}: CompactProps) {
  return (
    <section className={`wb-card wb-servers is-compact palette-${tool.palette}`} data-size="1x1">
      <header className="wb-servers-compact-head">
        <span className={`wb-glyph tone-${tool.tone}`}>
          <ServerGlyph />
        </span>
        <strong>{tool.name}</strong>
        <span className={`wb-status wb-status-${status.kind ?? 'muted'}`}>
          <span className="wb-status-dot" />
          {status.label}
        </span>
      </header>

      {profileCount === 0 ? (
        <div className="wb-servers-compact-empty">
          <span>添加后在这里查看状态</span>
          <WidgetLink label="添加" onClick={openTool} />
        </div>
      ) : snapshot === null ? (
        <div className="wb-servers-compact-empty">
          <span>{connected ? '已连接，等待采样' : '打开服务器连接并查看状态'}</span>
          <WidgetLink label="打开" onClick={openTool} />
        </div>
      ) : (
        <div className="wb-servers-compact-body">
          <div className="wb-servers-compact-metric">
            <span>CPU</span>
            <strong>{formatPercent(snapshot.cpuPercent)}</strong>
          </div>
          <div className="wb-servers-compact-bars">
            {(
              [
                ['内存', snapshot.memoryPercent],
                ['磁盘', snapshot.diskPercent],
              ] as const
            ).map(([label, value]) => (
              <div className="wb-servers-compact-bar" key={label}>
                <span>{label}</span>
                <div className="wb-meter">
                  <i style={{ width: barWidth(value) }} />
                </div>
                <strong>{formatPercent(value)}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      <footer className="wb-servers-compact-foot">
        <span>{connected ? '已连接' : '未连接'}</span>
        <WidgetLink label="打开" onClick={openTool} />
      </footer>
    </section>
  )
}

/** 服务器：连接状态 + CPU / 内存 / 磁盘 + 文件容量。 */
export function ServersWidget({ tool, size, openTool }: FeatureWidgetContext) {
  const servers = useServersOverview()
  const snapshot = servers.status?.snapshot ?? null
  const status = serversStatus(servers.state, servers.status, servers.profileCount)
  const connected = servers.state?.connected === true
  const subtitle =
    servers.activeName === null
      ? '服务器 · 状态与文件'
      : `${servers.activeName}${servers.host === null ? '' : ` · ${servers.host}`}`

  if (size === '1x1') {
    return (
      <ServersCompact
        tool={tool}
        status={status}
        profileCount={servers.profileCount}
        snapshot={snapshot}
        connected={connected}
        openTool={openTool}
      />
    )
  }

  return (
    <section className={`wb-card wb-servers palette-${tool.palette}`} data-size={size}>
      <WidgetHead
        tone={tool.tone}
        icon={<ServerGlyph />}
        title={tool.name}
        subtitle={subtitle}
        status={status}
        actions={
          <WidgetIconButton
            label="刷新服务器状态"
            onClick={servers.refresh}
            disabled={servers.status?.state === 'sampling'}
          >
            <RefreshGlyph />
          </WidgetIconButton>
        }
      />

      {servers.profileCount === 0 ? (
        <WidgetEmpty
          icon={<ServerGlyph />}
          title="还没有服务器"
          body="添加服务器后，可以在这里查看状态与文件容量。"
        >
          <Button variant="primary" onClick={openTool}>
            添加服务器
          </Button>
        </WidgetEmpty>
      ) : snapshot === null ? (
        <WidgetEmpty
          icon={<ServerGlyph />}
          title={
            servers.status?.state === 'sampling'
              ? '正在采样服务器状态…'
              : servers.status?.state === 'error'
                ? '暂时无法读取服务器状态'
                : connected
                  ? '已连接，等待状态采样'
                  : '服务器尚未连接'
          }
          body={
            servers.status?.state === 'error'
              ? (servers.status.message ?? '打开服务器检查密码与状态开关。')
              : '打开服务器后可以连接并查看 CPU、内存与磁盘。'
          }
        >
          <Button variant="primary" onClick={openTool}>
            打开服务器
          </Button>
        </WidgetEmpty>
      ) : (
        <div className="wb-servers-body">
          <div className="wb-servers-metrics">
            {(
              [
                ['CPU', snapshot.cpuPercent],
                ['内存', snapshot.memoryPercent],
                ['磁盘', snapshot.diskPercent],
              ] as const
            ).map(([label, value]) => (
              <div className="wb-metric" key={label}>
                <span>{label}</span>
                <div className="wb-meter">
                  <i style={{ width: barWidth(value) }} />
                </div>
                <strong>{formatPercent(value)}</strong>
              </div>
            ))}
          </div>
          <div className="wb-servers-net">
            <div>
              <span>下载</span>
              <strong>{formatRate(snapshot.netRxBytesPerSecond)}</strong>
            </div>
            <div>
              <span>上传</span>
              <strong>{formatRate(snapshot.netTxBytesPerSecond)}</strong>
            </div>
          </div>
          <div className="wb-servers-capacity">
            <span>文件容量</span>
            {connected ? (
              <>
                <strong>{formatGib(servers.capacity?.availableBytes ?? null)}</strong>
                <span>GiB 可用 · 共 {formatGib(servers.capacity?.totalBytes ?? null)} GiB</span>
              </>
            ) : (
              <span>连接后可读取</span>
            )}
          </div>
        </div>
      )}

      <WidgetFoot
        note={
          servers.status?.state === 'ready'
            ? '上次状态 · 打开概览后刷新'
            : connected
              ? 'SFTP · 主机指纹校验'
              : 'SSH / SFTP · 只读状态'
        }
      >
        <WidgetLink label="打开服务器" onClick={openTool} />
      </WidgetFoot>
    </section>
  )
}
