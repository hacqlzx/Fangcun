/**
 * SMTC sidecar：用 PowerShell WinRT 读取系统媒体会话并按 JSONL 输出。
 * 这是原生 helper 不可用时的降级方案，每秒轮询一次。
 */

import { type ChildProcess, spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface SmtcSession {
  readonly appId: string
  readonly title: string
  readonly artist: string
  readonly album: string
  readonly playback: 'playing' | 'paused' | 'stopped'
  readonly positionMs: number
  readonly durationMs: number
}

export const QQ_MUSIC_APP_ID = 'Tencent.QQMusic'

/** PowerShell WinRT sidecar：读 GSMTC 会话并按 JSONL 输出；原生 helper 不可用时的降级方案。 */
export const SMTC_SCRIPT = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
function Await($op, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $task.Wait(5000)) { throw 'timeout' }
  return $task.Result
}
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$manager = Await ($managerType::RequestAsync()) $managerType
while ($true) {
  $sessions = @()
  foreach ($session in $manager.GetSessions()) {
    try {
      $media = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $playback = $session.GetPlaybackInfo()
      $timeline = $session.GetTimelineProperties()
      $state = 'stopped'
      if ($playback.PlaybackStatus.ToString() -eq 'Playing') { $state = 'playing' }
      elseif ($playback.PlaybackStatus.ToString() -eq 'Paused') { $state = 'paused' }
      $sessions += [pscustomobject]@{
        appId = $session.SourceAppUserModelId
        title = [string]$media.Title
        artist = [string]$media.Artist
        album = [string]$media.AlbumTitle
        playback = $state
        positionMs = [math]::Max(0, [math]::Round($timeline.Position.TotalMilliseconds))
        durationMs = [math]::Max(0, [math]::Round(($timeline.EndTime - $timeline.StartTime).TotalMilliseconds))
      }
    } catch {
      # 单个会话读取失败不影响其它会话。
    }
  }
  $payload = @{ sessions = @($sessions); at = [DateTime]::UtcNow.ToString('o') } | ConvertTo-Json -Compress -Depth 5
  [Console]::Out.WriteLine($payload)
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 1000
}`

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/** 解析 sidecar 的一行 JSON；不合法行返回 null（容忍 PowerShell 噪声）。 */
export function parseSmtcLine(line: string): SmtcSession[] | null {
  const trimmed = line.trim()
  if (trimmed === '' || !trimmed.startsWith('{')) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  const record = asRecord(parsed)
  if (record === null) return null
  const sessions = Array.isArray(record.sessions) ? record.sessions : []
  const result: SmtcSession[] = []
  for (const entry of sessions) {
    const session = asRecord(entry)
    if (session === null) continue
    const playbackRaw = asString(session.playback)
    const playback =
      playbackRaw === 'playing' ? 'playing' : playbackRaw === 'paused' ? 'paused' : 'stopped'
    result.push({
      appId: asString(session.appId),
      title: asString(session.title),
      artist: asString(session.artist),
      album: asString(session.album),
      playback,
      positionMs: asNumber(session.positionMs),
      durationMs: asNumber(session.durationMs),
    })
  }
  return result
}

/** 只保留 QQ 音乐会话（与旧版过滤一致）。 */
export function pickQqSession(sessions: readonly SmtcSession[]): SmtcSession | null {
  return sessions.find((session) => session.appId === QQ_MUSIC_APP_ID) ?? null
}

export interface SmtcSidecarOptions {
  readonly spawnImpl?: typeof spawn
  readonly scriptPath?: string
  readonly pollIntervalMs?: number
}

export interface SmtcSidecarHandle {
  stop(): void
}

/** 把 sidecar 脚本写到临时目录；必须带 BOM，否则 PowerShell 5.1 按 ANSI 解码会解析坏脚本。 */
export async function writeSmtcScript(directory: string): Promise<string> {
  await mkdir(directory, { recursive: true })
  const path = join(directory, 'fangcun-smtc.ps1')
  // Windows PowerShell 5.1 对无 BOM 的 UTF-8 会按 ANSI 解码，中文注释会把脚本解析坏；补 BOM。
  await writeFile(path, String.fromCharCode(0xfeff) + SMTC_SCRIPT, 'utf8')
  return path
}

/**
 * 启动 PowerShell sidecar 并消费 JSONL。回调只在成功解析出会话时触发；
 * 进程退出会回调 onError（由服务层决定降级为空态）。
 */
export async function startSmtcSidecar(
  onSessions: (sessions: SmtcSession[]) => void,
  onError: (message: string) => void,
  options: SmtcSidecarOptions = {},
): Promise<SmtcSidecarHandle> {
  const scriptPath =
    options.scriptPath ?? (await writeSmtcScript(join(tmpdir(), 'fangcun-wallpaper')))
  const spawnImpl = options.spawnImpl ?? spawn
  let child: ChildProcess
  try {
    child = spawnImpl(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { windowsHide: true },
    )
  } catch (error) {
    onError(error instanceof Error ? error.message : 'sidecar 启动失败')
    return { stop: () => undefined }
  }

  let buffer = ''
  child.stdout?.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8')
    for (;;) {
      const index = buffer.indexOf('\n')
      if (index < 0) break
      const line = buffer.slice(0, index)
      buffer = buffer.slice(index + 1)
      const sessions = parseSmtcLine(line)
      if (sessions !== null) onSessions(sessions)
    }
  })
  child.stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8').trim()
    if (text !== '') onError(text)
  })
  child.on('error', (error) => onError(error.message))
  child.on('exit', (code) => {
    if (code !== 0 && code !== null) onError(`Smtc sidecar 退出码 ${code}`)
  })

  return {
    stop: () => {
      child.kill()
    },
  }
}
