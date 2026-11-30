/**
 * 主窗 preload：通过 contextBridge 暴露最小 API（产品信息、窗口控制、导航与通用桥）。
 * 沙箱化 preload 无法加载共享 chunk，因此这里只引用 @fangcun/ipc/preload 的构建产物。
 */

import type { FangcunApi, NavTarget, ProductInfo } from '@fangcun/contracts'
import { channels } from '@fangcun/contracts/channels'
import { invoke, subscribe } from '@fangcun/ipc/preload'
import { contextBridge, type IpcRendererEvent, ipcRenderer, webUtils } from 'electron'

const api: FangcunApi = {
  product: () => invoke<ProductInfo>(channels.product),
  windowControls: {
    minimize: () => invoke<void>(channels.windowMinimize),
    toggleMaximize: () => invoke<boolean>(channels.windowToggleMaximize),
    close: () => invoke<void>(channels.windowClose),
    onMaximizedChange: (listener) => {
      const handler = (_event: IpcRendererEvent, maximized: boolean) => listener(maximized)
      ipcRenderer.on(channels.windowMaximizedChanged, handler)
      return () => {
        ipcRenderer.removeListener(channels.windowMaximizedChanged, handler)
      }
    },
  },
  navigation: {
    onNavigate: (listener) => {
      const handler = (_event: IpcRendererEvent, target: NavTarget) => listener(target)
      ipcRenderer.on(channels.navigate, handler)
      return () => {
        ipcRenderer.removeListener(channels.navigate, handler)
      }
    },
  },
  bridge: {
    invoke: (channel, payload) =>
      payload === undefined ? invoke(channel) : ipcRenderer.invoke(channel, payload),
    send: (channel, payload) => {
      ipcRenderer.send(channel, payload)
    },
    subscribe: (channel, listener) => subscribe(channel, listener),
    // Electron 32 起 File.path 已移除，拖入文件的真实路径只能在 preload 里换。
    filePath: (file) => webUtils.getPathForFile(file),
  },
}

contextBridge.exposeInMainWorld('fangcun', api)
