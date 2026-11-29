# 方寸

日常所需，尽在方寸。Windows 个人工具箱的 Electron 重写：音乐壁纸、服务器文件与状态、手机控制、阅读器、笔记、局域网快传。

## 项目概览

方寸是一个把日常高频小工具收进同一个桌面窗口的本地应用。它不依赖账号和云服务，数据默认留在本机；界面分**工作台**与**收藏**两页，工作台汇总已连接设备的实时状态和快捷操作，收藏页按分类展示全部工具并支持拖动排序。左侧栏常驻，关闭窗口只收回托盘，真正退出走托盘菜单。

当前启用 6 个功能：

| 功能 | 作用 |
|---|---|
| 服务器 | 多台服务器目录；只读 SSH 状态概览（CPU / 内存 / 磁盘 / 负载 / 网络）与 SFTP 文件管理。 |
| 手机控制 | 通过 USB / 无线 ADB 发现设备，在电脑上投屏、转发输入并播放声音。 |
| 音乐壁纸 | 读取系统媒体会话与 QQ 音乐封面 / 歌词，把黑胶唱片壁纸挂到桌面。 |
| 阅读器 | 打开本地文件夹，树形浏览并阅读 Markdown、文本与 PDF，支持选中复制、全篇查找与独立置顶小窗。 |
| 笔记 | BlockNote 块编辑器，本地草稿与 AI 写作辅助（PoC）。 |
| 局域网快传 | 电脑开短时会话，手机扫码用浏览器收发文件与文字。 |

仓库采用 **功能包 + 编译期插件清单**：每个功能是 `features/<id>` 下的独立 workspace 包，`features.config.json` 决定本次构建启用哪些功能，生成器据此产出目录、主进程注册表、渲染懒加载表与打包资源清单。功能包之间禁止互相 import，跨功能状态通过 `shared/kernel` 的事件总线与服务注册表交换。完整架构见[基座与功能包架构设计](docs/1-方案与调研/0-总览/0-3-基座与功能包架构设计.md)，逐文件职责见[项目结构说明](docs/1-方案与调研/0-总览/0-2-项目结构说明.md)。

当前一期三个功能（服务器、手机控制、音乐壁纸）已落地并通过真机验收；阅读器已完成文件夹树 + Markdown / 文本 / PDF 阅读 + 独立置顶小窗（PDF 待真机验收）；笔记处于 PoC 阶段（块编辑器 + 本地草稿 + AI 写作辅助）；局域网快传完成 M1（电脑开短时会话、手机扫码用浏览器收发文件与文字，待真机验收）。服务器合并了原树莓派状态与文件存储：多台服务器目录、只读 SSH 状态概览（CPU / 内存 / 磁盘 / 负载 / 网络）与 SSH/SFTP 文件管理。插件化与按需分发的设计见[插件化与按需打包设计](docs/1-方案与调研/0-总览/0-4-插件化与按需打包设计.md)；历史迁移方案与早期仓库划分见[归档文档](docs/3-归档/)([Electron 重构计划](docs/3-归档/Electron重构计划.md)、[Electron 仓库结构](docs/3-归档/Electron仓库结构.md))。

主界面分**工作台**与**收藏**两页：工作台按模块汇总已有真实状态的功能（服务器、手机、音乐壁纸），生成快捷操作并记录最近打开；收藏页顶部是默认一行的收藏快捷行（超出折叠为「展开 N 个」），下方按四分类列出 13 个工具的完整目录，当前 6 个已启用功能打开正式页面，其余 7 个进入「待交付」占位页。每个分类内可在收藏页直接拖动卡片排序：拖起后卡片浮起跟随指针，原位置让出、目标位置出现占位槽，其余卡片滑动让位，松手落位（聚焦后 Alt+←/→ 也可移动），顺序保存在本机并同步左侧栏；默认顺序由基座给出，已启用工具优先（开发与阅读为 笔记 / 阅读器 / 开发者工具），功能包 manifest 的 `order` 只作兜底。外壳为标题栏（品牌 / 页面名 / 主题与窗口控制）+ 常驻左侧栏 + 底部状态栏，不设顶栏与全局搜索。工具页页头（图标 / 名称 / 说明 / 收藏）滚动时置顶；笔记页与服务器、阅读器页一样撑满剩余高度，工作区与笔记卡各自滚动，页头、笔记标题与工具栏常驻。功能清单与阶段门禁见[功能清单](docs/1-方案与调研/0-总览/0-6-功能清单.md)，工作台的设计终稿与实现对照见[设计稿索引](docs/2-设计稿/设计稿索引.md)。

