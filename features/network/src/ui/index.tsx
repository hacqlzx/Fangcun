/** 网络工具箱页：本机网卡概览与局域网设备扫描。 */

import './styles.css'
import type { NetworkDevice, NetworkInfo, NetworkScanResult } from '@fangcun/contracts'
import {
  networkChannels,
  networkInfoSchema,
  networkScanInputSchema,
  networkScanOutcomeSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { Button, IconButton, Panel, Select, Table, type TableColumn, Tag } from '@fangcun/ui'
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

/** 网络工具箱：目的是先落地「局域网设备」这一件小工具，其余诊断工具标为规划中。 */
export function NetworkPage() {
  const [info, setInfo] = useState<NetworkInfo | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [result, setResult] = useState<NetworkScanResult | null>(null)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadInfo = useCallback(async () => {
    try {
      const next = await call(networkChannels.info, { response: networkInfoSchema })
      setInfo(next)
      setError(null)
      setSelected((current) =>
        current !== null && next.interfaces.some((item) => item.address === current)
          ? current
          : (next.defaultAddress ?? next.interfaces[0]?.address ?? null),
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取本机网络信息失败')
    }
  }, [])

  useEffect(() => {
    void loadInfo()
  }, [loadInfo])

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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '局域网扫描未完成')
    } finally {
      setScanning(false)
    }
  }, [scanning, selected])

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
  const changeAddress = (address: string) => {
    setSelected(address)
    setResult(null)
  }
  const disabled = scanning || info === null || info.interfaces.length === 0

  return (
    <div className="network-page">
      <aside className="network-rail" aria-label="网络工具">
        <div className="network-rail-head">
          <strong>网络工具箱</strong>
          <span>诊断 · 发现 · 查询</span>
        </div>
        <div className="network-rail-scroll">
          <div className="network-rail-label">发现</div>
          <button type="button" className="network-rail-item active" aria-current="page">
            <NetworkIcon name="network" />
            局域网设备
            <span className="network-rail-count">{result?.devices.length ?? '—'}</span>
          </button>
          <div className="network-rail-label">诊断</div>
          <button type="button" className="network-rail-item" disabled>
            <NetworkIcon name="activity" />
            Ping
            <span className="network-rail-soon">规划中</span>
          </button>
          <button type="button" className="network-rail-item" disabled>
            <NetworkIcon name="globe" />
            DNS 与 HTTP
            <span className="network-rail-soon">规划中</span>
          </button>
          <button type="button" className="network-rail-item" disabled>
            <NetworkIcon name="plug" />
            端口
            <span className="network-rail-soon">规划中</span>
          </button>
        </div>
        <div className="network-rail-foot">
          {target === null ? (
            '正在读取网卡…'
          ) : (
            <>
              当前网段
              <br />
              <b>
                {target.address}/{target.prefixLength}
              </b>
            </>
          )}
        </div>
      </aside>

      <div className="network-main">
        <div className="network-strip">
          <Tag tone={info !== null && info.interfaces.length > 0 ? 'good' : 'warn'} dot>
            {info === null
              ? '读取中'
              : info.interfaces.length > 0
                ? '网络已连接'
                : '未发现局域网网卡'}
          </Tag>
          {target !== null ? (
            <span className="network-strip-text">
              <NetworkIcon name="wifi" />
              <b>
                {target.address}/{target.prefixLength}
              </b>
            </span>
          ) : null}
          {info !== null ? (
            <>
              <span className="network-strip-text">
                网关 <b>{info.gateway ?? '—'}</b>
              </span>
              <span className="network-strip-text">
                本机 <b>{info.hostname}</b>
              </span>
            </>
          ) : null}
          <span className="network-strip-spacer" />
          <span className="network-strip-text">
            {result === null ? '尚未扫描' : `扫描于 ${formatTime(result.scannedAt)}`}
          </span>
          <IconButton label="刷新网络信息" size="sm" onClick={() => void loadInfo()}>
            <NetworkIcon name="refresh" />
          </IconButton>
        </div>

        {error !== null ? (
          <div className="network-error" role="alert">
            <NetworkIcon name="alert" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="network-list">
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
                    onChange={changeAddress}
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
                  读取本机网卡后，逐个探测同网段主机的常见端口，列出在线设备的 IP、MAC 与开放服务。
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
              ? '扫描只探测常见 TCP 端口，不会修改任何设备。'
              : `扫描 ${result.hostCount} 台主机 · 用时 ${formatDuration(result.durationMs)} · 发现 ${result.devices.length} 台设备`}
          </p>
        </div>
      </div>
    </div>
  )
}
