# 方寸（Fangcun）开发规则

Windows 个人工具箱的 Electron 应用。pnpm monorepo：`apps/desktop` 是 Electron 壳，`features/*` 每个功能一个 workspace 包，`shared/*` 是基座与共享层。**逐文件职责见 [`docs/1-方案与调研/0-总览/0-2-项目结构说明.md`](docs/1-方案与调研/0-总览/0-2-项目结构说明.md)**；架构背景见 `docs/1-方案与调研/0-总览/0-3-基座与功能包架构设计.md`；早期分层设计见 `docs/3-归档/Electron仓库结构.md`（归档）。

以下规则优先于通用默认习惯；与工具链冲突时先改工具链配置，再讨论例外。

## 常用命令

```powershell
pnpm dev                # 开发态（HMR）
pnpm typecheck          # 全仓 tsc --noEmit（会先跑 features:generate）
pnpm lint               # biome check
pnpm check:layers       # 主进程 / 渲染层 / shared / 功能包依赖边界
pnpm test               # vitest
pnpm verify             # typecheck + lint + test + build + 版本校验
pnpm screenshot home    # 离屏截图验证（先 pnpm build），支持页面与点击/输入场景
pnpm features:generate  # 重新生成 catalog / 主进程注册表 / 渲染页表
pnpm native:generate    # 重新生成 Android / 鸿蒙契约模型与主题令牌
pnpm native:check       # 校验原生生成物是否最新
```

## 项目结构

全仓目录、逐文件职责、生成物清单与新增功能包步骤见 [`docs/1-方案与调研/0-总览/0-2-项目结构说明.md`](docs/1-方案与调研/0-总览/0-2-项目结构说明.md)；全部文档的编号与用途见 [`docs/1-方案与调研/0-总览/0-1-文档索引.md`](docs/1-方案与调研/0-总览/0-1-文档索引.md)。

- 新增、删除、重命名文件，或文件职责发生变化时，必须同步更新该文档，与代码改动放在同一次提交。
- 新增或移动文档时：方案与调研归入 `docs/1-方案与调研/<编号>-<功能>/`（功能从 1 起，新增顺延 7、8…）；设计稿固定 `docs/2-设计稿/`，归档固定 `docs/3-归档/`；并在文档索引里登记。历史文档放进 `docs/3-归档/`，不再更新。
- 定位代码优先查该文档；文档与代码不一致时按 bug 处理，修文档或修代码都行，但不能放着不管。

## 代码规则

### 1. 中文注释

- 所有源码注释用中文；标识符、API 名称、错误码保持英文。
- 每个文件顶部、每个导出的函数 / 组件 / hook 上方写 1–2 行 JSDoc，说明用途与关键约束，不重复函数名。
- 复杂分支、算法、状态机、Electron / 平台行为相关的绕行（workaround）必须在代码旁注明原因：为什么这么做、不这么做会怎样。
- 不写逐行翻译代码的注释；显而易见的代码不注释。注释写「意图与约束」，不写「代码做了什么」。
- 改代码时同步改注释，过时注释按 bug 处理。

### 2. 文件规模与职责边界

- 拆分的目的是职责清晰、便于阅读，不是让行数达标。**禁止为了少行数强行拆分**；功能流程优先，一次用户操作从入口到结果应尽量完整地留在同一模块，跨文件时调用链必须能完整读懂。
- 参考上限：普通 TS 模块 ≤ 400 行；React 页面文件 ≤ 300 行；单个组件 ≤ 200 行；单个 CSS 文件 ≤ 400 行。超过时先判断职责，有清晰边界才拆；如果拆完只会增加 props 传递、上下文跳转或重复样板，就保持原样，功能完整比行数重要。
- CSS 按界面区块适度拆分即可；不要切成一堆几十行的小片，单文件能完整阅读优先。
- 拆分方向：UI 组件拆到 `src/ui/components/`（一个文件一个主组件）；纯函数与类型拆到同包 `src/shared/`；有状态逻辑抽成 hook；主进程按领域拆 `service.ts` / `handlers.ts`，`plugin.ts` 只保留注册装配。
- 一个组件文件里不要内嵌大段图标集、种子数据、格式化函数与业务请求；它们各有归属。
- 存量超标文件不要求一次性重写，也不为了达标而机械拆分；改动它时按功能顺带整理，新增代码不得让文件继续膨胀。
- 新增文件前先看现有目录是否已有合适归属，不因「怕耦合」而复制出近似模块。

### 3. 克制防御性编程

