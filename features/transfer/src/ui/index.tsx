/** 局域网快传电脑页：连接条、设备标签页聊天、文件列表与保存目录。 */

import './styles.css'
import {
  type TransferError,
  type TransferProgress,
  type TransferState,
  transferAddPathsInputSchema,
  transferAddressInputSchema,
  transferChannels,
  transferFileIdInputSchema,
  transferOutcomeSchema,
  transferPickedFilesSchema,
  transferProgressSchema,
  transferRevisionSchema,
  transferSettingsSchema,
  transferStateSchema,
  transferTextInputSchema,
  transferTextSchema,
  transferVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { Button, IconButton, Input, Select, Tag } from '@fangcun/ui'
import { toDataURL } from 'qrcode'
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildChatEntries, CHAT_ALL, ChatThread, DeviceTabs } from './chat'
import { FileList, SettingsPanel } from './components'
import { formatCode } from './format'
import { TransferIcon } from './icons'

type Message = { readonly text: string; readonly kind: 'info' | 'error' }

interface ActionResult {
  readonly ok: boolean
  readonly error?: TransferError
}

/** 局域网快传电脑页：进页面即开启快传，扫码后按设备标签聊天式收发。 */
export function TransferPage() {
  const [state, setState] = useState<TransferState | null>(null)
  const [progress, setProgress] = useState<Readonly<Record<string, TransferProgress>>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [activeDevice, setActiveDevice] = useState<string>(CHAT_ALL)
  const pickedTab = useRef(false)
  const [text, setText] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const messageTimer = useRef<number | null>(null)

  const showMessage = useCallback((value: string, kind: 'info' | 'error' = 'info') => {
    setMessage({ text: value, kind })
    if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    messageTimer.current = window.setTimeout(() => setMessage(null), kind === 'error' ? 5000 : 3000)
  }, [])

  useEffect(
    () => () => {
      if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    },
    [],
  )

  const refresh = useCallback(async () => {
    try {
      setState(await call(transferChannels.state, { response: transferStateSchema }))
    } catch (error) {
      showMessage(error instanceof Error ? error.message : '读取快传状态失败', 'error')
    }
  }, [showMessage])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(
    () =>
      listen(transferChannels.changed, transferRevisionSchema, () => {
        void refresh()
      }),
    [refresh],
  )

  useEffect(
    () =>
      listen(transferChannels.progress, transferProgressSchema, (next) => {
        setProgress((current) => ({ ...current, [next.id]: next }))
      }),
    [],
  )

  const qrUrl = state?.server?.qrUrl ?? null
  useEffect(() => {
    if (qrUrl === null) {
      setQr(null)
      return
    }
    let cancelled = false
    void toDataURL(qrUrl, {
      margin: 1,
      width: 280,
      errorCorrectionLevel: 'M',
      color: { dark: '#1b211d', light: '#ffffff' },
    })
      .then((value) => {
        if (!cancelled) setQr(value)
      })
      .catch(() => {
        if (!cancelled) setQr(null)
      })
    return () => {
      cancelled = true
    }
  }, [qrUrl])

  const perform = useCallback(
    async (key: string, action: () => Promise<ActionResult>) => {
      setBusy(key)
      try {
        const result = await action()
        if (!result.ok) {
          showMessage(result.error?.detail ?? result.error?.message ?? '操作未完成', 'error')
        }
      } catch (error) {
        showMessage(error instanceof Error ? error.message : '操作未完成', 'error')
      } finally {
        setBusy(null)
        void refresh()
      }
    },
    [refresh, showMessage],
  )

  const start = () =>
    void perform('start', () =>
      call(transferChannels.start, { response: transferOutcomeSchema(transferStateSchema) }),
    )

  // 进页面直接可用：挂载后状态一到就开启一次；用户手动关闭后不再自动拉起。
  const autoStarted = useRef(false)
  useEffect(() => {
    if (autoStarted.current || state === null || state.phase !== 'idle') return
    autoStarted.current = true
    start()
  }, [state])

  const stop = () => {
    const active = state?.queue.filter(
      (item) => item.status === 'waiting' || item.status === 'transferring',
    ).length
    if (active !== undefined && active > 0) {
      const confirmed = window.confirm('关闭快传会中断正在进行的传输，确定吗？')
      if (!confirmed) return
    }
    void perform('stop', () => call(transferChannels.stop, { response: transferVoidOutcomeSchema }))
  }

  const addFiles = () =>
    void perform('add', async () => {
      const picked = await call(transferChannels.pickFiles, {
        response: transferOutcomeSchema(transferPickedFilesSchema),
      })
      if (!picked.ok) return picked
      if (picked.value.paths.length === 0) return { ok: true }
      return call(
        transferChannels.addPaths,
        {
          request: transferAddPathsInputSchema,
          response: transferOutcomeSchema(transferStateSchema),
        },
        { paths: picked.value.paths },
      )
    })

  const chooseDir = () =>
    void perform('dir', async () => {
      const picked = await call(transferChannels.pickDirectory, {
        response: transferOutcomeSchema(transferPickedFilesSchema),
      })
      if (!picked.ok) return picked
      const path = picked.value.paths[0]
      if (path === undefined) return { ok: true }
      return call(
        transferChannels.settingsSave,
        {
          request: transferSettingsSchema,
          response: transferOutcomeSchema(transferSettingsSchema),
        },
        { saveDir: path },
      )
    })

  const cancelItem = (id: string) =>
    void perform(`cancel:${id}`, () =>
      call(
        transferChannels.cancel,
        { request: transferFileIdInputSchema, response: transferVoidOutcomeSchema },
        { id },
      ),
    )

  const removeItem = (id: string) =>
    void perform(`remove:${id}`, () =>
      call(
        transferChannels.removeFile,
        { request: transferFileIdInputSchema, response: transferVoidOutcomeSchema },
        { id },
      ),
    )

  const revealItem = (id: string) =>
    void perform(`reveal:${id}`, () =>
      call(
        transferChannels.revealFile,
        { request: transferFileIdInputSchema, response: transferVoidOutcomeSchema },
        { id },
      ),
    )

  const clearCompleted = () =>
    void perform('clear', () =>
      call(transferChannels.clearCompleted, { response: transferVoidOutcomeSchema }),
    )

  const changeAddress = (address: string) =>
    void perform('address', () =>
      call(
        transferChannels.setAddress,
        {
          request: transferAddressInputSchema,
          response: transferOutcomeSchema(transferStateSchema),
        },
        { address },
      ),
    )

  const sendText = async (event?: FormEvent) => {
    event?.preventDefault()
    const value = text.trim()
    if (value === '') return
    setBusy('text')
    try {
      const result = await call(
        transferChannels.sendText,
        {
          request: transferTextInputSchema,
          response: transferOutcomeSchema(transferTextSchema),
        },
        { text: value },
      )
      if (result.ok) {
        setText('')
        void refresh()
      } else {
        showMessage(result.error.message, 'error')
      }
    } catch (error) {
      showMessage(error instanceof Error ? error.message : '发送失败', 'error')
    } finally {
      setBusy(null)
    }
  }

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      showMessage(`${label}已复制`)
    } catch {
      showMessage('复制失败，请手动选择', 'error')
    }
  }

  const phase = state?.phase ?? 'idle'
  const running = phase === 'waiting' || phase === 'active'
  const starting = phase === 'starting'
  const server = state?.server ?? null
  const queue = state?.queue ?? []
  const devices = state?.devices ?? []
  const addresses = state?.addresses ?? []
  const texts = state?.texts ?? []
  const activeItems = queue.filter(
    (item) => item.status === 'waiting' || item.status === 'transferring',
  )
  const totalSpeed = activeItems.reduce(
    (sum, item) => sum + (progress[item.id]?.bytesPerSecond ?? 0),
    0,
  )
  const entries = useMemo(
    () => buildChatEntries(activeDevice, texts, queue),
    [activeDevice, texts, queue],
  )
  const selectDevice = useCallback((id: string) => {
    pickedTab.current = true
    setActiveDevice(id)
  }, [])
  // 首台设备连上时自动切到它的标签；当前设备断开则回落到剩下的设备或「全部」。
  useEffect(() => {
    if (activeDevice !== CHAT_ALL && devices.every((device) => device.id !== activeDevice)) {
      pickedTab.current = false
      setActiveDevice(devices[0]?.id ?? CHAT_ALL)
      return
    }
    if (!pickedTab.current && activeDevice === CHAT_ALL && devices[0] !== undefined) {
      setActiveDevice(devices[0].id)
    }
  }, [activeDevice, devices])
  const addressOptions = addresses.map((item) => ({ value: item.address, label: item.label }))
  const busyAny = busy !== null

  return (
    <div className="transfer-page">
      {message !== null ? (
        <div className={`transfer-toast ${message.kind}`}>{message.text}</div>
      ) : null}

      <header className="transfer-head">
        <div className={`transfer-qr-thumb ${qr === null ? 'empty' : ''}`}>
          {qr !== null ? (
            <img src={qr} alt="局域网快传二维码" width={148} height={148} />
          ) : (
            <span>{starting ? '正在开启…' : '快传已关闭'}</span>
          )}
        </div>

        <div className="transfer-head-main">
          <div className="transfer-head-top">
            <h2>手机扫码连接</h2>
            <Tag tone={devices.length > 0 ? 'good' : 'neutral'} dot live={devices.length > 0}>
              {starting
                ? '正在开启'
                : running
                  ? devices.length > 0
                    ? `${devices.length} 台在线`
                    : '等待扫码'
                  : '已关闭'}
            </Tag>
          </div>
          <div className="transfer-head-info">
            <div className="transfer-url-row">
              <code>{server?.url ?? '—'}</code>
              <IconButton
                label="复制地址"
                size="sm"
                onClick={() => {
                  if (server !== null) void copy(server.url, '地址')
                }}
              >
                <TransferIcon name="copy" />
              </IconButton>
            </div>
            <div className="transfer-code-row">
              <span>访问码</span>
              <strong>{server === null ? '—' : formatCode(server.accessCode)}</strong>
              <IconButton
                label="复制访问码"
                size="sm"
                onClick={() => {
                  if (server !== null) void copy(server.accessCode, '访问码')
                }}
              >
                <TransferIcon name="copy" />
              </IconButton>
            </div>
            {addressOptions.length > 1 ? (
              <div className="transfer-address-row">
                <Select
                  options={addressOptions}
                  value={state?.selectedAddress ?? ''}
                  onChange={changeAddress}
                  ariaLabel="选择局域网地址"
                  disabled={busyAny}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="transfer-head-actions">
          <Button variant="primary" onClick={addFiles} disabled={!running || busyAny}>
            <TransferIcon name="upload" />
            添加文件
          </Button>
          <Button variant="ghost" onClick={() => setSettingsOpen((open) => !open)}>
            <TransferIcon name="settings" />
            设置
          </Button>
          {running ? (
            <Button variant="danger" onClick={stop} disabled={busyAny}>
              <TransferIcon name="stop" />
              关闭快传
            </Button>
          ) : (
            <Button variant="secondary" onClick={start} disabled={busyAny || starting}>
              <TransferIcon name="qr" />
              开启快传
            </Button>
          )}
        </div>
      </header>

      {settingsOpen ? (
        <SettingsPanel
          open={settingsOpen}
          saveDir={state?.settings.saveDir ?? ''}
          busy={busy === 'dir'}
          onChoose={chooseDir}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      {state?.error !== null && state?.error !== undefined ? (
        <div className="transfer-error">
          <strong>{state.error.message}</strong>
          {state.error.detail !== undefined ? <span>{state.error.detail}</span> : null}
        </div>
      ) : null}

      <div className="transfer-grid">
        <section className="transfer-card transfer-chat">
          <DeviceTabs devices={devices} active={activeDevice} onSelect={selectDevice} />
          <ChatThread
            entries={entries}
            progress={progress}
            onCancel={cancelItem}
            onRemove={removeItem}
            onReveal={revealItem}
            onCopy={(value) => void copy(value, '文本')}
          />
          <form className="transfer-chat-composer" onSubmit={(event) => void sendText(event)}>
            <Input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={running ? '发送文字到手机…' : '快传已关闭'}
              aria-label="发送文字到手机"
              disabled={busyAny || !running}
            />
            <Button
              variant="primary"
              type="submit"
              disabled={text.trim() === '' || busy === 'text' || !running}
            >
              发送
            </Button>
          </form>
        </section>

        <FileList
          items={queue}
          progress={progress}
          speed={totalSpeed}
          onClear={clearCompleted}
          onCancel={cancelItem}
          onRemove={removeItem}
          onReveal={revealItem}
        />
      </div>
    </div>
  )
}
