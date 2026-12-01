/**
 * 服务器主进程服务：多服务器目录、SFTP 文件会话、只读状态采集与轮询。
 * 密码与私钥口令只在主进程内使用，渲染侧只知道「已保存 / 未保存」；
 * 私钥文件内容由主进程按路径读取，不经过 IPC。
 */

import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import type {
  ServersConnectInput,
  ServersConnection,
  ServersEntry,
  ServersError,
  ServersLogLineLimit,
  ServersLogResult,
  ServersLogSource,
  ServersPreviewResult,
  ServersProfileSaveInput,
  ServersProfilesView,
  ServersResult,
  ServersState,
  ServersStatus,
  ServersSummary,
  ServersSummaryEntry,
  ServersTransferProgress,
  ServersVoidResult,
} from '@fangcun/contracts'
import {
  serversChannels,
  serversConnectionStateSchema,
  serversErrorText,
  serversOk,
  serversTransferProgressSchema,
  serversTransferStateSchema,
} from '@fangcun/contracts'
import { emit } from '@fangcun/ipc/main'
import { configPath, decryptSecret, encryptSecret } from '@fangcun/platform'
import { dialog } from 'electron'
import { codeOf, ServersOperationError } from './errors'
import { LOG_MAX_BYTES, LOG_TIMEOUT_MS, logCommand, parseLogOutput } from './log'
import {
  type OpenedSession,
  openSession,
  readPrivateKeyFile,
  type SessionCredential,
  type SessionOptions,
} from './session'
import {
  saveProfile as buildProfileSave,
  LEGACY_SETTINGS_FILE,
  loadSettings,
  type ProfileCredential,
  deleteProfile as removeProfile,
  resolveProfileCredential,
  SETTINGS_FILE,
  ServersSettingsError,
  type SettingsIo,
  type StoredProfile,
  type StoredSettings,
  saveSettings,
  withLastConnected,
} from './settings'
import { isExecUnavailable } from './status'
import { StatusMonitor } from './status-monitor'
import { ServersStorage } from './storage'

/** 容量在契约里是 nullable：服务器不支持 statvfs 时为 null。 */
type ServersCapacity = { totalBytes: number; availableBytes: number } | null

/** 每台服务器各自保留的 SFTP 会话；切换服务器只换活动项，不关闭其他会话。 */
interface ServerSession {
  readonly session: OpenedSession
  readonly storage: ServersStorage
  readonly connection: ServersConnection
  readonly capacity: ServersCapacity
}

export type StatusListener = (status: ServersStatus) => void

export interface ServersServiceOptions {
  readonly io?: SettingsIo
  readonly settingsPath?: string
  readonly legacySettingsPath?: string
  /** 连接状态变化时通知基座（用于发布 servers.connection.changed）。 */
  readonly onState?: (state: ServersState) => void
  /** 状态快照变化时通知基座（用于发布 servers.status.changed）。 */
  readonly onStatus?: StatusListener
}

