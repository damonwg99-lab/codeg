# CodeG 二开分支合并 main 操作手册（Merge Playbook）

> 沉淀自任务 91（合并 main v0.30.0，2026-09-03）。供后续每次同步上游时复用。
> 二开分支线：`release/ai-platform-merage-*`（版本 1.1.x）；上游：`main`（版本 0.x.y）。

## 一、合并标准流程（六步法）

### 第 1 步：预检评估
```powershell
git status                        # 必须工作树干净
git fetch origin
git merge-base HEAD main          # 找到上次同步点
git log --oneline HEAD..main | Measure-Object -Line   # 上游领先多少
git log --oneline main..HEAD | Measure-Object -Line   # 二开领先多少
```
判断规模：上游领先 >50 个提交时做好打硬仗准备（本次 0.28.1→0.30.0 积压了 166 个提交）。

### 第 2 步：摸清双方改动交集
```powershell
$mainFiles = git diff --name-only <merge-base> main
$curFiles  = git diff --name-only <merge-base> HEAD
$both = $mainFiles | Where-Object { $curFiles -contains $_ }   # 潜在冲突文件
$both.Count
```
交集文件按下面的"冲突分类学"预判处理方式。

### 第 3 步：试合并看真实冲突
```powershell
git merge main --no-commit --no-ff
git diff --name-only --diff-filter=U   # 实际冲突清单
```
用 `--no-commit` 拿到全貌再动手，随时可 `git merge --abort` 止损。

### 第 4 步：按分类逐个解决（见第二节）

### 第 5 步：编译驱动修复"隐形冲突"
git 报告无冲突 ≠ 合并正确。**必须跑编译**，让类型系统暴露"自动合并但语义不兼容"的问题：
```powershell
pnpm install        # lockfile 更新
pnpm build          # TS 全量类型检查 —— 本次暴露 2 处此类问题
cargo check --features test-utils                       # 桌面
cargo check --no-default-features --bin codeg-server    # 服务器
cargo check --no-default-features --bin codeg-mcp       # MCP
```

### 第 6 步：默认快速验证 + 提交（2026-11-01 起）

**增量合并默认跑快速模式**，避免全量验证拖慢节奏：

```powershell
pnpm build
cargo check --features test-utils
cargo check --no-default-features --features server-bin --bin codeg-server
pnpm exec eslint src --rule "prettier/prettier: off"
pnpm exec vitest run <本次改动/冲突涉及的文件> --no-file-parallelism
```

- 快速模式必跑：`pnpm build`（类型检查）+ 桌面/服务器 `cargo check` + 定向 vitest。
- 不在每次合并跑：三模式 clippy、全量 `pnpm test`、`cargo test --no-run`（30 分钟级）。
- 遇到以下情况升级为完整验证：改动触及 Rust 签名 / 共享类型 / DB 迁移；上游含大重构；发版前或合入 `release/ai-platform` 前。

完整验证链（按需）：
```powershell
pnpm test
cargo clippy --all-targets --features test-utils -- -D warnings
cargo clippy --no-default-features --features server-bin --bin codeg-server --lib -- -D warnings
cargo clippy --no-default-features --features mcp-bin --bin codeg-mcp -- -D warnings
cargo test --no-default-features --features server-bin --bin codeg-server --lib
cargo test --features test-utils --no-run
```
提交信息惯例：`Merge branch 'main' into release/ai-platform-merage-vX.Y.Z`。

## 二、冲突分类学（本次 13 个冲突的归纳）

