import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'

/**
 * 投屏小窗 preload：与主窗同形的薄桥（invoke / send / subscribe）。
 * 不共享 @fangcun/ipc/preload 模块——沙箱化 preload 无法加载打包器拆出的共享 chunk。
 */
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
