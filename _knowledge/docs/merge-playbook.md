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

后端（v0.54.0 起，模块路径在 crate 里）：
- 根包：`src-tauri/src/{platform/**、commands/{project,task,knowledge,file_search,branch_board}.rs、
  web/{handlers/*,router_platform.rs}、invoke_handler.rs（group_platform 分组）}`
- `crates/codeg-db-schema/src/db/{entities/platform_*, migration/m*_platform_*}`（平台表与迁移）
- `crates/codeg-core/src/db/service/platform_*`、`crates/codeg-core/src/models/platform_*`（含 `branch_board`）
- `crates/codeg-acp/src/acp/{decomposition,context_injection}.rs`
- `apps/codeg-mcp/src/decomposition.rs`（`create_task_decomposition` 的确认文本与工具 schema 条目）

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

### 坑 3：上游拆成 Cargo workspace 后（v0.52 起）
二开 Rust 文件若在上游被搬走的目录里，git 会给出"file location conflict"并把我方文件**放到新路径**（stage 2 = ours），
解决就是 `git add` 新路径。之后要补的：
1. `src-tauri/Cargo.toml` 的 `[workspace.package] version` 是唯一版本源（根包 `version.workspace = true`）
2. 新命令注册进 `src-tauri/src/invoke_handler.rs` 的某个 `command_group!`（不再是 lib.rs 里的巨型 `generate_handler!`）
3. crate 之间不能越层引用：`codeg-acp` 里的二开文件若要访问 db service，写 `codeg_core::db::service::…`
4. `apps/codeg-mcp` 不依赖任何上层 crate：原来写在 `crate::acp::decomposition` 的工具确认函数要放进 app 自己
5. sea-orm 2.0 起 `execute`/`query_all` 只收 `&S: StatementBuilder`，裸 `Statement` 用 `execute_raw` / `query_all_raw`
6. `AppDatabase` 不再 `Clone`：需要所有权时按上游惯用法 `AppDatabase { conn: db.conn.clone() }`
7. 上游的"冻结迁移清单"测试（`migrations_are_the_released_ones_in_order`）要把二开迁移**按执行顺序**加进去，
   与二开的"分系列校验"测试并存

### 坑 4：clippy 版本漂移会打红上游代码
仓库不 pin rust-toolchain，本机 clippy 1.96 会对上游代码报 `nonminimal_bool`（`!x.is_some_and(f)` 等）。
判定：报错文件全是上游未改动的文件 ⇒ 工具链差异，按建议改写即可（语义等价）。

### 预存问题（合并前就存在，勿误判为合并引入）：
1. **前端测试 55+ 确定性失败**：workspace-folder-dialog（26）、sidebar-conversation-list（29+），根因 `usePlatformContext must be used within PlatformProvider` —— 测试没有 PlatformProvider 包裹。
2. **eslint 全仓 CRLF 错误**（35.9 万条 `Delete ␍`）：Windows 检出行尾配置问题，prettier endOfLine 未配置/检出为 CRLF。
3. **cargo test 无法运行**：测试 exe 启动即 `0xC0000139` —— 测试 exe 无内嵌 manifest，加载 System32 的 comctl32 v5 缺 `TaskDialogIndirect`（v6 独有导出）；应用 exe 有 Tauri manifest 所以正常。修复方向：build.rs 加 `cargo:rustc-link-arg-tests=/MANIFEST:EMBED` + manifest 文件。**判定手段：临时 worktree 上构建合并前代码做对照实验。**
4. **大并行编译页面文件不足**：`os error 1455`，且会让构建缓存进入损坏状态（rlib/E0460/E0463 报错连环出现，单 crate 清理无法收敛，只能 cargo clean 全量重建）。预防：`cargo test -j 2` 或调大 Windows 页面文件。
5. **vitest 全量并行下的偶发失败**：task-settings-dialog、forge-page、acp-agent-settings 等单文件跑全部通过，属负载型 flaky。**完整验证时**：全量跑完把失败文件串行复跑一次（`--no-file-parallelism`）再判定。
6. **本机文件关联会让 `open_in` 测试失败**：`HKCR\.md` 关联到会执行代码的程序（本机是 Terax）时，`runs_code_when_opened` 判定为真，3 个 `local_file_*` 用例红。
7. **`C:\Program Files\ZCode` 真实安装**会让 `acp::zcode` 的"未安装"用例失败（测试假设该固定路径为空）。
8. **Windows 符号链接测试**需要开发者模式/管理员权限（OS error 1314）。
9. **个人助理测试栈溢出**：`codeg-personal-agent` 有 1 个深递归用例在默认栈下 `STATUS_STACK_OVERFLOW`，设 `RUST_MIN_STACK=16777216` 即通过。
10. 自动更新检查失败日志（`[Update] check failed ... damonwg99-lab/codeg`）：应用进程没走代理直连 GitHub，reqwest 只认 HTTP_PROXY/HTTPS_PROXY 环境变量，无功能影响。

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

