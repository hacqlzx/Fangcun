#!/usr/bin/env node
/**
 * 依赖分层检查：主进程 / preload / 渲染层、shared 包与功能包之间不能越界引用。
 * 只做静态 import/export/动态 import/require 扫描，不执行代码。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'

const root = process.cwd()
const appRoots = ['desktop', 'web']
  .map((name) => join(root, 'apps', name))
  .filter((dir) => {
    try {
      return statSync(dir).isDirectory()
    } catch {
      return false
    }
  })
const featureRoots = new Map()
const sharedRoots = new Map()

for (const name of readdirSync(join(root, 'features'))) {
  const dir = join(root, 'features', name)
  try {
    if (!statSync(dir).isDirectory()) continue
    readFileSync(join(dir, 'package.json'))
    featureRoots.set(name, dir)
  } catch {
    // 没有 package.json 的目录不是功能包。
  }
}

for (const name of readdirSync(join(root, 'shared'))) {
  const dir = join(root, 'shared', name)
  try {
    if (!statSync(dir).isDirectory()) continue
    readFileSync(join(dir, 'package.json'))
    sharedRoots.set(name, dir)
  } catch {
    // 跳过非包目录。
  }
}

const builtins = new Set(builtinModules.map((name) => name.replace(/^node:/, '')))
const rendererOnly = [/^react$/, /^react-dom\//, /^react-dom$/, /^@blocknote\//, /^@mantine\//]
const mainOnly = new Set(['electron', 'ssh2'])

function isNodeBuiltin(specifier) {
  if (specifier.startsWith('node:')) return true
  return builtins.has(specifier.split('/')[0])
}

function isRendererOnly(specifier) {
  return rendererOnly.some((pattern) => pattern.test(specifier))
}

function ownerOf(absPath) {
  const normalized = absPath.split(sep).join('/')
  const candidates = [
    ...[...featureRoots].map(([id, dir]) => ({ kind: 'feature', id, dir })),
    ...[...sharedRoots].map(([pkg, dir]) => ({ kind: 'shared', pkg, dir })),
    ...appRoots.map((dir) => ({ kind: 'app', dir })),
  ]
  for (const candidate of candidates) {
    const prefix = candidate.dir.split(sep).join('/') + '/'
    if (normalized === candidate.dir.split(sep).join('/') || normalized.startsWith(prefix)) {
      return { ...candidate, root: candidate.dir }
    }
  }
  return undefined
}

function layerOf(owner, absPath) {
  const rel = relative(owner.dir, absPath).split(sep).join('/')
  if (owner.kind === 'app') {
    if (rel.startsWith('src/main/')) return 'main'
    if (rel.startsWith('src/preload/')) return 'preload'
    // 桌面渲染层在 src/renderer，Web 端直接在 src；两者都按渲染层处理。
    if (rel.startsWith('src/')) return 'renderer'
    return 'build'
  }
  if (owner.kind === 'feature') {
    if (rel.startsWith('src/main/')) return 'main'
    if (rel.startsWith('src/shared/')) return 'neutral'
    if (/^src\/(ui|window|widgets|audio|web|internal|stage)\//.test(rel)) return 'renderer'
    return 'renderer'
  }
  if (owner.pkg === 'kernel' || owner.pkg === 'platform' || owner.pkg === 'ai') return 'main'
  if (owner.pkg === 'ui' || owner.pkg === 'icons') return 'renderer'
  if (owner.pkg === 'contracts') return 'neutral'
  if (owner.pkg === 'ipc') {
    if (rel.endsWith('src/main.ts')) return 'main'
    if (rel.endsWith('src/preload.ts')) return 'preload'
    if (rel.endsWith('src/renderer.ts')) return 'renderer'
  }
  if (owner.pkg === 'plugin-sdk') {
    if (rel.endsWith('src/main.ts')) return 'main'
    return 'renderer'
  }
  return 'neutral'
}

function sharedLayerOf(pkg, subpath) {
  if (pkg === 'kernel' || pkg === 'platform' || pkg === 'ai') return 'main'
  if (pkg === 'ui' || pkg === 'icons') return 'renderer'
  if (pkg === 'contracts') return 'neutral'
  if (pkg === 'ipc' || pkg === 'plugin-sdk') {
    if (subpath === 'main') return 'main'
    if (subpath === 'renderer') return 'renderer'
    if (subpath === 'preload') return 'preload'
  }
  return 'neutral'
}

function incompatible(importerLayer, targetLayer) {
  if (importerLayer === 'build' || targetLayer === 'neutral') return null
  if (importerLayer === 'renderer' && (targetLayer === 'main' || targetLayer === 'preload')) {
    return '渲染层不能引用主进程 / preload 代码'
  }
  if (importerLayer === 'main' && (targetLayer === 'renderer' || targetLayer === 'preload')) {
    return '主进程不能引用渲染层 / preload 代码'
  }
  if (importerLayer === 'preload' && (targetLayer === 'main' || targetLayer === 'renderer')) {
    return 'preload 只能引用契约、preload 桥与 Electron'
  }
  if (importerLayer === 'neutral' && targetLayer !== 'neutral') {
    return '契约 / 中性层不能引用主进程或渲染层代码'
  }
  return null
}

function checkSpecifier(importer, specifier) {
  const spec = specifier.replace(/[?#].*$/, '')

  if (spec.startsWith('.')) {
    const absTarget = resolve(dirname(importer.abs), spec)
    const target = ownerOf(absTarget)
    if (target === undefined || target.root !== importer.owner.root) {
      return '相对路径跨包引用，请改用包名公开导出'
    }
    return incompatible(importer.layer, layerOf(target, absTarget))
  }

  if (isNodeBuiltin(spec)) {
    return importer.layer === 'main' || importer.layer === 'preload'
      ? null
      : '只有主进程 / preload 可以使用 Node 内置模块'
  }

  if (mainOnly.has(spec)) {
    return importer.layer === 'main' || (spec === 'electron' && importer.layer === 'preload')
      ? null
      : `${spec} 只能在主进程使用`
  }

  if (isRendererOnly(spec)) {
    if (importer.layer === 'renderer') return null
    // 功能包的 src/shared 是主进程与渲染层共用的中性纯逻辑，允许 type-only 的渲染库。
    if (importer.owner.kind === 'feature' && importer.layer === 'neutral') return null
    return `${spec} 只能在渲染层使用`
  }

  if (spec.endsWith('.css')) {
    return importer.layer === 'renderer' ? null : 'CSS 只能在渲染层引用'
  }

  if (importer.owner.kind === 'shared' && importer.owner.pkg === 'contracts') {
    if (spec !== 'zod' && !spec.startsWith('zod/')) {
      return 'contracts 只能依赖 zod'
    }
  }

  if (!spec.startsWith('@fangcun/')) return null

  const rest = spec.slice('@fangcun/'.length)
  const [pkg, ...subpathParts] = rest.split('/')
  const subpath = subpathParts.join('/')

  if (pkg === 'desktop' || pkg === 'web') {
    return importer.owner.kind === 'app'
      ? null
      : `功能包与 shared 不能引用 @fangcun/${pkg}`
  }

  if (featureRoots.has(pkg)) {
    if (importer.owner.kind === 'feature') {
      return importer.owner.id === pkg ? null : `功能包之间不能互相引用：@fangcun/${pkg}`
    }
    if (importer.owner.kind === 'shared') {
      return 'shared 不能引用功能包'
    }
    if (subpath.startsWith('src/')) return '请使用功能包的公开导出，不要引用 src 内部路径'
    const targetLayer =
      subpath === 'plugin' || subpath === 'main'
        ? 'main'
        : subpath === 'ui' ||
            subpath === 'window' ||
            subpath === 'widgets' ||
            subpath === 'status' ||
            subpath === 'audio' ||
            subpath.endsWith('.css')
          ? 'renderer'
          : undefined
    if (targetLayer === undefined) return `未知的功能包导出：${spec}`
    return incompatible(importer.layer, targetLayer)
  }

  if (sharedRoots.has(pkg)) {
    const targetLayer = sharedLayerOf(pkg, subpath)
    return incompatible(importer.layer, targetLayer)
  }

  return `未知的内部包：@fangcun/${pkg}`
}

const violations = []
const files = []

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'out' || entry.name === 'dist') continue
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(abs)
      continue
    }
    if (!/\.(ts|tsx)$/.test(entry.name) || entry.name.endsWith('.d.ts')) continue
    const owner = ownerOf(abs)
    if (owner === undefined) continue
    files.push({ abs, owner, layer: layerOf(owner, abs) })
  }
}

for (const dir of appRoots) walk(join(dir, 'src'))
for (const dir of featureRoots.values()) walk(join(dir, 'src'))
for (const dir of sharedRoots.values()) walk(join(dir, 'src'))

const importPattern =
  /\bimport\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g
const exportPattern = /\bexport\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/g
const dynamicPattern = /\bimport\s*\(\s*['"]([^'"]+)['"]/g
const requirePattern = /\brequire\s*\(\s*['"]([^'"]+)['"]/g

/** 去掉注释但保留行号；避免注释里的示例 import 被误判。 */
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/.*$/gm, (line, prefix) => prefix + ' '.repeat(line.length - prefix.length))
}

function specifiersOf(text) {
  const source = stripComments(text)
  const result = []
  for (const pattern of [importPattern, exportPattern, dynamicPattern, requirePattern]) {
    pattern.lastIndex = 0
    for (const match of source.matchAll(pattern)) {
      result.push({ specifier: match[1], index: match.index })
    }
  }
  return result
}

for (const file of files) {
  const text = readFileSync(file.abs, 'utf8')
  const seen = new Set()

  for (const { specifier, index } of specifiersOf(text)) {
    if (seen.has(specifier)) continue
    seen.add(specifier)
    const reason = checkSpecifier(file, specifier)
    if (reason !== null) {
      const line = text.slice(0, index).split('\n').length
      violations.push({ file, specifier, line, reason })
    }
  }
}

if (violations.length === 0) {
  console.log(`[layers] 检查 ${files.length} 个文件，未发现越界引用。`)
  process.exit(0)
}

for (const violation of violations) {
  const rel = relative(root, violation.file.abs).split(sep).join('/')
  console.error(`${rel}:${violation.line}  ${violation.specifier}  —  ${violation.reason}`)
}
console.error(`[layers] 发现 ${violations.length} 条越界引用。`)
process.exit(1)
