/** 服务器连接设置的草稿模型。 */

import type { ServersAuthMethod, ServersProfileSummary } from '@fangcun/contracts'

export interface SettingsDraft {
  readonly profileId: string | null
  readonly name: string
  readonly host: string
  readonly port: string
  readonly username: string
  readonly rootPath: string
  readonly fingerprint: string
  readonly authMethod: ServersAuthMethod
  readonly privateKeyPath: string
  readonly password: string
  readonly passphrase: string
  readonly remember: boolean
  readonly statusEnabled: boolean
}

export const emptyDraft: SettingsDraft = {
  profileId: null,
  name: '',
  host: '',
  port: '22',
  username: '',
  rootPath: '',
  fingerprint: '',
  authMethod: 'password',
  privateKeyPath: '',
  password: '',
  passphrase: '',
  remember: false,
  statusEnabled: true,
}

export function draftFromConnection(profile: ServersProfileSummary): SettingsDraft {
  const { connection } = profile
  return {
    profileId: profile.id,
    name: profile.name,
    host: connection.host,
    port: String(connection.port),
    username: connection.username,
    rootPath: connection.rootPath,
    fingerprint: connection.hostKeyFingerprint,
    authMethod: connection.authMethod === 'privateKey' ? 'privateKey' : 'password',
    privateKeyPath: connection.privateKeyPath ?? '',
    password: '',
    passphrase: '',
    remember:
      connection.authMethod === 'privateKey'
        ? profile.hasSavedPassphrase
        : profile.hasSavedPassword,
    statusEnabled: profile.statusEnabled,
  }
}
