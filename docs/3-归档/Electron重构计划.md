# Electron 重构计划

更新：2026-11-24。目标是把「方寸」从 WPF / .NET 10 整体重写为 Electron 应用。新仓库独立在 `D:\Code\Projects\Fangcun`，旧仓库 `PersonalToolbox` 保持可运行到新仓库对齐。本文只定方案与顺序，不含代码；选型一律取当前最佳实践，不迁就旧实现。仓库的子项目划分、包边界与构建命令见[Electron 仓库结构](Electron仓库结构.md)。

## 1 结论与边界

- **全量重写，不保留 .NET**。业务逻辑（协议、算法、状态机）按知识重写，不搬 C# 源码；WPF 版本保留到功能对齐后再下线，期间不删除。
- **只复用三类资产**：品牌与图标（SVG / ICO / 截图）、协议与算法结论（QQ 三接口与 3DES 密钥、QRC 格式、SMTC 字段、路径校验规则）、`legacy/wallpaper` 的网页渲染参考。
- **平台仍为 Windows x64 only**。不追 macOS / Linux，换取少一层抽象。
- **原生能力只留一个 Rust 辅助进程**（SMTC、WorkerW、DPAPI 迁移）。其余全部在 Node / Web 层。

## 2 现状盘点

| 模块 | 体量 | 核心依赖 | 重写难度 |
|---|---|---|---|
| 宿主 | 9 文件 / 35 KB | WPF UI 4.3、WinForms NotifyIcon、Mutex + 命名管道 | 低（但壳层影响面最大） |
| 音乐壁纸 | 34 / 152 KB | WinRT GSMTC、Progman/WorkerW、3DES + zlib、自绘 WPF 画面 | **高** |
| 手机控制 | 21 / 131 KB | adb.exe / hdc.exe / scrcpy.exe + SDL + FFmpeg、HwndHost + SetParent + Job Object | **高** |
| 文件存储 | 11 / 79 KB | SSH.NET、DPAPI、System.Drawing 文件对话框 | 中 |
| 树莓派 | 11 / 47 KB | HttpClient + `/api/status`、DPAPI | 低 |
| 共享界面 | 3 / 13 KB | Fluent 令牌 7 色、AnimatedReveal 200 ms 真实占位 | 低 |

现有 122 项工作台检查（`tests/Toolbox.WorkspaceChecks`）的口径要移植，不是照抄代码。

## 3 选型总表

| 关注点 | 选择 | 理由 / 备选 |
|---|---|---|
| 运行时 | Electron **45.x**（Chromium 156 / Node 24.22） | 当前稳定线；WebCodecs 与 `titleBarOverlay` 均可用 |
| 语言 | TypeScript strict，全仓 ESM | 主进程 / preload / 渲染同构 |
| 仓库 | pnpm workspace + catalog（九个内部包，`node-linker=hoisted`） | 内部包全是 TS 源码、无构建产物，workspace 足够；版本统一走 catalog |
| 边界 | dependency-cruiser 规则 + 打包前产物断言 | 主进程 / 渲染进程混引是这类重写最容易埋的雷 |
| 构建 | electron-vite + electron-builder（NSIS + portable） | 官方推荐的 Vite 组合；builder 的 Windows 产物最成熟。备选 Electron Forge |
| UI | React 19 + Tailwind v4（CSS 变量映射现有令牌）+ Radix 原语 + Motion | 备选 Fluent UI v9：更像原生控件，但体积与定制度不合「克制的高级感」 |
| 路由 | TanStack Router（内存 history + 原生前进后退） | 备选 react-router |
| 状态 | Zustand + 原生 IPC 事件推送 | 不引 Redux / Query 层，数据量太小 |
| IPC | `contextBridge` + zod 契约 + `invoke` / `MessagePort` | 不引 electron-trpc：序列化开销与调试成本不划算 |
| 原生辅助 | **Rust 单进程 sidecar**（`windows` crate，stdio JSONL） | 崩溃隔离、无 ABI 耦合、可重启。备选 napi-rs 进程内插件（省一次 IPC，但拖垮主进程的风险由你承担） |
| Android 投屏 | `@yume-chan/adb` + `@yume-chan/adb-scrcpy` + `scrcpy-decoder-webcodecs` | 官方 scrcpy-server 协议，画面进 canvas，去掉 SDL/FFmpeg 分发 |
| ADB 传输 | 本机 adb server + Tango 的 `adb-server-node-tcp` | USB 设备仍交给 adb.exe，不自研 USB 栈 |
| SFTP | `ssh2` 底层 + 自写薄封装 | 需要 hostVerifier 固定指纹、`GetStatus`、原子 rename、独立超时 |
| 文本解码 | `iconv-lite`（GB18030 回退） | `TextDecoder` 只支持 UTF-8/16 |
| 密钥存储 | `safeStorage` **异步 API** | 同步 API 在 Electron 46 移除；Windows 底层仍是 DPAPI |
| 日志 | electron-log（按天轮转） | 保留现有 `QQMusicWallpaper` 诊断目录语义 |
| 测试 | Playwright `_electron` + Vitest | 动画中间帧可用逐帧 `getBoundingClientRect` 复刻现有断言 |
| 图标 | 保留 SVG 源，`sharp` 出 PNG/ICO | 沿用 `tools/icons` 流程 |

