#!/usr/bin/env node
/**
 * 离屏截图验证（仅开发态）：
 *   pnpm build && pnpm screenshot <页面|场景>...
 *   页面：home | settings | servers | phone | transfer | wallpaper | notes | reader | imagegen | network | vault
 *   场景：favorites（点击侧栏进入收藏页）| reader-tree-sync（恢复上次文档并同步展开项目树）|
 *         settings-dark（点击切换深色）| settings-ai（AI 配置列表）|
 *         settings-startup（启动设置，打开壁纸自启开关）|
 *         wallpaper-display-mode（切换壁纸显示屏幕，无副屏时校验选项隐藏）|
 *         phone-dark（手机页深色）| monitor-live（监控总览）|
 *         monitor-settings（监控设置）| monitor-processes（全部进程）|
 *         monitor-overlay（悬浮窗）| monitor-overlay-hover（悬停显示关闭）|
 *         monitor-settings-auto（设置即改即生效）|
 *         settings-ai-detail（点击配置进入详情）|
 *         settings-ai-deepseek（新建配置并选择 DeepSeek 预设）|
 *         settings-ai-opencode（新建配置并选择 OpenCode Go 预设）|
 *         settings-ai-image（新建一套生图配置）|
 *         settings-ai-discard（详情有未保存修改时返回列表的确认弹窗）|
 *         settings-kernel（功能包面板与刷新诊断按钮）|
 *         phone-diagnostics（连接诊断弹窗底部操作按钮）|
 *         transfer-settings（快传保存目录侧板）|
 *         servers-add（点击并填写服务器表单）| servers-private-key（切到私钥登录）|
 *         servers-logs（保存一台服务器后进入日志页签）|
 *         servers-overview（保存一台服务器后查看概览卡片）|
 *         network-scan（点击扫描，等待局域网设备列表）|
 *         network-ping（Ping 127.0.0.1 并等待回包）|
 *         network-ping-dark（Ping 深色 + 回包）|
 *         network-dark（网络工具箱深色）|
 *         vault-server（服务器快速录入）| vault-edit（编辑侧板）|
 *         vault-favicon（本地 favicon 抓取）| vault-multi-select（多选删除）| vault-groups（服务器二级菜单）| vault-settings（设置侧板）| vault-dark（密码箱深色）|
 *         notes-write（新建页面、填标题并输入正文）|
 *         notes-ai-error（AI 总结错误态与重试按钮）|
 *         imagegen-generate（用本地 mock 接口生成一张图）|
 *         imagegen-preview（生成后打开大图预览）|
 *         imagegen-reference（上传参考图后走 /images/edits）|
 *         imagegen-reuse（清空参考图后从历史复用提示词、参数与参考图）|
 *         imagegen-params（滚动到质量 / 比例 / 张数参数）|
 *         imagegen-model（展开模型下拉，确认配置模型可选）|
 *         imagegen-count3（请求 3 张，验证服务端只回 1 张时自动补生成）|
 *         workbench-empty（日常空态）| workbench-library（编辑态缩略卡片库）|
 *         workbench-edit（编辑态，卡片上无悬浮按钮）| workbench-trash（卡片跟手拖到顶部垃圾箱）|
 *         workbench-min（最小窗口 1200×720）| workbench-dark（深色工作台）|
 *         workbench-tier-s/m/l/xl（1536×826 / 1707×928 / 1920×1032 / 3840×2112）|
 *         workbench-compact（全 1×1 紧凑布局）| workbench-cards（铺满九宫格）|
 *         workbench-wallpaper-wide（壁纸 1×2 横条）|
 *         workbench-resize（键盘把壁纸放大到 2×2）|
 *         workbench-library-resize（从尺寸缩略库把壁纸调整为 2×2）|
 *         workbench-drag（从卡片库拖入）
 *
 * 用 Playwright 驱动仓库里已有的 Electron 二进制，主窗口按 FANGCUN_CAPTURE 模式全程不显示，
 * 不进任务栏、不进切换器、不抢焦点；画面由主进程 capturePage 取，应用状态写到
 * artifacts/screenshot-profile，截图落到 artifacts/screenshots。
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

// 末尾反斜杠会在 Playwright 以 shell 方式拼接命令行时转义掉引号，必须去掉。
const desktopDir = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]+$/, '')
const rootDir = fileURLToPath(new URL('../../..', import.meta.url))

// 与 shared/contracts/src/channels.ts 的 navigate 一致；脚本无法 import TS 源码，只能写字面量。
const NAVIGATE_CHANNEL = 'app:navigate'

const WORKBENCH_LAYOUT_KEY = 'fangcun-workbench-layout'
// 与 features/reader/src/ui/index.tsx 的 localStorage 键保持一致。
const READER_FOLDER_KEY = 'fangcun-reader-folder'
const READER_FILE_KEY = 'fangcun-reader-file'

const WORKBENCH_SHOWCASE = [
  { key: 'servers:status', size: '1x2', x: 0, y: 0 },
  { key: 'phone:devices', size: '1x1', x: 2, y: 0 },
  { key: 'wallpaper:now-playing', size: '1x2', x: 0, y: 1 },
  { key: 'core:quick-actions', size: '1x1', x: 2, y: 1 },
  { key: 'core:recent', size: '1x3', x: 0, y: 2 },
]

/** 重新加载工作台，确保布局从 localStorage 重新读取。 */
async function reloadHome(page) {
  await page.reload()
  await page.waitForSelector('.wb-page', { state: 'attached', timeout: 60_000 })
  await page.waitForTimeout(600)
}

/** 清空工作台布局并重载，保证空态场景可重复。 */
async function resetWorkbench(page) {
  await page.evaluate((key) => localStorage.removeItem(key), WORKBENCH_LAYOUT_KEY)
  await reloadHome(page)
}

/** 直接写入一份布局再重载，避免每个场景都手动拖拽。 */
async function seedWorkbench(page, items) {
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [WORKBENCH_LAYOUT_KEY, { version: 2, items }],
  )
  await reloadHome(page)
}

/** 等布局真正写回 localStorage，避免拖拽预览的属性让截图取到旧帧。 */
async function waitForWorkbenchItem(page, key, size) {
  await page.waitForFunction(
    ([storageKey, widgetKey, widgetSize]) => {
      const raw = localStorage.getItem(storageKey)
      if (raw === null) return false
      try {
        const layout = JSON.parse(raw)
        return (
          Array.isArray(layout.items) &&
          layout.items.some((item) => item.key === widgetKey && item.size === widgetSize)
        )
      } catch {
        return false
      }
    },
    [WORKBENCH_LAYOUT_KEY, key, size],
  )
  await page.waitForTimeout(300)
}

/** 调整主窗尺寸，用于验证最小窗口与全屏档位。 */
async function resizeWindow(page, width, height) {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => {
      const window = BrowserWindow.getAllWindows()[0]
      if (!window) throw new Error('主窗口未创建')
      window.setSize(w, h)
      window.center()
    },
    [width, height],
  )
  await page.waitForTimeout(500)
}

/** 写入阅读器上次会话，再切走切回让页面重新挂载并恢复文档与目录树。 */
async function reopenReader(page, file, name) {
  await page.evaluate(
    ([folderKey, fileKey, folder, target]) => {
      localStorage.setItem(folderKey, folder)
      localStorage.setItem(fileKey, target)
    },
    [READER_FOLDER_KEY, READER_FILE_KEY, readerFixtureRoot, file],
  )
  await page.locator('.sidebar').getByRole('button', { name: '工作台', exact: true }).click()
  await page.locator('.sidebar').getByRole('button', { name: '阅读器', exact: true }).click()
  await page
    .locator('.reader-tree .fc-tree-row.is-active')
    .filter({ hasText: name })
    .waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(400)
}

