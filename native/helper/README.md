# Fangcun.Helper

壁纸桌面挂载 helper：把 Electron 壁纸窗挂到 Windows 桌面的 `Progman` / `WorkerW` 之下，等价旧仓库 `Runtime/DesktopHost.cs` 的挂载分支。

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
{"cmd":"quit"}
```

回复示例：

```json
{"ok":true,"mode":"ready","pid":1234}
{"ok":true,"mode":"progman","detail":"parent=Progman hwnd=0x... z=behind-defview"}
{"ok":false,"mode":"failed","detail":"未找到 Progman/WorkerW"}
```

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