## 4 目标架构

### 4.1 进程与窗口

```text
fangcun.exe (主进程)
  ├─ 窗口管理：主窗、壁纸窗（首版仅主屏）、投屏窗(×N 设备)
  ├─ 服务：设置/密钥、SFTP、树莓派轮询、QQ 歌词与封面、ADB+scrcpy 会话
  ├─ 托盘 / 单实例 / 退出编排 / 主题
  └─ 子进程
       ├─ fangcun-native.exe   SMTC 订阅、WorkerW 挂载、DPAPI 迁移
       ├─ adb.exe              本机 server，不自建
       └─ hdc.exe              鸿蒙设备

渲染进程（每窗一个）
  ├─ 主窗：React 工作台 + 四个工具页
  ├─ 壁纸窗：lyrics-view，只接收状态推送，无 IPC 出口
  └─ 投屏窗：canvas + WebCodecs 解码，输入事件回传 MessagePort
```

约定：渲染进程 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；主窗 `titleBarStyle: 'hidden'` + `titleBarOverlay`（保留系统最小化/最大化与 Win11 贴靠布局），标题栏自绘 40 px。

### 4.2 仓库结构

pnpm monorepo，九个内部包加一个 Rust crate，详细清单、依赖矩阵与命令见[Electron 仓库结构](Electron仓库结构.md)。

```text
apps/desktop/          Electron 壳：main、preload、三份渲染入口、窗口与托盘
features/{wallpaper,phone,files,pi}/
  src/main/            Node 侧服务，只依赖 shared/platform
  src/ui/              React 页面，只依赖 shared/ui
  src/window/          独立窗口渲染根（仅 wallpaper、phone）
shared/{contracts,ipc,platform,ui}/
native/helper/         Rust crate：SMTC、WorkerW、DPAPI
tests/e2e/             Playwright
tools/                 图标与原生构建脚本
```

关键约束：内部包以源码直引、无 `dist`，一律进 `devDependencies`；功能包按运行面分 `./main` 与 `./ui` 入口，跨面引用由 dependency-cruiser 拦下。

### 4.3 原生辅助进程协议（stdio JSONL）

```text
→ {"cmd":"smtc.subscribe","pulseMs":1000}
← {"ev":"media","appId":"Tencent.QQMusic","title":"…","artist":"…","album":"…",
   "playback":"playing","positionMs":39713,"durationMs":210000,"thumbPath":"…"}
→ {"cmd":"wallpaper.attach","hwnd":"0x00120A3C","monitor":"primary"}
→ {"cmd":"wallpaper.detach"}
← {"ev":"wallpaper","state":"attached","mode":"classic|raised"}
← {"ev":"heartbeat"}
→ {"cmd":"dpapi.unprotect","b64":"…"}   // 一次性迁移旧配置
```