/** 清掉阅读器上次会话记录，避免影响后续场景。 */
async function clearReaderSession(page) {
  await page.evaluate(
    ([folderKey, fileKey]) => {
      localStorage.removeItem(folderKey)
      localStorage.removeItem(fileKey)
    },
    [READER_FOLDER_KEY, READER_FILE_KEY],
  )
}

/** 生成一份单页测试用 PDF；xref 偏移按实际字节计算，保证 pdf.js 能正常解析。 */
function buildFixturePdf() {
  const stream =
    'BT /F1 24 Tf 72 760 Td (Fangcun Reader) Tj /F1 14 Tf 0 -32 Td (Wide layout screenshot fixture) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = []
  for (const [index, body] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf))
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
  }
  const xref = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return pdf
}

/** 从日常态进入编辑态。 */
async function enterEditMode(page) {
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  await page.locator('.wb-page[data-editing="true"]').waitFor({ state: 'attached' })
  await page.waitForTimeout(300)
}

/** 同一套展示布局在不同窗口档位下截图，结束后恢复默认窗口。 */
const tierScenario = (width, height) => ({
  route: 'home',
  async run(page) {
    await seedWorkbench(page, WORKBENCH_SHOWCASE)
    await resizeWindow(page, width, height)
  },
  async after(page) {
    await resizeWindow(page, 1440, 900)
    await resetWorkbench(page)
  },
})

/** 本地 mock 接口地址；启动 mock 服务后赋值，生图与 AI 检测场景共用。 */
let mockBaseUrl = ''

/** 同一进程内连续截图时，AI 面板可能停在上一次的详情页；先退回列表。 */
async function ensureAiList(page) {
  await page.locator('.ai-config-panel, .ai-detail').first().waitFor({ state: 'visible' })
  const back = page.getByRole('button', { name: /返回列表/ })
  if ((await back.count()) > 0) {
    await back.click()
    await page.waitForTimeout(200)
    const confirm = page.getByRole('button', { name: '继续', exact: true })
    if (await confirm.isVisible().catch(() => false)) await confirm.click()
  }
  await page.locator('.ai-config-panel').waitFor({ state: 'visible' })
}

/** Ping 面板：切到 Ping、探测本机回环并等一轮结果结束。 */
async function runPing(page) {
  await page.getByRole('button', { name: 'Ping', exact: true }).click()
  await page.getByLabel('Ping 目标').fill('127.0.0.1')
  await page.getByRole('button', { name: '开始 Ping', exact: true }).click()
  await page.locator('[data-state="done"]').waitFor({ state: 'visible', timeout: 90_000 })
}

/** 保存一台不连接的服务器并关闭状态采集，避免离屏环境发起真实 SSH 连接。 */
async function saveServerProfile(page, name) {
  await page.getByRole('button', { name: '添加服务器', exact: true }).first().click()
  await page.getByPlaceholder('例如 NAS').fill(name)
  await page.getByPlaceholder('192.168.1.10').fill('192.168.1.10')
  const fields = page.locator('.fc-field')
  await fields.filter({ hasText: '用户名' }).getByRole('textbox').fill('admin')
  await fields.filter({ hasText: '文件根目录' }).getByRole('textbox').fill('/')
  await fields
    .filter({ hasText: '主机指纹' })
    .getByRole('textbox')
    .fill('SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')
  await page.getByRole('checkbox', { name: '采集服务器状态' }).uncheck()
  await page.getByRole('button', { name: '仅保存', exact: true }).click()
  await page.waitForTimeout(300)
}

/** 删除场景创建的服务器，保证场景可重复运行；确认框在离屏窗口里直接放行。 */
async function removeServerProfile(page) {
  await page.evaluate(() => {
    window.confirm = () => true
  })
  await page
    .locator('.servers-head-actions')
    .getByRole('button', { name: '设置', exact: true })
    .click()
  await page.getByRole('button', { name: '删除服务器', exact: true }).click()
  await page.waitForTimeout(400)
}

/** 壁纸自启开关要等主进程返回后才更新，按 aria-checked 等待而不是用 check()。 */
async function setWallpaperAutoStart(page, next) {
  const toggle = page.getByRole('switch', { name: '默认开启音乐壁纸' })
  await page.waitForFunction(
    () => document.querySelector('[aria-label="默认开启音乐壁纸"]')?.disabled === false,
  )
  if ((await toggle.isChecked()) === next) return
  await toggle.click()
  await page.waitForFunction(
    (expected) =>
      document.querySelector('[aria-label="默认开启音乐壁纸"]')?.getAttribute('aria-checked') ===
      String(expected),
    next,
  )
}

/** 显示屏幕要等主进程写入偏好后才切换 aria-pressed，按按钮状态等待。 */
async function setWallpaperDisplayMode(page, label) {
  const button = page.locator('.wp-screen').getByRole('button', { name: label, exact: true })
  await button.waitFor({ state: 'visible', timeout: 30_000 })
  if ((await button.getAttribute('aria-pressed')) === 'true') return
  await button.click()
  await page.waitForFunction(
    (expected) =>
      [...document.querySelectorAll('.wp-screen button')].some(
        (item) => item.textContent === expected && item.getAttribute('aria-pressed') === 'true',
      ),
    label,
  )
}