### v0.54.0（2026-12-12，任务 91）
- 合并基数：f00a427aa（上游 v0.51.1）；上游 **673 commits / 1794 files**（含 0.52.0 / 0.53.0 / 0.54.0）；二开 232 files
- **上游把 Rust 后端拆成 Cargo workspace**：`src-tauri/src/{acp,db,models,...}` → `crates/codeg-{base,protocol,db-schema,history,macros,extension,core,acp,work,harness,personal-agent}` + `apps/codeg-{cli,mcp,computer-helper}`；根包只剩薄壳与 re-export；`generate_handler!` 拆到 `src-tauri/src/invoke_handler.rs` 的分组里
- 冲突 59 文件：46 文件位置冲突（二开 12 实体 / 13 迁移 / 12 service / 7 model / 2 acp 随上游迁入 crate）+ 13 内容冲突
- 用户决策记录：二开 Rust 模块**随上游迁入 crates**；版本合并期保持 1.2.13（审查后升 1.2.14）；release.yml 保留仅 Windows 并**删除上游新增的 build-docker**；完整验证
- 隐形冲突 8 处：`context_injection` 的 `crate::db::service` → `codeg_core::db::service`；`build_decomposition_confirmation` 迁到 `apps/codeg-mcp/src/decomposition.rs`（codeg-mcp 不依赖 codeg-acp）；sea-orm 2.0 `execute`/`query_all` 改收 `&S`（→ `execute_raw` / `query_all_raw`，5 处）；`AppDatabase` 不再 `Clone`（→ `AppDatabase { conn: db.conn.clone() }`）；companion 测试夹具补上游新字段
- 测试期望更新：上游"冻结迁移清单"测试加入 13 个 platform 迁移与 FTS 迁移；aux-tabs 期望数组加入 `knowledge_base`；工具字节预算 56500（二开工具 1720→1036 字节）；bubble CSS 测试按行尾归一（Windows CRLF）
- 验证：`pnpm build` ✅ / 桌面·服务器·apps `cargo check` ✅ / 三档 clippy 全绿 ✅ / 服务器模式 1684 用例（3 个环境型失败）/ codeg-core·work·harness·personal-agent 桌面测试 ✅ / crates+apps 全绿 ✅ / `pnpm test` 15566 用例（17 个全量并行超时，串行复跑 ✅）/ eslint 517 文件 ✅ / crate-boundaries ✅ / tracing-targets 925 文件 ✅ / 二开 141 新增文件全在位 ✅
- 合入：用户测试通过后快进合入 `release/ai-platform` @ 45872a7c1；版本升 `1.2.14`（09152380b）；tag `v1.2.14` 已推送
- 详细报告：`_knowledge/.private/tasks/91/ai-intermediate/merge-report-v0.54.0.md`

