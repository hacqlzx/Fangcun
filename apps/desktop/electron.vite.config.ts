import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

const entry = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))

/** 读取生成器写出的启用清单；没生成时退回全部功能，方便直接跑 electron-vite。 */
function enabledFeatures(): readonly string[] {
  try {
    const parsed = JSON.parse(
      readFileSync(new URL('./features.generated.json', import.meta.url), 'utf8'),
    ) as { features?: string[] }
    if (Array.isArray(parsed.features)) return parsed.features
  } catch {
    // 忽略：由构建脚本负责先生成。
  }
  return ['servers', 'phone', 'wallpaper', 'reader', 'notes', 'transfer']
}

const features = enabledFeatures()
const has = (id: string) => features.includes(id)

const preloadInput: Record<string, string> = {
  index: entry('./src/preload/index.ts'),
}
if (has('wallpaper')) preloadInput.wallpaper = entry('./src/preload/wallpaper.ts')
if (has('phone')) {
  preloadInput.mirror = entry('./src/preload/mirror.ts')
  preloadInput['phone-audio'] = entry('./src/preload/phone-audio.ts')
}
if (has('monitor')) preloadInput['monitor-overlay'] = entry('./src/preload/monitor-overlay.ts')

const rendererInput: Record<string, string> = {
  index: entry('./src/renderer/index.html'),
}
if (has('wallpaper')) rendererInput.wallpaper = entry('./src/renderer/wallpaper.html')
if (has('phone')) {
  rendererInput.mirror = entry('./src/renderer/mirror.html')
  rendererInput['phone-audio'] = entry('./src/renderer/phone-audio.html')
}
if (has('reader')) rendererInput['reader-window'] = entry('./src/renderer/reader-window.html')
if (has('monitor')) rendererInput['monitor-overlay'] = entry('./src/renderer/monitor-overlay.html')

// ssh2 的可选原生加速模块；没有编译工具链时由 ssh2 在运行时降级。
const mainExternal = ['cpu-features']

// 主进程与 preload 输出 CommonJS：Electron 45 的 ESM 加载器不提供 electron 的命名导出，
// 沙箱化 preload 也只能是 CJS。渲染进程仍由 Vite 产出 ESM。
export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        external: mainExternal,
        input: { index: entry('./src/main/index.ts') },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: preloadInput,
      },
    },
  },
  renderer: {
    root: entry('./src/renderer'),
    plugins: [react()],
    build: {
      minify: true,
      rollupOptions: {
        input: rendererInput,
      },
    },
  },
})
