#!/usr/bin/env node
/**
 * 离屏截图验证（仅开发态）：
 *   pnpm build && pnpm screenshot <页面|场景>...
 *   页面：home | settings | servers | phone | transfer | wallpaper | notes | reader
 *   场景：settings-dark（点击切换深色）| servers-add（点击并填写服务器表单）|
 *         notes-write（新建页面、填标题并输入正文）
 *
 * 用 Playwright 驱动仓库里已有的 Electron 二进制，主窗口按 FANGCUN_CAPTURE 模式全程不显示，
 * 不进任务栏、不进切换器、不抢焦点；画面由主进程 capturePage 取，应用状态写到
 * artifacts/screenshot-profile，截图落到 artifacts/screenshots。
 */
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

// 末尾反斜杠会在 Playwright 以 shell 方式拼接命令行时转义掉引号，必须去掉。
const desktopDir = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]+$/, '')
const rootDir = fileURLToPath(new URL('../../..', import.meta.url))

// 与 shared/contracts/src/channels.ts 的 navigate 一致；脚本无法 import TS 源码，只能写字面量。
const NAVIGATE_CHANNEL = 'app:navigate'

// 点击 / 输入类场景：先导航到 route，执行 run，截图后再执行 after 清理副作用。
const scenarios = {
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
  'servers-add': {
    route: 'servers',
    async run(page) {
      await page.getByRole('button', { name: '添加服务器', exact: true }).first().click()
      await page.getByPlaceholder('例如 NAS').fill('工作室 NAS')
      await page.getByPlaceholder('192.168.1.10').fill('192.168.1.10')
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
}

const targets = process.argv.slice(2)
if (targets.length === 0) targets.push('home')

const mainEntry = join(desktopDir, 'out', 'main', 'index.js')
if (!existsSync(mainEntry)) {
  console.error('[screenshot] 找不到构建产物，请先运行 pnpm build')
  process.exit(1)
}

const profileDir = join(rootDir, 'artifacts', 'screenshot-profile')
const shotsDir = join(rootDir, 'artifacts', 'screenshots')
await mkdir(profileDir, { recursive: true })
await mkdir(shotsDir, { recursive: true })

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
    const png = await app.evaluate(() => {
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
}