### v0.55.0（2026-12-16，任务 91）
- 合并基数：`727d7d390`（上游 v0.54.0）；上游 62 commits / 165 files；二开 253 commits
- 分支：`release/ai-platform-merge-main-v0.55.0`（自 `release/ai-platform` @ `4b47202bc` 切出），合并提交 `dafa4c026`
- 冲突仅 4 个机械冲突：version ×3 + Cargo.lock；无代码冲突、无编译隐形冲突
- 上游重点：chat 轮次/提示词配对重构、Windows 服务器自更新、Files 页签进入 chat 模式（`resolveAuxTabView` 新返回 `showChatTabs` / `filesDisabled`）、folder `~` 展开、inline-code HTTP(S) 链接、性能优化（隐藏 spinner、rAF 轮询）
- 测试期望适配 1 处：`aux-panel.test.tsx` 上游新增 chat 页签换位用例，`storedOrder()` 期望加入二开 `knowledge_base`（位于 `session_details` 之后）
- 用户决策记录：版本保持 `1.2.14`；快速验证；不推送、不合入 `release/ai-platform`，待测试
- 验证：`pnpm build` ✅ / 桌面 `cargo check` ✅ / server `cargo check` ✅ / 定向 vitest（aux-panel、aux-tabs、conversation-detail-panel、ai-elements-adapter）✅
- 合入：用户测试通过后快进合入 `release/ai-platform` @ `8a21ce733`；版本升 `1.2.15`（`7658dad36`）；`pnpm build` ✅ / 桌面 `cargo check` ✅ / server `cargo check` ✅；`release/ai-platform` 与 tag `v1.2.15` 已推送 origin
- 详细报告：`_knowledge/.private/tasks/91/ai-intermediate/merge-report-v0.55.0.md`

### v0.57.0（2026-12-22，任务 91）
- 基线 `release/ai-platform` @ `7b07676cd`（v1.2.16，含 `feat/git-changes-repo-switcher`）；上游 `origin/main` v0.57.0 @ `1b30490d9`（含 0.56.0/0.57.0）；上游 239 commits / 1331 files；二开 271 commits / 251 files
- 分支：`release/ai-platform-merge-main-v0.57.0`（自 `release/ai-platform` 切出），合并提交 `da0c27728`；版本保持 `1.2.16`
- 上游重点：relay / SpaceRing 远程访问（`codeg-relay-proto`、`codeg-relay-client`、`apps/codeg-relay`、`relay-shell`）、mobile app + `codeg-mobile-core` + 移动端插件、push gateway（`apps/codeg-push`）、remote-access 设置/状态栏改版、5 个新迁移（relay/direct_device/conversation_read_state/device_group/native_push）、`web/runtime.rs`、`workspace-providers.tsx`、`AuxTabFrame/AuxTabHeader`、`RichComposer` 接管 prompt suggestion、4 个独立 workflow
- 冲突 26 文件：4 机械（version ×3 + Cargo.lock）；4 Rust 注册表（prelude/entities、invoke_handler 组、web/handlers/mod、web/mod）；8 前端语义（layout、message-input、detail-panel、3 个 aux-panel tab、sidebar、workbench-route-context）；10 i18n（键并集）
- 隐形冲突：main 把桌面 `AppState` 构造迁入 `web/runtime.rs::desktop_app_state`，已补入二开 `platform_manager`；`layout.tsx` provider 树抽到 `workspace-providers.tsx`，`PlatformShellProvider` 改在 `WorkspaceLayout` 中包住 `FolderLayoutShell`；桌面 route island 继续用 `WorkbenchOverlaySplit`
- 二开 aux-panel 作用域条统一放在 main 新 island header 之下（loading/error/no-repo 分支包进 `AuxTabFrame`）；`message-input` 的 `handlePlatformInject` + KB 注入监听保留，main 已删旧 `handleUsePromptSuggestion` 不再恢复
- 用户决策记录：版本保持 `1.2.16`；4 个上游新增 workflow 全部保留；`release.yml` 继续仅 Windows；快速验证；不推送、不合入 `release/ai-platform`
- 验证：`pnpm build` ✅ / 桌面 `cargo check` ✅ / server `cargo check` ✅ / `cargo check -p codeg-mcp` ✅ / 定向 vitest（24 文件 749 用例）✅ / 冲突文件 eslint ✅ / 二开 146 新增文件 0 丢失
- 详细报告：`_knowledge/.private/tasks/91/ai-intermediate/merge-report-v0.57.0.md`

