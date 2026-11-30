/** 手机控制页：设备发现、内嵌投屏、画质设置、小窗与连接诊断。 */

import './styles.css'
import {
  type PhoneDevice,
  type PhoneDiagnostics,
  type PhoneKey,
  type PhoneNotice,
  type PhoneRuntimeStatus,
  type PhoneSession,
  type PhoneVideoSettings,
  phoneAudioInputSchema,
  phoneChannels,
  phoneClosePopoutInputSchema,
  phoneDevicesSchema,
  phoneDiagnosticsSchema,
  phoneInputMessageSchema,
  phoneKeyInputSchema,
  phoneListDevicesInputSchema,
  phoneNoticeSchema,
  phoneOutcomeSchema,
  phonePushFilesInputSchema,
  phonePushFilesResultSchema,
  phoneRuntimeStatusSchema,
  phoneScreenPowerResultSchema,
  phoneSerialInputSchema,
  phoneSessionSchema,
  phoneSessionsSchema,
  phoneSettingsInputSchema,
  phoneStartAllResultSchema,
  phoneStartResultSchema,
  phoneVideoSettingsSchema,
  phoneVoidOutcomeSchema,
  phoneWifiConnectInputSchema,
  phoneWifiConnectResultSchema,
} from '@fangcun/contracts'
import { call, listen, notify } from '@fangcun/ipc/renderer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConnectionBar } from './components/connection-bar'
import { PhoneDiagnosticsPanel } from './components/diagnostics'
import { DevicePopover, MorePopover, WifiPopover } from './components/phone-popovers'
import { PhoneSettingsDrawer } from './components/settings-drawer'
import { PhoneStage } from './components/stage'
import {
  backendLabel,
  CODEC_LABELS,
  connectionLabel,
  deviceStateLabel,
  fpsText,
  presetName,
  presetOf,
  sessionChip,
  sizeText,
} from './format'
import { PhoneIcon } from './icons'

type Message = { readonly text: string; readonly kind: 'info' | 'error' } | null
type PopName = 'device' | 'wifi' | 'more'

const DEFAULT_SETTINGS: PhoneVideoSettings = {
  maxFps: 60,
  videoBitRateMbps: 8,
  videoCodec: 'h264',
  turnScreenOff: false,
  keepAwake: false,
}

