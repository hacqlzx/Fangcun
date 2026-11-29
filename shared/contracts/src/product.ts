/** 产品信息契约：名称、标语、版本号与运行时环境，供关于页与诊断展示。 */

import { z } from 'zod'

export const PRODUCT_NAME = '方寸'
export const PRODUCT_SLOGAN = '日常所需，尽在方寸。'

export const productInfoSchema = z.object({
  version: z.string(),
  electron: z.string(),
  platform: z.string(),
})

export type ProductInfo = z.infer<typeof productInfoSchema>