基座通信已落地（编译期）：`shared/kernel` 提供功能包注册表、事件总线、服务注册、权限与诊断；`shared/plugin-sdk` 给功能页与工作台卡片提供 `useBusState` / `useService` 等 hooks。服务器是当前试点：发布保留的状态 / 连接事件、提供 `servers.state` 服务供工作台摘要使用；设置页可以查看功能包状态与通信诊断。架构与实现边界见[基座与功能包架构设计](docs/1-方案与调研/0-总览/0-3-基座与功能包架构设计.md)。

设置页现已居中展示，标题与左侧导航固定，左侧分类切换右侧面板（外观 / 工作台 / AI 服务 / 功能包 / 关于），只有当前面板滚动；宽屏会撑开到 1320px（≥1700px 视口为 1480px），窄窗收成横向分类条并恢复整页滚动。AI 服务默认 OpenCode Zen，另支持 OpenCode Go（两者共用 API Key 与 OpenAI 兼容协议，仅 Base URL 不同）与自定义 OpenAI 兼容服务；可保存多套配置并切换「当前」配置。API Key 按当前选择明文保存在 `%LOCALAPPDATA%\PersonalToolbox\ai.local.json`，可一键检测模型列表、对话与 Go 订阅额度；检测到的模型会缓存到配置并填入全站统一的公共下拉（支持搜索与键盘选择，手机视频编码也使用同一组件），缓存超过 24 小时会在下次打开设置页时静默刷新，未检测时也可手输。当前配置变化通过保留主题 `ai.config.changed` 广播脱敏快照，并提供 `ai.config` 服务（`get` / `chat`）给功能包代理调用，明文 Key 不出主进程。

## 技术栈

| 层 | 选择 |
|---|---|
| 运行时 | Electron 45（Chromium 156 / Node 24） |
| 语言 | TypeScript（strict，源码全 ESM；主进程与 preload 产物为 CJS） |
| 构建 | electron-vite 6 + electron-builder 26（NSIS x64） |
| 界面 | React 19 + 自研令牌（`shared/ui`）；功能页按需懒加载 |
| 仓库 | pnpm 12 workspace + catalog 统一版本 |
| 检查 | TypeScript 7 + Biome 2 |

## 行为约定

- **只有一个进程**：`app.requestSingleInstanceLock()`，第二次启动立即退出（约 140 ms），并唤起已运行实例的窗口。
- **关闭收回托盘**：点窗口关闭按钮只隐藏，不退出；托盘菜单「打开方寸」或双击托盘唤出。
- **托盘退出才结束进程**：托盘菜单「退出」→ `before-quit` → 真正关闭。

## 目录

```text
features.config.json  分组、桌面启用清单与各端（targets）功能白名单
features/<id>/        每个功能一个 npm 包；package.json 的 fangcun 字段是插件清单
  src/main/           主进程服务 + plugin.ts 注册入口
  src/ui/             工具页（懒加载）
  src/window/         独立窗口渲染根（壁纸、投屏）
scripts/              features 生成器、原生契约生成器、版本校验
apps/desktop/         Electron 壳：main、preload、渲染入口、窗口
apps/web/             浏览器端壳：复用功能页与 shared/ui，按 Web 白名单裁剪
apps/android/         Android 原生空白工程（Gradle，不参与 pnpm workspace；generated/ 为契约生成物）
apps/harmony/         鸿蒙原生空白工程（DevEco，不参与 pnpm workspace；generated/ 为契约生成物）
shared/contracts/     通信契约、IPC 契约、DTO（zod）、生成的 catalog 与原生白名单 native.ts
shared/ai/            AI 核心服务：多套配置、模型探测与对话代理（Key 不出主进程）
shared/kernel/        基座内核：注册表、事件总线、服务注册、权限、诊断
shared/plugin-sdk/    功能包门面：主进程类型 + 渲染侧 Provider / hooks
shared/ipc/           invoke/handle 与 preload 桥
shared/platform/      路径、配置、密钥、日志
shared/ui/            设计令牌与基础控件（Button / Table / Tree / Tabs / Menu / Tag / 表单）
docs/                 文档分三大类
  1-方案与调研/       0 总览 + 1–7 主题；新增主题顺延 8、9…
    0-总览/           文档索引、项目结构、基座架构、插件化、工作台与功能清单
    1-服务器/         服务器功能方案
    2-手机控制/       手机控制迁移简报
    3-音乐壁纸/       音乐壁纸迁移简报
    4-阅读器/         阅读器调研
    5-笔记与AI/       笔记调研、能力清单、AI 管线与流程演示
    6-局域网快传/     快传方案与 M1 设计
    7-多端/           契约与令牌生成到原生端的技术验证
  2-设计稿/           设计索引、终稿、设计语言、工具页源稿与历史稿
  3-归档/             重构计划、仓库结构、迁移准备、架构评估与旧功能简报
```

