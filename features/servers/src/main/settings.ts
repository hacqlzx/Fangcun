/**
 * 服务器配置读写：多 profile 文档、旧单连接迁移、密码加解密与视图投影。
 * 设置 IO 由调用方注入，便于单测不碰 Electron / 真实配置。
 */

import { randomUUID } from 'node:crypto'
import {
  type ServersConnection,
  type ServersErrorCode,
  type ServersProfileSaveInput,
  type ServersProfileSummary,
  type ServersProfilesView,
  serversErrorText,
} from '@fangcun/contracts'
import { normalizeRootPath } from './paths'

/** 新配置文件；旧版单连接文件已废弃但只读兼容。 */
export const SETTINGS_FILE = 'servers.local.json'
export const LEGACY_SETTINGS_FILE = 'storage.local.json'
const PASSWORD_SCHEME = 'safeStorage-v1'

export interface StoredConnection {
  readonly Host: string
  readonly Port: number
  readonly Username: string
  readonly RootPath: string
  readonly HostKeyFingerprint: string
}

/** 落盘 profile：旧字段（DPAPI 密文）保留可读，新密码写 ProtectedPassword。 */
export interface StoredProfile {
  readonly Id: string
  readonly Name: string
  readonly Connection: StoredConnection
  readonly EncryptedPassword?: string
  readonly ProtectedPassword?: string
  readonly PasswordScheme?: string
  /** 概览是否采集状态；旧配置缺省视为开启。 */
  readonly StatusEnabled?: boolean
  readonly LastConnectedAt?: string
}

export interface StoredSettings {
  readonly Profiles: readonly StoredProfile[]
  readonly LastProfileId?: string
}

/** 设置读写与密码加解密由调用方注入，便于单测不碰 electron / 真实配置。 */
export interface SettingsIo {
  readFile(path: string): Promise<string | null>
  writeFile(path: string, content: string): Promise<void>
  encrypt(plain: string): Promise<string | null>
  decrypt(cipher: string): Promise<string | null>
}

/** 配置读写 / 解析失败；message 来自中英文案表。 */
export class ServersSettingsError extends Error {
  readonly code: ServersErrorCode

  constructor(code: ServersErrorCode) {
    super(serversErrorText[code])
    this.name = 'ServersSettingsError'
    this.code = code
  }
}

