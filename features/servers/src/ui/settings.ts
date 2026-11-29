/** 服务器连接设置的草稿模型。 */

import type { ServersConnection } from '@fangcun/contracts'

export interface SettingsDraft {
  readonly profileId: string | null
  readonly name: string
  readonly host: string
  readonly port: string
  readonly username: string
  readonly rootPath: string
  readonly fingerprint: string
  readonly password: string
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
  password: '',
  remember: false,
  statusEnabled: true,
}

export function draftFromConnection(
  profileId: string | null,
  name: string,
  connection: ServersConnection,
  remember: boolean,
  statusEnabled: boolean,
): SettingsDraft {
  return {
    profileId,
    name,
    host: connection.host,
    port: String(connection.port),
    username: connection.username,
    rootPath: connection.rootPath,
    fingerprint: connection.hostKeyFingerprint,
    password: '',
    remember,
    statusEnabled,
  }
}
