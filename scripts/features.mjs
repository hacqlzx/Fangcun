#!/usr/bin/env node
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const configPath = join(root, 'features.config.json')
const featuresDir = join(root, 'features')
const outputs = {
  contracts: join(root, 'shared/contracts/src/catalog.generated.ts'),
  main: join(root, 'apps/desktop/src/main/features.generated.ts'),
  renderer: join(root, 'apps/desktop/src/renderer/src/tool-pages.generated.tsx'),
  widgets: join(root, 'apps/desktop/src/renderer/src/widgets.generated.tsx'),
  widgetCatalog: join(root, 'shared/contracts/src/widgets.generated.ts'),
  statuses: join(root, 'apps/desktop/src/renderer/src/feature-statuses.generated.ts'),
  builder: join(root, 'apps/desktop/features.generated.json'),
  webFeatures: join(root, 'apps/web/src/generated/features.generated.ts'),
  webPages: join(root, 'apps/web/src/generated/tool-pages.generated.tsx'),
}

const tsQuote = (value) => `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
const propertyKey = (value) => (/^[A-Za-z_$][\w$]*$/.test(value) ? value : tsQuote(value))
const tsList = (values) => `[${values.map(tsQuote).join(', ')}]`

function fail(message) {
  console.error(`[features] ${message}`)
  process.exit(1)
}

/** 数组字段只接受非空字符串；缺省视为空数组。 */
function stringList(value, label) {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail(`${label} 必须是字符串数组`)
  const list = []
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') fail(`${label} 必须是字符串数组`)
    list.push(item.trim())
  }
  return list
}

function communicationOf(meta) {
  const value = meta.communication
  if (value === undefined) {
    return { publishes: [], subscribes: [], provides: [], consumes: [] }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${meta.id} 的 communication 必须是对象`)
  }
  return {
    publishes: stringList(value.publishes, `${meta.id}.communication.publishes`),
    subscribes: stringList(value.subscribes, `${meta.id}.communication.subscribes`),
    provides: stringList(value.provides, `${meta.id}.communication.provides`),
    consumes: stringList(value.consumes, `${meta.id}.communication.consumes`),
  }
}

/** 工作台尺寸 token；与 shared/contracts/src/widgets.ts 保持一致。 */
const widgetSizeTokens = ['1x1', '1x2', '1x3', '2x1', '2x2', '2x3', '3x1', '3x2', '3x3']

/** 解析并校验功能包声明的工作台卡片；未声明时返回空数组。 */
async function widgetsOf(meta, pkg, dir) {
  const raw = meta.widgets
  if (raw === undefined) return []
  if (!Array.isArray(raw)) fail(`${meta.id} 的 widgets 必须是数组`)

  const widgets = []
  const ids = new Set()
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      fail(`${meta.id} 的 widgets 每一项必须是对象`)
    }
    if (typeof item.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(item.id)) {
      fail(`${meta.id} 的卡片 id 不合法：${String(item.id)}`)
    }
    if (ids.has(item.id)) fail(`${meta.id} 的卡片 id 重复：${item.id}`)
    ids.add(item.id)
    if (typeof item.export !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(item.export)) {
      fail(`${meta.id}.${item.id} 的 export 不合法`)
    }
    if (typeof item.name !== 'string' || item.name.trim() === '') {
      fail(`${meta.id}.${item.id} 缺少 name`)
    }
    if (typeof item.desc !== 'string' || item.desc.trim() === '') {
      fail(`${meta.id}.${item.id} 缺少 desc`)
    }
    if (!Array.isArray(item.sizes) || item.sizes.length === 0) {
      fail(`${meta.id}.${item.id} 的 sizes 必须是非空数组`)
    }
    const sizes = []
    for (const size of item.sizes) {
      if (!widgetSizeTokens.includes(size)) {
        fail(`${meta.id}.${item.id} 的尺寸不合法：${String(size)}`)
      }
      if (sizes.includes(size)) fail(`${meta.id}.${item.id} 的尺寸重复：${size}`)
      sizes.push(size)
    }
    if (!sizes.includes(item.defaultSize)) {
      fail(`${meta.id}.${item.id} 的 defaultSize 必须在 sizes 内`)
    }
    if (!Number.isFinite(item.order)) fail(`${meta.id}.${item.id} 的 order 必须是数字`)
    const frame = item.frame ?? 'panel'
    if (frame !== 'panel' && frame !== 'media') {
      fail(`${meta.id}.${item.id} 的 frame 只能是 panel 或 media`)
    }
    widgets.push({
      id: item.id,
      export: item.export,
      name: item.name.trim(),
      desc: item.desc.trim(),
      sizes,
      defaultSize: item.defaultSize,
      order: item.order,
      frame,
    })
  }

  if (widgets.length > 8) {
    console.warn(`[features] ${meta.id} 声明了 ${widgets.length} 张卡片，建议控制在 4 张以内`)
  }

  if (widgets.length > 0) {
    if (pkg.exports?.['./widgets'] === undefined) {
      fail(`${meta.id} 声明了 widgets，但 package.json 缺少 ./widgets 导出`)
    }
    if (!(await exists(join(dir, 'src/widgets/index.tsx')))) {
      fail(`${meta.id} 声明了 widgets，但缺少 src/widgets/index.tsx`)
    }
  }
  return widgets
}

