/** 网络工具箱页：左侧工具导航，右侧按工具切换局域网设备与 Ping。 */

import './styles.css'
import type { NetworkInfo } from '@fangcun/contracts'
import { networkChannels, networkInfoSchema } from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { IconButton, Tag } from '@fangcun/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { DevicesPanel } from './devices-panel'
import { NetworkIcon } from './icons'
import { PingPanel } from './ping-panel'

type ToolName = 'devices' | 'ping'

/** 网络工具箱：当前交付局域网设备与 Ping，其余诊断小工具标为规划中。 */
export function NetworkPage() {
  const [info, setInfo] = useState<NetworkInfo | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [deviceCount, setDeviceCount] = useState<number | null>(null)
  const [tool, setTool] = useState<ToolName>('devices')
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

  const target = useMemo(
    () => info?.interfaces.find((item) => item.address === selected) ?? null,
    [info, selected],
  )

  const changeAddress = useCallback((address: string) => {
    setSelected(address)
    setDeviceCount(null)
  }, [])

  return (
    <div className="network-page">
      <aside className="network-rail" aria-label="网络工具">
        <div className="network-rail-head">
          <strong>网络工具箱</strong>
          <span>诊断 · 发现 · 查询</span>
        </div>
        <div className="network-rail-scroll">
          <div className="network-rail-label">发现</div>
          <button
            type="button"
            className={`network-rail-item${tool === 'devices' ? ' active' : ''}`}
            aria-current={tool === 'devices' ? 'page' : undefined}
            onClick={() => setTool('devices')}
          >
            <NetworkIcon name="network" />
            局域网设备
            <span className="network-rail-count">{deviceCount ?? '—'}</span>
          </button>

          <div className="network-rail-label">诊断</div>
          <button
            type="button"
            className={`network-rail-item${tool === 'ping' ? ' active' : ''}`}
            aria-current={tool === 'ping' ? 'page' : undefined}
            onClick={() => setTool('ping')}
          >
            <NetworkIcon name="activity" />
            Ping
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
            {tool === 'devices' ? '局域网扫描' : 'ICMP 回显请求'}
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
          {tool === 'devices' ? (
            <DevicesPanel
              info={info}
              selected={selected}
              onSelect={changeAddress}
              onCountChange={setDeviceCount}
            />
          ) : (
            <PingPanel gateway={info?.gateway ?? null} />
          )}
        </div>
      </div>
    </div>
  )
}
