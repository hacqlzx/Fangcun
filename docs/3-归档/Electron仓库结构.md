# Electron 仓库结构（pnpm monorepo）

> **2026-11-26 注：本文部分内容已落后于实现。** 当前原生 helper 是 C#（不是 Rust），SMTC 走 PowerShell sidecar，渲染入口是四个（新增 `phone-audio`），功能包增加了 `fangcun` 清单与 `./plugin` 入口，`src/ui/components/`、`check:layers`、`test:e2e`、`build:native` 仍是待做项。最新结构见[插件化与按需打包设计](../1-方案与调研/0-总览/0-4-插件化与按需打包设计.md)；本文保留为最初的分层与包边界设计依据。

更新：2026-11-24。本文定义重写后的仓库如何用 pnpm workspace 管理、有哪些子项目、谁可以依赖谁。仓库根目录为 `D:\Code\Projects\Fangcun`，与旧仓库 `PersonalToolbox` 平级。只定结构，不含实现代码；具体功能方案见[Electron 重构计划](Electron重构计划.md)。

## 1 总览

一个 Electron 应用 + 九个内部包 + 一个 Rust crate。沿用现有仓库词汇（`apps/`、`features/`、`shared/`），不新造 `packages/` 目录，减少评审摩擦。

```text
apps/
  desktop/                  Electron 壳：main、preload、三个渲染入口、窗口与托盘
features/
  wallpaper/                音乐壁纸：service + 设置页 + 桌面渲染根
  phone/                    手机控制：service + 工具页 + 投屏窗根
  files/                    文件存储：service + 工具页
  pi/                       树莓派：service + 工具页
shared/
  contracts/                IPC 契约与 DTO（zod），唯一真源
  ipc/                      类型化 invoke/handle、事件总线、MessagePort、preload 桥
  platform/                 主进程基础设施：路径、原子 JSON、safeStorage、日志、helper 客户端
  ui/                       设计令牌、基础控件、AnimatedReveal、Toast、页头
native/
  helper/                   Rust crate：SMTC、WorkerW、DPAPI 迁移（不属 pnpm workspace）
tests/
  e2e/                      Playwright 端到端
tools/                      图标与打包脚本（不单独成包）
docs/ artifacts/ dist/      与原仓库一致
```

## 2 工作区定义

### 2.1 `pnpm-workspace.yaml`

```yaml
packages:
  - apps/*
  - features/*
  - shared/*
  - tests/*

catalog:
  electron: 45.4.1
  electron-vite: ^6.0.0
  electron-builder: ^26.18.0
  vite: ^8.3.8
  react: ^19.3.1
  react-dom: ^19.3.1
  typescript: ^7.0.2
  zod: ^4.6.7
  vitest: ^5.1.1
  '@biomejs/biome': ^2.6.9
  # 后续功能包按需追加：@yume-chan/adb、ssh2、iconv-lite、tailwindcss 等

# pnpm 12 只从 .npmrc 读 registry / 代理 / TLS；布局类设置必须写在这里。
nodeLinker: hoisted
saveExact: true
strictPeerDependencies: false

# 依赖安装脚本必须显式批准，默认全部拒跑。
allowBuilds:
  electron: true
  electron-winstaller: true
  sharp: true
  esbuild: true
```

- **catalog 是版本唯一真源**：任何包写 `"electron": "catalog:"`，禁止各包各写版本。
- **`allowBuilds` 是 pnpm 11+ 的名字**：`onlyBuiltDependencies` / `neverBuiltDependencies` 那套已废弃。漏写 electron 会表现为「装完了但没有二进制」，且 `strictDepBuilds` 默认 `true`，未批准的构建脚本会让安装直接失败。
- **布局类设置不能在 `.npmrc` 里配**：pnpm 12 只从 `.npmrc` 读 registry、代理、TLS、认证，`nodeLinker` / `saveExact` 写在那里会被静默忽略。
- `minimumReleaseAgeExclude` 由 pnpm 自动维护，不要手工删。
- `native/helper` 不进 workspace：Cargo 有自己的锁文件，混进 pnpm 只会带来无意义的 `package.json`。

### 2.2 根 `package.json`

```json
{
  "name": "fangcun",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@12.14.0",
  "engines": { "node": ">=22" },
  "scripts": {
    "dev": "pnpm --filter @fangcun/desktop dev",
    "build": "pnpm --filter @fangcun/desktop build",
    "package": "pnpm --filter @fangcun/desktop package",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "lint": "biome check .",
    "format": "biome format --write .",
    "test": "vitest run --passWithNoTests"
  }
}
```

