/** preload 桥接实现：只做 IPC 透传，不引入 zod，避免校验依赖打进 preload 包。 */

import { type IpcRendererEvent, ipcRenderer } from 'electron'

/**
 * preload 侧的薄透传：不做校验、不做缓存，只把调用送到主进程。
 * 校验留在渲染进程，避免 zod 被打进 preload 包。
 */
export function invoke<T>(channel: string): Promise<T> {
  return ipcRenderer.invoke(channel) as Promise<T>
}

/** 订阅主进程推送，返回取消订阅函数。 */
export function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T) => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}