## 开发

```powershell
pnpm install            # 首次安装会下载 Electron 二进制
pnpm dev                # 开发态启动（HMR）
pnpm web:dev            # 浏览器端开发态启动（HMR，端口 5180）
pnpm build              # 构建到 apps/desktop/out
pnpm web:build          # 构建浏览器端到 apps/web/dist
pnpm package            # 产出 dist/desktop/方寸 Setup <version>.exe
pnpm typecheck          # tsc --noEmit
pnpm lint               # biome check
pnpm check:layers       # 主进程 / 渲染层 / shared / 功能包依赖边界
pnpm features:generate  # 重新生成 catalog / 主进程注册表 / 渲染页表
pnpm native:generate    # 重新生成 Android / 鸿蒙的契约模型与主题令牌
pnpm native:check       # 校验原生生成物是否最新
pnpm verify             # typecheck + lint + test + layers + 原生生成物校验 + 桌面构建 + Web 构建 + 版本校验
pnpm screenshot home    # 离屏截图验证（先 pnpm build），见下
```

离屏截图验证：`pnpm build && pnpm screenshot home settings servers`。应用窗口全程不显示（离屏渲染，不进任务栏、不进 Alt+Tab）、不抢焦点，截图按 1x 输出，状态隔离在 `artifacts/screenshot-profile/`，截图落在 `artifacts/screenshots/`。参数为 `home`、`settings` 或功能 id（`servers` / `phone` / `transfer` / `wallpaper` / `notes` / `reader`），不传默认 `home`。

内置点击 / 输入场景：`settings-dark`（切到深色）、`servers-add`（打开并填写服务器表单）、`notes-write`（新建页面、填标题、输入正文，截图后自动删除）。场景与清理逻辑在 `apps/desktop/scripts/screenshot.mjs` 的 `scenarios` 里，按同样结构扩充即可，例如：

```powershell
pnpm screenshot settings-dark servers-add notes-write
```

原生端技术验证：`pnpm native:generate` 把 `shared/contracts/src/native.ts` 里的契约生成到 Android 与鸿蒙工程，同时同步 `shared/ui` 的设计令牌。生成物禁止手改，`pnpm native:check` 会检查是否过期。当前只做编译验证，不接业务；详情见 [多端技术验证](docs/1-方案与调研/7-多端/7-1-多端技术验证.md)。

只构建部分功能：

```powershell
# 方式一：改 features.config.json 的 features 数组
# 方式二：临时用环境变量（PowerShell）
$env:FCAN_FEATURES='servers,phone'; pnpm build
```

构建产物、`electron-builder` 的资源复制与依赖清单都会跟随选中的功能，未选中的功能不会进入主进程包、渲染包和安装包。环境变量只对当前终端生效；临时构建后可以 `Remove-Item Env:FCAN_FEATURES`，或重开终端恢复默认清单。

### 本机注意事项

- **代理**：pnpm 与 Electron 下载都走本机代理 `127.0.0.1:7897`，已写入 `.npmrc` 与 pnpm 全局配置。安装时若需重新下载 Electron 二进制，额外带上：

  ```powershell
  $env:ELECTRON_GET_USE_PROXY='true'
  $env:GLOBAL_AGENT_HTTPS_PROXY='http://127.0.0.1:7897'
  $env:GLOBAL_AGENT_HTTP_PROXY='http://127.0.0.1:7897'
  pnpm install
  ```

- **打包**：electron-builder 需要从 GitHub 取 NSIS / 7zip，必须带代理（`$env:HTTPS_PROXY` 同上）；国内镜像 `ELECTRON_BUILDER_BINARIES_MIRROR` 实测会挂起，不要用。

- **启动前清掉 `ELECTRON_RUN_AS_NODE`**：某些宿主环境（如本机终端外壳）会带这个变量，Electron 会退化成纯 Node，表现为 `require('electron')` 返回字符串、`app` 未定义。

- **Electron 44+ 没有 `postinstall`**：二进制由 `apps/desktop` 的 `postinstall: install-electron` 触发，不要删。