退出语义：主进程关闭 stdin 即视为 detach 并退出，避免残留壁纸层（沿用旧版防孤儿思路）。

### 4.4 配置路径

| 用途 | 路径 |
|---|---|
| Electron 缓存 / userData | `%LOCALAPPDATA%\Fangcun\electron` |
| 业务配置（沿用旧路径） | `%LOCALAPPDATA%\PersonalToolbox\*.local.json`、`PhoneControl\devices\<sha256>\video-settings.json` |
| 壁纸诊断 | `%LOCALAPPDATA%\QQMusicWallpaper` |

沿用旧路径是为了让现有连接、画质档位与树莓派设置直接可用；只有密码需要一次性处理（见 5.5）。

## 5 分功能方案

### 5.1 宿主（工作台、托盘、生命周期）

| 现状 | 新实现 |
|---|---|
| 硬编码 4 个 `AppEntry` | `catalog.ts` 常量 + zod 校验；文案与别名原样迁 |
| `Mutex` + 命名管道 + `AllowSetForegroundWindow` | `app.requestSingleInstanceLock()` + `second-instance`；前台化用 `show()/focus()`，必要时 `setAlwaysOnTop(true,'floating')` 200 ms 后复位 |
| WinForms `NotifyIcon` | `Tray` + `Menu.buildFromTemplate`（打开方寸 / 启动壁纸 / 重新挂载 / 停止壁纸 / 诊断 / 退出），双击唤出 |
| 关闭收回托盘 | `win.on('close')` 拦 `preventDefault` + `hide()`，`before-quit` 置标志 |
| 异步退出（等壁纸停稳） | `before-quit` 里 `preventDefault()` → `await stopAll()` → `app.exit(0)`，一次性标志防重入 |
| 两级页面切换 | TanStack Router：`/`、`/wallpaper`、`/files`、`/phone`、`/pi`；返回用 `history.back()`，顶部统一页头 |
| 运行状态角标 | 主进程 `runtime-state` store，事件推送；替换现有 1 s 定时器 |
| 浅色写死 | `nativeTheme` + 首帧 `backgroundColor`；深浅两套令牌，壁纸窗同样预填底色 |

### 5.2 树莓派

- `GET {origin}/api/status`，8 s 超时、1 MiB 上限、禁自动重定向、可选 Basic（强制 HTTPS），错误 7 类照旧。
- 轮询：可见且非最小化时 5 s；失败退避 5→10→20→30 s；认证/403/证书/重定向/不兼容直接停。快照 >30 s 标「数据已过期」。
- 设置写 `raspberrypi.local.json`，密码 `safeStorage`。
- 五个固定路由（`/`、`/network`、`/system`、`/chat`、`/terminal/`）白名单校验后 `shell.openExternal`。

### 5.3 文件存储

- `ssh2` 直连：`hostVerifier` 固定 `SHA256:` 指纹（不匹配抛出并回显实际值）、`readyTimeout 12 s`、`keepaliveInterval 25 s`、操作超时 20 s。
- 根路径绝对且非 `/`，逐段 lstat 校验，遇到符号链接或普通文件即拒绝。
- 路径只存相对值，拒绝 `..`、`.`、反斜杠、NUL、绝对路径；面包屑分段点击跳转并滚到当前段。
- 上传写远端 `.toolbox-<guid>.part` → `rename`（目标存在即失败，绝不覆盖）；下载写本地 `.part` → `move`；取消走 `AbortSignal`，`finally` 清理临时文件。
- 文本预览 1 MiB 双限、BOM 判定、严格 UTF-8 → GB18030 回退、控制字符判二进制，显示编码名与字节数。
- 对话框 `dialog.showOpenDialog/showSaveDialog`；拖拽取路径用 `webUtils.getPathForFile()`（`File.path` 已移除）。
- 密码 `safeStorage`（异步 API），多配置 + `LastProfileId` 结构不变。