function parseFeaturesArg() {
  const prefix = '--features='
  const arg = process.argv.slice(2).find((item) => item.startsWith(prefix))
  return arg === undefined ? undefined : arg.slice(prefix.length)
}

function parseList(value) {
  if (value === undefined || value.trim() === '' || value.trim() === '*') return null
  if (value.trim().toLowerCase() === 'all') return null
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

async function exists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

const config = await readJson(configPath)
if (!Array.isArray(config.groups) || config.groups.length === 0) fail('features.config.json 缺少 groups')

const toolPalettes = ['blue', 'sand', 'sage', 'lavender', 'teal', 'slate']
const toolTones = ['sage', 'sand', 'blue', 'plum', 'slate']
const knownPlatforms = ['desktop', 'web', 'android', 'harmony']

const groupIds = new Set()
for (const group of config.groups) {
  if (typeof group.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(group.id))
    fail(`分组 id 不合法：${String(group.id)}`)
  if (typeof group.name !== 'string' || group.name.trim() === '')
    fail(`分组 ${group.id} 缺少名称`)
  if (groupIds.has(group.id)) fail(`分组 id 重复：${group.id}`)
  groupIds.add(group.id)
}

const entries = await readdir(featuresDir, { withFileTypes: true })
const features = []
for (const entry of entries) {
  if (!entry.isDirectory()) continue
  const dir = join(featuresDir, entry.name)
  const packagePath = join(dir, 'package.json')
  if (!(await exists(packagePath))) continue
  const pkg = await readJson(packagePath)
  const meta = pkg.fangcun
  if (meta === undefined) fail(`features/${entry.name}/package.json 缺少 fangcun 元数据`)

  if (meta.id !== entry.name) fail(`features/${entry.name} 的 fangcun.id 必须是 ${entry.name}`)
  if (typeof meta.name !== 'string' || meta.name.trim() === '') fail(`${meta.id} 缺少 name`)
  if (typeof meta.desc !== 'string' || meta.desc.trim() === '') fail(`${meta.id} 缺少 desc`)
  if (!groupIds.has(meta.group)) fail(`${meta.id} 的 group 不在 features.config.json 里：${meta.group}`)
  if (typeof meta.keywords !== 'string') fail(`${meta.id} 缺少 keywords`)
  if (typeof meta.icon !== 'string' || meta.icon.trim() === '') fail(`${meta.id} 缺少 icon`)
  if (typeof meta.palette !== 'string' || meta.palette.trim() === '') fail(`${meta.id} 缺少 palette`)
  if (!toolPalettes.includes(meta.palette)) fail(`${meta.id} 的 palette 不合法：${meta.palette}`)
  if (typeof meta.tone !== 'string' || meta.tone.trim() === '') fail(`${meta.id} 缺少 tone`)
  if (!toolTones.includes(meta.tone)) fail(`${meta.id} 的 tone 不合法：${meta.tone}`)
  if (typeof meta.status !== 'string' || meta.status.trim() === '') fail(`${meta.id} 缺少 status`)
  if (typeof meta.uiExport !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(meta.uiExport))
    fail(`${meta.id} 的 uiExport 不合法`)
  if (!Number.isFinite(meta.order)) fail(`${meta.id} 的 order 必须是数字`)
  if (typeof meta.sdk !== 'string' || meta.sdk.trim() === '') fail(`${meta.id} 缺少 sdk`)
  const platforms = stringList(meta.platforms, `${meta.id}.platforms`).map((platform) => {
    if (!knownPlatforms.includes(platform)) fail(`${meta.id} 的 platform 不合法：${platform}`)
    return platform
  })
  const effectivePlatforms = platforms.length === 0 ? ['desktop'] : platforms
  if (pkg.exports?.['./plugin'] === undefined) fail(`${meta.id} 的 package.json 缺少 ./plugin 导出`)
  if (pkg.exports?.['./ui'] === undefined) fail(`${meta.id} 的 package.json 缺少 ./ui 导出`)
  if (!(await exists(join(dir, 'src/main/plugin.ts')))) fail(`${meta.id} 缺少 src/main/plugin.ts`)
  if (!(await exists(join(dir, 'src/ui/index.tsx')))) fail(`${meta.id} 缺少 src/ui/index.tsx`)

  const widgets = await widgetsOf(meta, pkg, dir)
  const statusPath = pkg.exports?.['./status']
  if (statusPath !== undefined) {
    if (typeof statusPath !== 'string') fail(`${meta.id} 的 ./status 导出必须是字符串路径`)
    if (!(await exists(join(dir, statusPath)))) {
      fail(`${meta.id} 的 ./status 指向的文件不存在：${statusPath}`)
    }
  }

  const communication = communicationOf(meta)
  const permissions = stringList(meta.permissions, `${meta.id}.permissions`)
  const requires = stringList(meta.requires, `${meta.id}.requires`)
  const optional = stringList(meta.optional, `${meta.id}.optional`)

  for (const topic of communication.publishes) {
    if (!topic.startsWith(`${meta.id}.`)) {
      fail(`${meta.id} 只能发布 ${meta.id}.* 命名空间的主题：${topic}`)
    }
  }
  for (const service of communication.provides) {
    if (service.startsWith('core.')) fail(`${meta.id} 不得提供 core.* 服务：${service}`)
    if (!service.startsWith(`${meta.id}.`)) {
      fail(`${meta.id} 只能提供 ${meta.id}.* 命名空间的服务：${service}`)
    }
  }
  if (requires.includes(meta.id)) fail(`${meta.id} 不能硬依赖自己`)
  if (optional.includes(meta.id)) fail(`${meta.id} 不能软依赖自己`)

  features.push({
    id: meta.id,
    dir: entry.name,
    name: meta.name,
    desc: meta.desc,
    group: meta.group,
    keywords: meta.keywords,
    icon: meta.icon,
    palette: meta.palette,
    tone: meta.tone,
    status: meta.status,
    order: meta.order,
    uiExport: meta.uiExport,
    widgets,
    hasStatus: statusPath !== undefined,
    version: typeof pkg.version === 'string' && pkg.version !== '' ? pkg.version : '0.0.0',
    sdk: meta.sdk,
    platforms: effectivePlatforms,
    communication,
    permissions,
    requires,
    optional,
  })
}

if (features.length === 0) fail('features/ 下没有找到任何带 fangcun 元数据的功能包')
features.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))