// 点击 / 输入类场景：先导航到 route，执行 run，截图后再执行 after 清理副作用。
const scenarios = {
  favorites: {
    route: 'home',
    async run(page) {
      await page.locator('.sidebar').getByRole('button', { name: /收藏/ }).click()
      await page.locator('.library-page').waitFor({ state: 'visible' })
    },
  },
  // 先写入上次会话的目录与文件，再重新进入阅读器，验证树会自动展开到选中文件。
  'reader-tree-sync': {
    route: 'reader',
    async run(page) {
      await reopenReader(page, readerFixtureFile, 'start.md')
    },
    async after(page) {
      await clearReaderSession(page)
    },
  },
  // 宽屏阅读：正文栏按可用宽度放宽，表格短列不被长文本挤成逐字换行。
  'reader-wide': {
    route: 'reader',
    async run(page) {
      await reopenReader(page, readerFixtureFile, 'start.md')
      await resizeWindow(page, 1920, 1080)
    },
    async after(page) {
      await resizeWindow(page, 1440, 900)
      await clearReaderSession(page)
    },
  },
  // 纯文本在宽屏下使用更宽的栏位，等宽长行少折行。
  'reader-wide-text': {
    route: 'reader',
    async run(page) {
      await reopenReader(page, readerFixtureText, 'app.log')
      await resizeWindow(page, 1920, 1080)
    },
    async after(page) {
      await resizeWindow(page, 1440, 900)
      await clearReaderSession(page)
    },
  },
  // PDF 在宽屏下仍按页居中，确认滚动容器的分档没有影响 PDF 视图。
  'reader-wide-pdf': {
    route: 'reader',
    async run(page) {
      await reopenReader(page, readerFixturePdf, 'guide.pdf')
      await resizeWindow(page, 1920, 1080)
      await page
        .locator('.reader-pdf-page canvas')
        .first()
        .waitFor({ state: 'visible', timeout: 30_000 })
      await page.waitForTimeout(300)
    },
    async after(page) {
      await resizeWindow(page, 1440, 900)
      await clearReaderSession(page)
    },
  },
  'settings-dark': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: '深色', exact: true }).click()
    },
    // 主题偏好写进隔离配置后会影响后续场景，截图完恢复「跟随系统」。
    async after(page) {
      await page.getByRole('button', { name: '跟随系统', exact: true }).click()
    },
  },
  // 手机页浅色舞台只在未投屏时生效，深色下要保持原来的黑底。
  'phone-dark': {
    route: 'phone',
    async run(page) {
      await page.getByRole('button', { name: '切换到深色', exact: true }).click()
    },
    async after(page) {
      await page.evaluate(() => localStorage.removeItem('fangcun-theme'))
      await page.reload()
      await page.waitForSelector('#root > *', { state: 'attached', timeout: 60_000 })
    },
  },
  // 监控页数据来自真实采样：等两轮后再截，CPU / 进程列表才有值。
  'monitor-live': {
    route: 'monitor',
    async run(page) {
      await page.waitForSelector('.monitor-page', { state: 'attached', timeout: 60_000 })
      await page.waitForTimeout(3200)
    },
  },
  'monitor-settings': {
    route: 'monitor',
    async run(page) {
      await page.waitForSelector('.monitor-page', { state: 'attached', timeout: 60_000 })
      await page.getByRole('button', { name: '系统监控设置', exact: true }).click()
      await page.locator('.monitor-settings').waitFor({ state: 'visible' })
      await page.waitForTimeout(400)
    },
    async after(page) {
      await page.keyboard.press('Escape')
    },
  },
  'monitor-overlay': {
    route: 'monitor',
    async run(page) {
      await page.waitForSelector('.monitor-page', { state: 'attached', timeout: 60_000 })
      await page.waitForTimeout(2600)
      await page.getByRole('button', { name: '悬浮窗', exact: true }).click()
      await page.waitForTimeout(1200)
    },
    // 悬浮窗是独立窗口，主窗截图取不到；直接截它的 webContents。
    async capture(app) {
      return app.evaluate(async ({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows().find((item) =>
          item.webContents.getURL().includes('monitor-overlay'),
        )
        if (window === undefined) return null
        const image = await window.webContents.capturePage()
        return image.toPNG().toString('base64')
      })
    },
    async after(page) {
      await page.getByRole('button', { name: '关闭悬浮窗', exact: true }).click()
      await page.waitForTimeout(400)
    },
  },
  'monitor-overlay-hover': {
    route: 'monitor',
    async run(page) {
      await page.waitForSelector('.monitor-page', { state: 'attached', timeout: 60_000 })
      await page.waitForTimeout(2600)
      await page.getByRole('button', { name: '悬浮窗', exact: true }).click()
      await page.waitForTimeout(1200)
    },
    // 悬停后关闭按钮才出现，单独截一张验证。
    async capture(app) {
      const overlay = app.windows().find((item) => item.url().includes('monitor-overlay'))
      if (overlay !== undefined) {
        await overlay.hover('.mo-osd')
        await overlay.waitForTimeout(250)
      }
      return app.evaluate(async ({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows().find((item) =>
          item.webContents.getURL().includes('monitor-overlay'),
        )
        if (window === undefined) return null
        const image = await window.webContents.capturePage()
        return image.toPNG().toString('base64')
      })
    },
    async after(page) {
      await page.getByRole('button', { name: '关闭悬浮窗', exact: true }).click()
      await page.waitForTimeout(400)
    },
  },
  'monitor-settings-auto': {
    route: 'monitor',
    async run(page) {
      await page.waitForSelector('.monitor-page', { state: 'attached', timeout: 60_000 })
      await page.getByRole('button', { name: '系统监控设置', exact: true }).click()
      await page.getByRole('button', { name: '深色', exact: true }).click()
      await page.waitForTimeout(700)
      const saved = await page.evaluate(() => window.fangcun.bridge.invoke('monitor:get-settings'))
      if (saved?.overlayBackground !== 'dark') {
        throw new Error('监控设置自动保存未生效')
      }
    },
    async after(page) {
      await page.getByRole('button', { name: '透明', exact: true }).click()
      await page.waitForTimeout(600)
      await page.keyboard.press('Escape')
    },
  },
  'monitor-processes': {
    route: 'monitor',
    async run(page) {
      await page.waitForSelector('.monitor-page', { state: 'attached', timeout: 60_000 })
      await page.waitForTimeout(2600)
      await page.getByRole('button', { name: '全部进程', exact: true }).click()
      await page.locator('.monitor-proc-list').waitFor({ state: 'visible' })
    },
    async after(page) {
      await page.keyboard.press('Escape')
    },
  },
  'settings-ai': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: 'AI 服务', exact: true }).click()
      await ensureAiList(page)
    },
  },
  // 只切换壁纸自启：开机启动会改本机登录项，不能作为截图副作用去点。
  'settings-startup': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: '启动', exact: true }).click()
      await setWallpaperAutoStart(page, true)
      await page.waitForTimeout(300)
    },
    // 开关写进隔离配置；关掉便于重复运行，也不改变默认值。
    async after(page) {
      await setWallpaperAutoStart(page, false)
      await page.waitForTimeout(300)
    },
  },
  // 壁纸显示屏幕：有副屏时切到副屏再恢复；单屏环境只验证副屏选项被隐藏。
  'wallpaper-display-mode': {
    route: 'wallpaper',
    async run(page) {
      await page.waitForSelector('.wallpaper-page', { state: 'attached', timeout: 60_000 })
      const secondary = page
        .locator('.wp-screen')
        .getByRole('button', { name: '副屏', exact: true })
      if ((await secondary.count()) > 0) {
        await setWallpaperDisplayMode(page, '副屏')
      } else {
        await page.locator('.wp-screen').getByRole('button', { name: '主屏', exact: true }).waitFor()
      }
      await page.waitForTimeout(300)
    },
    async after(page) {
      const secondary = page
        .locator('.wp-screen')
        .getByRole('button', { name: '副屏', exact: true })
      if ((await secondary.count()) === 0) return
      await setWallpaperDisplayMode(page, '分别展示')
      await page.waitForTimeout(300)
    },
  },
  'settings-ai-detail': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: 'AI 服务', exact: true }).click()
      await ensureAiList(page)
      await page.locator('.ai-config-row').first().click()
      await page.locator('#ai-config-name').waitFor({ state: 'visible' })
    },
  },
  'settings-ai-deepseek': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: 'AI 服务', exact: true }).click()
      await ensureAiList(page)
      await page.getByRole('button', { name: /新建配置/ }).click()
      await page.locator('#settings-ai').getByRole('button', { name: 'DeepSeek', exact: true }).click()
    },
  },
  'settings-ai-opencode': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: 'AI 服务', exact: true }).click()
      await ensureAiList(page)
      await page.getByRole('button', { name: /新建配置/ }).click()
      await page
        .locator('#settings-ai')
        .getByRole('button', { name: 'OpenCode Go', exact: true })
        .click()
    },
  },
  'settings-ai-discard': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: 'AI 服务', exact: true }).click()
      await ensureAiList(page)
      await page.locator('.ai-config-row').first().click()
      await page.locator('#ai-config-name').waitFor({ state: 'visible' })
      await page.locator('#ai-config-name').fill('截图 Mock 改动')
      await page.getByRole('button', { name: /返回列表/ }).click()
      await page.locator('.fc-dialog').waitFor({ state: 'visible' })
      await page.waitForTimeout(300)
    },
    async after(page) {
      await page.getByRole('button', { name: '取消', exact: true }).click()
    },
  },
  'settings-ai-image': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: 'AI 服务', exact: true }).click()
      await ensureAiList(page)
      await page.getByRole('button', { name: /新建配置/ }).click()
      await page.locator('#settings-ai').getByRole('button', { name: '生图', exact: true }).click()
      await page.getByLabel('配置名称').fill('生图测试')
      await page.locator('#ai-base-url').fill(mockBaseUrl)
      await page.getByRole('textbox', { name: 'API Key', exact: true }).fill('sk-test-1234567890')
      await page.getByRole('textbox', { name: '默认模型', exact: true }).fill('gpt-image-2')
      await page.getByRole('button', { name: '保存配置', exact: true }).click()
      await page.waitForTimeout(400)
      await page.getByRole('button', { name: '检测连接', exact: true }).click()
      await page.locator('.ai-report').waitFor({ state: 'visible' })
      await page.locator('.ai-report').scrollIntoViewIfNeeded()
      await page.waitForTimeout(300)
    },
    // 新增的配置会留在隔离配置里，截图后删掉，保证场景可重复运行。
    async after(page) {
      await page.getByRole('button', { name: '删除', exact: true }).click()
      await page.getByRole('button', { name: '确认删除', exact: true }).click()
      await page.waitForTimeout(400)
    },
  },
  'servers-add': {
    route: 'servers',
    async run(page) {
      await page.getByRole('button', { name: '添加服务器', exact: true }).first().click()
      await page.getByPlaceholder('例如 NAS').fill('工作室 NAS')
      await page.getByPlaceholder('192.168.1.10').fill('192.168.1.10')
    },
  },
  'servers-private-key': {
    route: 'servers',
    async run(page) {
      await page.getByRole('button', { name: '添加服务器', exact: true }).first().click()
      await page.getByPlaceholder('例如 NAS').fill('私钥登录验证')
      await page.getByRole('button', { name: '私钥', exact: true }).click()
      await page
        .locator('.fc-field')
        .filter({ hasText: '私钥文件' })
        .getByRole('textbox')
        .fill('C:/Users/Administrator/.ssh/id_ed25519')
      await page.locator('.fc-field input[type="password"]').fill('test-passphrase')
      await page.waitForTimeout(300)
    },
  },
  'servers-logs': {
    route: 'servers',
    // 离屏环境连不到真实服务器，只验证日志页签的布局与未连接提示。
    async run(page) {
      await saveServerProfile(page, '日志验证')
      await page.getByRole('tab', { name: '日志', exact: true }).click()
      await page.waitForTimeout(300)
    },
    async after(page) {
      await removeServerProfile(page)
    },
  },
  'servers-overview': {
    route: 'servers',
    // 概览页需要选中一台服务器才可见；状态采集已关闭，不发起真实连接。
    async run(page) {
      await saveServerProfile(page, '概览验证')
      // 同一进程内上一场景可能停在日志页，显式回到概览。
      await page.getByRole('tab', { name: '概览', exact: true }).click()
      await page.waitForTimeout(300)
    },
    async after(page) {
      await removeServerProfile(page)
    },
  },
  'vault-server': {
    route: 'vault',
    async run(page) {
      await page.waitForSelector('.vault-page', { state: 'attached', timeout: 60_000 })
      const quickAdd = page.locator('.vault-quick-add')
      await quickAdd.getByRole('button', { name: '服务器', exact: true }).click()
      await quickAdd.getByLabel('名称', { exact: true }).fill('离屏截图服务器')
      await quickAdd.getByLabel('主机或 IP').fill('10.0.0.8')
      await quickAdd.getByLabel('端口', { exact: true }).fill('22')
      await quickAdd.getByLabel('账号', { exact: true }).fill('root')
      await quickAdd.getByLabel('密码', { exact: true }).fill('vault-shot-pass')
      await quickAdd.getByRole('button', { name: '保存', exact: true }).click()
      await page.waitForTimeout(600)
    },
    // 场景写入隔离配置；结束后删掉条目，保证可重复运行。
    async after(page) {
      await page.getByRole('button', { name: /离屏截图服务器/ }).click()
      await page.getByRole('button', { name: '删除条目', exact: true }).click()
      await page.getByRole('button', { name: '删除', exact: true }).click()
      await page.waitForTimeout(500)
    },
  },
  'vault-edit': {
    route: 'vault',
    async run(page) {
      await page.waitForSelector('.vault-page', { state: 'attached', timeout: 60_000 })
      const quickAdd = page.locator('.vault-quick-add')
      await quickAdd.getByLabel('名称', { exact: true }).fill('离屏截图编辑')
      await quickAdd.getByLabel('账号', { exact: true }).fill('editor')
      await quickAdd.getByLabel('密码', { exact: true }).fill('editor-pass')
      await quickAdd.getByLabel('网址', { exact: true }).fill('https://example.com')
      await quickAdd.getByRole('button', { name: '保存', exact: true }).click()
      await page.waitForTimeout(500)
      await page.getByRole('button', { name: /离屏截图编辑/ }).click()
      await page.getByRole('button', { name: '编辑', exact: true }).click()
      await page.locator('.fc-side-panel').waitFor({ state: 'visible' })
      await page.waitForTimeout(300)
    },
    async after(page) {
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: /离屏截图编辑/ }).click()
      await page.getByRole('button', { name: '删除条目', exact: true }).click()
      await page.getByRole('button', { name: '删除', exact: true }).click()
      await page.waitForTimeout(500)
    },
  },
  'vault-favicon': {
    route: 'vault',
    async run(page) {
      await page.waitForSelector('.vault-page', { state: 'attached', timeout: 60_000 })
      const quickAdd = page.locator('.vault-quick-add')
      await quickAdd.getByLabel('名称', { exact: true }).fill('离屏截图图标')
      await quickAdd.getByLabel('账号', { exact: true }).fill('icon')
      await quickAdd.getByLabel('密码', { exact: true }).fill('icon-pass')
      await quickAdd.getByLabel('网址', { exact: true }).fill(faviconBaseUrl)
      await quickAdd.getByRole('button', { name: '保存', exact: true }).click()
      await page
        .locator('.vault-row-icon img')
        .first()
        .waitFor({ state: 'visible', timeout: 20_000 })
      await page.waitForTimeout(300)
    },
    async after(page) {
      await page.getByRole('button', { name: /离屏截图图标/ }).click()
      await page.getByRole('button', { name: '删除条目', exact: true }).click()
      await page.getByRole('button', { name: '删除', exact: true }).click()
      await page.waitForTimeout(500)
    },
  },
  'vault-multi-select': {
    route: 'vault',
    async run(page) {
      await page.waitForSelector('.vault-page', { state: 'attached', timeout: 60_000 })
      const quickAdd = page.locator('.vault-quick-add')
      for (const name of ['离屏多选一', '离屏多选二']) {
        await quickAdd.getByLabel('名称', { exact: true }).fill(name)
        await quickAdd.getByLabel('账号', { exact: true }).fill(name)
        await quickAdd.getByLabel('密码', { exact: true }).fill('multi-pass')
        await quickAdd.getByRole('button', { name: '保存', exact: true }).click()
        await page.waitForTimeout(400)
      }
      await page.getByRole('button', { name: '多选', exact: true }).click()
      await page.getByRole('button', { name: /离屏多选一/ }).click()
      await page.getByRole('button', { name: /离屏多选二/ }).click()
      await page.getByText('已选 2 条', { exact: true }).waitFor({ state: 'visible' })
      await page.waitForTimeout(300)
    },
    async after(page) {
      await page
        .locator('.vault-select-bar')
        .getByRole('button', { name: '删除', exact: true })
        .click()
      await page
        .getByRole('dialog')
        .getByRole('button', { name: '删除', exact: true })
        .click()
      await page.waitForTimeout(500)
    },
  },
  'vault-groups': {
    route: 'vault',
    async run(page) {
      await page.waitForSelector('.vault-page', { state: 'attached', timeout: 60_000 })
      const quickAdd = page.locator('.vault-quick-add')
      const addServer = async (name, port, protocol, user) => {
        await quickAdd.getByRole('button', { name: '服务器', exact: true }).click()
        await quickAdd.getByLabel('名称', { exact: true }).fill(name)
        await quickAdd.getByLabel('主机或 IP').fill('10.0.0.8')
        await quickAdd.getByLabel('端口', { exact: true }).fill(port)
        await quickAdd.getByRole('button', { name: '协议', exact: true }).click()
        await page.getByRole('option', { name: protocol, exact: true }).click()
        await quickAdd.getByLabel('账号', { exact: true }).fill(user)
        await quickAdd.getByLabel('密码', { exact: true }).fill('group-pass')
        await quickAdd.getByRole('button', { name: '保存', exact: true }).click()
        await page.waitForTimeout(400)
      }
      const suffix = Date.now().toString(36).slice(-4)
      await addServer(`生产服务器 SSH ${suffix}`, '22', 'SSH', 'root')
      await addServer(`生产服务器 MySQL ${suffix}`, '3306', 'MySQL', 'app')
      await page
        .locator('.vault-group')
        .filter({ hasText: '10.0.0.8' })
        .waitFor({ state: 'visible' })
      await page.waitForTimeout(300)
    },
    async after(page) {
      await page.getByRole('button', { name: '多选', exact: true }).click()
      await page
        .getByRole('button', { name: /选择 10.0.0.8 下全部账号/ })
        .click()
      await page
        .locator('.vault-select-bar')
        .getByRole('button', { name: '删除', exact: true })
        .click()
      await page
        .getByRole('dialog')
        .getByRole('button', { name: '删除', exact: true })
        .click()
      await page.waitForTimeout(500)
    },
  },
  'vault-settings': {
    route: 'vault',
    async run(page) {
      await page.waitForSelector('.vault-page', { state: 'attached', timeout: 60_000 })
      await page.getByRole('button', { name: '导入 / 导出', exact: true }).click()
      await page.locator('.vault-settings').waitFor({ state: 'visible' })
      await page.waitForTimeout(400)
    },
    async after(page) {
      await page.keyboard.press('Escape')
    },
  },
  'vault-dark': {
    route: 'vault',
    async run(page) {
      await page.waitForSelector('.vault-page', { state: 'attached', timeout: 60_000 })
      await page.getByRole('button', { name: '切换到深色', exact: true }).click()
    },
    async after(page) {
      await page.evaluate(() => localStorage.removeItem('fangcun-theme'))
      await page.reload()
      await page.waitForSelector('#root > *', { state: 'attached', timeout: 60_000 })
    },
  },
  'network-scan': {
    route: 'network',
    async run(page) {
      await page.getByRole('button', { name: '扫描', exact: true }).click()
      // 扫描结束的标志是底部摘要从提示文案切换为「发现 N 台设备」。
      await page.waitForFunction(
        () => document.querySelector('.network-foot')?.textContent?.includes('发现') === true,
        undefined,
        { timeout: 90_000 },
      )
      await page.waitForTimeout(300)
    },
  },
  'network-ping': {
    route: 'network',
    async run(page) {
      await runPing(page)
      await page.waitForTimeout(300)
    },
  },
  'network-ping-dark': {
    route: 'network',
    async run(page) {
      await page.getByRole('button', { name: '切换到深色', exact: true }).click()
      await runPing(page)
      await page.waitForTimeout(300)
    },
    async after(page) {
      await page.evaluate(() => localStorage.removeItem('fangcun-theme'))
      await page.reload()
      await page.waitForSelector('#root > *', { state: 'attached', timeout: 60_000 })
    },
  },
  'network-dark': {
    route: 'network',
    async run(page) {
      await page.getByRole('button', { name: '切换到深色', exact: true }).click()
    },
    async after(page) {
      await page.evaluate(() => localStorage.removeItem('fangcun-theme'))
      await page.reload()
      await page.waitForSelector('#root > *', { state: 'attached', timeout: 60_000 })
    },
  },
  'devtools-json': {
    route: 'devtools',
    async run(page) {
      await page.getByRole('button', { name: '载入示例', exact: true }).click()
      await page.locator('.json-tree').waitFor({ state: 'visible' })
      await page.waitForTimeout(200)
    },
  },
  'devtools-json-minified': {
    route: 'devtools',
    async run(page) {
      await page
        .getByLabel('JSON 输入')
        .fill('{"name":"fangcun","title":"方寸","enabled":true,"features":[{"id":"servers"}]}')
      // 同时验证排序键与转义开关确实作用到序列化结果。
      await page.getByRole('switch', { name: '排序键' }).click()
      await page.getByRole('switch', { name: '转义非 ASCII' }).click()
      await page.getByRole('button', { name: '压缩', exact: true }).click()
      await page.locator('.json-code.is-wrapped').waitFor({ state: 'visible' })
      await page.waitForTimeout(200)
    },
  },
  'devtools-json-dark': {
    route: 'devtools',
    async run(page) {
      await page.getByLabel('JSON 输入').fill('{"name":"fangcun","features":[{"id":"servers"}]}')
      // 隔离配置可能停在上一次的深色主题，只在浅色时切换。
      const toDark = page.getByRole('button', { name: '切换到深色', exact: true })
      if ((await toDark.count()) > 0) await toDark.click()
      await page.locator('.json-tree').waitFor({ state: 'visible' })
      await page.waitForTimeout(200)
    },
    async after(page) {
      await page.evaluate(() => localStorage.removeItem('fangcun-theme'))
      await page.reload()
      await page.waitForSelector('#root > *', { state: 'attached', timeout: 60_000 })
    },
  },
  'devtools-json-error': {
    route: 'devtools',
    async run(page) {
      await page.getByLabel('JSON 输入').fill('{\n  "name": "fangcun",\n  "enabled":\n}')
      await page.locator('.json-error').waitFor({ state: 'visible' })
      await page.waitForTimeout(200)
    },
  },
  'notes-write': {
    route: 'notes',
    async run(page) {
      await page.getByRole('button', { name: /新建页面/ }).first().click()
      const editor = page.locator('.bn-editor')
      await editor.waitFor({ state: 'visible' })
      await page.getByLabel('页面标题').fill('离屏截图验证')
      await editor.click()
      await page.keyboard.insertText('这是一条由截图脚本输入的测试内容。')
    },
    // 新建页面会留在隔离配置里，截图后删掉，保证场景可重复运行。
    async after(page) {
      // 侧栏每个页面行也有「删除页面」，这里只点编辑区页头的那一个。
      await page.locator('.notes-doc-head').getByRole('button', { name: '删除页面' }).click()
      await page.getByRole('button', { name: '删除', exact: true }).click()
      // 存档有 300ms 防抖，等它落盘再退出，否则删除会在下次启动时复活。
      await page.waitForTimeout(500)
    },
  },
  'workbench-empty': {
    route: 'home',
    async run(page) {
      await resetWorkbench(page)
      await page.locator('.wb-empty-panel').waitFor({ state: 'visible' })
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-library': {
    route: 'home',
    async run(page) {
      await resetWorkbench(page)
      await enterEditMode(page)
      await page.locator('.wb-library').waitFor({ state: 'visible' })
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-edit': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, WORKBENCH_SHOWCASE)
      await enterEditMode(page)
      await page.locator('.wb-widget[data-widget="wallpaper:now-playing"]').hover()
      await page.waitForTimeout(300)
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-trash': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, [
        { key: 'phone:devices', size: '1x1', x: 0, y: 0 },
        { key: 'core:recent', size: '1x1', x: 1, y: 0 },
      ])
      await enterEditMode(page)
      const card = page.locator('.wb-widget[data-widget="phone:devices"]')
      const cardBox = await card.boundingBox()
      if (cardBox === null) throw new Error('找不到要拖动的卡片')
      await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2)
      await page.mouse.down()
      await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y - 40, { steps: 6 })
      const trash = page.locator('.wb-trash')
      await trash.waitFor({ state: 'visible' })
      const trashBox = await trash.boundingBox()
      if (trashBox === null) throw new Error('找不到垃圾箱')
      await page.mouse.move(trashBox.x + trashBox.width / 2, trashBox.y + trashBox.height / 2, {
        steps: 8,
      })
      await page.waitForTimeout(250)
    },
    async after(page) {
      await page.mouse.up()
      await resetWorkbench(page)
    },
  },
  'workbench-min': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, WORKBENCH_SHOWCASE)
      await resizeWindow(page, 1200, 720)
    },
    async after(page) {
      await resizeWindow(page, 1440, 900)
      await resetWorkbench(page)
    },
  },
  'workbench-dark': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, WORKBENCH_SHOWCASE)
      const toggle = page.getByRole('button', { name: /切换到(深色|浅色)/ })
      const label = await toggle.getAttribute('aria-label')
      if (label?.includes('深色') === true) await toggle.click()
    },
    async after(page) {
      const toggle = page.getByRole('button', { name: /切换到(深色|浅色)/ })
      const label = await toggle.getAttribute('aria-label')
      if (label?.includes('浅色') === true) await toggle.click()
      await resetWorkbench(page)
    },
  },
  'workbench-tier-s': tierScenario(1536, 826),
  'workbench-tier-m': tierScenario(1707, 928),
  'workbench-tier-l': tierScenario(1920, 1032),
  'workbench-tier-xl': tierScenario(3840, 2112),
  'workbench-compact': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, [
        { key: 'servers:status', size: '1x1', x: 0, y: 0 },
        { key: 'wallpaper:now-playing', size: '1x1', x: 1, y: 0 },
        { key: 'phone:devices', size: '1x1', x: 2, y: 0 },
        { key: 'core:quick-actions', size: '1x2', x: 0, y: 1 },
        { key: 'core:recent', size: '1x1', x: 2, y: 1 },
      ])
      await page.locator('.wb-widget').first().waitFor({ state: 'visible' })
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-cards': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, [
        { key: 'servers:status', size: '1x2', x: 0, y: 0 },
        { key: 'wallpaper:now-playing', size: '1x1', x: 2, y: 0 },
        { key: 'phone:devices', size: '1x1', x: 0, y: 1 },
        { key: 'core:quick-actions', size: '1x1', x: 1, y: 1 },
        { key: 'core:recent', size: '1x3', x: 0, y: 2 },
      ])
      await page.locator('.wb-widget').first().waitFor({ state: 'visible' })
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-wallpaper-wide': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, [
        { key: 'wallpaper:now-playing', size: '1x2', x: 0, y: 0 },
        { key: 'phone:devices', size: '1x1', x: 2, y: 0 },
        { key: 'core:quick-actions', size: '1x1', x: 0, y: 1 },
        { key: 'servers:status', size: '2x2', x: 1, y: 1 },
        { key: 'core:recent', size: '1x1', x: 0, y: 2 },
      ])
      await page.locator('.wb-widget').first().waitFor({ state: 'visible' })
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-resize': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, [
        { key: 'wallpaper:now-playing', size: '1x2', x: 0, y: 0 },
        { key: 'phone:devices', size: '1x1', x: 2, y: 0 },
        { key: 'core:recent', size: '1x3', x: 0, y: 2 },
      ])
      await enterEditMode(page)
      await page
        .locator('.wb-widget[data-widget="wallpaper:now-playing"] .wb-widget-keyboard')
        .focus()
      await page.keyboard.press('Alt+Shift+ArrowRight')
      await waitForWorkbenchItem(page, 'wallpaper:now-playing', '2x2')
      await page
        .locator('.wb-widget[data-widget="wallpaper:now-playing"][data-size="2x2"]')
        .waitFor({ state: 'attached' })
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-move': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, [
        { key: 'phone:devices', size: '1x1', x: 0, y: 0 },
        { key: 'core:recent', size: '1x1', x: 1, y: 0 },
      ])
      await enterEditMode(page)
      const source = page.locator('.wb-widget[data-widget="phone:devices"]')
      const sourceBox = await source.boundingBox()
      const target = page.locator('.wb-widget[data-widget="core:recent"]')
      const targetBox = await target.boundingBox()
      if (sourceBox === null || targetBox === null) throw new Error('找不到卡片')
      await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2)
      await page.mouse.down()
      await page.mouse.move(
        targetBox.x + targetBox.width / 2,
        targetBox.y + targetBox.height / 2,
        { steps: 12 },
      )
      await page.mouse.up()
      await page.waitForTimeout(500)
      const phoneBox = await page.locator('.wb-widget[data-widget="phone:devices"]').boundingBox()
      const recentBox = await page.locator('.wb-widget[data-widget="core:recent"]').boundingBox()
      if (phoneBox === null || recentBox === null || phoneBox.x < recentBox.x) {
        throw new Error('同尺寸卡片没有交换位置')
      }
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-library-resize': {
    route: 'home',
    async run(page) {
      await seedWorkbench(page, [
        { key: 'wallpaper:now-playing', size: '1x2', x: 0, y: 0 },
        { key: 'phone:devices', size: '1x1', x: 2, y: 0 },
        { key: 'core:recent', size: '1x3', x: 0, y: 2 },
      ])
      await enterEditMode(page)
      await page.getByRole('button', { name: '卡片库', exact: true }).click()
      await page.locator('.wb-library').waitFor({ state: 'visible' })
      await page.getByRole('button', { name: /正在播放，2×2/ }).click()
      await waitForWorkbenchItem(page, 'wallpaper:now-playing', '2x2')
      await page.getByRole('button', { name: '关闭卡片库' }).click()
      await page.waitForTimeout(300)
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'workbench-drag': {
    route: 'home',
    async run(page) {
      await resetWorkbench(page)
      await enterEditMode(page)
      await page.locator('.wb-library').waitFor({ state: 'visible' })
      const row = page.getByRole('button', { name: /正在播放，1×2/ }).first()
      const rowBox = await row.boundingBox()
      const gridBox = await page.locator('.wb-grid').boundingBox()
      if (rowBox === null || gridBox === null) throw new Error('找不到卡片库或九宫格')
      const gap = 14
      const cellW = (gridBox.width - gap * 2) / 3
      const cellH = (gridBox.height - gap * 2) / 3
      await page.mouse.move(rowBox.x + 24, rowBox.y + rowBox.height / 2)
      await page.mouse.down()
      await page.mouse.move(rowBox.x + 44, rowBox.y + rowBox.height / 2, { steps: 4 })
      await page.mouse.move(gridBox.x + cellW / 2, gridBox.y + cellH / 2, { steps: 12 })
      await page.mouse.up()
      await page
        .locator('.wb-widget[data-widget="wallpaper:now-playing"]')
        .waitFor({ state: 'visible' })
    },
    async after(page) {
      await resetWorkbench(page)
    },
  },
  'imagegen-generate': {
    route: 'imagegen',
    async run(page) {
      await generateMockImage(page)
    },
    async after(page) {
      await resetImagegenScenario(page)
    },
  },
  'imagegen-preview': {
    route: 'imagegen',
    async run(page) {
      await generateMockImage(page)
      await page.locator('.imagegen-result-thumb').first().click()
      await page.locator('.imagegen-lightbox').waitFor({ state: 'visible' })
      await page.waitForTimeout(400)
    },
    async after(page) {
      await resetImagegenScenario(page)
    },
  },
  'imagegen-reference': {
    route: 'imagegen',
    async run(page) {
      await page
        .getByLabel('上传参考图')
        .setInputFiles(join(desktopDir, 'resources', 'branding', 'fangcun.png'))
      await page.locator('.imagegen-reference img').first().waitFor({ state: 'visible' })
      await generateMockImage(page)
    },
    async after(page) {
      await resetImagegenScenario(page)
    },
  },
  'imagegen-reuse': {
    route: 'imagegen',
    async run(page) {
      await page
        .getByLabel('上传参考图')
        .setInputFiles(join(desktopDir, 'resources', 'branding', 'fangcun.png'))
      await page.locator('.imagegen-reference img').first().waitFor({ state: 'visible' })
      await generateMockImage(page)
      // 先清空当前参考图，再从历史复用，验证配置与参考图确实来自落盘记录。
      const removeButtons = page.locator('.imagegen-reference-remove')
      while ((await removeButtons.count()) > 0) await removeButtons.first().click()
      await page.waitForFunction(
        () => document.querySelectorAll('.imagegen-reference-remove').length === 0,
      )
      await page.getByRole('button', { name: '复用参数', exact: true }).click()
      await page
        .locator('.imagegen-reference img')
        .first()
        .waitFor({ state: 'visible', timeout: 10_000 })
      await page.waitForFunction(() => {
        const prompt = document.querySelector('#imagegen-prompt')
        return prompt instanceof HTMLTextAreaElement && prompt.value.includes('江南小巷')
      })
      await page.waitForTimeout(400)
    },
    async after(page) {
      await resetImagegenScenario(page)
    },
  },
  'imagegen-params': {
    route: 'imagegen',
    async run(page) {
      await page.locator('.imagegen-composer-scroll').evaluate((element) => {
        const target = element.querySelector('.imagegen-choice-grid')
        if (target === null) return
        const offset = target.getBoundingClientRect().top - element.getBoundingClientRect().top
        element.scrollTop += offset - 8
      })
      await page.waitForTimeout(300)
    },
  },
  'imagegen-count3': {
    route: 'imagegen',
    async run(page) {
      await page.getByRole('button', { name: '3 张', exact: true }).click()
      await generateMockImage(page)
      await page.waitForFunction(
        () => document.querySelectorAll('.imagegen-result-thumb').length === 3,
        undefined,
        { timeout: 30_000 },
      )
      await page.waitForTimeout(500)
    },
    async after(page) {
      await resetImagegenScenario(page)
    },
  },
  'imagegen-model': {
    route: 'imagegen',
    async run(page) {
      await page.getByRole('button', { name: '模型', exact: true }).click()
      await page.locator('.fc-select-popover').waitFor({ state: 'visible' })
      await page.waitForTimeout(300)
    },
    async after(page) {
      await page.keyboard.press('Escape')
    },
  },
  // 功能包面板的刷新按钮带图标，单独验证设置页里的这一块。
  'settings-kernel': {
    route: 'settings',
    async run(page) {
      await page.getByRole('button', { name: '功能包', exact: true }).click()
      await page.locator('.kernel-list').waitFor({ state: 'visible', timeout: 30_000 })
      await page.waitForTimeout(400)
    },
  },
  // 快传设置面板里的「选择目录」按钮。
  'transfer-settings': {
    route: 'transfer',
    async run(page) {
      await page.getByRole('main').getByRole('button', { name: '设置', exact: true }).click()
      await page.locator('.transfer-settings').waitFor({ state: 'visible' })
      await page.waitForTimeout(300)
    },
    async after(page) {
      await page.keyboard.press('Escape')
    },
  },
  // 未连接设备时打开连接诊断，验证面板底部操作按钮的图标。
  'phone-diagnostics': {
    route: 'phone',
    async run(page) {
      await page.getByRole('button', { name: '连接诊断', exact: true }).click()
      await page.locator('.phone-diag-foot').waitFor({ state: 'visible', timeout: 30_000 })
      await page.waitForTimeout(400)
    },
  },
  // mock 服务不实现对话接口，AI 总结会进入错误态，正好验证弹窗里的重试按钮。
  'notes-ai-error': {
    route: 'notes',
    async run(page) {
      await page.getByRole('button', { name: /新建页面/ }).first().click()
      const editor = page.locator('.bn-editor')
      await editor.waitFor({ state: 'visible' })
      await page.getByLabel('页面标题').fill('AI 总结按钮验证')
      await editor.click()
      await page.keyboard.insertText('这是一条用于验证 AI 总结弹窗按钮的测试内容。')
      await page.locator('.notes-doc-head').getByRole('button', { name: /AI 总结/ }).click()
      await page.locator('.notes-ai-error').waitFor({ state: 'visible', timeout: 30_000 })
    },
    async after(page) {
      await page.keyboard.press('Escape')
      await page.locator('.notes-doc-head').getByRole('button', { name: '删除页面' }).click()
      await page.getByRole('button', { name: '删除', exact: true }).click()
      await page.waitForTimeout(500)
    },
  },
}

