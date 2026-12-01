/** 局域网设备面板：扫描当前子网并展示在线设备。 */

import type { NetworkDevice, NetworkInfo, NetworkScanResult } from '@fangcun/contracts'
import {
  networkChannels,
  networkScanInputSchema,
  networkScanOutcomeSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { Button, Panel, Select, Table, type TableColumn, Tag } from '@fangcun/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  deviceTitle,
  formatDuration,
  formatLatency,
  formatTime,
  roleIcon,
  roleText,
} from './format'
import { NetworkIcon } from './icons'

/** 设备列表列定义：与页面状态无关，放模块级避免每次渲染重建。 */
const deviceColumns: readonly TableColumn<NetworkDevice>[] = [
  {
    key: 'device',
    header: '设备',
    width: 'auto',
    render: (device) => (
      <span className="network-device">
        <span className="network-device-glyph">
          <NetworkIcon name={roleIcon(device.role)} />
        </span>
        <span className="network-device-copy">
          <strong>{deviceTitle(device)}</strong>
          <em>
            {roleText[device.role]}
            {device.isGateway && device.role !== 'gateway' ? ' · 默认网关' : ''}
          </em>
        </span>
      </span>
    ),
  },
  {
    key: 'ip',
    header: 'IP 地址',
    width: 128,
    className: 'network-mono',
    render: (device) => device.ip,
  },
  {
    key: 'mac',
    header: 'MAC 地址',
    width: 152,
    className: 'network-mono',
    render: (device) => device.mac ?? '—',
  },
  {
    key: 'latency',
    header: '延迟',
    width: 78,
    align: 'right',
    className: 'network-mono',
    render: (device) => formatLatency(device.latencyMs),
  },
  {
    key: 'ports',
    header: '开放端口',
    width: 'minmax(140px, 1fr)',
    render: (device) =>
      device.openPorts.length === 0 ? (
        <span className="network-dim">—</span>
      ) : (
        <span className="network-ports">
          {device.openPorts.map((port) => (
            <span key={port} className="network-port">
              {port}
            </span>
          ))}
        </span>
      ),
  },
  {
    key: 'state',
    header: '状态',
    width: 70,
    render: (device) =>
      device.isSelf ? (
        <Tag tone="accent" size="sm">
          本机
        </Tag>
      ) : device.isGateway ? (
        <Tag tone="good" size="sm">
          网关
        </Tag>
      ) : (
        <Tag tone="good" size="sm" dot>
          在线
        </Tag>
      ),
  },
]

export interface DevicesPanelProps {
  readonly info: NetworkInfo | null
  readonly selected: string | null
  readonly onSelect: (address: string) => void
  readonly onCountChange: (count: number | null) => void
}

/** 局域网设备面板：网段选择、扫描按钮与设备表。 */
export function DevicesPanel({ info, selected, onSelect, onCountChange }: DevicesPanelProps) {
  const [result, setResult] = useState<NetworkScanResult | null>(null)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 换网段后旧结果不再代表当前子网，清空列表并同步侧栏计数。
  useEffect(() => {
    setResult(null)
    setError(null)
    onCountChange(null)
  }, [selected, onCountChange])

  const scan = useCallback(async () => {
    if (scanning) return
    setScanning(true)
    setError(null)
    try {
      const outcome = await call(
        networkChannels.scan,
        { request: networkScanInputSchema, response: networkScanOutcomeSchema },
        { address: selected },
      )
      if (!outcome.ok) {
        setError(outcome.error.detail ?? outcome.error.message)
        return
      }
      setResult(outcome.value)
      onCountChange(outcome.value.devices.length)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '局域网扫描未完成')
    } finally {
      setScanning(false)
    }
  }, [scanning, selected, onCountChange])

  const target = useMemo(
    () => info?.interfaces.find((item) => item.address === selected) ?? null,
    [info, selected],
  )
  const options = useMemo(
    () =>
      (info?.interfaces ?? []).map((item) => ({
        value: item.address,
        label: `${item.name} · ${item.address}/${item.prefixLength}`,
        description: `${item.hostCount} 台主机`,
      })),
    [info],
  )
  const disabled = scanning || info === null || info.interfaces.length === 0

  return (
    <>
      {error !== null ? (
        <div className="network-error" role="alert">
          <NetworkIcon name="alert" />
          <span>{error}</span>
        </div>
      ) : null}

      <Panel
        title={
          <span className="network-title">
            局域网设备
            <em>{result?.devices.length ?? '—'}</em>
          </span>
        }
        actions={
          <>
            {options.length > 1 ? (
              <Select
                className="network-select"
                options={options}
                value={selected ?? ''}
                onChange={onSelect}
                ariaLabel="选择扫描网段"
              />
            ) : null}
            <Button variant="primary" size="sm" onClick={() => void scan()} disabled={disabled}>
              <NetworkIcon name="scan" />
              {scanning ? '扫描中…' : '扫描'}
            </Button>
          </>
        }
        padded={false}
      >
        {result === null ? (
          <div className="network-empty">
            <span className="network-empty-glyph">
              <NetworkIcon name="network" />
            </span>
            <strong>扫描当前局域网</strong>
            <p>
              读取本机网卡后，逐个探测同网段主机的常见端口，并读取 ARP 邻居表，列出在线设备的 IP、
              MAC 与开放服务。
            </p>
            <Button variant="primary" onClick={() => void scan()} disabled={disabled}>
              <NetworkIcon name="scan" />
              {scanning ? '正在扫描…' : '开始扫描'}
            </Button>
          </div>
        ) : (
          <Table
            columns={deviceColumns}
            rows={result.devices}
            rowKey={(device) => device.ip}
            ariaLabel="局域网设备"
            empty="没有发现在线设备，试试重新扫描。"
            fill
          />
        )}
      </Panel>

      <p className="network-foot">
        {result === null
          ? `扫描会探测常见 TCP 端口并读取 ARP 邻居表，不会修改任何设备${target === null ? '' : ` · 当前网段 ${target.address}/${target.prefixLength}`}。`
          : `扫描于 ${formatTime(result.scannedAt)} · ${result.hostCount} 台主机 · 用时 ${formatDuration(result.durationMs)} · 发现 ${result.devices.length} 台设备`}
      </p>
    </>
  )
}
