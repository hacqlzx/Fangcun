/** 服务器页：多服务器配置、只读状态概览与 SSH/SFTP 文件管理。 */

import './styles.css'
import {
  type FeaturePageProps,
  type ServersConnection,
  type ServersEntry,
  type ServersLogLineLimit,
  type ServersLogSource,
  type ServersMetricSnapshot,
  type ServersPreviewResult,
  type ServersProfilesView,
  type ServersState,
  type ServersStatus,
  type ServersTransferProgress,
  serversCancelInputSchema,
  serversCapacitySchema,
  serversChannels,
  serversConnectInputSchema,
  serversConnectionStateSchema,
  serversConnectResultSchema,
  serversDownloadInputSchema,
  serversDownloadResultSchema,
  serversEntrySchema,
  serversListInputSchema,
  serversListResultSchema,
  serversMkdirInputSchema,
  serversOutcomeSchema,
  serversPickPrivateKeyResultSchema,
  serversPickPrivateKeySchema,
  serversPickSaveInputSchema,
  serversPickSaveResultSchema,
  serversPickUploadResultSchema,
  serversPickUploadSchema,
  serversPreviewInputSchema,
  serversPreviewResultSchema,
  serversProfileDeleteInputSchema,
  serversProfileSaveInputSchema,
  serversProfilesViewSchema,
  serversSetActiveInputSchema,
  serversStateSchema,
  serversStatusGetInputSchema,
  serversStatusRefreshInputSchema,
  serversStatusSchema,
  serversStatusSetActiveInputSchema,
  serversTransferProgressSchema,
  serversTransferStateSchema,
  serversUploadInputSchema,
  serversUploadResultSchema,
  serversVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { Button, Icon, Status, type TableColumn, Tabs } from '@fangcun/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ServersFilesView } from './components/files'
import { ServersLogsView } from './components/logs'
import { ServersOverview } from './components/overview'
import { MkdirPanel, PreviewPanel, ServersSettingsPanel } from './components/panels'
import { ServerList } from './components/server-list'
import { formatBytes, formatClock, formatGib, formatTime, sparkPaths } from './format'
import { draftFromConnection, emptyDraft, type SettingsDraft } from './settings'
import { useLogFeed } from './use-log-feed'

type ConnectionState = 'connected' | 'connecting' | 'disconnected'
type Tab = 'overview' | 'files' | 'logs'
type PanelId = 'settings' | 'preview' | 'mkdir' | null
type Message = { readonly text: string; readonly kind: 'info' | 'error' } | null

interface ConnectResult {
  readonly rootLabel: string
  readonly capacity: { readonly totalBytes: number; readonly availableBytes: number } | null
}

const emptyProfiles: ServersProfilesView = { profiles: [], lastProfileId: null, migrated: false }

const idleStatus: ServersStatus = {
  serverId: '',
  state: 'idle',
  snapshot: null,
  collectedAt: null,
  message: null,
}

export interface ServersPageProps extends FeaturePageProps {
  /** 已连接时把「运行中」状态交给宿主（首页卡片）时使用；当前保留扩展点。 */
  readonly onConnectionChange?: (connected: boolean) => void
}

/** 服务器：多服务器目录 + 状态概览 + SSH/SFTP 文件管理。 */
export function ServersPage({ onConnectionChange }: ServersPageProps) {
  const [view, setView] = useState<ServersProfilesView>(emptyProfiles)
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null)
  const [openServers, setOpenServers] = useState<Record<string, boolean>>({})
  const [connection, setConnection] = useState<ConnectionState>('disconnected')
  const [tab, setTab] = useState<Tab>('overview')
  const [capacity, setCapacity] = useState<ConnectResult | null>(null)
  const [currentPath, setCurrentPath] = useState('')
  const [entries, setEntries] = useState<ServersEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [operationId, setOperationId] = useState<string | null>(null)
  const [progress, setProgress] = useState<ServersTransferProgress | null>(null)
  const [message, setMessage] = useState<Message>(null)
  const [panel, setPanel] = useState<PanelId>(null)
  const [draft, setDraft] = useState<SettingsDraft | null>(null)
  const [preview, setPreview] = useState<ServersPreviewResult | null>(null)
  const [previewWrap, setPreviewWrap] = useState(true)
  const [newFolderName, setNewFolderName] = useState('')
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [status, setStatus] = useState<ServersStatus>(idleStatus)
  const [cpuHistory, setCpuHistory] = useState<readonly number[]>([])
  const [logSource, setLogSource] = useState<ServersLogSource>('system')
  const [logLines, setLogLines] = useState<ServersLogLineLimit>(300)
  const messageTimer = useRef<number | null>(null)
  const switchToken = useRef(0)
  const listToken = useRef(0)

  const profile = view.profiles.find((item) => item.id === activeProfileId) ?? null
  const draftProfile =
    draft?.profileId === null || draft === null
      ? null
      : (view.profiles.find((item) => item.id === draft.profileId) ?? null)
  const activeStatus = status.serverId === activeProfileId ? status : idleStatus
  const snapshot: ServersMetricSnapshot | null = activeStatus.snapshot

  const showMessage = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setMessage({ text, kind })
    if (messageTimer.current !== null) window.clearTimeout(messageTimer.current)
    if (kind === 'info') messageTimer.current = window.setTimeout(() => setMessage(null), 3000)
  }, [])

  /** 日志页签按所选来源与行数读取；概览摘要固定看最近 300 行系统日志。 */
  const pageLog = useLogFeed(logSource, logLines, showMessage)
  const overviewLog = useLogFeed('system', 300, showMessage)

  const refreshList = useCallback(
    async (path: string) => {
      const token = ++listToken.current
      const result = await call(
        serversChannels.list,
        {
          request: serversListInputSchema,
          response: serversOutcomeSchema(serversListResultSchema),
        },
        { path },
      )
      if (token !== listToken.current) return
      if (!result.ok) {
        showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
        return
      }
      setEntries(result.value.entries)
      setCurrentPath(result.value.path)
    },
    [showMessage],
  )

  const refreshProfiles = useCallback(async () => {
    const value = await call(serversChannels.profilesList, { response: serversProfilesViewSchema })
    setView(value)
    return value
  }, [])

  const applyServerState = useCallback((value: ServersState) => {
    setOpenServers(
      Object.fromEntries((value.connections ?? []).map((item) => [item.serverId, true])),
    )
    return value
  }, [])

  const refreshServerState = useCallback(async (): Promise<ServersState | null> => {
    try {
      const value = await call(serversChannels.state, { response: serversStateSchema })
      return applyServerState(value)
    } catch {
      return null
    }
  }, [applyServerState])

  const activateProfile = useCallback(
    async (profileId: string | null, options: { resetTab?: boolean } = {}) => {
      const token = ++switchToken.current
      listToken.current += 1
      setActiveProfileId(profileId)
      if (options.resetTab === true) setTab('overview')
      setEntries([])
      setCapacity(null)
      setCurrentPath('')
      setCpuHistory([])
      pageLog.reset()
      overviewLog.reset()
      if (profileId === null) {
        setConnection('disconnected')
        return
      }
      const state = await call(
        serversChannels.setActive,
        { request: serversSetActiveInputSchema, response: serversStateSchema },
        { serverId: profileId },
      )
      if (token !== switchToken.current) return
      applyServerState(state)
      setConnection(state.connected ? 'connected' : 'disconnected')
      if (!state.connected) return
      const result = await call(serversChannels.capacity, {
        response: serversOutcomeSchema(serversCapacitySchema),
      })
      if (token !== switchToken.current) return
      setCapacity({
        rootLabel: state.rootLabel ?? '',
        capacity: result.ok ? result.value : null,
      })
      await refreshList('')
    },
    [applyServerState, refreshList, pageLog.reset, overviewLog.reset],
  )

  useEffect(() => {
    void (async () => {
      const value = await refreshProfiles()
      const state = await refreshServerState()
      await activateProfile(state?.activeServerId ?? value.lastProfileId)
    })()
  }, [activateProfile, refreshProfiles, refreshServerState])

  useEffect(() => {
    const offState = listen(
      serversChannels.connectionState,
      serversConnectionStateSchema,
      (state) => {
        setConnection(state.state)
        void refreshServerState()
        if (state.state === 'disconnected') {
          setEntries([])
          setCapacity(null)
          setCurrentPath('')
          pageLog.reset()
          overviewLog.reset()
          if (state.reason !== undefined) showMessage(state.reason, 'error')
        }
        onConnectionChange?.(state.state === 'connected')
      },
    )
    const offProgress = listen(
      serversChannels.transferProgress,
      serversTransferProgressSchema,
      (value) => setProgress(value),
    )
    const offTransfer = listen(
      serversChannels.transferState,
      serversTransferStateSchema,
      (state) => {
        setOperationId(state.operationId)
        if (state.phase === 'done' || state.phase === 'failed' || state.phase === 'cancelled') {
          setBusy(false)
          setProgress(null)
          setOperationId(null)
        } else {
          setBusy(true)
        }
      },
    )
    const offStatus = listen(serversChannels.statusChanged, serversStatusSchema, (value) => {
      setStatus(value)
      if (value.snapshot?.cpuPercent !== null && value.snapshot?.cpuPercent !== undefined) {
        setCpuHistory((current) => [...current, value.snapshot?.cpuPercent ?? 0].slice(-24))
      }
    })
    return () => {
      offState()
      offProgress()
      offTransfer()
      offStatus()
    }
  }, [refreshServerState, showMessage, onConnectionChange])

  // 概览可见时才轮询；切到文件页或离开工具页立即停止。
  useEffect(() => {
    if (profile === null) return
    const active = tab === 'overview' && profile.statusEnabled
    void call(
      serversChannels.statusSetActive,
      { request: serversStatusSetActiveInputSchema, response: serversVoidOutcomeSchema },
      { serverId: profile.id, active },
    ).catch(() => undefined)
    return () => {
      void call(
        serversChannels.statusSetActive,
        { request: serversStatusSetActiveInputSchema, response: serversVoidOutcomeSchema },
        { serverId: profile.id, active: false },
      ).catch(() => undefined)
    }
  }, [profile?.id, profile?.statusEnabled, tab])

  useEffect(() => {
    if (profile === null) {
      setStatus(idleStatus)
      setCpuHistory([])
      return
    }
    setCpuHistory([])
    void call(
      serversChannels.statusGet,
      { request: serversStatusGetInputSchema, response: serversStatusSchema },
      { serverId: profile.id },
    )
      .then((value) => setStatus(value))
      .catch(() => setStatus(idleStatus))
  }, [profile?.id])

  const openSettings = (profileId: string | null) => {
    const target =
      profileId === null
        ? undefined
        : (view.profiles.find((item) => item.id === profileId) ?? view.profiles[0])
    if (target === undefined) {
      setDraft(emptyDraft)
    } else {
      setDraft(draftFromConnection(target))
    }
    setPanel('settings')
  }

  const selectProfile = async (profileId: string) => {
    if (profileId === activeProfileId) return
    if (busy) {
      showMessage('当前有传输进行中，结束或取消后再切换服务器。', 'error')
      return
    }
    await activateProfile(profileId, { resetTab: true })
  }

  const connect = async (
    profileId: string | null,
    credential: { readonly password?: string; readonly passphrase?: string } = {},
  ) => {
    setBusy(true)
    const result = await call(
      serversChannels.connect,
      {
        request: serversConnectInputSchema,
        response: serversOutcomeSchema(serversConnectResultSchema),
      },
      {
        profileId,
        ...(credential.password === undefined || credential.password === ''
          ? {}
          : { password: credential.password }),
        ...(credential.passphrase === undefined || credential.passphrase === ''
          ? {}
          : { passphrase: credential.passphrase }),
      },
    )
    setBusy(false)
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      const target = view.profiles.find((item) => item.id === profileId)
      if (result.error.code === 'AUTH_FAILED' && target?.hasLegacyPassword === true) {
        openSettings(profileId)
        showMessage('旧版保存的密码无法解密，请重新输入后连接。', 'error')
      }
      return
    }
    setCapacity(result.value)
    void refreshServerState()
    showMessage('已连接', 'info')
    await refreshList('')
  }

  const disconnect = async () => {
    await call(serversChannels.disconnect, { response: serversVoidOutcomeSchema })
    void refreshServerState()
    setEntries([])
    setCapacity(null)
    setCurrentPath('')
    showMessage('已断开连接', 'info')
  }

  const upload = async () => {
    const picked = await call(
      serversChannels.pickUpload,
      {
        request: serversPickUploadSchema,
        response: serversOutcomeSchema(serversPickUploadResultSchema),
      },
      { multi: true },
    )
    if (!picked.ok || picked.value.paths.length === 0) return
    setBusy(true)
    const result = await call(
      serversChannels.upload,
      {
        request: serversUploadInputSchema,
        response: serversOutcomeSchema(serversUploadResultSchema),
      },
      { localPaths: picked.value.paths, remoteDirectory: currentPath },
    )
    setBusy(false)
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    if (result.value.failedAt !== null) {
      showMessage(
        `${result.value.failedAt.name}：${result.value.failedAt.error.message}${result.value.failedAt.error.detail ?? ''}`,
        'error',
      )
    } else {
      showMessage(`已上传 ${result.value.uploaded} 个文件`, 'info')
    }
    await refreshList(currentPath)
  }

  const download = async (entry: ServersEntry) => {
    const target = await call(
      serversChannels.pickSaveTarget,
      {
        request: serversPickSaveInputSchema,
        response: serversOutcomeSchema(serversPickSaveResultSchema),
      },
      { suggestedName: entry.name },
    )
    if (!target.ok || target.value.path === null) return
    setBusy(true)
    const result = await call(
      serversChannels.download,
      {
        request: serversDownloadInputSchema,
        response: serversOutcomeSchema(serversDownloadResultSchema),
      },
      { entryPath: entry.path, localPath: target.value.path },
    )
    setBusy(false)
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    showMessage('已下载', 'info')
  }

  const openPreview = async (entry: ServersEntry) => {
    const result = await call(
      serversChannels.preview,
      {
        request: serversPreviewInputSchema,
        response: serversOutcomeSchema(serversPreviewResultSchema),
      },
      { path: entry.path },
    )
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    setPreview(result.value)
    setPanel('preview')
  }

  const createFolder = async () => {
    const result = await call(
      serversChannels.mkdir,
      { request: serversMkdirInputSchema, response: serversOutcomeSchema(serversEntrySchema) },
      { parent: currentPath, name: newFolderName },
    )
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    setPanel(null)
    setNewFolderName('')
    showMessage('已创建目录', 'info')
    await refreshList(currentPath)
  }

  const pickPrivateKey = async () => {
    const result = await call(
      serversChannels.pickPrivateKey,
      {
        request: serversPickPrivateKeySchema,
        response: serversOutcomeSchema(serversPickPrivateKeyResultSchema),
      },
      {},
    )
    if (!result.ok || result.value.path === null) return
    setDraft((current) =>
      current === null ? current : { ...current, privateKeyPath: result.value.path ?? '' },
    )
  }

  const saveDraft = async (connectAfterSave: boolean) => {
    if (draft === null) return
    setSettingsBusy(true)
    const privateKeyAuth = draft.authMethod === 'privateKey'
    const connectionInput: ServersConnection = {
      host: draft.host.trim(),
      port: Number(draft.port),
      username: draft.username.trim(),
      rootPath: draft.rootPath.trim(),
      hostKeyFingerprint: draft.fingerprint.trim(),
      authMethod: privateKeyAuth ? 'privateKey' : 'password',
      ...(privateKeyAuth ? { privateKeyPath: draft.privateKeyPath.trim() } : {}),
    }
    const result = await call(
      serversChannels.profileSave,
      {
        request: serversProfileSaveInputSchema,
        response: serversOutcomeSchema(serversProfilesViewSchema),
      },
      {
        profileId: draft.profileId,
        ...(draft.name.trim() === '' ? {} : { name: draft.name.trim() }),
        connection: connectionInput,
        ...(privateKeyAuth
          ? draft.passphrase === ''
            ? {}
            : { passphrase: draft.passphrase }
          : draft.password === ''
            ? {}
            : { password: draft.password }),
        rememberPassword: draft.remember,
        statusEnabled: draft.statusEnabled,
      },
    )
    setSettingsBusy(false)
    if (!result.ok) {
      showMessage(`${result.error.message}${result.error.detail ?? ''}`, 'error')
      return
    }
    setView(result.value)
    const profileId = result.value.lastProfileId
    setPanel(null)
    showMessage('已保存', 'info')
    if (connectAfterSave) {
      setActiveProfileId(profileId)
      await connect(
        profileId,
        privateKeyAuth ? { passphrase: draft.passphrase } : { password: draft.password },
      )
    } else {
      await activateProfile(profileId)
    }
  }

  const removeProfile = async () => {
    if (draft === null || draft.profileId === null) return
    const target = view.profiles.find((item) => item.id === draft.profileId)
    if (
      target !== undefined &&
      !window.confirm(`删除服务器「${target.name}」？只删本机配置，不动远端文件。`)
    )
      return
    const result = await call(
      serversChannels.profileDelete,
      {
        request: serversProfileDeleteInputSchema,
        response: serversOutcomeSchema(serversProfilesViewSchema),
      },
      { profileId: draft.profileId },
    )
    if (!result.ok) {
      showMessage(result.error.message, 'error')
      return
    }
    setView(result.value)
    setPanel(null)
    showMessage('已删除服务器', 'info')
    const keepActive =
      activeProfileId !== null &&
      result.value.profiles.some((profile) => profile.id === activeProfileId)
    if (keepActive) {
      void refreshServerState()
    } else {
      await activateProfile(result.value.lastProfileId ?? result.value.profiles[0]?.id ?? null)
    }
  }

  const cancelOperation = async () => {
    if (operationId === null) return
    await call(
      serversChannels.cancel,
      { request: serversCancelInputSchema, response: serversVoidOutcomeSchema },
      { operationId },
    )
  }

  const refreshStatus = async () => {
    if (profile === null || !profile.statusEnabled) return
    await call(
      serversChannels.statusRefresh,
      { request: serversStatusRefreshInputSchema, response: serversVoidOutcomeSchema },
      { serverId: profile.id },
    ).catch(() => undefined)
  }

  // 进入对应页签、切换来源或重连后自动读取；切换服务器时由 activateProfile 清空。
  useEffect(() => {
    if (tab !== 'logs' || connection !== 'connected') return
    void pageLog.fetchLog()
  }, [tab, connection, profile?.id, pageLog.fetchLog])

  // 概览摘要固定看系统日志，只在进入概览或切换服务器时读一次。
  useEffect(() => {
    if (tab !== 'overview' || connection !== 'connected') return
    void overviewLog.fetchLog()
  }, [tab, connection, profile?.id, overviewLog.fetchLog])

  const connectionLabel =
    connection === 'connected'
      ? `已连接 · ${capacity?.rootLabel ?? ''}`
      : connection === 'connecting'
        ? '连接中'
        : '未连接'
  const connectionKind =
    connection === 'connected' ? 'good' : connection === 'connecting' ? 'warn' : 'muted'
  const segments = currentPath === '' ? [] : currentPath.split('/')
  const progressPercent =
    progress === null || progress.total === 0
      ? null
      : Math.min(100, Math.round((progress.completed / progress.total) * 100))
  const spark = useMemo(() => sparkPaths(cpuHistory), [cpuHistory])
  const diskPercent =
    capacity === null || capacity.capacity === null || capacity.capacity.totalBytes === 0
      ? null
      : ((capacity.capacity.totalBytes - capacity.capacity.availableBytes) /
          capacity.capacity.totalBytes) *
        100

  const fileColumns: readonly TableColumn<ServersEntry>[] = [
    {
      key: 'name',
      header: '名称',
      render: (entry) => (
        <button
          type="button"
          className="files-name"
          onClick={() =>
            entry.isDirectory ? void refreshList(entry.path) : void openPreview(entry)
          }
        >
          <span className="files-name-icon">{entry.isDirectory ? '📁' : '📄'}</span>
          {entry.name}
        </button>
      ),
    },
    {
      key: 'kind',
      header: '类型',
      width: 'var(--files-col-kind, 92px)',
      render: (entry) =>
        entry.isDirectory ? '文件夹' : entry.isSymbolicLink ? '符号链接' : '文件',
    },
    {
      key: 'modified',
      header: '修改时间',
      width: 'var(--files-col-modified, 150px)',
      render: (entry) => formatTime(entry.modifiedIso),
    },
    {
      key: 'size',
      header: '大小',
      width: 'var(--files-col-size, 90px)',
      align: 'right',
      render: (entry) => (entry.isDirectory ? '—' : formatBytes(entry.size)),
    },
    {
      key: 'actions',
      header: '',
      width: 64,
      align: 'right',
      render: (entry) =>
        entry.isRegularFile && !entry.isSymbolicLink ? (
          <Button variant="link" onClick={() => void download(entry)} disabled={busy}>
            <Icon name="download" size={14} />
            下载
          </Button>
        ) : null,
    },
  ]

  return (
    <section className="servers-page">
      <ServerList
        profiles={view.profiles}
        activeProfileId={activeProfileId}
        openServers={openServers}
        onSelect={(profileId) => void selectProfile(profileId)}
        onAdd={() => openSettings(null)}
      />

      <div className="servers-main">
        {profile === null ? (
          <div className="servers-empty">
            <span className="servers-empty-icon" aria-hidden="true">
              <Icon name="server" size={22} role="img" aria-label="服务器" aria-hidden={false} />
            </span>
            <h2>添加第一台服务器</h2>
            <p>支持 SSH / SFTP 文件与只读状态采集。连接信息只保存在本机。</p>
            <Button variant="primary" onClick={() => openSettings(null)}>
              <Icon name="plus" size={16} />
              添加服务器
            </Button>
          </div>
        ) : (
          <>
            <header className="servers-head">
              <div className="servers-head-copy">
                <h2>{profile.name}</h2>
                <span>
                  {profile.connection.username}@{profile.connection.host}:{profile.connection.port}{' '}
                  · {profile.connection.rootPath}
                </span>
              </div>
              <Status kind={connectionKind}>{connectionLabel}</Status>
              <div className="servers-head-actions">
                {connection === 'connected' ? (
                  <Button onClick={() => void disconnect()} disabled={busy}>
                    <Icon name="power" size={16} />
                    断开
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    onClick={() => void connect(profile.id)}
                    disabled={busy || connection === 'connecting'}
                  >
                    <Icon name="plug" size={16} />
                    连接
                  </Button>
                )}
                <Button onClick={() => openSettings(profile.id)}>
                  <Icon name="settings" size={16} />
                  设置
                </Button>
              </div>
            </header>

            <Tabs
              items={[
                { value: 'overview', label: '概览' },
                { value: 'files', label: '文件' },
                { value: 'logs', label: '日志' },
              ]}
              value={tab}
              onChange={setTab}
              ariaLabel="服务器页签"
              trailing={
                tab === 'overview' ? (
                  <>
                    <span className="fc-tabs-note">
                      {profile.statusEnabled
                        ? activeStatus.collectedAt === null
                          ? '等待采样'
                          : `最近更新 ${formatClock(activeStatus.collectedAt)}`
                        : '状态采集已关闭'}
                    </span>
                    <Button onClick={() => void refreshStatus()} disabled={!profile.statusEnabled}>
                      <Icon name="refresh" size={16} />
                      刷新
                    </Button>
                  </>
                ) : tab === 'files' ? (
                  <>
                    <span className="fc-tabs-note">
                      {capacity === null
                        ? ''
                        : `可用 ${formatGib(capacity.capacity?.availableBytes ?? null)} / 共 ${formatGib(capacity.capacity?.totalBytes ?? null)} GiB`}
                    </span>
                    {busy ? (
                      <Button
                        onClick={() => void cancelOperation()}
                        disabled={operationId === null}
                      >
                        取消操作
                      </Button>
                    ) : null}
                    <Button
                      onClick={() => void upload()}
                      disabled={connection !== 'connected' || busy}
                    >
                      <Icon name="upload" size={16} />
                      上传
                    </Button>
                    <Button
                      onClick={() => setPanel('mkdir')}
                      disabled={connection !== 'connected' || busy}
                    >
                      <Icon name="folderPlus" size={16} />
                      新建文件夹
                    </Button>
                    <Button
                      onClick={() => void refreshList(currentPath)}
                      disabled={connection !== 'connected' || busy}
                    >
                      <Icon name="refresh" size={16} />
                      刷新
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="fc-tabs-note">
                      {connection !== 'connected'
                        ? '未连接'
                        : pageLog.loading
                          ? '读取中'
                          : pageLog.log === null
                            ? '尚未读取'
                            : `最近更新 ${formatClock(pageLog.log.fetchedAt)}`}
                    </span>
                    <Button
                      onClick={() => void pageLog.fetchLog()}
                      disabled={connection !== 'connected' || pageLog.loading}
                    >
                      <Icon name="refresh" size={16} />
                      刷新
                    </Button>
                  </>
                )
              }
            />

            {tab === 'overview' ? (
              <ServersOverview
                profile={profile}
                activeStatus={activeStatus}
                snapshot={snapshot}
                connection={connection}
                connectionKind={connectionKind}
                spark={spark}
                diskPercent={diskPercent}
                log={overviewLog.log}
                logLoading={overviewLog.loading}
                onRefresh={() => void refreshStatus()}
                onRefreshLog={() => void overviewLog.fetchLog()}
                onOpenLogs={() => setTab('logs')}
                onOpenSettings={() => openSettings(profile.id)}
                onOpenFiles={() => setTab('files')}
              />
            ) : tab === 'files' ? (
              <ServersFilesView
                connection={connection}
                entries={entries}
                columns={fileColumns}
                segments={segments}
                capacity={capacity?.capacity ?? null}
                progress={progress}
                progressPercent={progressPercent}
                onRefresh={(path) => void refreshList(path)}
              />
            ) : (
              <ServersLogsView
                connection={connection}
                source={logSource}
                lines={logLines}
                log={pageLog.log}
                loading={pageLog.loading}
                error={pageLog.error}
                onSourceChange={setLogSource}
                onLinesChange={setLogLines}
              />
            )}

            <div
              role="status"
              className={
                message?.kind === 'error' ? 'files-message files-message-error' : 'files-message'
              }
            >
              {message?.text ?? ''}
            </div>
          </>
        )}
      </div>

      <ServersSettingsPanel
        open={panel === 'settings'}
        draft={draft}
        draftProfile={draftProfile}
        busy={settingsBusy}
        onClose={() => setPanel(null)}
        onChange={(patch) =>
          setDraft((current) => (current === null ? current : { ...current, ...patch }))
        }
        onPickKey={() => void pickPrivateKey()}
        onSave={(connectAfter) => void saveDraft(connectAfter)}
        onNew={() => setDraft(emptyDraft)}
        onRemove={() => void removeProfile()}
      />
      <PreviewPanel
        open={panel === 'preview'}
        preview={preview}
        wrap={previewWrap}
        onWrapChange={setPreviewWrap}
        onClose={() => setPanel(null)}
      />
      <MkdirPanel
        open={panel === 'mkdir'}
        name={newFolderName}
        onNameChange={setNewFolderName}
        onCreate={() => void createFolder()}
        onClose={() => setPanel(null)}
      />
    </section>
  )
}