| 类型 | 特征 | 处理方式 | 本次实例 |
|---|---|---|---|
| A 版本号 | version 字段两边各走各的版本线 | **保留二开版本**（用户已确认惯例：0.28.x 合并时保留 1.1.5，本次保留 1.1.6） | package.json / Cargo.toml / tauri.conf.json |
| B lockfile | Cargo.lock / pnpm-lock.yaml | 取一侧 → 编译重新生成 → **检查 tauri npm/crate 版本配对**（见第四节坑 1） | Cargo.lock（取 main 后 cargo check 重生成，再手动 update 对齐） |
| C 注册表类 | 两边往同一个表/列表加条目 | **两边都保留** | lib.rs 模块声明（二开 modules + main 的 open_in）、workbench-content.tsx 路由标题表（二开 platform 路由 + main canvas） |
| D 纯 import | import 语句互相穿插 | 两边都保留 | message-list-view.tsx、ai-elements-adapter.ts、clone-dialog.tsx |
| E main 重构 vs 二开字段 | main 把代码重构成新结构（helper/新函数），二开在同区域加了字段/分支 | **以 main 新结构为骨架，把二开内容移植进去** | connection.rs：采用 main 的 `test_delegation_injection()`，把二开的 `decomposition` 字段补进 helper；isTurnAnswerPart 的 switch 补 `decomposition` case |
| F 组件语义合并 | 同一组件两边各加了一套功能 | 语义拼接，两边功能都保留 | conversation-context-bar.tsx：二开 scoped picker（项目内仓库作用域）+ main 的 override（canvas 卡片）分支，onSelect/onSelectChatMode 里 override 分支前置 |
| G 隐形调用点 | 二开文件调用了 main 改过签名的共享组件（git 不报冲突） | **pnpm build 暴露后按 main 新签名补齐** | repo-git-operations.tsx 补 `worktreeNodes` prop（照抄 main 侧 branch-dropdown 的写法） |

判断口径（用户已确认的规则）：
1. 两边功能都要保留
2. main 做了优化的地方以 main 为主，再整合二开内容
3. 拿不准的必须问用户，不要自作主张

## 三、二开资产地图（冲突高发区）

前端：
- `src/components/platform/`、`src/lib/platform/`（decomposition-parser 等）
- `src/contexts/platform-context.tsx`、`src/hooks/use-platform*`、`src/hooks/use-auto-create-project.ts`
- `src/lib/folder-scoping.ts`（作用域选择逻辑，刻意隔离上游重构的样板）
- workbench 路由扩展：project/task/release/kanban/archive 等 route id
- `PlatformDecompositionBridge`、`usePlatform()`、`GoalControlProvider` 组合点是重点合并区
- 自定义类型变体：`AdaptedContentPart` 的 `decomposition`、`DelegationInjection` 的 `decomposition` 字段

后端：
- `commands/{knowledge,project,release,file_search,office_tools,...}` 模块
- `db/service/platform_*`、`db/entities` 平台表
- `acp/decomposition`、`acp/context_injection.rs`

i18n：10 语言 json，自动合并成功率高，合并后靠 pnpm build 兜底。

## 四、已知坑与预存问题（判断"是否合并引入"的参照）

### 坑 1：tauri npm/crate 版本配对
Cargo.lock 取 main 侧后，Rust 侧 tauri 可能落后 npm 侧的 minor 版本，构建时报
`Found version mismatched Tauri packages`。修法（Cargo.toml 约束是宽松的 `version = "2"`）：
```powershell
cargo update -p tauri --precise <npm侧大版本一致的最新>
cargo update -p tauri-plugin-dialog --precise <同上>
```
本次：2.10.2→2.11.5、2.6.0→2.7.2，与 npm `^2.11.1`/`^2.7.2` 配对。

### 坑 2：lockfile 重新生成不会自动升级
cargo 按最小满足原则保持 lock 已有版本，"重新生成"≠"升到最新"。

### 预存问题（合并前就存在，勿误判为合并引入）：
1. **前端测试 55+ 确定性失败**：workspace-folder-dialog（26）、sidebar-conversation-list（29+），根因 `usePlatformContext must be used within PlatformProvider` —— 测试没有 PlatformProvider 包裹。
2. **eslint 全仓 CRLF 错误**（35.9 万条 `Delete ␍`）：Windows 检出行尾配置问题，prettier endOfLine 未配置/检出为 CRLF。
3. **cargo test 无法运行**：测试 exe 启动即 `0xC0000139` —— 测试 exe 无内嵌 manifest，加载 System32 的 comctl32 v5 缺 `TaskDialogIndirect`（v6 独有导出）；应用 exe 有 Tauri manifest 所以正常。修复方向：build.rs 加 `cargo:rustc-link-arg-tests=/MANIFEST:EMBED` + manifest 文件。**判定手段：临时 worktree 上构建合并前代码做对照实验。**
4. **大并行编译页面文件不足**：`os error 1455`，且会让构建缓存进入损坏状态（rlib/E0460/E0463 报错连环出现，单 crate 清理无法收敛，只能 cargo clean 全量重建）。预防：`cargo test -j 2` 或调大 Windows 页面文件。
5. **vitest 全量并行下的偶发失败**：task-settings-dialog、forge-page 单文件跑全部通过，属负载型 flaky。
6. 自动更新检查失败日志（`[Update] check failed ... damonwg99-lab/codeg`）：应用进程没走代理直连 GitHub，reqwest 只认 HTTP_PROXY/HTTPS_PROXY 环境变量，无功能影响。

