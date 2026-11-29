#!/usr/bin/env node
/**
 * 原生契约与设计令牌生成器：zod → JSON Schema → Kotlin / ArkTS。
 * 只生成跨端域模型与主题常量，不生成 Electron IPC 信封，也不接入业务。
 * `--check` 只对比磁盘上的生成物，不写入，用于 CI 与提交前校验。
 */

import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderArkTs } from './native/arkts.mjs'
import { renderKotlin } from './native/kotlin.mjs'
import { createContext, lowerRoot } from './native/schema.mjs'
import { parseTokens, renderArkTsTokens, renderKotlinTokens } from './native/tokens.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const check = process.argv.includes('--check')
const contractSource = join(root, 'shared/contracts/src/native.ts')
const contractRoot = join(root, 'shared/contracts/src')
const stylesPath = join(root, 'shared/ui/src/styles.css')

const require = createRequire(import.meta.url)
const zod = require('zod')

function fail(message) {
  console.error(`[native] ${message}`)
  process.exit(1)
}

/** 用本仓 TS 把契约编译到 node_modules 缓存目录，再按 CommonJS 加载 schema 对象。 */
async function loadNativeContracts() {
  const cacheRoot = join(root, 'node_modules/.cache')
  await mkdir(cacheRoot, { recursive: true })
  const tempDir = await mkdtemp(join(cacheRoot, 'fc-native-'))
  try {
    const tsc = join(root, 'node_modules/.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc')
    execFileSync(
      tsc,
      [
        '--ignoreConfig',
        contractSource,
        '--outDir',
        tempDir,
        '--module',
        'commonjs',
        '--target',
        'es2022',
        '--skipLibCheck',
        '--esModuleInterop',
        '--rootDir',
        contractRoot,
      ],
      { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' },
    )
    return require(join(tempDir, 'native.js')).nativeContracts
  } catch (error) {
    fail(`编译契约失败：${error instanceof Error ? error.message : String(error)}`)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
}

/** 只写入有变化的文件；check 模式返回是否需要更新。 */
async function writeIfChanged(path, content) {
  let previous
  try {
    previous = await readFile(path, 'utf8')
  } catch {
    previous = undefined
  }
  if (previous === content) return false
  if (check) return true
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, 'utf8')
  console.log(`[native] 写入 ${relative(root, path)}`)
  return true
}

const contracts = await loadNativeContracts()
const names = Object.keys(contracts).sort((left, right) => left.localeCompare(right))
if (names.length === 0) fail('native.ts 里没有任何契约')

const context = createContext()
// 先占住顶层类型名，避免嵌套类型抢先注册同名类型。
for (const name of names) context.used.add(name)
for (const name of names) {
  const schema = zod.toJSONSchema(contracts[name], {
    target: 'draft-7',
    io: 'output',
    unrepresentable: 'any',
  })
  lowerRoot(schema, name, context)
}
for (const warning of context.warnings) console.warn(`[native] ${warning}`)

const css = await readFile(stylesPath, 'utf8')
const tokens = parseTokens(css)
if (tokens.light.size === 0) fail('未从 styles.css 提取到任何 --fc-* 令牌')

const files = [
  [
    join(root, 'apps/android/app/src/main/java/com/fangcun/app/generated/Contracts.kt'),
    renderKotlin(context.declarations),
  ],
  [
    join(root, 'apps/android/app/src/main/java/com/fangcun/app/generated/Theme.kt'),
    renderKotlinTokens(tokens),
  ],
  [
    join(root, 'apps/harmony/entry/src/main/ets/generated/Contracts.ets'),
    renderArkTs(context.declarations),
  ],
  [
    join(root, 'apps/harmony/entry/src/main/ets/generated/Theme.ets'),
    renderArkTsTokens(tokens),
  ],
]

const stale = []
for (const [path, content] of files) {
  if (await writeIfChanged(path, content)) stale.push(relative(root, path))
}

const summary =
  `契约 ${names.length} 个，声明 ${context.declarations.length} 个，` +
  `令牌 ${tokens.light.size} 个（深色覆盖 ${tokens.dark.size} 个）`

if (check && stale.length > 0) {
  console.error(`[native] 生成物已过期：${stale.join(', ')}`)
  console.error('[native] 运行 `pnpm native:generate` 后重新提交。')
  process.exit(1)
}
console.log(`[native] ${check ? '校验通过' : '生成完成'}：${summary}`)