### 二开冲突面收敛（2026-12-22，任务 91，分支 `refactor/platform-upstream-decoupling-20261222`）
- 提交 `b2b54c6be`；目标是把二开从上游共享文件的“内部改动”压缩为“薄接缝/单行接入”
- i18n：二开全部文案只放顶层 `Platform.*` 命名空间（原散落在 `Folder.search` / `Folder.auxPanel.tabs` / `Folder.chat.messageInput` 的 4 个 key 已迁入 `Platform.search` / `Platform.kb.tabLabel` / `Platform.chat.mentionGroupContext`）；`src/i18n/platform-i18n.test.ts` 守卫；`Platform` 顶层 key 上游不存在，避免 10 语言文件同位置冲突
- 路由：`routeParams/fromParams/fromRoute/back` 移到二开 `src/contexts/platform-workbench-route-context.tsx`（`PlatformShellProvider` 内挂 `PlatformWorkbenchRouteExtensionProvider`），上游 `workbench-route-context.tsx` 相对 main 仅剩 2 行（import `PlatformWorkbenchRouteId` + union 一项）；自定义路由 id 在 `src/lib/platform/routes.ts`；二开组件统一用 `usePlatformWorkbenchRoute()`；外部导航通过 routeId effect 清空二开参数
- message-input：`usePendingInitialDrafts` + `usePlatformKbDocs` + KB 注入监听合并为 `usePlatformMessageInput` 单个 hook 调用，`message-input.tsx` 只留 1 行 hook + `kbDocs` 传参
- `platform_manager`：从 `AppState` 字段与三处构造点移除（消除上游搬 `AppState` 构造点导致的隐形冲突），改为 `platform/project/manager.rs::global_platform_manager()` 进程级句柄
- Rust 注册表：4 个二开 handlers 移入 `web/handlers/platform/`（上游 `handlers/mod.rs` 只留 1 行 `pub mod platform;`）；实体 re-export 收进 `entities/platform_prelude.rs`（上游 `prelude.rs` 只留 1 行）；`invoke_handler` 的 `mod group_platform` 移到 `src-tauri/src/invoke_handler/group_platform.rs`，`groups!` 中 `group_platform` 独占一行放在列表首行
- aux-panel：三 tab 的作用域/延迟/切换条统一为 `useRightPanelScopedFolder(activeFolder)`，tab 里只做解构与 `{repoSwitcher}`
- 自动校验：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/post-merge-check.ps1`（冲突标记 / 三处版本一致 / i18n 命名空间规则 / 关键接缝文件 / `[ai-platform]` 标记数）
- 验证：`pnpm build` ✅ / 桌面 `cargo check` ✅ / server `cargo check` ✅ / 定向 vitest（17 文件 400 用例）✅ / 广域 vitest（`src/contexts`、`src/hooks`、`src/components/layout`、`src/components/workbench`、`src/i18n`、`src/components/platform`、`search-command-dialog`、`message-input`：124 文件 2080 用例）✅ / 变更文件 eslint ✅ / post-merge-check ✅
- 详细报告：`_knowledge/.private/tasks/91/ai-intermediate/refactor-conflict-surface.md`

### v0.58.1（2026-12-23，任务 91）
- 分支：`release/ai-platform-merge-main-v0.58.1`（基于 `refactor/platform-upstream-decoupling-20261222` @ `1ceb09a7d` 接续切出），合并提交 `228b3565e`；版本保持 `1.2.16`
- 上游：`origin/main` v0.58.1 @ `c161a8d3a`（含 0.58.0/0.58.1；相对 v0.57.0 新增 28 commits / 141 files；双方改动重叠 28 文件）
- 上游重点：Antigravity agy 1.6.2 + ask 卡片/token 归属、Claude Opus/Sonnet 5.6、composer/agent 设置选择、usage-limits 刷新、mobile 边缘返回手势、relay 修复；**workspace island tabs 重构**（`6899cebe3` 新增 `island-tab.tsx`/`WorkbenchTitleAsTab`，删除 `aux-panel-tab-header.tsx`）；**aux-panel 空状态页**（`fb11a2909`）；上游同时修改 10 个 i18n messages 文件
- 冲突仅 8 文件：4 机械（version ×3 + `Cargo.lock`）+ 4 前端（`layout.tsx`、`aux-panel-file-tree-tab.tsx`、`aux-panel-git-changes-tab.tsx`、`aux-panel-git-log-tab.tsx`）
- 冲突解决：`layout.tsx` 采用 main `WorkbenchTitleAsTab` 结构，`PlatformShellProvider` 包 `FolderLayoutShell` 不变，岛内保留 `<WorkbenchOverlaySplit />`；三个 aux tab 采用 main 精简 body 结构（删除 `AuxTabFrame/AuxTabHeader` 引用），把二开 `useRightPanelScopedFolder` 的 `{repoSwitcher}` 挂回普通/loading/error/no-repo 分支内容顶部
- 收敛验证：上次重构后，i18n 10 文件、`workbench-route-context`、`message-input`、`web/runtime.rs`、Rust 注册表等接缝均 **无冲突、无隐形编译错误**（上游本次改动 i18n 也自动合并）
- 环境坑：合并后 Windows 工作树上游文件为 CRLF，`conversation-detail-panel-layout.test.ts` 源码扫描 `\n` 首次失败；将该文件工作树行尾归一 LF 后 33/33 通过（Git 内容不变）
- 验证（快速模式）：`pnpm build` ✅ / 桌面 `cargo check` ✅（8m43s）/ server `cargo check` ✅（4m44s）/ `cargo check -p codeg-mcp` ✅ / 定向 vitest（21 文件 476 用例）✅ / 变更 TS eslint ✅ / `scripts/post-merge-check.ps1` ✅（版本一致、`[ai-platform]` 标记 51）
- 用户决策记录：基于重构分支接续切出；版本保持 `1.2.16`；快速验证；不推送、不合入 `release/ai-platform`
- 合入发布：用户测试通过后快进合入 `release/ai-platform` @ `153bd725f`；版本升 `1.2.17`；tag `v1.2.17` 已推送 origin
- 详细报告：`_knowledge/.private/tasks/91/ai-intermediate/merge-report-v0.58.1.md`

### v0.58.2（2026-12-23，任务 91）
- 分支：`release/ai-platform-merge-main-v0.58.2`（自 `release/ai-platform` @ `ebc5c6456` 切出），备份 `backup/release/ai-platform-pre-main-merge-91-v0.58.2`；合并提交 `12cc84c1b`；版本保持 `1.2.17`
- 上游：`origin/main` v0.58.2 @ `931ba1512`（相对 v0.58.1 新增 21 commits / 157 files；交集 17 文件）
- 冲突仅 4 个机械冲突：version ×3（保留二开 `1.2.17` 及二开 updater 配置）+ `Cargo.lock`（取 main 后 cargo 重建，补回二开 rayon/yaml-rust2）；i18n 10 文件、`connection.rs`、`acp.rs`、`src/lib/api.ts` 自动合并且二开接缝保留（`[ai-platform]` 52 处）
- 上游重点：Mobile 2.1.0/2.1.1（iPhone Duo、已完成会话隐藏、Android 17 本地网络权限、长列表优化）、remote-access 设备排序、ACP 版本升级（OpenCode 2.6.7 / Qoder 1.2.3 / ZCode 0.118.5 / codex-acp 2.17.0）、claude-agent-acp 0.119.2
- 用户决策记录：确认按方案执行；版本保持 `1.2.17`；快速验证；不推送、不合入 `release/ai-platform`
- 验证：`pnpm install --frozen-lockfile` ✅ / `pnpm build` ✅ / 桌面 `cargo check` ✅（6m09s）/ server `cargo check` ✅（3m14s）/ 定向 vitest（28 文件 643 用例）✅ / 变更 TS eslint ✅ / `scripts/post-merge-check.ps1` ✅
- 合入：用户测试通过后快进合入 `release/ai-platform` @ `12cc84c1b`；版本升 `1.2.18`（`pnpm build` ✅ / 桌面 `cargo check` ✅ / server `cargo check` ✅ / `codeg-mcp` `cargo check` ✅ / `post-merge-check` ✅）；`release/ai-platform` 与 tag `v1.2.18` 已推送 origin
- 详细报告：`_knowledge/.private/tasks/91/ai-intermediate/merge-report-v0.58.2.md`

### v0.59.0（2026-12-24，任务 91）
- 分支：`release/ai-platform-merge-main-v0.59.0`（自 `release/ai-platform` @ `1abb853d0` 切出），备份 `backup/release/ai-platform-pre-main-merge-91-v0.59.0`；合并提交 `32d4918c7`；版本保持 `1.2.18`
- 上游：`spacering-net/codeg` main v0.59.0 @ `61ad987e4`（相对 v0.58.2 新增 31 commits / 196 files；交集 24 文件）。fork `origin/main` 仍在 v0.58.2 且已包含，用户确认合并上游官方 main
- 上游重点：扩展页常驻后台 `keepPagesAlive`、Antigravity 1.6.3 / CodeBuddy 2.191.6 / Qoder 1.2.4、Cursor 解析与耗时、会话导出修复、Mobile 2.2.0、外观同步
- 冲突 5 文件：4 机械（version ×3 + `Cargo.lock`）+ `layout.tsx`。上游抽出 `workbench-overlay.tsx`（`WorkbenchOverlay` / `NarrowWorkbenchOverlay`）；采用上游结构，二开 `WorkbenchOverlaySplit` 接缝迁入 `workbench-overlay.tsx` 桌面 overlay（位于岛内、保留 `ExtensionPages`），`layout.tsx` 保留 `PlatformShellProvider`
- 新增上游测试 `workbench-overlay.test.tsx` 补充二开 `WorkbenchOverlaySplit` mock；`[ai-platform]` 标记 52 处
- 验证：`pnpm build` ✅ / 桌面 `cargo check` ✅ / server `cargo check` ✅ / `codeg-mcp` `cargo check` ✅ / 定向 vitest（9 文件 202 用例）✅ / 变更 TS eslint ✅ / `post-merge-check` ✅
- 未推送、未合入 `release/ai-platform`
- 详细报告：`_knowledge/.private/tasks/91/ai-intermediate/merge-report-v0.59.0.md`

### 入口移除（2026-12-04，任务 91）
- `bd052f5b3` 隐藏会话框任务上下文图标；`f1f4a5152` 摘除任务分解接线（二开实现全保留）
- 原则：只摘上游文件里的接线，二开独有文件与后端命令/实体/DB 表全部保留
- 恢复：`git revert` 上述提交，或套用 `_knowledge/.private/tasks/91/ai-intermediate/{task-icon,decomposition}-wiring-off.patch`
- 冲突面变化：`content-parts-renderer.tsx` 已与上游一致；adapter 只剩 `stripCodegInjection`；detail-panel 只剩 `flushPendingTaskLink`；message-input 由 11 个二开 hunk 降到 9 个
- 详见 `_knowledge/.private/tasks/91/ai-intermediate/task-entry-removal-v0.49.0.md`

### 接入点清单补充（v0.57.0 起；v0.58.0 后已变化）
- `src/app/workspace/layout.tsx`：provider 树已抽到 `src/components/workspace/workspace-providers.tsx`；二开 `PlatformShellProvider` 在 `WorkspaceLayout` 中包住 `FolderLayoutShell`；桌面 route overlay 由 main `WorkbenchTitleAsTab` 包裹（模板：岛内保留 `<WorkbenchOverlaySplit />` 替换 `WorkbenchRoutePage`）
- `src-tauri/src/web/runtime.rs`：桌面 `AppState` 构造（`desktop_app_state`）在此；二开已无 `platform_manager` 字段（改为 `global_platform_manager()`）
- `aux-panel` 岛标题（v0.58.0 重构）：main 已删除 `aux-panel-tab-header.tsx` 及 `AuxTabFrame/AuxTabHeader`，标题/工具栏统一由 `aux-panel.tsx` 的 island tab 渲染；二开 `RightPanelFolderScopeBar` 回到各 tab 内容顶部（普通/loading/error/no-repo 分支均有）
- `src/components/chat/composer/rich-composer.tsx`：prompt suggestion 的接受由 main 接管；二开只保留 `usePlatformMessageInput` 接线
- CI：上游新增 `mobile-check.yml` / `mobile-release.yml` / `push-release.yml` / `relay-release.yml`，用户确认全部保留

### 接入点清单补充（冲突面收敛后，2026-12-22）
- i18n：二开 key 只允许顶层 `Platform.*`（禁止写入上游 `Folder.*` 等命名空间）；守卫 `src/i18n/platform-i18n.test.ts`
- 路由：`src/lib/platform/routes.ts`（路由 id 类型）、`src/contexts/platform-workbench-route-context.tsx`（Provider/Hook）；上游 `workbench-route-context.tsx` 仅 union 一行 + import 一行
- `message-input.tsx`：唯一接缝 `usePlatformMessageInput`（`src/hooks/use-platform-composer.ts`）
- Rust 薄接缝：`web/handlers/mod.rs`（`pub mod platform;`）、`entities/prelude.rs`（`pub use super::platform_prelude::*;`）、`invoke_handler.rs`（`mod group_platform;` + `groups!` 首行 `group_platform,`），实现分别在 `web/handlers/platform/**`、`entities/platform_prelude.rs`、`invoke_handler/group_platform.rs`
- aux-panel 作用域：`useRightPanelScopedFolder`（`src/components/layout/right-panel-folder-scope.tsx`）
- 合并后自检：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/post-merge-check.ps1`

## 七、接入点清单（`[ai-platform]` 标记处 = 冲突时保留二开内容的点）

Rust（v0.54.0 workspace 化之后的路径）：`src-tauri/src/lib.rs`（`pub mod platform`、manage）、
`src-tauri/src/invoke_handler.rs`（`group_platform` 分组，命令注册的唯一入口）、
`src-tauri/src/web/router.rs`（一行 merge 到 `router_platform::platform_routes()`）、
`app_state.rs`（platform_manager）、`bin/codeg_server.rs`（+1 行）、
`crates/codeg-acp/src/acp/connection.rs`（decomposition 4 处 + 工具清单字符串）、
`crates/codeg-acp/src/acp/context_injection.rs`（KB/任务注入）、
`apps/codeg-mcp/src/companion.rs`（feature 2 处 + 分发）、`apps/codeg-mcp/src/decomposition.rs`（新文件）、
`commands/conversations.rs`（删除清理钩子）、`crates/codeg-db-schema/src/db/migration/mod.rs`（13 个交错迁移 + 冻结清单）、
`crates/codeg-db-schema/src/db/entities/folder.rs`（platform_repo 变体）、
`src-tauri/Cargo.toml`（rayon/yaml-rust2；version 在 `[workspace.package]`）

前端：workspace/layout.tsx（PlatformShellProvider 接线 + FolderLayoutShell，位于 main 的 PersonalAgentProvider 之内）、
contexts/workbench-route-context.tsx（routeParams/fromRoute/back 叠加在 main 的 lastHomeRoute/store 同步之上）、
lib/aux-panel-tab-order.ts、lib/mention-panel-prefs.ts、components/layout/aux-panel.tsx（4 点）、
chat/composer/types.ts（inject* 字段）、chat/composer/use-reference-search.ts（kbDocs 分组）、
chat/message-input.tsx（预填引用 / @ 知识库数据源 / 注入引用事件监听 3 点）、
conversations/conversation-detail-panel.tsx（flushPendingTaskLink 1 点）、lib/adapters/ai-elements-adapter.ts（stripCodegInjection）、
i18n 10 语言（knowledgeBase / mentionGroupContext）
（注：任务分解与任务图标接线已于 2026-12-04 摘除，`content-parts-renderer.tsx` 已与上游一致）

机械冲突（每次必有，30 秒级）：package.json / Cargo.toml（`[workspace.package]`）/ tauri.conf.json 的 version 三处（保持 1.2.x 线，用户已确认）、
Cargo.lock / pnpm-lock.yaml（**取上游侧后重新生成，不要手工解**）

## 八、用户确认的长期策略（2026-10-25 讨论）
1. **合并节奏**：上游每个 minor 版本发布后一周内合并一次（积压是最痛的放大器：9→9→25 的曲线直接相关）
2. **版本号**：维持二开 1.x 版本线不变，接受三处 version 字段的机械冲突
3. **验证口径**：Windows 上桌面模式 cargo test 只编译不运行（`--no-run`，上游 CI 同款策略），可执行测试由 server/cli 模式承担
4. **默认验证模式**：增量合并默认快速模式（build + 桌面/服务器 check + 定向 vitest）；三模式 clippy、全量测试、cargo 测试编译仅在改签名 / 大重构 / 发版或合入主线前执行
5. **2026-12-12（v0.54.0）补充**：上游结构性大改（workspace 化）时用完整验证；`release.yml` 坚持仅 Windows 定制，
   上游每新增一个依赖 Linux 产物的作业（如 `build-docker`）默认删除，需要时再单独确认
