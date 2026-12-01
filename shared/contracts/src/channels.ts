/** IPC 通道名唯一真源。新增通道先在这里登记，主进程与渲染进程都从这里取。 */
export const channels = {
  product: 'app:product',
  appSettings: 'app:get-settings',
  appSettingsUpdate: 'app:set-settings',
  navigate: 'app:navigate',
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowMaximizedChanged: 'window:maximized-changed',
} as const

export type ChannelName = (typeof channels)[keyof typeof channels]
