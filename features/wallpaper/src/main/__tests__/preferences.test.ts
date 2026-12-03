/** 壁纸偏好契约：旧配置补默认值，补丁只保留调用方提交的字段。 */

import {
  type WallpaperPreferencesPatch,
  wallpaperPreferencesPatchSchema,
  wallpaperPreferencesSchema,
} from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'

describe('壁纸偏好', () => {
  it('旧配置缺少 displayMode 时补齐默认值', () => {
    expect(wallpaperPreferencesSchema.parse({ autoStart: true })).toEqual({
      autoStart: true,
      displayMode: 'all',
    })
  })

  it('只改自启开关时补丁里不会混入 displayMode', () => {
    const patch: WallpaperPreferencesPatch = wallpaperPreferencesPatchSchema.parse({
      autoStart: true,
    })
    expect(patch).toEqual({ autoStart: true })
  })
})
