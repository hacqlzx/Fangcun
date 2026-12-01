/** 生图参数模型的视图层封装：配置 ↔ 参数、尺寸字符串与保存比较。 */

import type { ImagegenConfig, ImagegenGeneration } from '@fangcun/contracts'
import { parseSize } from './options'

export interface ImagegenParams {
  readonly model: string
  readonly quality: string
  readonly width: number
  readonly height: number
  readonly align16: boolean
  readonly background: boolean
  readonly count: number
}

/** 从持久化配置恢复参数；尺寸非法时回落到 1024 方形。 */
export function paramsFromConfig(config: ImagegenConfig): ImagegenParams {
  const { width, height } = parseSize(config.size)
  return {
    model: config.model,
    quality: config.quality,
    width,
    height,
    align16: config.align16,
    background: config.background,
    count: config.count,
  }
}

/** 发送给主进程的尺寸字符串；宽高非法时回落到 1024x1024。 */
export function sizeOfParams(params: ImagegenParams): string {
  if (params.width <= 0 || params.height <= 0) return '1024x1024'
  return `${params.width}x${params.height}`
}

/** 从历史记录恢复参数，供「复用参数」使用；尺寸非法时回落到 1024 方形。 */
export function paramsFromGeneration(item: ImagegenGeneration): ImagegenParams {
  const { width, height } = parseSize(item.size)
  return {
    model: item.model,
    quality: item.quality,
    width,
    height,
    align16: item.align16,
    background: item.background,
    count: item.requestedCount,
  }
}

/** 防抖保存的比较键：参数与 AI 配置、保存目录一起变化时才写盘。 */
export function configKeyOf(aiConfigId: string, params: ImagegenParams, saveDir: string): string {
  return JSON.stringify({
    aiConfigId,
    model: params.model,
    size: sizeOfParams(params),
    quality: params.quality,
    background: params.background,
    align16: params.align16,
    count: params.count,
    saveDir,
  })
}