## 五、降低未来合并痛苦的结构性建议（按性价比排序）

1. **小步高频合并**：本次痛苦的根源是积压（0.28.1→0.30.0，166 个提交、463 个文件）。建议每个上游 minor 版本发布后就合一次（0.31.0 一出就合），冲突量级会从 13 个文件降到 2-3 个。
2. **开启 git rerere**：`git config rerere.enabled true`。相同冲突的解决方案会被记住并自动复用——对"每次都合同样的表/模块声明"这类冲突立竿见影。
3. **推广 folder-scoping 模式**：`@/lib/folder-scoping` 的注释写明"All logic lives in `@/lib/folder-scoping` so main's component refactors never touch it"——二开逻辑全部抽进独立模块，上游文件里只留 1 个 hook 调用点。把这套模式推广到所有高冲突组件（message-list-view、adapter 等），冲突会从"内容合并"退化为"声明合并"。
4. **少改上游共享文件**：command.tsx 的 max-h 这类小改动，能用 CSS 变量/包装组件实现就不要直接改上游文件，直接改 = 永久冲突源。
5. **上游 breaking changes 清单**：维护一份"main 频繁重构的共享组件"清单（BranchSelectorList、MessageListView、ai-elements-adapter、DelegationInjection），每次合并先看这些组件的 CHANGELOG/签名变化，主动排查二开调用点（rg 组件名），不等编译报错。
6. **版本自检脚本**：合并后自动核对（a）三处 version=1.1.x 一致（b）tauri npm/crate minor 配对（c）Cargo.lock 中二开自定义依赖仍在。可做成 `scripts/post-merge-check.ps1`。
7. **合并决策记录**：像本次一样把"版本保留 1.1.6、样式以 main 为准"等决策沉淀进本手册，避免每次重新纠结。

## 六、合并档案

### v0.30.0（2026-09-03，任务 91）
- 合并基数：ae18f33e（v0.28.1）；上游领先 166 commits / 463 files；二开领先 140 commits / 177 files
- 冲突 13 文件全部解决；连带修复 2 处隐形冲突 + 2 处 clippy 新 lint
- 验证：cargo check ×3 ✅ / clippy ×3 ✅ / pnpm build ✅ / pnpm test 预存失败 ⚠️ / cargo test 环境受阻 ⛔（见第四节坑 3）
- 用户决策记录：版本保留 1.1.6；command.tsx 采用 main 的 18.75rem
- 详细报告：`_knowledge/.private/tasks/91/ai-intermediate/merge-report.md`

### v0.40.0（2026-10-25）
- 合并基数：592131c7（v0.34.0）；上游领先 543 commits / 1090 files（含聊天区大重构：message-input −414 行、content-parts-renderer −3092 行、aux-panel tab 体系推倒重来、connection.rs ±2.4 万行）
- 冲突 25 文件 ≈44 处；冲突规模趋势 v0.31.0→9 / v0.34.0→9 / v0.40.0→25（积压 + 大重构叠加）
- 上游 7 个新迁移全部落库成功；上游新增"迁移名序"测试，改为按 upstream/platform 两个系列分别校验
- 隐形冲突 2 处：companion 测试夹具缺 `result` 字段、adapter 测试夹具缺 `pageHandoffName`；测试期望更新 37 处（tab 数量 +1）
- 用户决策记录：版本保持 1.2.6；迁移排序测试改为分系列校验；react 系依赖取上游（react-day-picker 回落 9.x）
- 附带修复：next-themes script 触发 React 19.2 告警（纯上游也有的生态问题，scriptProps 降级修复）；面板关闭时 defaultSize 越界告警（1.2.6 起既有）

### 结构性收敛（2026-10-25，降低未来冲突）
接入点统一标记 `[ai-platform]`（grep 可审计），并完成两项收敛：
1. **layout.tsx**：PlatformProvider（D31 已失效——ConversationRuntimeProvider 已是透传 shim）与工作台 overlay 分屏抽成
   `platform/platform-shell-provider.tsx` + `platform/workbench-overlay-split.tsx`，
   layout.tsx 对上游的接触面 **+233 行 → +37 行**
