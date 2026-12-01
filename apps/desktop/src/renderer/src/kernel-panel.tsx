/** 设置页功能包面板：展示基座注册的功能包状态与总线 / 服务诊断计数。 */

import {
  coreFeaturesChangedTopic,
  type FeatureState,
  type KernelDiagnostics,
  kernelChannels,
  kernelDiagnosticsSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { useBusState } from '@fangcun/plugin-sdk/renderer'
import { Button, Icon, Panel, Status } from '@fangcun/ui'
import { useCallback, useEffect, useState } from 'react'

const stateLabels: Record<FeatureState, string> = {
  discovered: '已发现',
  validated: '待启动',
  registered: '启动中',
  active: '运行中',
  disabled: '已停用',
  invalid: '清单无效',
  failed: '启动失败',
  blocked: '依赖阻塞',
  conflict: '服务冲突',
  stopped: '已停止',
}

function kindOf(state: FeatureState): 'good' | 'warn' | 'bad' | 'muted' {
  if (state === 'active') return 'good'
  if (state === 'failed' || state === 'invalid') return 'bad'
  if (state === 'blocked' || state === 'conflict') return 'warn'
  return 'muted'
}

/** 设置页：功能包注册状态 + 基座通信诊断；数据都来自基座 IPC / 保留事件。 */
export function KernelPanel() {
  const features = useBusState(coreFeaturesChangedTopic)
  const [diagnostics, setDiagnostics] = useState<KernelDiagnostics | null>(null)
  const [loading, setLoading] = useState(false)

  const loadDiagnostics = useCallback(() => {
    setLoading(true)
    void call(kernelChannels.kernelDiagnostics, { response: kernelDiagnosticsSchema })
      .then((value) => setDiagnostics(value))
      .catch(() => setDiagnostics(null))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadDiagnostics()
  }, [loadDiagnostics])

  const list = features.status === 'ready' ? features.data.features : []
  const topics = diagnostics?.topics ?? []
  const services = diagnostics?.services ?? []
  const subscribers = topics.reduce((total, topic) => total + topic.subscribers, 0)
  const counters = diagnostics?.counters ?? {}
  const entries = diagnostics?.entries ?? []

  return (
    <Panel
      padded={false}
      title="功能包"
      actions={
        <Button onClick={loadDiagnostics} disabled={loading}>
          <Icon name="refresh" size={16} />
          {loading ? '刷新中' : '刷新诊断'}
        </Button>
      }
    >
      <div className="kernel-list">
        {features.status === 'error' ? (
          <p className="kernel-empty">功能包状态不可用：{features.error.message}</p>
        ) : list.length === 0 ? (
          <p className="kernel-empty">当前构建没有启用功能包。</p>
        ) : (
          list.map((feature) => (
            <div className="kernel-item" key={feature.id}>
              <div className="kernel-item-main">
                <strong>
                  {feature.name}
                  <span className="kernel-meta">
                    {' '}
                    · {feature.id} · v{feature.version}
                  </span>
                </strong>
                {feature.reason === null ? null : (
                  <small className="kernel-item-reason">{feature.reason}</small>
                )}
              </div>
              <Status kind={kindOf(feature.state)}>{stateLabels[feature.state]}</Status>
            </div>
          ))
        )}
      </div>

      <div className="kernel-summary">
        <span>{topics.length} 个主题</span>
        <span>{subscribers} 个订阅</span>
        <span>{services.length} 个服务</span>
        <span>发布 {counters['bus.publish'] ?? 0}</span>
        <span>拒绝 {counters['bus.rejected'] ?? 0}</span>
        <span>调用 {counters['service.call.ok'] ?? 0}</span>
        <span>
          错误
          {(counters['service.call.error'] ?? 0) +
            (counters['service.error'] ?? 0) +
            (counters['bus.subscriber.error'] ?? 0)}
        </span>
      </div>

      {entries.length === 0 ? null : (
        <div className="kernel-entries">
          {entries
            .slice(-5)
            .reverse()
            .map((entry, index) => (
              <div className="kernel-entry" key={`${entry.at}-${entry.kind}-${index}`}>
                <span>{entry.kind}</span>
                <span>{entry.source}</span>
                <span>{entry.message}</span>
              </div>
            ))}
        </div>
      )}
    </Panel>
  )
}