- 根版本号就是产品版本号；所有内部包 `"version": "0.0.0"`、`"private": true`、互相用 `"workspace:*"`。
- 不引 changesets：不对外发布，版本靠根 `package.json` 一处。
- **Electron 44+ 已移除 `postinstall`**，改由 `install-electron` 显式触发。因此 `apps/desktop` 必须自带 `"postinstall": "install-electron"`，否则 `node_modules/electron/dist` 永远是空的。

### 2.3 `.npmrc`

```ini
# pnpm 12 只从 .npmrc 读 registry / 代理 / TLS / 认证；其余设置见 pnpm-workspace.yaml。
registry=https://registry.npmmirror.com/

proxy=http://127.0.0.1:7897
https-proxy=http://127.0.0.1:7897
noproxy=localhost,127.0.0.1,::1

electron_mirror=https://npmmirror.com/mirrors/electron/
```

`nodeLinker: hoisted` 是为了 electron-builder：它按目录树收集依赖，pnpm 默认的符号链接布局常导致打包漏文件或 asar 里出现断链。若后续要严格隔离，可改回默认并用 `pnpm deploy`（见 §7.2）。


## 3 子项目清单

| 包名 | 路径 | 运行面 | 职责 | 对外入口 |
|---|---|---|---|---|
| `@fangcun/desktop` | `apps/desktop` | main + preload + renderer | 生命周期、窗口池、托盘、目录与路由、三份 HTML 入口 | 不导出，直接产出 |
| `@fangcun/contracts` | `shared/contracts` | 纯 TS | 通道名、参数与返回值、事件、错误码、DTO | `.`（按功能分子文件） |
| `@fangcun/ipc` | `shared/ipc` | main / renderer | `handle`/`invoke` 封装、事件订阅、MessagePort 双向通道、preload 桥工厂 | `./main`、`./renderer` |
| `@fangcun/platform` | `shared/platform` | main | 路径与配置读写、原子 JSON、`safeStorage` 封装、日志、子进程（adb/hdc/helper）管理 | `.` |
| `@fangcun/ui` | `shared/ui` | renderer | 令牌（CSS 变量）、按钮/输入/开关/表格/侧面板、AnimatedReveal、Toast、页头 | `.`、`./styles.css` |
| `@fangcun/wallpaper` | `features/wallpaper` | main + renderer | SMTC 桥、QQ 歌词与封面、QRC 解密、缓存；设置页；桌面渲染根 | `./main`、`./ui`、`./window` |
| `@fangcun/phone` | `features/phone` | main + renderer | ADB/HDC 发现、scrcpy 会话、画质档位、清理；工具页；投屏窗根 | `./main`、`./ui`、`./window` |
| `@fangcun/files` | `features/files` | main + renderer | SFTP、路径校验、传输、文本预览；工具页 | `./main`、`./ui` |
| `@fangcun/pi` | `features/pi` | main + renderer | 状态轮询、错误分类、连接设置；工具页 | `./main`、`./ui` |
| `@fangcun/e2e` | `tests/e2e` | node | Playwright 用例与截图基线 | 不导出 |
| `fangcun-native` | `native/helper` | 独立 exe | SMTC 订阅、WorkerW 挂载、DPAPI 迁移 | CLI + stdio JSONL |

约定：

- 功能包按**运行面**分入口，不按技术分层建包。`./main` 只能被主进程引入，`./ui` 只能被渲染进程引入，靠 §4 的规则强制。
- 一个功能一个包，不拆成 `-service` / `-ui` 两个包：包数翻倍换来的是更碎的依赖声明，而边界用规则就能守住。
- 只有壁纸和手机有 `./window`：它们各自需要一个独立 BrowserWindow 的渲染根。

## 4 依赖边界

### 4.1 允许的依赖

```text
@fangcun/desktop
  ├─ @fangcun/ui            (renderer)
  ├─ @fangcun/ipc           (main / renderer)
  ├─ @fangcun/platform      (main)
  ├─ @fangcun/contracts
  └─ @fangcun/{wallpaper,phone,files,pi}
        ├─ ./ui     → @fangcun/ui、@fangcun/ipc、@fangcun/contracts
        └─ ./main   → @fangcun/platform、@fangcun/contracts
```

### 4.2 禁止的依赖