function createPlatformIo(): SettingsIo {
  return {
    readFile: async (path) => {
      try {
        return await readFile(path, 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw error
      }
    },
    writeFile: (path, content) => writeFile(path, content, 'utf8'),
    encrypt: encryptSecret,
    decrypt: decryptSecret,
  }
}

function toContractConnection(profile: StoredProfile): ServersConnection {
  return {
    host: profile.Connection.Host,
    port: profile.Connection.Port,
    username: profile.Connection.Username,
    rootPath: profile.Connection.RootPath,
    hostKeyFingerprint: profile.Connection.HostKeyFingerprint,
    authMethod: profile.Connection.AuthMethod === 'privateKey' ? 'privateKey' : 'password',
    ...(profile.Connection.PrivateKeyPath === undefined
      ? {}
      : { privateKeyPath: profile.Connection.PrivateKeyPath }),
  }
}

function failureOf(error: unknown): { readonly ok: false; readonly error: ServersError } {
  if (error instanceof ServersOperationError) return { ok: false, error: error.toServersError() }
  if (error instanceof ServersSettingsError) {
    return { ok: false, error: { code: error.code, message: error.message } }
  }
  const message = error instanceof Error ? error.message : undefined
  return {
    ok: false,
    error: {
      code: 'UNKNOWN',
      message: serversErrorText.UNKNOWN,
      ...(message === undefined ? {} : { detail: message }),
    },
  }
}

/**
 * 服务器主进程服务：多服务器目录、SFTP 文件会话、只读状态采集与轮询。
 * 全部密码只在主进程内使用，渲染侧只知道「已保存/未保存」。
 */
export class ServersService {
  private readonly io: SettingsIo
  private readonly settingsPath: string
  private readonly legacySettingsPath: string
  private readonly onState: ((state: ServersState) => void) | undefined
  private readonly onStatus: StatusListener | undefined
  private document: StoredSettings = { Profiles: [] }
  private view: ServersProfilesView = { profiles: [], lastProfileId: null, migrated: false }
  /** 按配置 id 缓存的 SFTP 会话；切换服务器时保留。 */
  private sessions = new Map<string, ServerSession>()
  /** 不落配置的临时连接（connect 直接传 connection 时使用）。 */
  private adHocSession: ServerSession | null = null
  private adHocActive = false
  private activeProfileId: string | null = null
  private operation: { id: string; controller: AbortController } | null = null
  private lastProgressAt = 0
  /** 按配置 id 缓存本次运行内用过的凭据；密码与口令都不落渲染层。 */
  private credentialCache = new Map<string, ProfileCredential>()
  private readonly status: StatusMonitor

  constructor(options: ServersServiceOptions = {}) {
    this.io = options.io ?? createPlatformIo()
    this.settingsPath = options.settingsPath ?? configPath(SETTINGS_FILE)
    this.legacySettingsPath = options.legacySettingsPath ?? configPath(LEGACY_SETTINGS_FILE)
    this.onState = options.onState
    this.onStatus = options.onStatus
    this.status = new StatusMonitor({
      getProfile: (serverId) => this.document.Profiles.find((profile) => profile.Id === serverId),
      getLastProfileId: () => this.view.lastProfileId,
      openSession: (profile) => this.openStatusSession(profile),
      publish: (status) => this.onStatus?.(status),
    })
  }

  async init(): Promise<void> {
    try {
      const current = await this.io.readFile(this.settingsPath).catch(() => null)
      if (current === null) {
        // servers.local.json 不存在时，只读旧 storage.local.json 并写一份新格式；
        // 旧文件原样保留，便于回退。
        const legacy = await loadSettings(this.io, this.legacySettingsPath)
        if (legacy.document.Profiles.length > 0) {
          this.document = legacy.document
          this.view = await saveSettings(this.io, this.settingsPath, this.document)
          this.view = { ...this.view, migrated: true }
        } else {
          this.document = { Profiles: [] }
          this.view = { profiles: [], lastProfileId: null, migrated: false }
        }
      } else {
        const loaded = await loadSettings(this.io, this.settingsPath)
        this.document = loaded.document
        this.view = loaded.view
        if (loaded.view.migrated) {
          this.view = await saveSettings(this.io, this.settingsPath, this.document)
          this.view = { ...this.view, migrated: false }
        }
      }
      this.status.setServerId(this.view.lastProfileId, false)
      this.activeProfileId = this.view.lastProfileId
    } catch (error) {
      // 配置损坏时保留空列表，让页面提示重新填写，而不是让整个功能不可用。
      this.document = { Profiles: [] }
      this.view = { profiles: [], lastProfileId: null, migrated: false }
      this.emitConnectionState('disconnected', (error as Error).message)
    }
    this.emitConnectionState(this.getActiveSession() === null ? 'disconnected' : 'connected')
    this.status.publish()
  }

  getState(): ServersState {
    const active = this.getActiveSession()
    return {
      connected: active !== null,
      rootLabel: active?.connection.rootPath ?? null,
      activeServerId: this.adHocActive ? null : this.activeProfileId,
      connections: [...this.sessions.entries()].map(([serverId, record]) => ({
        serverId,
        rootLabel: record.connection.rootPath,
      })),
    }
  }

  /**
   * 切换当前查看的服务器：只改活动项，不关闭任何已建立的连接。
   * 页面切换后文件操作、容量与页头状态都以这台服务器为准。
   */
  setActive(serverId: string | null): ServersState {
    if (this.adHocSession !== null) {
      this.adHocSession.session.close()
      this.adHocSession = null
    }
    this.adHocActive = false
    this.activeProfileId = serverId
    if (serverId !== null) this.view = { ...this.view, lastProfileId: serverId }
    this.status.switchServer(serverId)
    this.emitConnectionState(this.getActiveSession() === null ? 'disconnected' : 'connected')
    return this.getState()
  }

  getProfiles(): ServersProfilesView {
    return this.view
  }

  getCapacityCache(): ServersCapacity {
    return this.getActiveSession()?.capacity ?? null
  }

  getStatus(serverId: string | null = null): ServersStatus {
    return this.status.getStatus(serverId)
  }

  getSummary(): ServersSummary {
    const statusServerId = this.status.getServerId()
    const servers: ServersSummaryEntry[] = this.view.profiles.map((profile) => {
      const record = this.sessions.get(profile.id)
      return {
        id: profile.id,
        name: profile.name,
        host: profile.connection.host,
        connected: record !== undefined,
        rootLabel: record?.connection.rootPath ?? null,
        capacity: record?.capacity ?? null,
        status: statusServerId === profile.id ? this.getStatus(profile.id) : null,
      }
    })
    return {
      activeServerId: this.activeProfileId ?? statusServerId ?? this.view.lastProfileId,
      servers,
    }
  }

  /** 概览页签可见性：离开概览后停止状态轮询，文件页及传输不受影响。 */
  setOverviewActive(serverId: string | null, active: boolean): void {
    this.status.setOverviewActive(serverId, active)
  }

  /** 窗口可见且未最小化；隐藏后暂停状态轮询并释放状态连接。 */
  setWindowActive(active: boolean): void {
    this.status.setWindowActive(active)
  }

  refreshStatus(serverId: string | null = null): void {
    this.status.refresh(serverId)
  }

  /** 读取服务器最近日志：复用活动会话的 exec 通道，命令固定、行数按档位、输出限流。 */
  async fetchLog(
    source: ServersLogSource,
    lines: ServersLogLineLimit,
  ): Promise<ServersResult<ServersLogResult>> {
    try {
      const active = this.getActiveSession()
      if (active === null) throw new ServersOperationError('NOT_CONNECTED')
      const output = await active.session.exec(logCommand(source, lines), {
        timeoutMs: LOG_TIMEOUT_MS,
        maxBytes: LOG_MAX_BYTES,
      })
      return serversOk(parseLogOutput(source, output, lines))
    } catch (error) {
      if (isExecUnavailable(error)) {
        return failureOf(
          new ServersOperationError(
            'UNKNOWN',
            '服务器拒绝了日志读取通道（常见于只开 SFTP 的账号）。',
          ),
        )
      }
      return failureOf(error)
    }
  }

  async saveProfile(input: ServersProfileSaveInput): Promise<ServersResult<ServersProfilesView>> {
    try {
      const result = await buildProfileSave(this.io, this.document, input)
      this.view = await saveSettings(this.io, this.settingsPath, result.document)
      this.document = result.document
      this.view = { ...this.view, migrated: false }
      if (this.sessions.has(result.profileId)) {
        this.closeServerSession(result.profileId)
        if (this.activeProfileId === result.profileId) this.emitConnectionState('disconnected')
        else this.publishConnections()
      }
      if (this.status.getServerId() === null) this.status.setServerId(result.profileId, false)
      this.status.adoptProfile(result.profileId)
      if (input.connection.authMethod === 'privateKey') {
        if (input.passphrase !== undefined && input.passphrase !== '') {
          this.credentialCache.set(result.profileId, {
            password: '',
            passphrase: input.passphrase,
          })
        }
      } else if (input.password !== undefined && input.password !== '') {
        this.credentialCache.set(result.profileId, {
          password: input.password,
          passphrase: '',
        })
      }
      return serversOk(this.view)
    } catch (error) {
      return failureOf(error)
    }
  }

  async deleteProfile(profileId: string): Promise<ServersResult<ServersProfilesView>> {
    try {
      const wasActive = this.activeProfileId === profileId
      this.document = removeProfile(this.document, profileId)
      this.view = await saveSettings(this.io, this.settingsPath, this.document)
      this.view = { ...this.view, migrated: false }
      this.credentialCache.delete(profileId)
      const closed = this.closeServerSession(profileId)
      if (wasActive) {
        this.activeProfileId = this.view.lastProfileId
        this.emitConnectionState(this.getActiveSession() === null ? 'disconnected' : 'connected')
      } else if (closed) {
        this.publishConnections()
      }
      if (this.status.getServerId() === profileId) {
        this.status.setServerId(this.view.lastProfileId)
      }
      return serversOk(this.view)
    } catch (error) {
      return failureOf(error)
    }
  }

  async connect(
    input: ServersConnectInput,
  ): Promise<ServersResult<{ rootLabel: string; capacity: ServersCapacity }>> {
    try {
      let connection: ServersConnection
      let credential: ProfileCredential = {
        password: input.password ?? '',
        passphrase: input.passphrase ?? '',
      }
      let profileId: string | null = input.profileId
      let sessionKey: string | null = null

      if (input.connection !== undefined) {
        connection = input.connection
      } else {
        const profile = this.findProfile(input.profileId)
        if (profile === undefined)
          throw new ServersOperationError('CONFIG_INVALID', '未找到该连接配置')
        connection = toContractConnection(profile)
        profileId = profile.Id
        sessionKey = profile.Id
        const saved =
          this.credentialCache.get(profile.Id) ??
          (await resolveProfileCredential(this.io, this.document, profile.Id))
        credential = {
          password: credential.password === '' ? saved.password : credential.password,
          passphrase: credential.passphrase === '' ? saved.passphrase : credential.passphrase,
        }
      }

      if (sessionKey !== null) {
        this.adHocSession?.session.close()
        this.adHocSession = null
        this.adHocActive = false
        this.activeProfileId = sessionKey
        const existing = this.sessions.get(sessionKey)
        if (existing !== undefined) {
          // 这台服务器已经保持连接：直接切回，不重建也不影响其他服务器。
          this.emitConnectionState('connected')
          this.status.sync()
          return serversOk({
            rootLabel: existing.connection.rootPath,
            capacity: existing.capacity,
          })
        }
      } else {
        this.adHocSession?.session.close()
        this.adHocSession = null
        this.adHocActive = true
        this.activeProfileId = null
      }

      this.emitConnectionState('connecting')
      const opened = await this.openWithCredential(connection, credential)
      const storage = new ServersStorage(opened.fs, connection.rootPath)
      const capacity = await storage.capacity()
      const record: ServerSession = { session: opened, storage, connection, capacity }

      if (sessionKey !== null) {
        this.sessions.set(sessionKey, record)
      } else {
        this.adHocSession = record
      }
      if (profileId !== null) this.credentialCache.set(profileId, credential)

      if (profileId !== null) {
        this.document = withLastConnected(this.document, profileId, new Date().toISOString())
        this.view = await saveSettings(this.io, this.settingsPath, this.document).catch(
          () => this.view,
        )
        this.status.adoptProfile(profileId)
      }

      this.emitConnectionState('connected')
      this.status.sync()
      return serversOk({ rootLabel: connection.rootPath, capacity })
    } catch (error) {
      const result = failureOf(error)
      this.emitConnectionState('disconnected', result.error.message)
      return result
    }
  }

  async disconnect(): Promise<ServersVoidResult> {
    if (this.adHocActive) {
      this.adHocSession?.session.close()
      this.adHocSession = null
      this.adHocActive = false
    } else if (this.activeProfileId !== null) {
      this.closeServerSession(this.activeProfileId)
    }
    this.emitConnectionState('disconnected')
    return serversOk()
  }

  async list(path: string): Promise<ServersResult<{ path: string; entries: ServersEntry[] }>> {
    try {
      const storage = this.requireStorage()
      return serversOk(await storage.list(path, this.operation?.controller.signal))
    } catch (error) {
      return failureOf(error)
    }
  }

  async mkdir(parent: string, name: string): Promise<ServersResult<ServersEntry>> {
    try {
      const storage = this.requireStorage()
      return serversOk(await storage.mkdir(parent, name, this.operation?.controller.signal))
    } catch (error) {
      return failureOf(error)
    }
  }

  async preview(path: string): Promise<ServersResult<ServersPreviewResult>> {
    const { id, controller } = this.beginOperation()
    this.emitTransferState(id, 'preparing')
    try {
      const storage = this.requireStorage()
      const result = await storage.preview(path, controller.signal)
      this.emitTransferState(id, 'done')
      return serversOk(result)
    } catch (error) {
      this.emitTransferState(id, codeOf(error) === 'CANCELLED' ? 'cancelled' : 'failed')
      return failureOf(error)
    } finally {
      this.endOperation(id)
    }
  }

  async upload(
    localPaths: readonly string[],
    remoteDirectory: string,
  ): Promise<
    ServersResult<{ uploaded: number; failedAt: { name: string; error: ServersError } | null }>
  > {
    const { id, controller } = this.beginOperation()
    this.emitTransferState(id, 'preparing')
    let uploaded = 0
    let currentName = ''

    try {
      const storage = this.requireStorage()
      this.emitTransferState(id, 'transferring')
      for (const localPath of localPaths) {
        currentName = basename(localPath)
        await storage.upload(
          localPath,
          remoteDirectory,
          (progress) =>
            this.reportProgress(id, currentName, progress.completed, progress.total, 'upload'),
          controller.signal,
        )
        uploaded += 1
      }
      this.emitTransferState(id, 'done')
      return serversOk({ uploaded, failedAt: null })
    } catch (error) {
      const mapped = error instanceof ServersOperationError ? error : failureOf(error).error
      this.emitTransferState(
        id,
        (mapped as ServersOperationError).code === 'CANCELLED' ? 'cancelled' : 'failed',
      )
      const failedError: ServersError =
        mapped instanceof ServersOperationError
          ? mapped.toServersError()
          : { code: 'UNKNOWN', message: serversErrorText.UNKNOWN }
      return serversOk({ uploaded, failedAt: { name: currentName, error: failedError } })
    } finally {
      this.endOperation(id)
    }
  }

  async download(
    entryPath: string,
    localPath: string,
  ): Promise<ServersResult<{ localPath: string }>> {
    const { id, controller } = this.beginOperation()
    this.emitTransferState(id, 'preparing')
    try {
      const storage = this.requireStorage()
      this.emitTransferState(id, 'transferring')
      await storage.download(
        entryPath,
        localPath,
        (progress) =>
          this.reportProgress(
            id,
            basename(entryPath),
            progress.completed,
            progress.total,
            'download',
          ),
        controller.signal,
      )
      this.emitTransferState(id, 'done')
      return serversOk({ localPath })
    } catch (error) {
      this.emitTransferState(id, codeOf(error) === 'CANCELLED' ? 'cancelled' : 'failed')
      return failureOf(error)
    } finally {
      this.endOperation(id)
    }
  }

  async cancel(operationId: string): Promise<ServersVoidResult> {
    if (this.operation?.id === operationId) {
      this.operation.controller.abort()
      return serversOk()
    }
    return serversOk()
  }

  async pickUpload(multi: boolean): Promise<ServersResult<{ paths: string[] }>> {
    const result = await dialog.showOpenDialog({
      title: '选择要上传的文件',
      properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    })
    return serversOk({ paths: result.canceled ? [] : result.filePaths })
  }

  async pickPrivateKey(): Promise<ServersResult<{ path: string | null }>> {
    const result = await dialog.showOpenDialog({
      title: '选择私钥文件',
      properties: ['openFile', 'showHiddenFiles'],
      filters: [
        { name: '私钥', extensions: ['pem', 'key'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    })
    return serversOk({ path: result.canceled ? null : (result.filePaths[0] ?? null) })
  }

  async pickSaveTarget(suggestedName: string): Promise<ServersResult<{ path: string | null }>> {
    const result = await dialog.showSaveDialog({
      title: '选择保存位置',
      defaultPath: suggestedName,
      properties: ['showOverwriteConfirmation', 'createDirectory'],
    })
    return serversOk({ path: result.canceled ? null : (result.filePath ?? null) })
  }

  dispose(): void {
    this.operation?.controller.abort()
    this.operation = null
    this.status.dispose()
    for (const record of this.sessions.values()) record.session.close()
    this.sessions.clear()
    this.adHocSession?.session.close()
    this.adHocSession = null
    this.adHocActive = false
    this.activeProfileId = null
  }

  /* ---------------- 会话与事件 ---------------- */

  /** 私钥登录按路径读取本机私钥；密码登录直接使用密码。两者都不把凭据交给渲染层。 */
  private async openWithCredential(
    connection: ServersConnection,
    credential: ProfileCredential,
    options?: SessionOptions,
  ): Promise<OpenedSession> {
    const sessionCredential: SessionCredential =
      connection.authMethod === 'privateKey'
        ? {
            privateKeyText: await readPrivateKeyFile(connection.privateKeyPath ?? ''),
            ...(credential.passphrase === '' ? {} : { passphrase: credential.passphrase }),
          }
        : { password: credential.password }
    return openSession(connection, sessionCredential, options)
  }

  /** 打开只读状态采集会话；密码或口令只在主进程内解析。 */
  private async openStatusSession(profile: StoredProfile): Promise<OpenedSession> {
    const credential =
      this.credentialCache.get(profile.Id) ??
      (await resolveProfileCredential(this.io, this.document, profile.Id))
    if (profile.Connection.AuthMethod === 'privateKey') {
      if (profile.Connection.PrivateKeyPath === undefined) {
        throw new ServersOperationError('PRIVATE_KEY_REQUIRED')
      }
    } else if (credential.password === '') {
      throw new ServersOperationError('AUTH_FAILED', '未保存密码，请先在设置中重新输入密码。')
    }
    return this.openWithCredential(toContractConnection(profile), credential, {
      readyTimeoutMs: 8000,
      operationTimeoutMs: 8000,
    })
  }

  private findProfile(profileId: string | null): StoredProfile | undefined {
    return profileId === null
      ? (this.document.Profiles.find((profile) => profile.Id === this.view.lastProfileId) ??
          this.document.Profiles[0])
      : this.document.Profiles.find((profile) => profile.Id === profileId)
  }

  private requireStorage(): ServersStorage {
    const active = this.getActiveSession()
    if (active === null) throw new ServersOperationError('NOT_CONNECTED')
    return active.storage
  }

  private getActiveSession(): ServerSession | null {
    if (this.adHocActive) return this.adHocSession
    if (this.activeProfileId === null) return null
    return this.sessions.get(this.activeProfileId) ?? null
  }

  /** 关闭并移除一台服务器的会话；返回是否确实关掉了连接。 */
  private closeServerSession(profileId: string): boolean {
    const record = this.sessions.get(profileId)
    if (record === undefined) return false
    record.session.close()
    this.sessions.delete(profileId)
    return true
  }

  /** 后台会话增减时不改变活动连接，只同步保留状态给工作台与服务调用方。 */
  private publishConnections(): void {
    this.onState?.(this.getState())
  }

  private beginOperation(): { id: string; controller: AbortController } {
    if (this.operation !== null) throw new ServersOperationError('UNKNOWN', '当前有操作进行中')
    const controller = new AbortController()
    const id = randomUUID()
    this.operation = { id, controller }
    this.lastProgressAt = 0
    return { id, controller }
  }

  private endOperation(id: string): void {
    if (this.operation?.id === id) this.operation = null
  }

  /** 进度节流：100 ms 一帧，终态由 transfer-state 事件保证。 */
  private reportProgress(
    operationId: string,
    name: string,
    completed: number,
    total: number,
    kind: 'upload' | 'download',
  ): void {
    const now = Date.now()
    if (completed < total && now - this.lastProgressAt < 100) return
    this.lastProgressAt = now
    const payload: ServersTransferProgress = { operationId, name, completed, total, kind }
    emit(serversChannels.transferProgress, serversTransferProgressSchema, payload)
  }

  private emitTransferState(
    operationId: string,
    phase: 'preparing' | 'transferring' | 'publishing' | 'done' | 'cancelled' | 'failed',
  ): void {
    emit(serversChannels.transferState, serversTransferStateSchema, { operationId, phase })
  }

  private emitConnectionState(
    state: 'connected' | 'connecting' | 'disconnected',
    reason?: string,
  ): void {
    emit(serversChannels.connectionState, serversConnectionStateSchema, {
      state,
      ...(reason === undefined ? {} : { reason }),
    })
    this.onState?.(this.getState())
  }
}