/** 手机控制：设备发现、内嵌投屏、画质、音频、小窗、快捷操作与诊断。 */
export function PhonePage() {
  const [runtime, setRuntime] = useState<PhoneRuntimeStatus | null>(null)
  const [devices, setDevices] = useState<PhoneDevice[]>([])
  const [sessions, setSessions] = useState<Record<string, PhoneSession>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<PhoneVideoSettings | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [wifiAddress, setWifiAddress] = useState('')
  const [wifiError, setWifiError] = useState(false)
  const [wifiBusy, setWifiBusy] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [pop, setPop] = useState<PopName | null>(null)
  const [message, setMessage] = useState<Message>(null)
  const [discoveryError, setDiscoveryError] = useState<string | null>(null)
  const [diagOpen, setDiagOpen] = useState(false)
  const [diag, setDiag] = useState<PhoneDiagnostics | null>(null)
  const [diagAt, setDiagAt] = useState<string | null>(null)
  const [diagBusy, setDiagBusy] = useState(false)
  const messageTimer = useRef<number | null>(null)
  const wifiInputRef = useRef<HTMLInputElement>(null)

  const showMessage = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setMessage({ text, kind })
    if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    messageTimer.current = window.setTimeout(() => setMessage(null), kind === 'error' ? 5000 : 3000)
  }, [])

  useEffect(
    () => () => {
      if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    },
    [],
  )

  const loadDevices = useCallback(
    async (force: boolean) => {
      setRefreshing(true)
      try {
        const result = await call(
          phoneChannels.listDevices,
          {
            request: phoneListDevicesInputSchema,
            response: phoneOutcomeSchema(phoneDevicesSchema),
          },
          { forceRefresh: force },
        )
        if (!result.ok) {
          const detail = `${result.error.message}${result.error.detail ?? ''}`
          setDiscoveryError(detail)
          // 后台轮询失败不再每 3 秒弹一次提示：空态里会常驻展示原因。
          if (force) showMessage(detail, 'error')
          return
        }
        setDiscoveryError(null)
        setDevices(result.value)
      } catch (error) {
        // 主进程 / 渲染进程版本不一致时 schema 校验会抛错；不能让列表静默停在空态。
        const detail = error instanceof Error ? error.message : '设备发现失败'
        setDiscoveryError(detail)
        if (force) showMessage(detail, 'error')
      } finally {
        setRefreshing(false)
      }
    },
    [showMessage],
  )

  useEffect(() => {
    let alive = true
    void call(phoneChannels.runtimeStatus, { response: phoneRuntimeStatusSchema }).then(
      (status) => {
        if (alive) setRuntime(status)
      },
    )
    void call(phoneChannels.sessions, { response: phoneSessionsSchema }).then((list) => {
      if (!alive) return
      setSessions(Object.fromEntries(list.map((session) => [session.serial, session])))
    })
    void loadDevices(false)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadDevices(false)
    }, 3000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [loadDevices])

  useEffect(() => {
    const unsubscribeSession = listen(phoneChannels.sessionState, phoneSessionSchema, (session) => {
      setSessions((current) => ({ ...current, [session.serial]: session }))
    })
    const unsubscribeNotice = listen(
      phoneChannels.notice,
      phoneNoticeSchema,
      (notice: PhoneNotice) => {
        showMessage(notice.message, notice.level)
      },
    )
    return () => {
      unsubscribeSession()
      unsubscribeNotice()
    }
  }, [showMessage])

  // 选中的设备：优先沿用当前选择；设备消失后落到正在投屏的设备或第一台就绪设备。
  useEffect(() => {
    if (selected !== null) {
      const known =
        devices.some((device) => device.serial === selected) || sessions[selected] !== undefined
      if (known) return
    }
    const streaming = Object.values(sessions).find((session) => session.state === 'streaming')
    setSelected(streaming?.serial ?? devices.find((device) => device.isReady)?.serial ?? null)
  }, [devices, sessions, selected])

  // 切设备时读取该设备的画质。
  useEffect(() => {
    if (selected === null) {
      setDraft(null)
      return
    }
    let alive = true
    void call(
      phoneChannels.getSettings,
      { request: phoneSerialInputSchema, response: phoneOutcomeSchema(phoneVideoSettingsSchema) },
      { serial: selected },
    ).then((result) => {
      if (!alive) return
      if (result.ok) setDraft(result.value)
    })
    return () => {
      alive = false
    }
  }, [selected])

  // 无线连接浮层打开后聚焦输入框。
  useEffect(() => {
    if (pop === 'wifi') wifiInputRef.current?.focus()
  }, [pop])

  // 点击浮层与触发按钮之外的区域时收起。
  useEffect(() => {
    if (pop === null) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-phone-pop]') !== null) return
      if (target.closest('[data-phone-pop-trigger]') !== null) return
      setPop(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [pop])

  // Esc 依次收起浮层、连接诊断与设置抽屉。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (diagOpen) {
        setDiagOpen(false)
        return
      }
      if (pop !== null) {
        setPop(null)
        return
      }
      if (drawerOpen) setDrawerOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [diagOpen, pop, drawerOpen])

  const selectedDevice = useMemo(
    () => devices.find((device) => device.serial === selected) ?? null,
    [devices, selected],
  )
  const session = selected === null ? null : (sessions[selected] ?? null)
  const streaming = session?.state === 'streaming'
  const viewerActive =
    session !== null &&
    session.state !== 'idle' &&
    session.state !== 'error' &&
    session.popoutOpen !== true

  const streamLike =
    session !== null &&
    (session.state === 'streaming' ||
      session.state === 'connecting' ||
      session.state === 'updating-quality')
  const stageMode: 'empty' | 'ready' | 'stream' =
    streamLike === true ? 'stream' : devices.length === 0 && selected === null ? 'empty' : 'ready'

  useEffect(() => {
    if (stageMode === 'empty') setDrawerOpen(false)
  }, [stageMode])

  const invalid =
    draft === null ||
    !Number.isInteger(draft.maxFps) ||
    draft.maxFps < 0 ||
    draft.maxFps > 120 ||
    !Number.isInteger(draft.videoBitRateMbps) ||
    draft.videoBitRateMbps < 1 ||
    draft.videoBitRateMbps > 50

  const start = async () => {
    if (selected === null) return
    setBusy('session')
    const result = await call(
      phoneChannels.start,
      { request: phoneSerialInputSchema, response: phoneOutcomeSchema(phoneStartResultSchema) },
      { serial: selected },
    )
    setBusy(null)
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    showMessage('正在连接手机画面')
  }

  const stop = async () => {
    if (selected === null) return
    setBusy('session')
    const result = await call(
      phoneChannels.stop,
      { request: phoneSerialInputSchema, response: phoneVoidOutcomeSchema },
      { serial: selected },
    )
    setBusy(null)
    if (!result.ok) showMessage(result.error.message, 'error')
  }

  const startAll = async () => {
    setPop(null)
    setBusy('all')
    const result = await call(phoneChannels.startAll, {
      response: phoneOutcomeSchema(phoneStartAllResultSchema),
    })
    setBusy(null)
    if (!result.ok) {
      showMessage(result.error.message, 'error')
      return
    }
    showMessage(`已开始投屏 ${result.value.started.length} 台设备`)
  }

  const connectWifi = async () => {
    const address = wifiAddress.trim()
    if (address === '') {
      setWifiError(true)
      return
    }
    setWifiBusy(true)
    const result = await call(
      phoneChannels.connectWifi,
      {
        request: phoneWifiConnectInputSchema,
        response: phoneOutcomeSchema(phoneWifiConnectResultSchema),
      },
      { address },
    )
    setWifiBusy(false)
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    setWifiAddress('')
    setWifiError(false)
    setPop(null)
    showMessage(`已连接 ${result.value.endpoint}`)
    await loadDevices(false)
  }

  const openWifi = () => {
    setWifiError(false)
    setPop('wifi')
  }

  const stopAll = async () => {
    setPop(null)
    setBusy('all')
    const result = await call(phoneChannels.stopAll, { response: phoneVoidOutcomeSchema })
    setBusy(null)
    if (!result.ok) showMessage(result.error.message, 'error')
  }

  const popoutAll = async () => {
    setPop(null)
    const result = await call(phoneChannels.popoutAll, { response: phoneVoidOutcomeSchema })
    if (!result.ok) showMessage(result.error.message, 'error')
  }

  const applySettings = async () => {
    if (selected === null || draft === null || invalid) return
    setBusy('settings')
    const channel = streaming ? phoneChannels.applyQuality : phoneChannels.saveSettings
    const result = await call(
      channel,
      { request: phoneSettingsInputSchema, response: phoneOutcomeSchema(phoneVideoSettingsSchema) },
      { serial: selected, settings: draft },
    )
    setBusy(null)
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    setDraft(result.value)
    showMessage(streaming ? '画质已应用' : '画质设置已保存，下次投屏生效')
  }

  const resetQuality = () => {
    setDraft(DEFAULT_SETTINGS)
    showMessage('已恢复默认画质')
  }

  const setAudioEnabled = async (enabled: boolean) => {
    if (selected === null) return
    const result = await call(
      phoneChannels.setAudio,
      { request: phoneAudioInputSchema, response: phoneVoidOutcomeSchema },
      { serial: selected, enabled },
    )
    if (!result.ok) showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
  }

  const press = async (key: PhoneKey) => {
    if (selected === null) return
    const result = await call(
      phoneChannels.sendKey,
      { request: phoneKeyInputSchema, response: phoneVoidOutcomeSchema },
      { serial: selected, key },
    )
    if (!result.ok) showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
  }

  /** 画面内粘贴电脑剪贴板：与 Ctrl+V 同一条控制通道，高频且不需要回执。 */
  const paste = () => {
    if (selected === null) return
    notify(
      phoneChannels.input,
      phoneInputMessageSchema.parse({ serial: selected, input: { type: 'paste' } }),
    )
  }

  const rotate = async () => {
    if (selected === null) return
    const result = await call(
      phoneChannels.rotate,
      { request: phoneSerialInputSchema, response: phoneVoidOutcomeSchema },
      { serial: selected },
    )
    if (!result.ok) showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
  }

  /** 拖入文件：进度与结果由主进程通知推送，这里只兜底上报调用失败。 */
  const pushFiles = async (paths: readonly string[]) => {
    if (selected === null || paths.length === 0) return
    // 契约一次最多 50 个，超出部分直接提示，不把 zod 报错丢给用户。
    const accepted = paths.slice(0, 50)
    if (accepted.length < paths.length) showMessage('一次最多传输 50 个文件', 'error')
    const result = await call(
      phoneChannels.pushFiles,
      {
        request: phonePushFilesInputSchema,
        response: phoneOutcomeSchema(phonePushFilesResultSchema),
      },
      { serial: selected, paths: [...accepted] },
    )
    if (!result.ok) showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
  }

  const toggleScreen = async () => {
    if (selected === null) return
    const result = await call(
      phoneChannels.toggleScreenPower,
      {
        request: phoneSerialInputSchema,
        response: phoneOutcomeSchema(phoneScreenPowerResultSchema),
      },
      { serial: selected },
    )
    if (!result.ok) showMessage(result.error.message, 'error')
  }

  const togglePopout = async () => {
    if (selected === null) return
    const result = session?.popoutOpen
      ? await call(
          phoneChannels.closePopout,
          { request: phoneClosePopoutInputSchema, response: phoneVoidOutcomeSchema },
          { serial: selected, dock: true },
        )
      : await call(
          phoneChannels.openPopout,
          { request: phoneSerialInputSchema, response: phoneVoidOutcomeSchema },
          { serial: selected },
        )
    if (!result.ok) showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
  }

  const openDiagnostics = async () => {
    if (selected === null) return
    setPop(null)
    const result = await call(
      phoneChannels.openDiagnostics,
      { request: phoneSerialInputSchema, response: phoneVoidOutcomeSchema },
      { serial: selected },
    )
    if (!result.ok) showMessage(result.error.message, 'error')
  }

  const openSettings = () => {
    setPop(null)
    if (stageMode === 'empty') {
      showMessage('先查找手机，或使用无线连接')
      return
    }
    setDrawerOpen(true)
  }

  const loadDiagnostics = useCallback(async () => {
    setDiagBusy(true)
    const result = await call(phoneChannels.diagnose, {
      response: phoneOutcomeSchema(phoneDiagnosticsSchema),
    })
    setDiagBusy(false)
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    setDiag(result.value)
    setDiagAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }))
  }, [showMessage])

  /** 诊断里的「重新查找」：留在浮层里同时刷新设备列表与诊断，方便对照 USB 状态。 */
  const refreshDiagnostics = async () => {
    setDiagBusy(true)
    await loadDevices(true)
    await loadDiagnostics()
  }

  const openDiagnosticsPanel = () => {
    setPop(null)
    setDiagOpen(true)
    void loadDiagnostics()
  }

  const restartAdb = async () => {
    setDiagBusy(true)
    const result = await call(phoneChannels.restartAdb, { response: phoneVoidOutcomeSchema })
    if (!result.ok) {
      setDiagBusy(false)
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    await loadDevices(true)
    await loadDiagnostics()
    setDiagBusy(false)
    showMessage('ADB 服务已重启')
  }

  const copyDiagnostics = async () => {
    if (diag === null) return
    const text = [
      `adb: ${diag.adbPath ?? '未找到'}`,
      `version: ${diag.adbVersion === '' ? '未知' : diag.adbVersion}`,
      '',
      'adb devices -l:',
      diag.devicesOutput === '' ? '(空)' : diag.devicesOutput,
      diag.devicesError === '' ? '' : `stderr:\n${diag.devicesError}`,
      '',
      'adb mdns services:',
      diag.mdnsOutput === '' ? '(空)' : diag.mdnsOutput,
      '',
      'Windows USB:',
      diag.usbDevices.length === 0 ? '(没有 Android 相关设备)' : diag.usbDevices.join('\n'),
      diag.serverOwner === '' ? '' : `5037 owner: ${diag.serverOwner}`,
      diag.envOverrides.length === 0 ? '' : `env: ${diag.envOverrides.join(', ')}`,
    ]
      .filter((line) => line !== '')
      .join('\n')
    try {
      await navigator.clipboard.writeText(text)
      showMessage('诊断信息已复制')
    } catch {
      showMessage('复制失败，请手动选中文本复制', 'error')
    }
  }

  const handleViewerSession = useCallback((next: PhoneSession) => {
    setSessions((current) => ({ ...current, [next.serial]: next }))
  }, [])

  const runtimeReady = runtime?.android === true
  const canStart =
    selectedDevice?.isReady === true &&
    runtimeReady &&
    session?.state !== 'connecting' &&
    busy !== 'session'

  const chip = sessionChip(selectedDevice, session)
  const deviceName = selectedDevice?.displayName.split(' · ')[0] ?? ''
  const deviceMeta =
    selectedDevice === null
      ? devices.length === 0
        ? '等待连接'
        : '选择设备'
      : `${backendLabel(selectedDevice)} · ${connectionLabel(selectedDevice)}`
  const presetId = presetOf(draft)
  const barMeta =
    stageMode === 'empty'
      ? 'USB 或无线连接后自动发现'
      : stageMode === 'stream'
        ? `${sizeText(session)} · ${CODEC_LABELS[draft?.videoCodec ?? 'h264']} · ${
            draft?.videoBitRateMbps ?? 8
          } Mbps`
        : draft === null
          ? '正在读取画质…'
          : `画质：${presetName(presetId)} · ${fpsText(draft.maxFps)} · ${
              draft.videoBitRateMbps
            } Mbps`
  const readyTitle =
    session?.state === 'error'
      ? '投屏失败'
      : selectedDevice === null
        ? '未选择设备'
        : `${deviceName} 已就绪`
  const readySpec =
    session?.state === 'error' && session.message !== undefined
      ? session.message
      : selectedDevice === null
        ? '连接手机后，在上方设备列表里选择一台。'
        : `${backendLabel(selectedDevice)} · ${connectionLabel(selectedDevice)} · ${
            selectedDevice.isReady ? '可以开始投屏' : deviceStateLabel(selectedDevice)
          }`
  const drawerTitle = streaming ? '画面与设备' : '画质设置'
  const drawerNote =
    selected === null
      ? '选择设备后可调整画质。'
      : streaming
        ? '投屏中修改会立即生效'
        : '保存后，下次投屏生效'
  const applyLabel = streaming ? '应用画质' : '保存设置'

  return (
    <section
      className="phone-page"
      aria-label="手机控制"
      // 拖到画面之外的区域也不能让 Electron 把窗口导航到 file://。
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => event.preventDefault()}
    >
      {runtime !== null && !runtimeReady ? (
        <div className="phone-banner">
          <strong>暂时无法投屏</strong>
          <span>请重启方寸。若问题仍在，可尝试重新安装。</span>
          {runtime.reason ? (
            <details className="phone-banner-details">
              <summary>查看原因</summary>
              <p>{runtime.reason}</p>
            </details>
          ) : null}
        </div>
      ) : null}

      <ConnectionBar
        stageMode={stageMode}
        devicePopOpen={pop === 'device'}
        selectedDevice={selectedDevice}
        deviceName={deviceName}
        devicesCount={devices.length}
        deviceMeta={deviceMeta}
        chip={chip}
        barMeta={barMeta}
        refreshing={refreshing}
        session={session}
        busy={busy}
        onDeviceClick={() => {
          if (stageMode === 'empty') {
            showMessage('先查找手机，或使用无线连接')
            return
          }
          setPop((current) => (current === 'device' ? null : 'device'))
        }}
        onRefresh={() => void loadDevices(true)}
        onOpenSettings={openSettings}
        onToggleMore={() => setPop((current) => (current === 'more' ? null : 'more'))}
        onTogglePopout={() => void togglePopout()}
        onStop={() => void stop()}
      />

      <div className="phone-body">
        <PhoneStage
          stageMode={stageMode}
          selectedDevice={selectedDevice}
          session={session}
          draft={draft}
          barMeta={barMeta}
          discoveryError={discoveryError}
          refreshing={refreshing}
          viewerActive={viewerActive}
          canStart={canStart}
          readyTitle={readyTitle}
          readySpec={readySpec}
          onRefresh={() => void loadDevices(true)}
          onOpenWifi={openWifi}
          onOpenDiagnostics={() => openDiagnosticsPanel()}
          onStart={() => void start()}
          onSelectDevice={() => setPop('device')}
          onOpenSettings={openSettings}
          onPress={(key) => void press(key)}
          onPaste={paste}
          onRotate={() => void rotate()}
          onTogglePopout={() => void togglePopout()}
          onViewerSession={handleViewerSession}
          onDecoderError={(text) => showMessage(text, 'error')}
          onDropFiles={(paths) => void pushFiles(paths)}
        />
        <PhoneSettingsDrawer
          open={drawerOpen}
          title={drawerTitle}
          note={drawerNote}
          applyLabel={applyLabel}
          selectedDevice={selectedDevice}
          deviceName={deviceName}
          draft={draft}
          presetId={presetId}
          invalid={invalid}
          streaming={streaming}
          session={session}
          busy={busy}
          selected={selected}
          onClose={() => setDrawerOpen(false)}
          onDraftChange={setDraft}
          onReset={resetQuality}
          onApply={() => void applySettings()}
          onToggleAudio={(enabled) => void setAudioEnabled(enabled)}
          onToggleScreen={() => void toggleScreen()}
          onTogglePopout={() => void togglePopout()}
        />
      </div>

      <DevicePopover
        open={pop === 'device'}
        devices={devices}
        sessions={sessions}
        selected={selected}
        refreshing={refreshing}
        busyAll={busy === 'all'}
        onRefresh={() => void loadDevices(true)}
        onSelect={(device) => {
          setSelected(device.serial)
          setPop(null)
          showMessage(`已选择 ${device.displayName.split(' · ')[0]}`)
        }}
        onOpenWifi={openWifi}
        onStartAll={() => void startAll()}
      />
      <WifiPopover
        open={pop === 'wifi'}
        inputRef={wifiInputRef}
        address={wifiAddress}
        error={wifiError}
        busy={wifiBusy}
        onChange={(value) => {
          setWifiAddress(value)
          setWifiError(false)
        }}
        onConnect={() => void connectWifi()}
        onClose={() => setPop(null)}
      />
      <MorePopover
        open={pop === 'more'}
        busyAll={busy === 'all'}
        refreshing={refreshing}
        hasSelection={selected !== null}
        onStartAll={() => void startAll()}
        onPopoutAll={() => void popoutAll()}
        onRefresh={() => void loadDevices(true)}
        onStopAll={() => void stopAll()}
        onDiagnostics={() => void openDiagnostics()}
      />

      <PhoneDiagnosticsPanel
        open={diagOpen}
        diag={diag}
        diagAt={diagAt}
        diagBusy={diagBusy}
        onClose={() => setDiagOpen(false)}
        onCopy={() => void copyDiagnostics()}
        onRestart={() => void restartAdb()}
        onRefresh={() => void refreshDiagnostics()}
      />

      {message !== null ? (
        <div
          role="status"
          className={message.kind === 'error' ? 'phone-toast is-error' : 'phone-toast'}
        >
          <PhoneIcon name={message.kind === 'error' ? 'info' : 'check'} size={14} />
          <span>{message.text}</span>
        </div>
      ) : null}
    </section>
  )
}
