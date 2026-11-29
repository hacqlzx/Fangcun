/**
 * 托盘图标与菜单：菜单项由当前启用的功能清单生成，不手写工具标签。
 * 返回 null 表示图标缺失，此时应用仍可运行（只是没有托盘入口）。
 */

import { enabledToolIds, type NavTarget, toolCatalog } from '@fangcun/contracts'
import { resolveResource } from '@fangcun/platform'
import { Menu, type MenuItemConstructorOptions, nativeImage, Tray } from 'electron'

/** 托盘菜单回调；菜单项由启用的工具清单生成。 */
export interface TrayActions {
  readonly onOpen: () => void
  readonly onNavigate: (target: NavTarget) => void
  readonly onQuit: () => void
}

/**
 * 托盘图标与菜单。菜单项从当前启用的功能清单生成，不再手写工具标签。
 * 返回 null 表示图标缺失，此时应用仍可运行（只是没有托盘入口）。
 */
export function createTray(actions: TrayActions): Tray | null {
  const image = nativeImage.createFromPath(resolveResource('branding', 'fangcun.ico'))
  if (image.isEmpty()) {
    console.error('[tray] 未能加载 branding/fangcun.ico，托盘不可用')
    return null
  }

  const toolItems: MenuItemConstructorOptions[] = enabledToolIds.map((id) => ({
    label: toolCatalog[id].name,
    click: () => actions.onNavigate(id),
  }))
  const template: MenuItemConstructorOptions[] = [{ label: '打开方寸', click: actions.onOpen }]
  if (toolItems.length > 0) template.push({ type: 'separator' }, ...toolItems)
  template.push(
    { type: 'separator' },
    { label: '设置', click: () => actions.onNavigate('settings') },
    { label: '退出', click: actions.onQuit },
  )

  const tray = new Tray(image)
  tray.setToolTip('方寸')
  tray.setContextMenu(Menu.buildFromTemplate(template))
  tray.on('click', actions.onOpen)
  tray.on('double-click', actions.onOpen)

  return tray
}
