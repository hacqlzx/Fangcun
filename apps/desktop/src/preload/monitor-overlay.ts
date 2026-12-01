/** 悬浮监控窗 preload：只暴露与主窗同形的薄桥（invoke / send / subscribe）。 */

import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('fangcun', {
  bridge: {
    invoke: (channel: string, payload?: unknown) =>
      payload === undefined ? ipcRenderer.invoke(channel) : ipcRenderer.invoke(channel, payload),
    send: (channel: string, payload?: unknown) => {
      ipcRenderer.send(channel, payload)
    },
    subscribe: (channel: string, listener: (payload: unknown) => void) => {
      const handler = (_event: IpcRendererEvent, payload: unknown) => listener(payload)
      ipcRenderer.on(channel, handler)
      return () => {
        ipcRenderer.removeListener(channel, handler)
      }
    },
  },
})