const allIds = features.map((feature) => feature.id)
const knownIds = new Set(allIds)
for (const feature of features) {
  for (const dependency of [...feature.requires, ...feature.optional]) {
    if (!knownIds.has(dependency)) {
      fail(`${feature.id} 依赖的功能不存在：${dependency}`)
    }
  }
}
const requestedRaw = parseFeaturesArg() ?? process.env.FCAN_FEATURES
const requested = parseList(requestedRaw)
const requestedAll =
  requestedRaw !== undefined &&
  (requestedRaw.trim() === '*' || requestedRaw.trim().toLowerCase() === 'all')
const configured = Array.isArray(config.features) ? config.features : allIds
const enabledIds = requestedAll ? allIds : (requested ?? configured)

for (const id of enabledIds) {
  if (!allIds.includes(id)) fail(`启用列表里的功能不存在：${id}`)
}
if (new Set(enabledIds).size !== enabledIds.length) fail('启用列表里有重复功能')

const enabledSet = new Set(enabledIds)
const enabledFeatures = features.filter((feature) => enabledSet.has(feature.id))
const sortedEnabledIds = enabledFeatures.map((feature) => feature.id)

const targets = config.targets ?? {}
if (typeof targets !== 'object' || targets === null || Array.isArray(targets)) {
  fail('features.config.json 的 targets 必须是对象')
}
const targetFeatures = new Map()
for (const [target, value] of Object.entries(targets)) {
  if (!knownPlatforms.includes(target)) fail(`targets 里的目标端不合法：${target}`)
  if (!Array.isArray(value)) fail(`targets.${target} 必须是字符串数组`)
  const ids = stringList(value, `targets.${target}`)
  if (new Set(ids).size !== ids.length) fail(`targets.${target} 里有重复功能`)
  for (const id of ids) {
    const feature = features.find((item) => item.id === id)
    if (feature === undefined) fail(`targets.${target} 里的功能不存在：${id}`)
    if (!feature.platforms.includes(target)) {
      fail(`${id} 未声明支持 ${target}，请在 fangcun.platforms 里补充`)
    }
  }
  targetFeatures.set(target, ids)
}