| 规则 | 原因 |
|---|---|
| 功能包之间互相引用 | 功能独立性；跨功能协作走 `desktop` 编排 |
| 渲染侧（`./ui`、`./window`、`@fangcun/ui`）引用 `@fangcun/platform` | 会把 `node:` 内置模块带进打包产物 |
| 主进程引用 `@fangcun/ui` | 同上，反方向 |
| `@fangcun/contracts` 引用除 zod 之外的任何包 | 契约必须两端可载入 |
| `@fangcun/*` 出现在 `dependencies` 里 | 见 §6.2，内部包必须能被 Vite 打进产物 |
| 任何人 import `native/helper` 的源码 | 只能通过 `@fangcun/platform` 启动子进程 |

### 4.3 强制手段

`.dependency-cruiser.cjs` 里落成规则，`pnpm check:layers` 在 `verify` 与提交前跑：

```js
forbidden: [
  { name: 'no-cross-feature',
    from: { path: '^features/([^/]+)/' },
    to:   { path: '^features/(?!$1)' } },
  { name: 'renderer-no-platform',
    from: { path: '^(features/[^/]+/src/(ui|window)|shared/ui)/' },
    to:   { path: '^shared/platform/' } },
  { name: 'main-no-ui',
    from: { path: '^(apps/desktop/src/main|features/[^/]+/src/main|shared/platform)/' },
    to:   { path: '^(shared/ui|features/[^/]+/src/(ui|window))/' } },
  { name: 'contracts-pure',
    from: { path: '^shared/contracts/' },
    to:   { pathNot: '^(node_modules/zod|shared/contracts/)' } }
]
```

补一条运行期断言：`vite` 渲染构建完成后检查产物里不含 `require("node:` 与 `ssh2` / `electron` 字样，作为打包前的最后一道闸。

## 5 包内约定

### 5.1 `package.json`（以文件存储为例）

```json
{
  "name": "@fangcun/files",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    "./main": "./src/main/index.ts",
    "./ui": "./src/ui/index.ts"
  },
  "devDependencies": {
    "@fangcun/contracts": "workspace:*",
    "@fangcun/platform": "workspace:*",
    "@fangcun/ui": "workspace:*",
    "@fangcun/ipc": "workspace:*",
    "ssh2": "catalog:",
    "iconv-lite": "catalog:"
  }
}
```

- **内部包一律 `devDependencies`**，即使运行期真的需要：electron-vite 的 `externalizeDepsPlugin` 会把 `dependencies` 外置成 `require`，而内部包是无构建产物的 TS 源码，被外置后运行期必然找不到模块。
- `exports` 直接指向 `.ts`：这些包不产出 `dist`，由 Vite 在打包时编译。
- 不加 `main` / `types` 字段，只留 `exports`，避免新旧两套解析规则打架。

### 5.2 目录形态

```text
features/files/
  src/main/index.ts          会话、传输、错误映射
  src/main/__tests__/        
  src/ui/index.tsx           工具页导出
  src/ui/components/         
  src/shared/                仅本功能使用的常量与纯函数
```

`src/shared` 是功能内部共享，不对外导出；跨功能共享一律上提到 `shared/contracts`。

### 5.3 TypeScript

- 单一根 `tsconfig.json`，`moduleResolution: "bundler"`、`strict`、`verbatimModuleSyntax`、`noUncheckedIndexedAccess`。
- **不用 `paths` 映射内部包**，靠 pnpm 的 `node_modules` 符号链接真实解析。这样 `tsc`、Vite、dependency-cruiser 看到的是同一套路径，不会出现「编辑器能跳、打包找不到」。
- 不用 project references：源码直引，`tsc --noEmit` 一次过全仓，省掉 composite 与增量构建的维护成本。

## 6 构建与运行

### 6.1 开发

`pnpm dev` → `electron-vite dev`：主进程与 preload 各自 watch，渲染侧走 Vite HMR。内部包因为被直接打包，改任何 `features/*/src` 都会触发对应构建，无需单独起 watch 进程。

### 6.2 为什么要显式管住 externalize

electron-vite 默认把 `dependencies` 外置。`ssh2`、`iconv-lite` 这类真·外部依赖留在 `dependencies` 是对的（它们要进 `node_modules` 才能运行），而内部包必须在 `devDependencies`。两者混在一张表里最容易出错，因此约定：**`dependencies` 只放需要随包分发的第三方运行库，内部包一律 `devDependencies`**。

### 6.3 渲染入口

`apps/desktop` 只放三个 HTML 壳与窗口装配，页面内容全部来自功能包：

