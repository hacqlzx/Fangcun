# 方寸 · 鸿蒙端

空白原生工程（Stage 模型），只包含入口 Ability 与一张占位首页，界面按场景单独编写。

## 结构

- `AppScope/`：应用级配置与图标。
- `entry/`：入口 HAP 模块，包含 `EntryAbility` 与 `pages/Index`。
- `hvigor/hvigor-config.json5`：hvigor 模型版本与执行参数。
- `build-profile.json5`：API 26.0.1（HarmonyOS 26.0.1），产品与模块配置。

## 约定

- 本目录不是 pnpm workspace 成员，不参与 `pnpm install` 与前端构建。
- 共享契约与设计令牌由根目录 `pnpm native:generate` 生成到 `entry/src/main/ets/generated/`，生成物不手改。
- `GeneratedProbe.ets` 是技术验证探针，确保生成物参与编译；接入业务后删除。
- 未提交签名配置：用 DevEco Studio 打开后按提示配置自动签名。
- 图标取自 `apps/desktop/resources/branding/fangcun.png`，替换品牌资源时同步更新。

## 构建

用 DevEco Studio 打开 `apps/harmony`，Sync 后运行 `entry` 模块。命令行方式：

```powershell
$env:DEVECO_SDK_HOME = 'D:\Software\Apps\DevEco Studio\sdk'
$env:NODE_HOME = 'D:\Software\Apps\DevEco Studio\tools\node'
hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon
```

已验证：DevEco 26 / hvigor 6.26.20 / API 26.0.1，`assembleHap` 通过（未签名）。
