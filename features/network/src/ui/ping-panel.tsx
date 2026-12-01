/** Ping 面板：参数表单、运行状态与结果区。 */

import './ping.css'
import type { NetworkPingAttempt, NetworkPingSummary } from '@fangcun/contracts'
import {
  networkChannels,
  networkPingCancelInputSchema,
  networkPingEventSchema,
  networkPingInputSchema,
  networkPingStartOutcomeSchema,
  networkVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { Button, Input, Panel, Select, Tag, type TagTone } from '@fangcun/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { summarizePingAttempts } from '../shared/ping'
import { NetworkIcon } from './icons'
import { countOptions, intervalOptions, packetOptions, timeoutOptions } from './ping-format'
import { PingResults } from './ping-results'

type PingPhase = 'idle' | 'running' | 'done' | 'stopped' | 'error'

const phaseText: Record<PingPhase, string> = {
  idle: '待检测',
  running: '进行中',
  done: '已完成',
  stopped: '已停止',
  error: '失败',
}

const phaseTone: Record<PingPhase, TagTone> = {
  idle: 'neutral',
  running: 'accent',
  done: 'good',
  stopped: 'warn',
  error: 'bad',
}

export interface PingPanelProps {
  readonly gateway: string | null
}

/** 一次只跑一个 Ping；离开页面或点停止都会通知主进程结束当前运行。 */
export function PingPanel({ gateway }: PingPanelProps) {
  const [target, setTarget] = useState(gateway ?? '223.5.5.5')
  const [count, setCount] = useState('8')
  const [intervalMs, setIntervalMs] = useState('1000')
  const [packetSize, setPacketSize] = useState('32')
  const [timeoutMs, setTimeoutMs] = useState('2000')
  const [attempts, setAttempts] = useState<NetworkPingAttempt[]>([])
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(null)
  const [phase, setPhase] = useState<PingPhase>('idle')
  const [error, setError] = useState<string | null>(null)
  const runIdRef = useRef<string | null>(null)
  const touched = useRef(false)

  // 网络信息晚于页面到达时，未手动改过目标就用默认网关。
  useEffect(() => {
    if (!touched.current && gateway !== null) setTarget(gateway)
  }, [gateway])

  useEffect(
    () =>
      listen(networkChannels.pingEvent, networkPingEventSchema, (event) => {
        if (event.runId !== runIdRef.current) return
        if (event.kind === 'attempt') {
          const attempt = event.attempt
          setAttempts((current) => [...current, attempt])
          if (attempt.address !== null) {
            setResolvedAddress((current) => current ?? attempt.address)
          }
          return
        }
        runIdRef.current = null
        if (event.kind === 'done') {
          setResolvedAddress(event.resolvedAddress)
          setPhase(event.cancelled ? 'stopped' : 'done')
          return
        }
        setError(event.error.message)
        setPhase('error')
      }),
    [],
  )

  useEffect(
    () => () => {
      const runId = runIdRef.current
      if (runId === null) return
      // 页面卸载后没有地方展示错误，这里只尽力停止主进程任务。
      void call(
        networkChannels.pingCancel,
        { request: networkPingCancelInputSchema, response: networkVoidOutcomeSchema },
        { runId },
      ).catch(() => undefined)
    },
    [],
  )

  const start = useCallback(async () => {
    if (phase === 'running' || target.trim() === '') return
    const runId = crypto.randomUUID()
    runIdRef.current = runId
    setAttempts([])
    setResolvedAddress(null)
    setError(null)
    setPhase('running')
    try {
      const outcome = await call(
        networkChannels.pingStart,
        { request: networkPingInputSchema, response: networkPingStartOutcomeSchema },
        {
          runId,
          target: target.trim(),
          count: Number(count),
          intervalMs: Number(intervalMs),
          packetSize: Number(packetSize),
          timeoutMs: Number(timeoutMs),
        },
      )
      if (!outcome.ok) {
        runIdRef.current = null
        setError(outcome.error.message)
        setPhase('error')
      }
    } catch (cause) {
      runIdRef.current = null
      setError(cause instanceof Error ? cause.message : 'Ping 未能启动')
      setPhase('error')
    }
  }, [phase, target, count, intervalMs, packetSize, timeoutMs])

  const stop = useCallback(async () => {
    const runId = runIdRef.current
    if (runId === null) return
    try {
      const outcome = await call(
        networkChannels.pingCancel,
        { request: networkPingCancelInputSchema, response: networkVoidOutcomeSchema },
        { runId },
      )
      if (!outcome.ok) setError(outcome.error.message)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '停止 Ping 失败')
    }
  }, [])

  const summary = useMemo<NetworkPingSummary>(() => summarizePingAttempts(attempts), [attempts])
  const quickTargets = useMemo(() => {
    const list = gateway === null ? [] : [{ label: '网关', value: gateway }]
    return [
      ...list,
      { label: '223.5.5.5', value: '223.5.5.5' },
      { label: '1.1.1.1', value: '1.1.1.1' },
    ]
  }, [gateway])
  const locked = phase === 'running'

  return (
    <section className="network-ping">
      <Panel
        title="Ping"
        actions={
          <span data-state={phase}>
            <Tag tone={phaseTone[phase]} size="sm" dot={locked}>
              {phaseText[phase]}
            </Tag>
          </span>
        }
      >
        <div className="ping-form-body">
          <div className="ping-field">
            <span>目标</span>
            <Input
              aria-label="Ping 目标"
              value={target}
              spellCheck={false}
              placeholder="域名或 IPv4"
              onChange={(event) => {
                touched.current = true
                setTarget(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !locked) void start()
              }}
            />
          </div>

          <div className="ping-targets">
            {quickTargets.map((item) => (
              <button
                key={item.value}
                type="button"
                disabled={locked}
                onClick={() => {
                  touched.current = true
                  setTarget(item.value)
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="ping-field-row">
            <div>
              <span>次数</span>
              <Select
                options={countOptions}
                value={count}
                onChange={setCount}
                ariaLabel="次数"
                disabled={locked}
              />
            </div>
            <div>
              <span>间隔</span>
              <Select
                options={intervalOptions}
                value={intervalMs}
                onChange={setIntervalMs}
                ariaLabel="间隔"
                disabled={locked}
              />
            </div>
          </div>

          <div className="ping-field-row">
            <div>
              <span>包大小</span>
              <Select
                options={packetOptions}
                value={packetSize}
                onChange={setPacketSize}
                ariaLabel="包大小"
                disabled={locked}
              />
            </div>
            <div>
              <span>超时</span>
              <Select
                options={timeoutOptions}
                value={timeoutMs}
                onChange={setTimeoutMs}
                ariaLabel="超时"
                disabled={locked}
              />
            </div>
          </div>

          <div className="ping-actions">
            <Button
              variant="primary"
              onClick={() => void start()}
              disabled={locked || target.trim() === ''}
            >
              <NetworkIcon name="play" />
              开始 Ping
            </Button>
            <Button onClick={() => void stop()} disabled={!locked}>
              <NetworkIcon name="stop" />
              停止
            </Button>
          </div>

          {error === null ? null : <p className="ping-error">{error}</p>}
          <p className="ping-note">
            Ping 使用系统 ICMP 回显请求；单次超时只记入回包，不会中断其他工具。
          </p>
        </div>
      </Panel>

      <PingResults
        target={target.trim()}
        attempts={attempts}
        summary={summary}
        resolvedAddress={resolvedAddress}
        running={locked}
      />
    </section>
  )
}