### 5.4 手机控制（最高风险）

**结论：放弃 SetParent 原生窗口宿主，改自研客户端 + WebCodecs。**

理由：Electron 没有 `HwndHost`，复刻「枚举窗口 + 改样式 + SetParent + WinEvent 尺寸同步 + 拖动节流」必须写 N-API 插件，缺陷（airspace 穿模、跨窗搬运闪黑、DPI 抖动）一个不少；而自研后画面就是 canvas，多设备网格、小窗、圆角裁剪、缩放、截图全变成 DOM 问题，还顺带去掉 SDL3 / FFmpeg / dav1d / libusb 的分发与许可负担。

| 事项 | 方案 |
|---|---|
| 设备发现 | adb server + Tango `list`、mDNS 只认 `_adb-tls-connect._tcp` / `_adb._tcp`（忽略 pairing）、未就绪端点自动 `connect`（3 s 超时、10 s 退避）；手动刷新才扫 5555 网段（250 ms、64 并发、跳过回环/169.254）。鸿蒙走 `hdc list targets`，同序列号优先 HDC |
| 友好名 | `device_name`→`bluetooth_name`→`ro.config.marketing_name`→`ro.product.marketname`→`ro.product.model`，2 s 超时并缓存 |
| 画质 | 每设备 `video-settings.json`（SHA256 序列号），1–120 FPS（0=不限）、1–50 Mbps、h264/h265/av1；改设置=重建视频会话，音频会话不动 |
| 视频 | Tango 输出 Annex-B → `MessagePort` → 渲染进程 `WebCodecsVideoDecoder`（`avc.format:'annexb'`）；先 `isConfigSupported` 探测，HEVC 不可用回退 libde265 WASM，再不行降 H.264；首帧 3 s 超时自动降级 |
| 音频 | 独立音频会话 `--audio-source=output`，Web Audio 播放，与画面解耦、可单独开关 |
| 小窗 | 独立无边框 BrowserWindow + 自绘标题栏 + 图钉 `setAlwaysOnTop`，关闭 = 收回工具页（不销毁会话） |
| 生命周期 | 主进程登记每个会话的 pid；`before-quit` 与崩溃看门狗统一清理；不再使用 Job Object，改为「启动前登记 + 退出兜底 + 残留扫描」 |
| 协议版本 | **锁定 scrcpy-server 到 Tango 支持的最高版本**（现文档覆盖到 4.1），不要沿用随包的 5.0.1；server、解析器、回归矩阵一起锁 |
| adb server | 只启动、不 `kill-server`；检测到已有 server 直接复用，避免清空他人会话 |

### 5.5 音乐壁纸

