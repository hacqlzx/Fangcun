# 方寸 · Android 端

空白原生工程，只包含最小 Activity 与主题，界面按场景单独编写。

## 结构

- `app/`：应用模块，包名 `com.fangcun.app`。
- 目标 SDK 35，最低 SDK 26，Kotlin + Gradle Kotlin DSL。

## 约定

- 本目录不是 pnpm workspace 成员，不参与 `pnpm install` 与前端构建。
- 共享契约与设计令牌由根目录 `pnpm native:generate` 生成到 `app/src/main/java/com/fangcun/app/generated/`，生成物不手改。
- 已配置 kotlinx.serialization 插件与运行时，生成模型可直接用于 JSON 映射。
- `GeneratedCheck.kt` 是技术验证探针，确保生成物参与编译；接入业务后删除。

## 构建

用 Android Studio 打开 `apps/android`，或在本机安装 Gradle 后执行：

```powershell
gradle :app:assembleDebug
```

已验证：Gradle 9.3.1 / AGP 8.7.3 / Kotlin 2.1.0，`assembleDebug` 通过。