2. **lib.rs**：platform 命令模块 import 拆独立 `use` 行，上游 import 列表从此不被触碰

### v0.45.0（2026-11-16，任务 91）
- 合并基数：94adaddc（v0.42.3）；上游 96 commits / 514 files；二开 247 commits / 235 files
- 冲突 9 文件：4 个版本/锁文件机械冲突；`use-reference-search.ts`（main 渐进式后端搜索 + 二开知识库 context 分组）；`conversation-detail-panel.tsx`（main liveRuns + 二开 decomposition bridge）；`search-command-dialog.tsx`；`content-parts-renderer.tsx`（保留 decomposition 卡片，接受 main 删除 CollabAgentCard）；`ai-elements-adapter.test.ts`（两套测试并存）
- 用户决策记录：Files 页签完全按 main（输入才搜索，删除二开 `file-search-filter`）；版本保持 1.2.11，审查后升 1.2.12；接受 main 删除旧协作卡片（collab-agent-card / agent-capsule / async-task-strip）；本次快速验证
- 验证：`pnpm build` ✅ / 桌面 `cargo check` ✅ / server `cargo check` ✅ / 定向 vitest（消息/适配器/平台/搜索/文件树/i18n）✅ / 冲突文件 eslint ✅

### v0.47.0（2026-11-20，任务 91）
- 合并基数：bd88b9dac（上游 v0.45.0）；上游 101 commits / 627 files；二开 243 commits
- 冲突 8 文件：4 个版本/锁文件机械冲突；`db/entities/mod.rs`（srn_web_login + platform_* 并存）、`workspace/layout.tsx`（采纳 HarnessViewHost 结构 + 保留 PlatformShellProvider）、`message-input.tsx`、`workbench-content.tsx`
- 隐形冲突 3 处：`EventEmitter::Tauri` 改为 `RetainedAppHandle`，二开 3 处改用 `EventEmitter::from_app()`
- 用户决策记录：版本保持 1.2.11；快速验证
- 验证：`pnpm build` ✅ / 桌面 `cargo check` ✅ / server `cargo check` ✅ / 定向 vitest（19 文件 789 用例）✅

### v0.49.0（2026-11-27，任务 91）
- 合并基数：a7427c4e6（上游 v0.47.0）；上游 292 commits / 933 files（含 0.48.0 / 0.48.1）；二开 243 commits / 233 files
- 冲突 22 文件：4 个版本/锁文件机械冲突，10 个 i18n（`mentionGroupContext` + `mentionManageAssistants` 并存），8 个代码文件
- 上游本批最大变更是**个人助理（personal-agent）体系**：新增 `personal_agent` 工具、`PersonalAgentProvider`、`personal_agent/*` 后端模块、4 个新迁移；assistants 的前端数据源从 `assistants-store` 迁到 `personal-agent-roster-store`（`useReferenceSearch` 随 main 改用 `useRoster`，二开只保留 `kbDocs` 分组）
- 其他代码冲突：`acp/connection.rs` 工具清单并集（`decomposition` + `personal_agent`）、`db/entities/folder.rs` 双变体、`layout.tsx`（含删除二开旧 `defaultPanelSize`，改用 main `startSize`）、`composer/types.ts`、`message-input.tsx`、`conversation-detail-panel.tsx`（采纳新 props + 保留 PlatformDecompositionBridge）、`workbench-route-context.tsx`（main `lastHomeRoute` + 二开 `routeParams/back`）
- 隐形冲突：**无**（TS + 桌面/服务器 cargo check 一次通过）
- 用户决策记录：版本保持 1.2.12（审查后升 1.2.13）；快速验证；不推送
- 验证：`pnpm build` ✅ / 桌面 `cargo check` ✅ 8m32s / server `cargo check` ✅ 4m31s / 定向 vitest（22 文件 706 用例）✅ / 冲突文件 eslint ✅ / 二开独占 175 文件逐字节一致 ✅

