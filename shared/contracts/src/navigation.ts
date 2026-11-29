/** 导航目标契约：托盘等外部入口可直达的页面集合。 */

import { z } from 'zod'
import { allToolIds } from './catalog.generated'

/** 托盘/外部入口可直达的页面。 */
export const navTargetSchema = z.enum(['home', 'settings', ...allToolIds])
export type NavTarget = z.infer<typeof navTargetSchema>