const webFeatures = features.filter((feature) =>
  (targetFeatures.get('web') ?? []).includes(feature.id),
)

const catalog = [
  '// AUTO-GENERATED by scripts/features.mjs. Do not edit by hand.',
  '',
  'export const toolGroups = [',
  ...config.groups.map((group) => `  { id: ${tsQuote(group.id)}, name: ${tsQuote(group.name)} },`),
  '] as const',
  '',
  'export type GroupId = (typeof toolGroups)[number][\'id\']',
  '',
  `export type ToolPalette = ${toolPalettes.map(tsQuote).join(' | ')}`,
  `export type ToolTone = ${toolTones.map(tsQuote).join(' | ')}`,
  '',
  'export interface ToolCatalogEntry {',
  '  readonly id: string',
  '  readonly name: string',
  '  readonly desc: string',
  '  readonly group: GroupId',
  '  readonly keywords: string',
  '  readonly icon: string',
  '  readonly palette: ToolPalette',
  '  readonly tone: ToolTone',
  '  readonly status: string',
  '  readonly order: number',
  '}',
  '',
  'export const allToolIds = [',
  ...allIds.map((id) => `  ${tsQuote(id)},`),
  '] as const',
  '',
  'export type ToolId = (typeof allToolIds)[number]',
  '',
  `export const enabledToolIds: readonly ToolId[] = [\n${sortedEnabledIds.map((id) => `  ${tsQuote(id)},`).join('\n')}\n]`,
  '',
  'export const toolCatalog = {',
  ...features.flatMap((feature) => [
    `  ${propertyKey(feature.id)}: {`,
    `    id: ${tsQuote(feature.id)},`,
    `    name: ${tsQuote(feature.name)},`,
    `    desc: ${tsQuote(feature.desc)},`,
    `    group: ${tsQuote(feature.group)},`,
    `    keywords: ${tsQuote(feature.keywords)},`,
    `    icon: ${tsQuote(feature.icon)},`,
    `    palette: ${tsQuote(feature.palette)},`,
    `    tone: ${tsQuote(feature.tone)},`,
    `    status: ${tsQuote(feature.status)},`,
    `    order: ${feature.order},`,
    '  },',
  ]),
  '} as const satisfies Record<ToolId, ToolCatalogEntry>',
  '',
].join('\n')

