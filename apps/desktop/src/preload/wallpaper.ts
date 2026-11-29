import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'

/** 与 shared/contracts/src/wallpaper.ts 的 wallpaperChannels.snapshot 保持一致。 */
const SNAPSHOT_CHANNEL = 'wallpaper:snapshot'

interface WallpaperSnapshotPayload {
  readonly schemaVersion: number
  readonly [key: string]: unknown
}

/**
 * 壁纸窗专用 preload：只暴露状态订阅，不提供任何 invoke 出口。
 */
contextBridge.exposeInMainWorld('fangcunWallpaper', {
  onSnapshot: (listener: (snapshot: WallpaperSnapshotPayload) => void) => {
    const handler = (_event: IpcRendererEvent, payload: WallpaperSnapshotPayload) =>
      listener(payload)
    ipcRenderer.on(SNAPSHOT_CHANNEL, handler)
    return () => {
      ipcRenderer.removeListener(SNAPSHOT_CHANNEL, handler)
    }
  },
})