const targets = process.argv.slice(2)
if (targets.length === 0) targets.push('home')

const mainEntry = join(desktopDir, 'out', 'main', 'index.js')
if (!existsSync(mainEntry)) {
  console.error('[screenshot] 找不到构建产物，请先运行 pnpm build')
  process.exit(1)
}

// 默认固定目录便于复用；并发跑多个截图时可传 FANGCUN_SCREENSHOT_PROFILE 避免单实例锁冲突。
// LOCALAPPDATA 必须是绝对路径，这里把相对值的基准固定为仓库根目录。
const profileOverride = process.env.FANGCUN_SCREENSHOT_PROFILE
const profileDir =
  profileOverride === undefined || profileOverride.trim() === ''
    ? join(rootDir, 'artifacts', 'screenshot-profile')
    : resolve(rootDir, profileOverride)
const shotsDir = join(rootDir, 'artifacts', 'screenshots')
await mkdir(profileDir, { recursive: true })
await mkdir(shotsDir, { recursive: true })

// 阅读器场景用的本地目录：文档藏在两级子目录里，验证打开时左侧树会自动展开并选中。
const readerFixtureRoot = join(profileDir, 'reader-fixture')
const readerFixtureFile = join(readerFixtureRoot, 'notes', 'guide', 'start.md')
const readerFixtureText = join(readerFixtureRoot, 'notes', 'guide', 'app.log')
const readerFixturePdf = join(readerFixtureRoot, 'notes', 'guide', 'guide.pdf')
await mkdir(join(readerFixtureRoot, 'notes', 'guide'), { recursive: true })
await writeFile(
  join(readerFixtureRoot, 'notes', 'readme.md'),
  '# 阅读器目录\n\n这里是根目录下的说明文档。\n',
)
await writeFile(
  readerFixtureFile,
  `# 快速开始

阅读器打开文档时，左侧项目树会同步展开并选中当前文件。窗口越宽，正文栏会按可用宽度分档放宽，阅读长文档时不再被固定在窄栏里；收起左侧目录后，正文也会跟着使用多出来的空间。

## 版本归属示例

| # | 事项 | 现状 | 0.1.0 | 目标版本 |
| - | ---- | ---- | ----- | -------- |
| 1 | 工作台卡片 | 三张功能卡 + 两张核心卡已有尺寸变体，但没有统一的卡片视觉规范，不同卡片的层级与留白不一致 | 不做 | 0.2.0 |
| 2 | 局域网快传 | M1 已实现本机 HTTP + 手机网页、分片续传与 Range，单文件上限 4 GiB；接收端确认取消尚未实现 | 不做 | 0.3.0 |

正文段落继续说明：纯文本以等宽字体展示，长行会自动折行，宽屏下允许比 Markdown 正文更宽的栏宽，日志与代码类内容因此更容易横向对齐。
`,
)
await writeFile(
  readerFixtureText,
  [
    '2026-12-03 09:12:04 INFO  reader.wide    正文栏宽按可用宽度分档，纯文本在宽屏下可以使用更宽的阅读宽度；这一行刻意写长一些，用于观察折行位置。',
    '2026-12-03 09:12:05 INFO  reader.table   Markdown 表格的短列不应被长文本挤到逐字换行，最小宽度与表头不换行共同保证这一点。',
    '2026-12-03 09:12:06 INFO  reader.popout  独立小窗最大化后同样按自己的宽度放宽正文。',
  ].join('\n'),
)
// 最小合法 PDF（单页测试文字），用于验证阅读器宽屏下的 PDF 视图。
await writeFile(readerFixturePdf, buildFixturePdf())