### v0.51.1（2026-12-04，任务 91）
- 合并基数：1c175f149（上游 v0.49.0）；上游 163 commits / 387 files（含 0.50.0 / 0.50.1 / 0.50.2 / 0.51.0 / 0.51.1）；二开 246 commits / 232 files
- 分支接续：从 `release/ai-platform-merge-main-v0.49.0` 切出（v0.49.0 尚未合入 release/ai-platform），沿用 v0.45→v0.47 的接续做法
- 冲突 **仅 4 个机械冲突**（version ×3 + Cargo.lock）；无代码冲突、无隐形冲突
- 上游重点：个人助理交接/忽略/活动面板重做、模型供应商按 API 协议匹配、Antigravity CLI 托管安装 + Turbo、ACP 版本升级、任务重新排队续会话
- 新增 3 个上游迁移（`personal_agent_watch_error_kind` / `model_provider_protocols` / `personal_agent_handoff`）；上游删除 6 个旧文件，二开无引用
- 用户决策记录：版本保持 1.2.12；接续 v0.49.0 合并分支；快速验证；不推送
- 验证：`pnpm build` ✅ / 桌面 `cargo check` ✅ 10m09s / server `cargo check` ✅ 5m43s / 定向 vitest（15 文件 634 用例）✅ / eslint ✅ / 二开独占 199 文件逐字节一致 ✅ / `[ai-platform]` 16 文件无丢失 ✅

### 入口移除（2026-12-04，任务 91）
- `bd052f5b3` 隐藏会话框任务上下文图标；`f1f4a5152` 摘除任务分解接线（二开实现全保留）
- 原则：只摘上游文件里的接线，二开独有文件与后端命令/实体/DB 表全部保留
- 恢复：`git revert` 上述提交，或套用 `_knowledge/.private/tasks/91/ai-intermediate/{task-icon,decomposition}-wiring-off.patch`
- 冲突面变化：`content-parts-renderer.tsx` 已与上游一致；adapter 只剩 `stripCodegInjection`；detail-panel 只剩 `flushPendingTaskLink`；message-input 由 11 个二开 hunk 降到 9 个
- 详见 `_knowledge/.private/tasks/91/ai-intermediate/task-entry-removal-v0.49.0.md`

## 七、接入点清单（`[ai-platform]` 标记处 = 冲突时保留二开内容的点）

Rust：lib.rs（mod platform、import 块、manage、generate_handler 注册块）、web/router.rs（一行 merge）、
app_state.rs（platform_manager + decomposition）、codeg_server.rs（+1 行）、acp/connection.rs（decomposition 4 处 + 工具清单字符串）、
acp/delegation/companion.rs（feature 2 处）、commands/conversations.rs（删除清理钩子）、db/migration/mod.rs（13 个交错迁移）、
db/entities/folder.rs（platform_repo 变体）、Cargo.toml（rayon/yaml-rust2 + version）

前端：workspace/layout.tsx（PlatformShellProvider 接线 + FolderLayoutShell，位于 main 的 PersonalAgentProvider 之内）、
contexts/workbench-route-context.tsx（routeParams/fromRoute/back 叠加在 main 的 lastHomeRoute/store 同步之上）、
lib/aux-panel-tab-order.ts、lib/mention-panel-prefs.ts、components/layout/aux-panel.tsx（4 点）、
chat/composer/types.ts（inject* 字段）、chat/composer/use-reference-search.ts（kbDocs 分组）、
chat/message-input.tsx（预填引用 / @ 知识库数据源 / 注入引用事件监听 3 点）、
conversations/conversation-detail-panel.tsx（flushPendingTaskLink 1 点）、lib/adapters/ai-elements-adapter.ts（stripCodegInjection）、
i18n 10 语言（knowledgeBase / mentionGroupContext）
（注：任务分解与任务图标接线已于 2026-12-04 摘除，`content-parts-renderer.tsx` 已与上游一致）

机械冲突（每次必有，30 秒级）：package.json / Cargo.toml / tauri.conf.json 的 version 三处（保持 1.2.x 线，用户已确认）、
Cargo.lock / pnpm-lock.yaml（**取上游侧后重新生成，不要手工解**）

## 八、用户确认的长期策略（2026-10-25 讨论）
1. **合并节奏**：上游每个 minor 版本发布后一周内合并一次（积压是最痛的放大器：9→9→25 的曲线直接相关）
2. **版本号**：维持二开 1.x 版本线不变，接受三处 version 字段的机械冲突
3. **验证口径**：Windows 上桌面模式 cargo test 只编译不运行（`--no-run`，上游 CI 同款策略），可执行测试由 server/cli 模式承担
4. **默认验证模式**：增量合并默认快速模式（build + 桌面/服务器 check + 定向 vitest）；三模式 clippy、全量测试、cargo 测试编译仅在改签名 / 大重构 / 发版或合入主线前执行
