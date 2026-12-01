/** 应用壳设置契约：开机启动等跨进程设置，状态以系统登录项为准。 */

import { z } from 'zod'

/** 应用壳设置。 */
export const appSettingsSchema = z.object({
  launchAtLogin: z.boolean(),
})
export type AppSettings = z.infer<typeof appSettingsSchema>

/** 更新只提交变更字段，避免两个开关互相覆盖。 */
export const appSettingsPatchSchema = appSettingsSchema.partial()
export type AppSettingsPatch = z.infer<typeof appSettingsPatchSchema>
