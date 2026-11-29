/** 会话记录到渲染侧快照的纯映射。 */

import type { PhoneSession, PhoneVideoSize } from '@fangcun/contracts'

export interface SessionSnapshotSource {
  readonly serial: string
  readonly state: PhoneSession['state']
  readonly videoSize: PhoneVideoSize | null
  readonly audioEnabled: boolean
  readonly audioRunning: boolean
  readonly popoutOpen: boolean
  readonly screenOff: boolean
  readonly message?: string | undefined
}

export function sessionSnapshotOf(record: SessionSnapshotSource): PhoneSession {
  return {
    serial: record.serial,
    state: record.state,
    videoSize: record.videoSize,
    audioEnabled: record.audioEnabled,
    audioRunning: record.audioRunning,
    popoutOpen: record.popoutOpen,
    screenOff: record.screenOff,
    ...(record.message === undefined ? {} : { message: record.message }),
  }
}

export function idleSessionSnapshot(serial: string): PhoneSession {
  return {
    serial,
    state: 'idle',
    videoSize: null,
    audioEnabled: true,
    audioRunning: false,
    popoutOpen: false,
    screenOff: false,
  }
}