const aliasOf = (id) => `${id.replace(/-([a-z0-9])/g, (_, char) => char.toUpperCase())}Plugin`
const manifestLine = (feature) =>
  '  { ' +
  `id: ${tsQuote(feature.id)}, name: ${tsQuote(feature.name)}, ` +
  `version: ${tsQuote(feature.version)}, sdk: ${tsQuote(feature.sdk)}, ` +
  'communication: { ' +
  `publishes: ${tsList(feature.communication.publishes)}, ` +
  `subscribes: ${tsList(feature.communication.subscribes)}, ` +
  `provides: ${tsList(feature.communication.provides)}, ` +
  `consumes: ${tsList(feature.communication.consumes)} }, ` +
  `permissions: ${tsList(feature.permissions)}, ` +
  `requires: ${tsList(feature.requires)}, ` +
  `optional: ${tsList(feature.optional)} },`

const main = [
  '// AUTO-GENERATED by scripts/features.mjs. Do not edit by hand.',
  '',
  "import type { FeatureMainPlugin, FeatureManifest } from '@fangcun/contracts'",
  ...enabledFeatures.map(
    (feature) => `import { plugin as ${aliasOf(feature.id)} } from '@fangcun/${feature.id}/plugin'`,
  ),
  '',
  'export const featurePlugins: readonly FeatureMainPlugin[] = [',
  ...enabledFeatures.map((feature) => `  ${aliasOf(feature.id)},`),
  ']',
  '',
  'export const featureManifests: readonly FeatureManifest[] = [',
  ...enabledFeatures.map(manifestLine),
  ']',
  '',
].join('\n')

/** 工具页懒加载表：桌面与 Web 端结构相同，只是启用清单不同。 */
function toolPagesSource(list) {
  return [
    '// AUTO-GENERATED by scripts/features.mjs. Do not edit by hand.',
    '',
    'import type { FeaturePageProps, ToolId } from \'@fangcun/contracts\'',
    "import { type ComponentType, type LazyExoticComponent, lazy } from 'react'",
    '',
    'export const toolPages: Partial<',
    '  Record<ToolId, LazyExoticComponent<ComponentType<FeaturePageProps>>>',
    '> = {',
    ...list.flatMap((feature) => [
      `  ${propertyKey(feature.id)}: lazy(() =>`,
      `    import('@fangcun/${feature.id}/ui').then((module) => ({ default: module.${feature.uiExport} })),`,
      '  ),',
    ]),
    '}',
    '',
  ].join('\n')
}

const renderer = toolPagesSource(enabledFeatures)
const webRenderer = toolPagesSource(webFeatures)

const webFeaturesSource = [
  '// AUTO-GENERATED by scripts/features.mjs. Do not edit by hand.',
  '',
  "import type { ToolId } from '@fangcun/contracts'",
  '',
  'export const webToolIds: readonly ToolId[] = [',
  ...webFeatures.map((feature) => `  ${tsQuote(feature.id)},`),
  ']',
  '',
].join('\n')

const widgetCatalog = [
  '// AUTO-GENERATED by scripts/features.mjs. Do not edit by hand.',
  '',
  "import type { WidgetCatalogEntry } from './widgets'",
  '',
  '/** 所有已发现功能的卡片元数据；是否可用看 enabledWidgetKeys。 */',
  'export const widgetCatalog: readonly WidgetCatalogEntry[] = [',
  ...features
    .filter((feature) => feature.widgets.length > 0)
    .flatMap((feature) =>
      feature.widgets.map((widget) =>
        [
          '  {',
          `    key: ${tsQuote(`${feature.id}:${widget.id}`)},`,
          `    featureId: ${tsQuote(feature.id)},`,
          `    widgetId: ${tsQuote(widget.id)},`,
          `    name: ${tsQuote(widget.name)},`,
          `    desc: ${tsQuote(widget.desc)},`,
          `    sizes: ${tsList(widget.sizes)} as const,`,
          `    defaultSize: ${tsQuote(widget.defaultSize)} as const,`,
          `    order: ${widget.order},`,
          `    frame: ${tsQuote(widget.frame)} as const,`,
          '  },',
        ].join('\n'),
      ),
    ),
  ']',
  '',
  '/** 本次构建启用的卡片 key；渲染侧只会加载这些卡片。 */',
  'export const enabledWidgetKeys: readonly string[] = [',
  ...enabledFeatures
    .filter((feature) => feature.widgets.length > 0)
    .flatMap((feature) =>
      feature.widgets.map((widget) => `  ${tsQuote(`${feature.id}:${widget.id}`)},`),
    ),
  ']',
  '',
].join('\n')