- 只在系统边界校验：IPC handler、preload 暴露的 API、文件 / 网络 / 子进程输入、外部 API 响应、用户可编辑配置。用 zod schema 解析一次，下游信任结果。
- 内部函数之间信任类型与调用方：不重复判空、不层层 `if (!x) return`、不用默认值掩盖错误。
- 禁止空 catch 或 catch 后静默返回假数据。捕获后要么记录日志并转换成用户可读错误，要么显式注明为何可以忽略（例如 `localStorage` 在 `file://` 下不可用）。
- 不为「以后可能要用」增加参数、配置项、接口抽象或回退分支；三行相似代码好过提前抽象。
- 不用 `any` / `as unknown as` 绕过类型；不对内部必然存在的值用 `??` 兜底。
- 外部依赖失败时按错误处理，不要重试风暴：明确重试次数或交给用户手动重试。

### 4. 风格与工具

- Biome 统一格式：2 空格缩进、单引号、无分号、行宽 100、尾随逗号。不要手写与 format 冲突的排版。
- 类型导入一律 `import type`（`verbatimModuleSyntax`）。
- 全仓 `strict` + `noUncheckedIndexedAccess`，不新增逐文件类型豁免；不引入 `tsconfig` `paths` 别名，靠 workspace 包真实解析。
- 依赖版本一律 `catalog:`，不在单个包写死版本。

### 5. React 与界面

- 优先复用 `shared/ui` 的控件与设计令牌（Button / IconButton / Input / Select / Tabs / Segmented / Tag / SidePanel 等）；不在功能包里复制同类控件，也不自造按钮、下拉、输入框、弹层这类基础控件。
- 需要而组件库没有的控件或变体（例如带在线状态点的页签）：先停下来问清楚是否在 `shared/ui` 新增或扩展，得到确认再动手；不允许先在功能包里写一份近似实现。
- 样式写各功能自己的 `styles.css`，沿用现有类名前缀；不引入新的 UI 框架或 CSS-in-JS。
- 数据获取与副作用集中在 hook 或边界函数，组件保持展示职责；组件 props 用显式类型，不从上下文隐式取业务数据。
- 用户可见文案用中文；日期、数字、空状态的展示格式与现有页面保持一致。

### 6. 主进程与通信

- 契约（IPC channel、事件 topic、DTO zod schema）放 `shared/contracts` 对应领域文件；功能包只 import，不私自定义跨进程格式。
- `plugin.ts` 只做注册与装配。handler 保持薄：解析入参 → 调服务 → 返回结果；业务逻辑放 service。
- 特权能力（SSH / ADB / 文件写入 / 子进程 / 系统路径）只允许在主进程；渲染侧通过 preload 桥调用。
- 安全校验在边界做一次即可，不要在内部每一层重复做权限或存在性检查。

### 7. 生成物与新增功能

- `*.generated.ts` / `features.generated.ts` / `catalog.generated.ts` 是生成物，禁止手改；改 `scripts/features.mjs` 或 `features.config.json` 后跑 `pnpm features:generate`。
- `apps/android/.../generated/` 与 `apps/harmony/.../generated/` 是原生契约与主题令牌生成物，禁止手改；改 `shared/contracts/src/native.ts` 或 `shared/ui/src/styles.css` 后跑 `pnpm native:generate`，提交前跑 `pnpm native:check`。
- 新增功能包：在 `features/<id>/` 建 npm 包并写 `fangcun` manifest（含 `tone` / `palette` / `icon` / `order`），加入 `features.config.json`，导出 `./plugin` 与 `./ui`；需要工作台卡片时声明 `widgets` 并导出 `./widgets`，需要收藏页实时状态时导出 `./status`。流程参考 `docs/1-方案与调研/0-总览/0-3-基座与功能包架构设计.md`。
- 功能包之间禁止相互 import；跨包共享代码上提到 `shared/*`。

### 8. 提交前检查

- 至少跑 `pnpm typecheck && pnpm lint && pnpm test`；改动涉及构建或功能清单时跑 `pnpm verify`。
- 不提交 `node_modules`、`out/`、`dist/`、`artifacts/`、`*.local.json`。

### 9. 界面改动的截图验证（强制）

- 任何影响渲染层界面的改动（页面、组件、样式、布局、交互、文案），在报告完成前必须执行 `pnpm build && pnpm screenshot <页面|场景>`，并逐张查看 `artifacts/screenshots/` 里的截图，确认无黑帧、无空白、布局与预期一致。typecheck 与单测通过不能替代这一步。
- 验证一律走离屏截图，不允许启动会弹到桌面上的 `pnpm dev` 窗口打断当前使用。截图模式由 `FANGCUN_CAPTURE` 控制：窗口全程不显示（离屏渲染，不进任务栏、不进切换器）、不抢焦点；状态隔离在 `artifacts/screenshot-profile/`，不得读写本机正在使用的应用配置。
- 交互改动必须补场景，而不是只截静态页面：在 `apps/desktop/scripts/screenshot.mjs` 的 `scenarios` 里按 `{ route, run(page), after?(page) }` 增加点击 / 输入步骤。元素定位用 `getByRole` / `getByLabel` / `getByPlaceholder`，禁止固定坐标点击；`after` 负责还原主题、删除新建数据等副作用，并等存档防抖落盘后再退出。
- 场景必须可重复运行：同一场景连续跑两次结果一致，不留下重复数据。无法自动验证的部分（拖拽、系统级窗口、真机 / 外部服务依赖）要在结论里明确写「未验证」，不能默认通过。
- 改动截图脚本本身时，至少跑一次「页面 + 场景」混合回归，确认主题、隔离配置与清理逻辑未被破坏。
- 截图产物 `artifacts/screenshots/` 只用于验证、不入库；截图脚本与场景定义属于开发工具，文件职责变化时同步更新项目结构文档。