// 生图场景使用本地 mock OpenAI 接口，截图不依赖真实付费服务与网络。
const mockImage = await readFile(join(desktopDir, 'resources', 'branding', 'fangcun.png'))
// favicon 必须小于服务端 512 KiB 上限；用 1×1 PNG，不拿品牌大图。
const mockFavicon = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1ZkAAAAASUVORK5CYII=',
  'base64',
)
const mockServer = createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/favicon.ico') {
    response.writeHead(200, { 'Content-Type': 'image/png' })
    response.end(mockFavicon)
    return
  }
  if (request.method === 'GET' && request.url === '/') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end('<!doctype html><title>方寸图标场景</title><p>favicon mock</p>')
    return
  }
  if (request.method === 'GET' && request.url === '/v1/models') {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ data: [{ id: 'mock-image' }] }))
    return
  }
  if (
    request.method === 'POST' &&
    (request.url === '/v1/images/generations' || request.url === '/v1/images/edits')
  ) {
    request.resume()
    request.on('end', () => {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          model: 'mock-image',
          data: [
            {
              b64_json: mockImage.toString('base64'),
              revised_prompt: '方寸截图用的本地 mock 图片',
            },
          ],
        }),
      )
    })
    return
  }
  response.writeHead(404)
  response.end()
})
await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve))
const mockAddress = mockServer.address()
const mockPort = typeof mockAddress === 'object' && mockAddress !== null ? mockAddress.port : 0
mockBaseUrl = `http://127.0.0.1:${mockPort}/v1`
const faviconBaseUrl = `http://127.0.0.1:${mockPort}/`

