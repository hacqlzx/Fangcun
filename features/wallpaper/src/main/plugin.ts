/** 壁纸功能主进程插件入口：注册实现集中在 index.ts。 */

import type { FeatureMainPlugin } from '@fangcun/contracts'
import { registerWallpaperFeature } from './index'

/** 功能包生命周期钩子。 */
export const plugin: FeatureMainPlugin = {
  id: 'wallpaper',
  register: () => registerWallpaperFeature(),
}