### 10. Git 提交规范

仓库是本地 git 仓库，历史按功能模块组织：一个提交只做一件事、只属于一个模块。

**信息格式**

```
<type>(<scope>): <中文简述>
```

- `type`：`feat`（新功能）、`fix`（缺陷修复）、`refactor`（行为不变的重构）、`perf`（性能）、`style`（样式 / 排版，不影响逻辑）、`docs`（文档）、`test`（测试）、`build`（构建 / 打包）、`chore`（配置、脚本、版本号等杂项）、`revert`（回滚）。
- `scope` 取模块名：`desktop`、`shared`、`ui`、功能 id（`notes` / `phone` / `reader` / `servers` / `transfer` / `wallpaper`）、`helper`、`docs`、`repo`、`deps`、`tests`。纯文档提交可省略 scope。
- 简述用中文、动词开头，说明做了什么或为什么改，不超过 50 字，句末不加句号。
- 需要解释动机、取舍或破坏性变更时，空一行写正文；破坏性变更在脚注写 `BREAKING CHANGE: ...`。
- AI 协助完成的提交，在脚注加 `Co-Authored-By: Claude <noreply@anthropic.com>`。

示例：`feat(servers): 支持按分组批量重连服务器`、`fix(phone): 修复投屏小窗关闭后音频进程未释放`、`chore(deps): 升级 electron 到 45.4.1`。

**拆分粒度**

- 一个提交只包含一个模块（scope）的一件完整改动；跨模块改动按模块拆成多个提交。
- 例外：契约变更必须与使用方一起才能编译时，合并为一个提交，scope 取契约所属模块，正文列出涉及的模块。
- 生成物（`*.generated.ts`、`features.generated.json`、`catalog.generated.ts`）必须与生成器或 `features.config.json` 的改动放在同一提交。
- 新增、删除、重命名文件或职责变化时，`docs/1-方案与调研/0-总览/0-2-项目结构说明.md` 的同步更新放在同一提交。
- 依赖升级单独提交（`chore(deps): ...`），带上 `pnpm-lock.yaml`，不夹带功能改动。
- 纯格式化 / 重排不混入功能提交；只格式化本次改动的文件。

**提交前**

- 每个提交都应让仓库处于可构建状态：至少 `pnpm typecheck` 通过；涉及界面按规则 9 做截图验证；涉及构建或功能清单跑 `pnpm verify`。
- 一次提交涉及多个文件时先 `git status` / `git diff` 复核，确认没有 `artifacts/`、`out/`、`dist/`、`node_modules/`、`*.local.json`、日志或生成的 helper exe 混入。
- 未推送的提交可以 `git commit --amend` / 交互式 rebase 整理；已推送的提交只用 `git revert` 回滚。
- 提交信息由 `.githooks/commit-msg` 校验；本仓库已配置 `core.hooksPath=.githooks`，新克隆需执行一次 `git config core.hooksPath .githooks`（非 Windows 还需 `chmod +x .githooks/commit-msg`）。

## 不采用的写法

- Turborepo / Nx、changesets、每个功能拆 service / ui 两个包：内部包全是源码直引，没有可加速的构建环节。
- 在功能包之间共享代码、把功能包当 contract 包用。
- 用 `paths` 别名、多套解析路径；用 `any` 或断言换类型安静。
- 给不可能发生的场景写兜底、给未定的需求提前加抽象。
- 为了压行数把完整功能流程切碎，再用大量 props / 上下文在文件之间搬运；拆分要服务于职责和可读性。

## AI 多模型协作

Fangcun 多模型协作的权责与交接流程以 [docs/1-方案与调研/0-总览/0-8-AI协作开发规则.md](docs/1-方案与调研/0-总览/0-8-AI协作开发规则.md) 为准：GPT-6.2 Astra 负责设计 / 决策，Claude 按批准范围实现，OpenCode 的 DeepSeek Free 负责独立验证。Claude 不得自行改变已批准范围；验证结论须有实际命令与证据。