export interface LoadedSettings {
  readonly document: StoredSettings
  readonly view: ServersProfilesView
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readConnection(raw: unknown): StoredConnection | null {
  const record = asRecord(raw)
  if (record === null) return null
  const host = typeof record.Host === 'string' ? record.Host : ''
  const username = typeof record.Username === 'string' ? record.Username : ''
  const rootPath = typeof record.RootPath === 'string' ? record.RootPath : ''
  const fingerprint = typeof record.HostKeyFingerprint === 'string' ? record.HostKeyFingerprint : ''
  const port = typeof record.Port === 'number' ? record.Port : Number(record.Port)
  if (host === '' || username === '' || rootPath === '') return null
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  if (!fingerprint.startsWith('SHA256:')) return null
  return {
    Host: host,
    Port: port,
    Username: username,
    RootPath: rootPath,
    HostKeyFingerprint: fingerprint,
  }
}

/** 默认显示名为 `用户名@主机`。 */
export function defaultProfileName(username: string, host: string): string {
  return `${username}@${host}`
}

function readProfiles(raw: unknown[]): StoredProfile[] | null {
  const profiles: StoredProfile[] = []
  for (const entry of raw) {
    const record = asRecord(entry)
    if (record === null) return null
    const id = typeof record.Id === 'string' && record.Id !== '' ? record.Id : null
    const name = typeof record.Name === 'string' ? record.Name : ''
    const connection = readConnection(record.Connection)
    if (id === null || connection === null) return null
    const encrypted = typeof record.EncryptedPassword === 'string' ? record.EncryptedPassword : ''
    const protectedPassword =
      typeof record.ProtectedPassword === 'string' ? record.ProtectedPassword : ''
    const scheme = typeof record.PasswordScheme === 'string' ? record.PasswordScheme : undefined
    const lastConnectedAt =
      typeof record.LastConnectedAt === 'string' ? record.LastConnectedAt : undefined
    profiles.push({
      Id: id,
      Name: name === '' ? defaultProfileName(connection.Username, connection.Host) : name,
      Connection: connection,
      StatusEnabled: record.StatusEnabled !== false,
      ...(encrypted === '' ? {} : { EncryptedPassword: encrypted }),
      ...(protectedPassword === '' ? {} : { ProtectedPassword: protectedPassword }),
      ...(scheme === undefined ? {} : { PasswordScheme: scheme }),
      ...(lastConnectedAt === undefined ? {} : { LastConnectedAt: lastConnectedAt }),
    })
  }
  return profiles
}

/** 旧单连接格式 → 多配置结构；不回写，由调用方决定何时迁移落盘。 */
function migrateLegacy(raw: Record<string, unknown>): StoredSettings | null {
  const connection = readConnection(raw.Connection)
  if (connection === null) return null
  const encrypted = typeof raw.EncryptedPassword === 'string' ? raw.EncryptedPassword : ''
  const id = randomUUID().replace(/-/g, '')
  const profile: StoredProfile = {
    Id: id,
    Name: defaultProfileName(connection.Username, connection.Host),
    Connection: connection,
    ...(encrypted === '' ? {} : { EncryptedPassword: encrypted }),
  }
  return { Profiles: [profile], LastProfileId: id }
}

function parseDocument(parsed: unknown): { document: StoredSettings; migrated: boolean } {
  const record = asRecord(parsed)
  if (record === null) throw new ServersSettingsError('CONFIG_INVALID')

  if (Array.isArray(record.Profiles)) {
    const profiles = readProfiles(record.Profiles)
    if (profiles === null) throw new ServersSettingsError('CONFIG_INVALID')
    const lastProfileId =
      typeof record.LastProfileId === 'string' ? record.LastProfileId : undefined
    return {
      document: {
        Profiles: profiles,
        ...(lastProfileId === undefined ? {} : { LastProfileId: lastProfileId }),
      },
      migrated: false,
    }
  }

  if (asRecord(record.Connection) !== null) {
    const migrated = migrateLegacy(record)
    if (migrated === null) throw new ServersSettingsError('CONFIG_INVALID')
    return { document: migrated, migrated: true }
  }

  throw new ServersSettingsError('CONFIG_INVALID')
}

async function summarize(io: SettingsIo, profile: StoredProfile): Promise<ServersProfileSummary> {
  let hasSavedPassword = false
  if (
    profile.PasswordScheme === PASSWORD_SCHEME &&
    profile.ProtectedPassword !== undefined &&
    profile.ProtectedPassword !== ''
  ) {
    hasSavedPassword = (await io.decrypt(profile.ProtectedPassword)) !== null
  }
  const hasLegacyPassword =
    !hasSavedPassword && profile.EncryptedPassword !== undefined && profile.EncryptedPassword !== ''
  return {
    id: profile.Id,
    name: profile.Name,
    connection: {
      host: profile.Connection.Host,
      port: profile.Connection.Port,
      username: profile.Connection.Username,
      rootPath: profile.Connection.RootPath,
      hostKeyFingerprint: profile.Connection.HostKeyFingerprint,
    },
    hasSavedPassword,
    hasLegacyPassword,
    statusEnabled: profile.StatusEnabled !== false,
  }
}

async function toView(
  io: SettingsIo,
  document: StoredSettings,
  migrated: boolean,
): Promise<ServersProfilesView> {
  const profiles = await Promise.all(document.Profiles.map((profile) => summarize(io, profile)))
  const lastProfileId =
    document.LastProfileId !== undefined &&
    profiles.some((profile) => profile.id === document.LastProfileId)
      ? document.LastProfileId
      : (profiles[0]?.id ?? null)
  return { profiles, lastProfileId, migrated }
}

/**
 * 读取 `%LOCALAPPDATA%\PersonalToolbox\servers.local.json`：
 * 文件缺失返回空列表（由页面引导新建配置，不硬编码默认连接）。
 */
export async function loadSettings(io: SettingsIo, path: string): Promise<LoadedSettings> {
  let raw: string | null
  try {
    raw = await io.readFile(path)
  } catch {
    throw new ServersSettingsError('CONFIG_READ_FAILED')
  }
  if (raw === null) {
    const document: StoredSettings = { Profiles: [] }
    return { document, view: { profiles: [], lastProfileId: null, migrated: false } }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new ServersSettingsError('CONFIG_READ_FAILED')
  }

  const { document, migrated } = parseDocument(parsed)
  return { document, view: await toView(io, document, migrated) }
}

/** 写入整份配置文档；失败统一报 CONFIG_WRITE_FAILED。 */
export async function saveSettings(
  io: SettingsIo,
  path: string,
  document: StoredSettings,
): Promise<ServersProfilesView> {
  try {
    await io.writeFile(path, `${JSON.stringify(document, null, 2)}\n`)
  } catch {
    throw new ServersSettingsError('CONFIG_WRITE_FAILED')
  }
  return toView(io, document, false)
}

function toStoredConnection(connection: ServersConnection): StoredConnection {
  const host = connection.host.trim()
  const username = connection.username.trim()
  if (host === '' || username === '') throw new ServersSettingsError('CONFIG_INVALID')
  if (!connection.hostKeyFingerprint.startsWith('SHA256:')) {
    throw new ServersSettingsError('CONFIG_INVALID')
  }
  return {
    Host: host,
    Port: connection.port,
    Username: username,
    RootPath: normalizeRootPath(connection.rootPath),
    HostKeyFingerprint: connection.hostKeyFingerprint,
  }
}

async function resolveIncomingPassword(
  io: SettingsIo,
  existing: StoredProfile | undefined,
  input: ServersProfileSaveInput,
): Promise<string> {
  if (input.password !== undefined && input.password !== '') return input.password
  if (
    existing?.PasswordScheme === PASSWORD_SCHEME &&
    existing.ProtectedPassword !== undefined &&
    existing.ProtectedPassword !== ''
  ) {
    return (await io.decrypt(existing.ProtectedPassword)) ?? ''
  }
  return ''
}

/**
 * 构造保存后的文档：新建或更新配置；`rememberPassword` 为真时用注入的 encrypt 落 ProtectedPassword。
 * 旧版 DPAPI 字段不再写入，取消记住时把两种密文都清掉。写盘由调用方负责。
 */
export async function saveProfile(
  io: SettingsIo,
  document: StoredSettings,
  input: ServersProfileSaveInput,
): Promise<{ document: StoredSettings; view: ServersProfilesView; profileId: string }> {
  const connection = toStoredConnection(input.connection)
  const existing =
    input.profileId === null
      ? undefined
      : document.Profiles.find((profile) => profile.Id === input.profileId)

  const password = await resolveIncomingPassword(io, existing, input)
  const remember = input.rememberPassword && password !== ''
  const protectedPassword = remember ? ((await io.encrypt(password)) ?? '') : ''

  const profile: StoredProfile = {
    Id: existing?.Id ?? randomUUID().replace(/-/g, ''),
    Name:
      input.name?.trim() ||
      existing?.Name ||
      defaultProfileName(connection.Username, connection.Host),
    Connection: connection,
    StatusEnabled: input.statusEnabled,
    ...(existing?.LastConnectedAt === undefined
      ? {}
      : { LastConnectedAt: existing.LastConnectedAt }),
    ...(protectedPassword === ''
      ? {}
      : { ProtectedPassword: protectedPassword, PasswordScheme: PASSWORD_SCHEME }),
  }

  const profiles =
    existing === undefined
      ? [...document.Profiles, profile]
      : document.Profiles.map((item) => (item.Id === existing.Id ? profile : item))

  const next: StoredSettings = { Profiles: profiles, LastProfileId: profile.Id }
  return { document: next, view: await toView(io, next, false), profileId: profile.Id }
}

/** 删除指定配置；删掉最后一台也是合法状态，由页面回到空态。 */
export function deleteProfile(document: StoredSettings, profileId: string): StoredSettings {
  // 服务器目录可以为空；删掉最后一台也是合法状态，由页面回到空态。
  const profiles = document.Profiles.filter((profile) => profile.Id !== profileId)
  const lastProfileId = document.LastProfileId === profileId ? undefined : document.LastProfileId
  return {
    Profiles: profiles,
    ...(lastProfileId === undefined ? {} : { LastProfileId: lastProfileId }),
  }
}

/** 记录最近一次成功连接时间；只更新命中的服务器。 */
export function withLastConnected(
  document: StoredSettings,
  profileId: string,
  iso: string,
): StoredSettings {
  return {
    ...document,
    LastProfileId: profileId,
    Profiles: document.Profiles.map((profile) =>
      profile.Id === profileId ? { ...profile, LastConnectedAt: iso } : profile,
    ),
  }
}

/** 连接时取密码：只有 safeStorage 密文能解出；旧 DPAPI 密文返回空串，由上层提示重输。 */
export async function resolveProfilePassword(
  io: SettingsIo,
  document: StoredSettings,
  profileId: string | null,
): Promise<string> {
  const profile =
    profileId === null
      ? document.Profiles[0]
      : document.Profiles.find((item) => item.Id === profileId)
  if (
    profile === undefined ||
    profile.PasswordScheme !== PASSWORD_SCHEME ||
    profile.ProtectedPassword === undefined
  ) {
    return ''
  }
  return (await io.decrypt(profile.ProtectedPassword)) ?? ''
}
