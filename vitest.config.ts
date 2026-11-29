import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 归档包只保留源码与历史测试，不参与当前门禁。
    exclude: ['**/node_modules/**', '**/dist/**', '**/out/**', 'archive/**'],
  },
})