| 事项 | 方案 |
|---|---|
| 媒体来源 | `fangcun-native` 订阅 GSMTC，按 `Tencent.QQMusic` 过滤，四事件 + 1 s 脉冲、150 ms 合并、属性最多 5 s 读一次；只读，不控制播放 |
| 时间线 | 保留「≥2 个一致样本 + 时间戳新鲜或时长匹配」才认可锚点，锚点超 5 s 不再外推；代次号防切歌串台 |
| 歌词 | 先 `fcg_query_lyric_new.fcg` 取逐行 LRC，再 `musicu.fcg` 的 `PlayLyricInfo`（`crypt:1,qrc:1`、`Referer: y.qq.com`）；3DES-EDE（密钥 `!@#)(*$%123ZXC!@!@#)(NHL`）逐 8 字节块解密 + zlib；QRC `[行ms,片ms]字(绝对ms,时长)` 解析保留越界校验与去重 |
| 封面 | `y.gtimg.cn/.../T002R800x800M000{albumMid}.jpg`，验 JPEG 魔数；主进程 LRU 50 首 / 64 MiB，失败退避 15 s→60 s、最多 3 次 |
| 桌面挂载 | `wallpaper.attach --hwnd`：Progman `0x052C` 拆 WorkerW（Win11 新桌面走自建分层容器）→ `SetParent` → 2 s 巡检 + Explorer 重启自愈。Rust 侧参考 Folia 的 attach/detach/heartbeat 模式 |
| 画面 | 纯 HTML/CSS，参照 `legacy/wallpaper`：唱片 RadialGradient + 35 圈沟槽、颗粒 `mix-blend-mode:soft-light`、封面 `image-set`、逐字用 `background-clip:text` + 只改 CSS 变量（不重建 DOM）；30 fps，转速 4.8°/s，换行 ±3 行上下文，滚动 520 ms CubicEase，整体 380 ms 淡入 |
| 主题 | `nativeTheme` + RSS 变更；首帧先 `backgroundColor` 再 `show`，避免闪黑 |
| 全屏 / 锁屏 | 全屏前台检测暂停渲染；`powerMonitor` 处理锁屏与休眠 |
| 独立版 | 同一个 exe 的 `--mode=wallpaper`：独立托盘、独立单实例锁、`app.setLoginItemSettings({args:['--mode=wallpaper']})` 开机自启 |
| 多屏 | 首版对齐现状（主屏）；每屏一窗作为后续增强项，不进首版验收 |

### 5.6 密码迁移

`safeStorage` 的密文与 .NET `ProtectedData` 的格式不同。两条路：

1. **推荐**：不迁移，首次打开让用户重输一次（存储、树莓派各一条）。
2. 需要无感时：`fangcun-native dpapi.unprotect` 一次性解出旧密文，再 `safeStorage` 重新加密回写。

## 6 阶段计划

| 阶段 | 内容 | 产出 / 退出条件 | 估时 |
|---|---|---|---|
| **P0 技术验证** | 四个 spike，不写产品代码：⓪ pnpm workspace 骨架 + 版本锁定 + 边界规则 + 打包通路（先出空白窗口的安装包）；① WorkerW 挂载 Electron 窗（图标在下、桌面可点、Explorer 重启自愈、Win+D 正常）；② GSMTC 订阅 QQ 音乐（秒级、缩略图、时间线）；③ Tango 投屏（真机 H.264/H.265、60 fps、音频、控制） | 骨架能 `pnpm verify` 全绿并打出可安装包；三个能力 spike 都有可复现结论；任一失败即启动对应降级（壁纸转「底层窗 + 全屏抑制」、手机保留 `scrcpy.exe` 外部窗兜底） | 2 周 |
| **P1 壳与设计系统** | workspace 落地（九个包就位、边界规则生效）、单实例、托盘、退出编排、无边框标题栏、主题、路由、目录页与搜索、运行状态、AnimatedReveal、Toast、设置与 `safeStorage`、IPC 契约、Playwright 冒烟 | 能启动、能进出四个空页、能托到托盘再唤出、退出无残留；`pnpm verify` 覆盖全部包 | 1.5 周 |
| **P2 树莓派** | 最小闭环验证 IPC + 轮询 + 设置 + 外链 | 与现状行为一致（含错误 7 类与过期提示） | 0.5 周 |
| **P3 文件存储** | ssh2、指纹、路径校验、上传下载取消、文本预览、连接侧面板 | 上传/下载/取消/预览/新建目录全通；密码不在磁盘明文 | 1 周 |
| **P4 手机控制** | 发现、多设备、画质、投屏窗、音频、输入、小窗、清理 | 双设备同时投屏、H.265 与 60 fps 达标、断线可恢复、退出无残留进程 | 2–2.5 周 |
| **P5 音乐壁纸** | QQ 三接口 + 3DES + QRC + 缓存 + SMTC 桥 + WorkerW + 画面 + 独立模式 | 桌面图标之下正常播放、歌词逐字准、切歌不串台、独立模式可自启 | 1.5–2 周 |
| **P6 收尾** | 打包签名、NSIS、开机自启、配置迁移、图标与许可、性能、回归、文档、切换默认入口、归档 WPF 版 | 安装包可装可卸；快捷方式指向新包；旧包移入 `artifacts` | 1 周 |

