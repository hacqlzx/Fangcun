/**
 * 设置页「启动」面板：开机启动与音乐壁纸自启。
 * 开机启动写系统登录项，壁纸自启写功能包配置，两者都即时生效。
 */

import {
  appSettingsPatchSchema,
  appSettingsSchema,
  channels,
  wallpaperChannels,
  wallpaperPreferencesPatchSchema,
  wallpaperPreferencesSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import { Panel, Switch } from '@fangcun/ui'
import { useCallback, useEffect, useState } from 'react'

interface StartupSettings {
  readonly launchAtLogin: boolean
  readonly autoStartWallpaper: boolean
}

/** 主进程抛错时 IPC 只保留 message，这里统一转成可读文案。 */
function errorMessage(error: unknown): string {
  return error instanceof Error && error.message !== '' ? error.message : '设置保存失败，请重试。'
}

/** 设置页「启动」面板：开机启动与默认开启音乐壁纸。 */
export function StartupPanel() {
  const [settings, setSettings] = useState<StartupSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void Promise.all([
      call(channels.appSettings, { response: appSettingsSchema }),
      call(wallpaperChannels.preferences, { response: wallpaperPreferencesSchema }),
    ])
      .then(([appSettings, wallpaper]) => {
        if (!alive) return
        setSettings({
          launchAtLogin: appSettings.launchAtLogin,
          autoStartWallpaper: wallpaper.autoStart,
        })
      })
      .catch((reason: unknown) => {
        if (alive) setError(errorMessage(reason))
      })
    return () => {
      alive = false
    }
  }, [])

  const changeLaunchAtLogin = useCallback(async (next: boolean) => {
    setSaving(true)
    setError(null)
    try {
      const applied = await call(
        channels.appSettingsUpdate,
        { request: appSettingsPatchSchema, response: appSettingsSchema },
        { launchAtLogin: next },
      )
      setSettings((current) =>
        current === null ? current : { ...current, launchAtLogin: applied.launchAtLogin },
      )
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSaving(false)
    }
  }, [])

  const changeAutoStartWallpaper = useCallback(async (next: boolean) => {
    setSaving(true)
    setError(null)
    try {
      const applied = await call(
        wallpaperChannels.setPreferences,
        { request: wallpaperPreferencesPatchSchema, response: wallpaperPreferencesSchema },
        { autoStart: next },
      )
      setSettings((current) =>
        current === null ? current : { ...current, autoStartWallpaper: applied.autoStart },
      )
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSaving(false)
    }
  }, [])

  const disabled = settings === null || saving

  return (
    <Panel padded={false} title="启动">
      <div className="settings-rows">
        <div className="settings-row">
          <div>
            <strong>开机启动</strong>
            <small>登录 Windows 后自动启动方寸。</small>
          </div>
          <Switch
            aria-label="开机启动"
            checked={settings?.launchAtLogin === true}
            disabled={disabled}
            onChange={(event) => void changeLaunchAtLogin(event.target.checked)}
          />
        </div>
        <div className="settings-row">
          <div>
            <strong>默认开启音乐壁纸</strong>
            <small>每次启动方寸时自动挂载桌面壁纸，无需手动开启。</small>
          </div>
          <Switch
            aria-label="默认开启音乐壁纸"
            checked={settings?.autoStartWallpaper === true}
            disabled={disabled}
            onChange={(event) => void changeAutoStartWallpaper(event.target.checked)}
          />
        </div>
      </div>
      {error !== null ? (
        <p role="alert" className="settings-error">
          {error}
        </p>
      ) : null}
    </Panel>
  )
}