| 入口 | 文件 | 挂载内容 | 窗口 |
|---|---|---|---|
| 主窗 | `index.html` | 桌面壳路由 + `@fangcun/*/ui` | 基准 1440×900，按工作区留 40px 自适应，最小 860×600 |
| 壁纸 | `wallpaper.html` | `@fangcun/wallpaper/window` | 无边框、不聚焦、不进任务栏 |
| 投屏 | `mirror.html` | `@fangcun/phone/window` | 无边框、可置顶、按视频宽高比 |

`electron.vite.config.ts` 的 `renderer.build.rollupOptions.input` 显式列这三项；新增窗口时三处同时改（HTML、input、窗口装配），不允许隐式 glob。

### 6.4 命令

| 命令 | 作用 | 状态 |
|---|---|---|
| `pnpm dev` | 开发态启动，主窗 + HMR | 可用 |
| `pnpm build` | 构建到 `apps/desktop/out` | 可用 |
| `pnpm package` | electron-builder 出 NSIS 安装包 | 可用（需代理） |
| `pnpm typecheck` | `tsc --noEmit` 全仓 | 可用 |
| `pnpm lint` / `pnpm format` | Biome 检查与格式化 | 可用 |
| `pnpm test` | Vitest（暂无用例，`--passWithNoTests`） | 占位 |
| `pnpm build:native` | `cargo build` 并拷产物到 resources | 未实现（P5） |
| `pnpm check:layers` | dependency-cruiser 边界检查 | 未实现（P1） |
| `pnpm test:e2e` | Playwright | 未实现（P1） |
| `pnpm verify` | 提交前全量 | 未实现（P1） |

## 7 打包与产物

### 7.1 资源布局

```text
apps/desktop/
  resources/               打包时原样进 resources/
    native/fangcun-native.exe
    android/scrcpy-server.jar
    android/adb.exe
    harmony/hdc.exe
```

`asarUnpack` 必须覆盖可执行文件与 jar（asar 内的二进制无法被 `CreateProcess` 直接执行）。路径统一由 `@fangcun/platform` 的 `resolveResource()` 提供，开发态走仓库路径、打包态走 `process.resourcesPath`。

### 7.2 两种打包路径

- **默认（推荐）**：`node-linker=hoisted`，electron-builder 直接打 `apps/desktop`。
- **备用**：改回默认隔离布局，构建时 `pnpm deploy --filter @fangcun/desktop --prod` 到一个干净目录再打包，适合以后上 CI 做可复现装配。

### 7.3 版本与更新

- 版本只有一处：根 `package.json`，构建时注入 `app.getVersion()`。
- 不做 auto-update（无发布服务器），安装器为 per-user NSIS。

## 8 原生子项目

```text
native/helper/
  Cargo.toml               [package] name = "fangcun-native"
  src/main.rs              stdio JSONL 主循环
  src/smtc.rs
  src/wallpaper.rs
  src/dpapi.rs
```

- 独立 crate，不参与 pnpm workspace。
- `tools/build-native.mjs`：调用 `cargo build --release`，按目标架构拷到 `apps/desktop/resources/native/`；缺失工具链时给出明确提示而不是静默失败。
- 与 Node 的接口只有 stdio JSONL，契约类型在 `@fangcun/platform` 里手写 TS 类型，两边都不引对方代码。

## 9 与旧仓库的映射

新仓库独立在 `D:\Code\Projects\Fangcun`，旧仓库 `D:\Code\Projects\PersonalToolbox`（WPF / .NET 10）保持可运行，直到新仓库对齐后再下线。旧仓库不参与本 workspace，也不被新代码引用。

| 旧仓库 | 新仓库 | 处理时点 |
|---|---|---|
| `apps/Toolbox.Host/` | `apps/desktop/` | P1 已建骨架，P6 停用旧仓库 |
| `features/MusicWallpaper/Core` | `features/wallpaper/src/main` | P5 |
| `features/MusicWallpaper/Runtime` | `features/wallpaper/src/window` + `native/helper` | P5 |
| `features/MusicWallpaper/UI` | `features/wallpaper/src/ui` | P5 |
| `features/PhoneControl/Core` | `features/phone/src/main` | P4 |
| `features/PhoneControl/UI` | `features/phone/src/ui` + `src/window` | P4 |
| `features/FileStorage/Core` | `features/files/src/main` | P3 |
| `features/FileStorage/UI` | `features/files/src/ui` | P3 |
| `features/RaspberryPi/Core` | `features/pi/src/main` | P2 |
| `features/RaspberryPi/UI` | `features/pi/src/ui` | P2 |
| `shared/Toolbox.UI` | `shared/ui` | P1 已建骨架 |
| `tests/Toolbox.WorkspaceChecks` | `tests/e2e` + 各包单测 | 逐步，P6 完成 |
| `tools/*.ps1` | `tools/*.mjs` | P6 |
| `*.slnx` / `*.csproj` | 不迁移 | P6 归档旧仓库 |

