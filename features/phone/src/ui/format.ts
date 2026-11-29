/** 手机控制页的显示文案与预设计算。 */

import type {
  PhoneDevice,
  PhoneDiagnostics,
  PhoneSession,
  PhoneVideoSettings,
} from '@fangcun/contracts'

export const PRESETS: readonly {
  readonly id: string
  readonly name: string
  readonly fps: number
  readonly mbps: number
}[] = [
  { id: 'smooth', name: '流畅', fps: 30, mbps: 4 },
  { id: 'balance', name: '均衡', fps: 60, mbps: 8 },
  { id: 'sharp', name: '清晰', fps: 60, mbps: 16 },
]

export const CODEC_LABELS: Record<PhoneVideoSettings['videoCodec'], string> = {
  h264: 'H.264',
  h265: 'H.265',
  av1: 'AV1',
}

export function backendLabel(device: PhoneDevice): string {
  return device.backend === 'harmony' ? 'HarmonyOS' : 'Android'
}

export function connectionLabel(device: PhoneDevice): string {
  if (device.connectionType === 'wifi') return 'Wi-Fi'
  if (device.connectionType === 'hdc') return 'HDC'
  return 'USB'
}

export function deviceStateLabel(device: PhoneDevice): string {
  if (device.isReady) return '就绪'
  switch (device.state) {
    case 'unauthorized':
      return '未授权'
    case 'authorizing':
      return '等待授权'
    case 'connecting':
      return '连接中'
    case 'no-permissions':
      return '无权限'
    case 'offline':
      return '离线'
    case 'bootloader':
      return '引导模式'
    case 'disconnected':
      return '已断开'
    case 'recovery':
      return '恢复中'
    case 'sideload':
      return '侧载'
    case 'host':
      return '主机'
    case 'unknown':
      return '未知状态'
    default:
      return '未就绪'
  }
}

export function presetOf(settings: PhoneVideoSettings | null): string {
  if (settings === null) return 'custom'
  const found = PRESETS.find(
    (preset) => preset.fps === settings.maxFps && preset.mbps === settings.videoBitRateMbps,
  )
  return found?.id ?? 'custom'
}

export function presetName(id: string): string {
  return PRESETS.find((preset) => preset.id === id)?.name ?? '自定义'
}

export function fpsText(fps: number): string {
  return fps === 0 ? '不限帧率' : `${fps} fps`
}

export function sizeText(session: PhoneSession | null): string {
  if (session?.videoSize === null || session?.videoSize === undefined) return '画面尺寸待定'
  return `${session.videoSize.width} × ${session.videoSize.height}`
}

export function sessionChip(
  device: PhoneDevice | null,
  session: PhoneSession | null,
): { text: string; tone: 'muted' | 'good' | 'warn' | 'bad'; live: boolean } {
  if (session !== null) {
    if (session.state === 'streaming') {
      return {
        text: session.popoutOpen ? '投屏中 · 小窗' : '投屏中',
        tone: 'good',
        live: !session.popoutOpen,
      }
    }
    if (session.state === 'connecting') return { text: '连接中', tone: 'warn', live: true }
    if (session.state === 'updating-quality')
      return { text: '更新画质中', tone: 'warn', live: true }
    if (session.state === 'error')
      return { text: session.message ?? '投屏失败', tone: 'bad', live: false }
  }
  if (device === null) return { text: '未选择设备', tone: 'muted', live: false }
  return device.isReady
    ? { text: '已就绪', tone: 'good', live: false }
    : { text: deviceStateLabel(device), tone: 'warn', live: false }
}

/** 5037 端口上的 daemon 是否来自另一个 adb（旧工具箱、模拟器等）。 */
export function hasForeignAdbServer(diagnostics: PhoneDiagnostics): boolean {
  if (diagnostics.serverOwner === '' || diagnostics.adbPath === null) return false
  return diagnostics.serverOwner.toLowerCase() !== diagnostics.adbPath.toLowerCase()
}

/** 把 adb 与 Windows 的观察结果翻成一句可行动的结论。 */
export function diagnosticsHint(diagnostics: PhoneDiagnostics): string {
  if (diagnostics.adbPath === null) {
    return '没有找到 adb 运行时：请重启方寸，仍不行则重新安装。'
  }
  if (/no permissions/i.test(diagnostics.devicesOutput)) {
    return 'adb 找到了手机但没有访问权限：请重新插拔数据线，并在手机上允许这台电脑调试。'
  }
  if (/unauthorized/i.test(diagnostics.devicesOutput)) {
    return '手机已连接，等待你在手机上点「允许 USB 调试」。'
  }
  if (
    /^\S+\s+(device|authorizing|connecting|recovery|sideload|bootloader)\b/im.test(
      diagnostics.devicesOutput,
    )
  ) {
    return 'adb 已经能看到手机：请点「重新查找」，再回到页面选择设备。'
  }
  const error = diagnostics.devicesError
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '')
  if (diagnostics.envOverrides.length > 0) {
    return `环境变量 ${diagnostics.envOverrides.join('、')} 会改变 adb 连接目标：请清掉后重启方寸，或点「重启 ADB 服务」再试。`
  }
  if (error !== undefined && /error|bind|cannot/i.test(error)) {
    return `adb 服务异常：${error}。可以点「重启 ADB 服务」后再试。`
  }
  if (hasForeignAdbServer(diagnostics)) {
    return `5037 端口被另一个 adb 占用（${diagnostics.serverOwner}）：请结束那个程序，或点「重启 ADB 服务」后再试。`
  }
  if (diagnostics.usbDevices.some((name) => /adb/i.test(name))) {
    return 'Windows 已识别到 ADB 接口，但 adb 没有列出设备：多半是 adb 服务卡住。先点「重启 ADB 服务」；仍不行再检查手机上的调试授权与数据线。'
  }
  if (diagnostics.usbDevices.length > 0) {
    return `Windows 已识别到「${diagnostics.usbDevices[0]}」，但没有 ADB 接口：请确认手机已开启「USB 调试」，并在弹窗里允许这台电脑；仍不行请换一根支持数据传输的数据线。`
  }
  return '电脑没有识别到 Android 设备：请检查数据线是否支持数据传输，换一个 USB 口后重试。'
}