合计 **9.5–11.5 周**（单人；手机与壁纸各自有 ±3 天波动）。

依赖关系：P0 ⓪ 是其余全部阶段的前提；P4 依赖 P0-③；P5 依赖 P0-①②。P2/P3 可在 P1 后并行。

## 7 测试与验收

| 层 | 手段 | 覆盖 |
|---|---|---|
| 单元 | Vitest | 路径校验、文本解码、QRC 解析、时间线锚点、画质校验、歌词二分 |
| 集成 | Vitest + 假 SFTP/假 HTTP | ssh2 错误映射、树莓派退避、QQ 接口解析（离线报文） |
| 端到端 | Playwright `_electron` | 启动/单实例/托盘/导航/搜索/运行状态/退出清理 |
| 动效 | Playwright 逐帧 `getBoundingClientRect` | 展开收起中间帧连续、分隔线间距恒定、快速反向从当前高度出发、减少动效原子落位 |
| 视觉 | 截图对比 | 四个页面普通/紧凑两档，产物进 `artifacts/` |
| 真机 | 手动清单 | 双设备投屏、H.265、断线重连、多 DPI、全屏游戏、Explorer 重启 |

验收口径：把现有 122 项检查逐条翻译成「可观察行为」，宁可少写几条，不可只测最终态。

## 8 风险登记

| 风险 | 影响 | 对策 |
|---|---|---|
| Chromium 组合器被挂进 WorkerW 后黑屏 | 壁纸不可用 | P0 先行验证；备选底层窗 + 全屏抑制 + Win+D 兜底；再不行壁纸单独留 WPF 进程（下策） |
| HEVC / AV1 在本机不可硬解 | 投屏黑屏 | `isConfigSupported` 探测 + libde265 WASM 软解 + 自动降 H.264 + 首帧超时 |
| scrcpy-server 版本与 Tango 不匹配 | 花屏/黑屏 | 锁 4.x server；server 与解析器同版本升级 |
| 解码队列积压 | 画面滞后数秒 | 按 PTS 丢弃、限制队列深度、暴露丢帧计数 |
| 主进程被 ADB 协议异常拖垮 | 全应用崩 | 会话状态机收敛错误；必要时迁 `utilityProcess` |
| 冷启动慢（1–2 s） | 体感退步 | 首帧底色调优、懒加载页面分包、托盘常驻避免冷启 |
| 内存与体积上升 | 安装包/常驻内存变大 | 接受（Electron 固有），用 `--max-old-space-size` 与窗口休眠控制 |
| 无代码签名 | SmartScreen 拦 | P6 决定：Azure Trusted Signing 或自签分发说明 |
| 两版并存写同一配置 | 设置互相覆盖 | Electron 版在 P6 前只读旧配置，写操作走独立键；P6 统一切换 |

## 9 明确不做

- 不移植 `AnimatedReveal` 的 WPF 实现，改用测量高度 + WAAPI（或 `interpolate-size`）。
- 不保留 `HwndHost` / `Job Object` / Mutex / 命名管道。
- 不做 auto-update（无发布服务器），P6 只保留手动安装。
- 不做多屏壁纸、不做非 Windows 平台、不在首版做网易云等第二来源。
- 不引入数据库、状态管理框架、tRPC 层。

## 10 需要拍板的点

1. **UI 底座**：React + Tailwind + Radix（推荐，贴合现有克制风格），还是 Fluent UI v9（更像原生控件、定制受限）。
2. **原生辅助形态**：Rust sidecar（推荐）还是 napi-rs 进程内插件（少一次 IPC，但崩溃无隔离）。
3. **手机方案**：Tango 自研客户端（推荐，去掉 SDL/FFmpeg）还是先沿用 `scrcpy.exe` 外部窗口过渡。
4. **密码**：接受重输一次（推荐）还是做 DPAPI 无感迁移。