const profileConfigDir = join(profileDir, 'PersonalToolbox')
const imagegenOutputDir = join(profileDir, 'imagegen-output')
const imagegenConfigFile = join(profileConfigDir, 'imagegen.local.json')
const imagegenHistoryFile = join(profileConfigDir, 'imagegen.history.json')
const imagegenConfigSeed = {
  AiConfigId: '',
  Model: 'gpt-image-1',
  Size: '1024x1024',
  Quality: 'medium',
  Background: false,
  Align16: true,
  Count: 1,
  SaveDir: imagegenOutputDir,
  PromptHistory: [],
}
const mockTimestamp = new Date().toISOString()
await mkdir(profileConfigDir, { recursive: true })
await rm(imagegenHistoryFile, { force: true })
await rm(imagegenOutputDir, { recursive: true, force: true })
await mkdir(imagegenOutputDir, { recursive: true })
await writeFile(
  join(profileConfigDir, 'ai.local.json'),
  `${JSON.stringify(
    {
      Configs: [
        {
          Id: 'screenshot-mock',
          Preset: 'custom',
          Purpose: 'chat',
          Name: '截图 Mock',
          BaseUrl: `http://127.0.0.1:${mockPort}/v1`,
          ModelsUrl: `http://127.0.0.1:${mockPort}/v1/models`,
          ApiKey: 'sk-screenshot',
          Model: 'mock-chat',
          Models: ['mock-chat', 'gpt-6.2-sol', 'claude-haiku-5-5', 'deepseek-v4.1-flash'],
          ModelsFetchedAt: mockTimestamp,
          UpdatedAt: mockTimestamp,
        },
        {
          Id: 'screenshot-image',
          Preset: 'custom',
          Purpose: 'image',
          Name: '截图生图',
          BaseUrl: `http://127.0.0.1:${mockPort}/v1`,
          ModelsUrl: `http://127.0.0.1:${mockPort}/v1/models`,
          ApiKey: 'sk-screenshot',
          Model: 'mock-image',
          Models: [
            'mock-image',
            'gpt-image-2-free',
            'gpt-image-2.5-free',
            'gpt-image-2.6-free',
            'Seedream 5.0',
          ],
          ModelsFetchedAt: mockTimestamp,
          UpdatedAt: mockTimestamp,
        },
      ],
      ActiveId: 'screenshot-mock',
    },
    null,
    2,
  )}\n`,
)
await writeFile(imagegenConfigFile, `${JSON.stringify(imagegenConfigSeed, null, 2)}\n`)

/** 生图场景结束：清空历史与图片并恢复种子配置，重载让页面回到干净状态。 */
async function resetImagegenScenario(page) {
  // 大图预览会盖住左侧记录，先按 Esc 关闭，否则删除按钮点不到。
  if ((await page.locator('.imagegen-lightbox').count()) > 0) {
    await page.keyboard.press('Escape')
    await page.locator('.imagegen-lightbox').waitFor({ state: 'detached' })
  }
  // 历史在主进程内存里；只删文件不重启进程时，页面重载仍会读到旧记录。先通过界面删空。
  if ((await page.locator('.imagegen-history-item').count()) > 0) {
    await page.getByRole('button', { name: '全选', exact: true }).click()
    await page.getByRole('button', { name: '删除', exact: true }).click()
    // 等列表真正清空再重载，避免删除 IPC 尚未落盘时页面又读到旧历史。
    await page.waitForFunction(
      () => document.querySelectorAll('.imagegen-history-item').length === 0,
      undefined,
      { timeout: 10_000 },
    )
  }
  await rm(imagegenHistoryFile, { force: true })
  await rm(imagegenOutputDir, { recursive: true, force: true })
  await mkdir(imagegenOutputDir, { recursive: true })
  await writeFile(imagegenConfigFile, `${JSON.stringify(imagegenConfigSeed, null, 2)}\n`)
  await page.reload()
  await page.waitForSelector('#root > *', { state: 'attached', timeout: 60_000 })
  await page.waitForTimeout(400)
}

/** 填提示词并等待 mock 图片出现在画廊里。 */
async function generateMockImage(page) {
  await page
    .getByRole('textbox', { name: /提示词/ })
    .fill('雨后清晨的江南小巷，青石板反光，一只橘猫蹲在屋檐下，电影感光线')
  await page.getByRole('button', { name: '开始生成', exact: true }).click()
  await page.locator('.imagegen-result-thumb').first().waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(500)
}

// LOCALAPPDATA 指向独立目录：单实例锁、配置、日志都不会碰到本机正在使用的应用。
// 不传 executablePath，Playwright 才会注入自己的主进程 loader；传了就只剩调试端口。
const app = await electron.launch({
  args: [desktopDir],
  cwd: rootDir,
  env: { ...process.env, LOCALAPPDATA: profileDir, FANGCUN_CAPTURE: '1' },
  timeout: 60_000,
})

try {
  const page = await app.firstWindow({ timeout: 60_000 })

  // 截图模式要求窗口全程不可见；构建产物过旧时窗口会真的显示出来，这里直接中止。
  const visibleWindows = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().filter((window) => window.isVisible()).length,
  )
  if (visibleWindows > 0) {
    throw new Error('截图模式未生效：窗口处于可见状态，请先重新运行 pnpm build')
  }

  // 等 React 挂载完成，再开始导航与截图。
  await page.waitForSelector('#root > *', { state: 'attached', timeout: 60_000 })
  await page.waitForTimeout(800)

  const navigate = async (route) => {
    await app.evaluate(
      ({ BrowserWindow }, [channel, target]) => {
        const window = BrowserWindow.getAllWindows()[0]
        if (!window) throw new Error('主窗口未创建')
        window.webContents.send(channel, target)
      },
      [NAVIGATE_CHANNEL, route],
    )
    await page.waitForTimeout(700)
  }

  for (const target of targets) {
    const scenario = scenarios[target]
    await navigate(scenario?.route ?? target)
    if (scenario) await scenario.run(page)
    await page.waitForTimeout(700)
    const file = join(shotsDir, `${target.replace(/[^\w.-]+/g, '_')}.png`)
    // 隐藏窗口不产出屏幕表面；主进程的离屏渲染持续出新帧，直接取最新一帧。
    const png = scenario?.capture
      ? await scenario.capture(app, page)
      : await app.evaluate(() => {
          const capture = globalThis.__fangcunCaptureFrame
          return typeof capture === 'function' ? capture() : null
        })
    if (png === null) throw new Error('截图帧尚未就绪，请确认已重新运行 pnpm build')
    await writeFile(file, Buffer.from(png, 'base64'))
    console.log(`[screenshot] ${target} -> ${file}`)
    if (scenario?.after) await scenario.after(page)
  }
} finally {
  await app.close()
  await new Promise((resolve) => mockServer.close(resolve))
}