## 10 不采用的做法

| 方案 | 不采用的原因 |
|---|---|
| Turborepo / Nx | 内部包没有构建产物，全是源码直引，缓存与任务图没有可加速的环节 |
| changesets | 不对外发布，版本只有产品一个 |
| 每个功能拆两个包（service / ui） | 包数翻倍，边界靠规则就能守住 |
| tsconfig `paths` 别名 | 与 Vite、depcruise 的解析路径容易漂移 |
| `packages/` 新目录 | 与现有 `features/`、`shared/` 词汇冲突，迁移期更难对照 |
| 多 app（桌面 + 独立壁纸各一个 Electron 应用） | 首版用 `--mode=wallpaper` 跑同一个 exe，省一份安装包、托盘与更新逻辑 |

若之后希望独立壁纸有独立安装包与独立版本号，再新增 `apps/wallpaper` 复用同一批 `features/*` 包即可，届时改动只涉及入口与打包配置。

## 11 已验证的坑

P0 骨架阶段实际踩过并已固化到配置里的问题，后续不要「修回去」：

| 现象 | 原因 | 处理 |
|---|---|---|
| 装完没有 `node_modules/electron/dist` | Electron 44+ 移除了包内 `postinstall`，改为 `install-electron` 手动触发 | `apps/desktop` 保留 `"postinstall": "install-electron"` |
| 安装直接失败 `ERR_PNPM_IGNORED_BUILDS` | pnpm 11+ 用 `allowBuilds` 取代 `onlyBuiltDependencies`，且 `strictDepBuilds` 默认 `true` | `pnpm-workspace.yaml` 里显式批准 electron / electron-winstaller / sharp / esbuild |
| `.npmrc` 里的 `node-linker`、`save-exact` 不生效 | pnpm 12 只从 `.npmrc` 读 registry / 代理 / TLS / 认证 | 布局与解析类设置写进 `pnpm-workspace.yaml` |
| `require('electron')` 返回字符串、`app` 未定义 | 进程带着 `ELECTRON_RUN_AS_NODE=1`，Electron 退化成纯 Node | 启动前清掉该环境变量 |
| `import { app } from 'electron'` 报「没有命名导出」 | 同上，或主进程产物被输出成 ESM | 主进程 / preload 统一 CJS 产物，源码仍写 ESM |
| `pnpm package` 报 `version "catalog:" is a range` | electron-builder 直接读 package.json，无法解析 catalog | `electron-builder.config.js` 从 `electron/package.json` 读取真实版本 |
| 打包卡在下载 NSIS / winCodeSign 600 s 超时 | `ELECTRON_BUILDER_BINARIES_MIRROR`（npmmirror）会挂起 | 去掉该镜像，改为走 GitHub + `HTTPS_PROXY=127.0.0.1:7897` |
| 渲染包 700 KB+ | 未开压缩 | `renderer.build.minify: true`，产物降到约 293 KB |

## 12 当前完成度

| 项 | 状态 |
|---|---|
| pnpm workspace + 9 个包 + catalog | 完成 |
| 主窗、四个占位页、目录切换 | 完成 |
| 类型化 IPC（contracts → ipc → preload → renderer） | 完成，`window.fangcun.product()` 实测可用 |
| 单实例（第二次启动 140 ms 内退出并唤出原窗口） | 完成，实测 |
| 系统托盘（图标、菜单、关闭收回、退出清理） | 完成，实测 `isVisible` 与进程归零 |
| 品牌图标（托盘 / 窗口 / 安装包同源） | 完成，`resources/branding/fangcun.ico` |
| `pnpm typecheck` / `lint` / `build` | 全绿 |
| NSIS 安装包 | 完成，未签名 |
| WorkerW 挂载、SMTC、Tango 投屏 | 未开始（P0 spike） |
| 设计系统（Tailwind / Radix / 动效） | 未开始（P1） |
| 依赖边界规则（dependency-cruiser） | 未开始（P1） |
