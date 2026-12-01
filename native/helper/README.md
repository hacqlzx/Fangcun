# Fangcun.Helper

桌面挂载与系统采样 helper：把 Electron 壁纸窗挂到 Windows 桌面的 `Progman` / `WorkerW` 之下
（等价旧仓库 `Runtime/DesktopHost.cs` 的挂载分支），并通过 `metrics` 命令返回系统监控快照。

## 构建

需要 .NET 8 SDK（项目目标 `net8.0-windows`）。在仓库根目录执行：

```powershell
pnpm native:helper
```

产物为 `apps/desktop/resources/native/Fangcun.Helper.exe`（自包含单文件，~35 MB），
打包时由 electron-builder 的 `extraResources` 复制到安装目录的 `resources/native/`；
开发态由 `resolveResource('native', 'Fangcun.Helper.exe')` 解析。找不到 exe 时壁纸自动降级为底层桌面窗口。

## 协议

stdin / stdout JSONL，一行一条：

```json
{"cmd":"ping"}
{"cmd":"attach","hwnd":12345}
{"cmd":"detach"}
{"cmd":"metrics"}
{"cmd":"quit"}
```

回复示例：

```json
{"ok":true,"mode":"ready","pid":1234}
{"ok":true,"mode":"progman","detail":"parent=Progman hwnd=0x... z=behind-defview"}
{"ok":false,"mode":"failed","detail":"未找到 Progman/WorkerW"}
{"ok":true,"metrics":{"at":1733000000000,"cpu":{...},"memory":{...},"gpu":{...},"disks":[...],"diskIo":{...},"network":{...},"system":{...},"processes":[...],"processCount":218,"foreground":{...},"fps":60,"fpsSource":"game.exe","capabilities":{...}}}
```

- `metrics`：采集 CPU / 内存 / GPU / 磁盘 / 网络 / 进程与帧率。PDH 速率计数器在进程内保留两次采样的状态，
  首次调用会等待约 250ms；GPU 使用率只汇总 3D 引擎，帧率来自 DxgKrnl 的 Present 包（按 swapchain 取最忙的一条），
  同时给出最近 10 秒平均帧率与最近 60 秒 LOW 帧（5% 分位）。
  某项不可用时对应字段为 `null`，`capabilities` 标出能力；ETW 会话被系统拒绝时只是没有帧率，不影响其他指标。
  采样只在请求时进行，不打开监控页就不会有额外开销。
- 帧率依赖 NuGet 包 `Microsoft.Diagnostics.Tracing.TraceEvent`，首次构建需要联网还原。
- ETW 会话固定为 `FangcunMonitorFps`；helper 被强杀留下的会话会在下次启动时清理，避免会话累积耗尽系统资源。

- `attach`：先在 `Progman` 上尝试 `0x052C` 拆分；若 `Progman` 下存在 `SHELLDLL_DefView`（Win11 分支）直接挂 `Progman`，否则枚举顶层窗口找到含 `SHELLDLL_DefView` 的 `WorkerW`（Win10 分支）。
- 挂载时清除 `WS_POPUP`、设置 `WS_CHILD`，按虚拟屏幕尺寸 `SetWindowPos`，并把窗口插到 `SHELLDLL_DefView` 之后（z 序位于桌面图标之下）。
- `detach`：`SetParent(hwnd, NULL)` 并恢复原窗口样式。
- 不做 SMTC 读取，也不承担渲染；SMTC 由主进程的 PowerShell sidecar 负责。

## 客户区铺满

`attach` 在 `SetWindowPos` 之后会按 `GetClientRect` 与桌面尺寸的差值继续扩窗（最多 4 次），
保证窗口客户区正好是桌面大小。原因：Electron 按客户区布局，`SetParent` 成子窗口后如果存在
非客户区，内容会只铺到左上角、右下露出黑边（实测窗口 3840×2160 时客户区只有 3818×2149）。

## 屏幕自适应

- 进程启动即声明 **Per-Monitor V2 DPI 感知**（失败退回 `SetProcessDPIAware()`），保证 `GetSystemMetrics` / `SetWindowPos` 使用物理像素，不同缩放（100%/125%/150%/200%）下尺寸正确。
- 挂载尺寸取 **虚拟桌面**（`SM_XVIRTUALSCREEN` 等），多显示器时覆盖整个虚拟桌面；`FillDesktop` 迭代扩窗直到客户区等于桌面，避免右下黑边。
- 新增 `relayout` 命令：分辨率/缩放/显示器增减后，主进程调用它重新按当前桌面矩形挂载（内部等价重新 attach），无需重建 helper。