const widgetRenderer = [
  '// AUTO-GENERATED by scripts/features.mjs. Do not edit by hand.',
  '',
  "import type { FeatureWidgetContext } from '@fangcun/contracts'",
  "import { type ComponentType, type LazyExoticComponent, lazy } from 'react'",
  '',
  '/** 卡片 key → 懒加载组件；只包含本次构建启用的功能。 */',
  'export const widgetComponents: Partial<',
  '  Record<string, LazyExoticComponent<ComponentType<FeatureWidgetContext>>>',
  '> = {',
  ...enabledFeatures
    .filter((feature) => feature.widgets.length > 0)
    .flatMap((feature) =>
      feature.widgets.map((widget) =>
        [
          `  ${tsQuote(`${feature.id}:${widget.id}`)}: lazy(() =>`,
          `    import('@fangcun/${feature.id}/widgets').then((module) => ({ default: module.${widget.export} })),`,
          '  ),',
        ].join('\n'),
      ),
    ),
  '}',
  '',
].join('\n')

const statusAliasOf = (id) =>
  `use${id.replace(/(^|-)([a-z0-9])/g, (_, _separator, char) => char.toUpperCase())}WidgetStatus`
const statusFeatures = enabledFeatures.filter((feature) => feature.hasStatus)

const statusRenderer = [
  '// AUTO-GENERATED by scripts/features.mjs. Do not edit by hand.',
  '',
  "import type { WidgetStatus } from '@fangcun/contracts'",
  ...statusFeatures.map(
    (feature) =>
      `import { useWidgetStatus as ${statusAliasOf(feature.id)} } from '@fangcun/${feature.id}/status'`,
  ),
  '',
  'export function useFeatureStatuses(active: boolean): Record<string, WidgetStatus | null> {',
  '  return {',
  ...statusFeatures.map(
    (feature) => `    ${propertyKey(feature.id)}: ${statusAliasOf(feature.id)}(active),`,
  ),
  '  }',
  '}',
  '',
].join('\n')

await writeIfChanged(outputs.contracts, catalog)
await writeIfChanged(outputs.main, main)
await writeIfChanged(outputs.renderer, renderer)
await writeIfChanged(outputs.widgets, widgetRenderer)
await writeIfChanged(outputs.widgetCatalog, widgetCatalog)
await writeIfChanged(outputs.statuses, statusRenderer)
await writeIfChanged(outputs.webFeatures, webFeaturesSource)
await writeIfChanged(outputs.webPages, webRenderer)
await writeIfChanged(
  outputs.builder,
  `${JSON.stringify({ features: sortedEnabledIds }, null, 2)}\n`,
)

console.log(
  `[features] 启用 ${sortedEnabledIds.length} 个：${sortedEnabledIds.join(', ')}；` +
    `未启用：${allIds.filter((id) => !enabledSet.has(id)).join(', ') || '无'}`,
)
console.log(
  `[features] Web 端启用 ${webFeatures.length} 个：` +
    `${webFeatures.map((feature) => feature.id).join(', ') || '无'}`,
)

async function writeIfChanged(path, content) {
  try {
    const previous = await readFile(path, 'utf8')
    if (previous === content) return
  } catch {
    // 文件不存在时直接写入。
  }
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, 'utf8')
  console.log(`[features] 写入 ${relative(root, path)}`)
}
