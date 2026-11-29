/** 窗口控制契约：最小化 / 最大化 / 关闭通道的载荷 schema。 */

import { z } from 'zod'

/** 无返回值的窗口控制通道：最小化、关闭。 */
export const windowControlSchema = z.void()

/** 切换最大化后回传的状态，渲染进程据此换图标。 */
export const windowMaximizedSchema = z.boolean()
