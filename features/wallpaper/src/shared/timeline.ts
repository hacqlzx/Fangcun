/**
 * 快照时间线规则：版本 / 序列号接受判定、播放位置外推与拖动跳转识别。
 * 渲染侧与主进程共用同一套纯函数，保证两端判断一致。
 */

import type { WallpaperSnapshot } from '@fangcun/contracts'

/** 快照接受规则：版本一致、sequence 严格递增；跨实例比较 sampledAt。 */
export function acceptSnapshot(
  previous: WallpaperSnapshot | null,
  next: WallpaperSnapshot,
): boolean {
  if (next.schemaVersion !== 1) return false
  if (previous === null) return true
  if (previous.instanceId !== next.instanceId) {
    return Date.parse(next.sampledAt) > Date.parse(previous.sampledAt)
  }
  return next.sequence > previous.sequence
}

/**
 * 播放位置：暂停时不外推；时间线不可信时只用快照位置；
 * 播放中按 `锚点 + 经过时间 × 速率` 并夹紧到 `[0, duration]`。
 */
export function positionAt(
  snapshot: WallpaperSnapshot,
  receivedMonotonicMs: number,
  nowMonotonicMs: number,
): number {
  const elapsed = Math.max(0, nowMonotonicMs - receivedMonotonicMs)
  if (snapshot.playbackStatus === 'playing' && snapshot.timelineReady) {
    const position = snapshot.positionMs + elapsed * snapshot.playbackRate
    const upper = snapshot.durationMs > 0 ? snapshot.durationMs : Number.POSITIVE_INFINITY
    return Math.min(upper, Math.max(0, position))
  }
  return Math.min(Math.max(0, snapshot.positionMs), Math.max(snapshot.durationMs, 0))
}

/** 播放/暂停切换超过 750 ms 的位置差视为拖动跳转。 */
export function isSeekJump(previousPositionMs: number, nextPositionMs: number): boolean {
  return Math.abs(nextPositionMs - previousPositionMs) > 750
}
