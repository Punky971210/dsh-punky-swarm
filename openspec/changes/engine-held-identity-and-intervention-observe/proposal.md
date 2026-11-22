# Proposal · 引擎自持身份与干预节流观察面

> **追溯性 change（retrospective）**：本 change 描述的是 `packages/dsh-punky-swarm` **工作树中已存在**的改动，
> 由 `sdflow-code-review-20261121` 批次的 `p2-openspec-change` lane 反向建立，用于给本轮 scope 审计提供
> 可被 `openspec validate` 校验的**权威意图源**。它不是「先有契约后有实现」的前向 change —— 这一点必须随产物传播。
>
> 意图生成方式：逐条转写 `plan/intent.md` 的 `SP-01`…`SP-23`（该文件本身由实现前文档 + 既有批次档案抽取）。
> **未读取 `git diff` 正文**，故不存在「从 diff 反推意图」的自证循环。

## Why

本仓 `packages/dsh-punky-swarm` 的工作树改动（19 文件 +350/−85，8 个未跟踪新文件，基线 `81f7b3d`）此前**没有任何
OpenSpec 意图面**：仓内不存在 `openspec/` 目录，sdflow 代码审所需的 change 四件套无对象。前序 lane 只能用
`plan/intent.md` 作为**代理意图源**（实现前报告 + 既有批次档案交叉拼接），它缺一层可被工具机械校验的书面契约，
于是 scope 审计极易退化为「代码现在这么写 ⇒ 当初就是这么说的」的同义反复。

本 change 把该代理意图源逐条转写为 OpenSpec 权威意图面：`SP-01`…`SP-20` 一一对应到 `## What Changes` 的行与
`tasks.md` 的任务行，每行带 `<!-- src: <来源代号>:<定位> -->` 回指代理源的行级锚点；跨批归属的 `SP-21`/`SP-22`
与本批零信号面的 `SP-23` 显式列入 `## Non-Goals`。这样审计只能拿**事先写下的断言**去撞实现，而不是拿实现自证。

## What Changes

逐条对应 `plan/intent.md` 的 `SP-01`…`SP-20`（20 条，无增无减）。「涉及面」沿用该文件的四值枚举
（`工具面` / `渲染面` / `状态面` / `配置面`，复合并列）。

| SP | 变更（可判定断言） | 涉及面 | 来源锚点 |
|---|---|---|---|
| SP-01 | 新增 `lib/bridge/identity-index.js`，导出 `createIdentityIndex` / `identityEntryOf` / `identityTitleOf` / `resolveIdentity`；纯函数或工厂，零 I/O、零 `cx`、零宿主服务名 | 状态面·工具面 | `SPEC:138`、`SPEC:53-71` |
| SP-02 | `resolveIdentity` 解析序固定 id → name → title → miss；`title` 字面量等于他行 id 时仍先命中 id；同名 title 取插入序**最后一条**并落一条 warn；全 miss 返回 `null`（不猜） | 状态面 | `SPEC:73-85`、`SPEC:159` |
| SP-03 | `identityIndex` 与 `dispatchIndex` **并列**建为 `new Map()`，同一引用经 deps 透传到写点、工具面、守卫读点；**不得**用于批归属判定 | 状态面 | `SPEC:123-125`、`SPEC:139`、`SPEC:181` |
| SP-04 | 写入点位于 `lib/bridge/dispatch-register.js#register()` 内，与 `appendEvent(EVT_MEMBER_DISPATCH)` 及 `dispatchIndex.set(...)` **同函数同一幂等守卫**；已存在的 `workerSessionId` 不覆写 | 状态面 | `SPEC:140` |
| SP-05 | `identityTitleOf(result)` 抽不到 `title` 时返回**严格** `null`，不得用 worker 会话 id 或空串充数 | 工具面·状态面 | `SPEC:61`、`SPEC:141`、`SPEC:188` |
| SP-06 | `installDispatchRegistration` 返回面新增 `identityMapping()`（`Object.fromEntries([...identityIndex])` 只读投影）；**零工具面变化** | 工具面 | `SPEC:144`、`SPEC:169-172` |
| SP-07 | `createRosterPort(ctx, agent, deps)` 第三参 `deps.identityIndex` 可选；`available = hostAvailable \|\| identityAvailable`，语义由「宿主方法在不在」变为「能力位在不在」 | 工具面·配置面 | `SPEC:87-96`、`SPEC:142`、`SPEC:160` |
| SP-08 | `read()` 语义**冻结**只回宿主名册行；身份行一律走新方法 `identityRows()`（防形状毒化 / `WARN_ROSTER_UNKNOWN` 刷屏） | 渲染面·工具面 | `SPEC:45-47`、`SPEC:94`、`SPEC:182`、`SPEC:107-108` |
| SP-09 | `sessionOf(name)` 身份优先 → 宿主反查（**保留** `ROSTER_QUERY_FAILED` 抛出）→ `null`；两参调用行为与改造前逐字一致 | 工具面 | `SPEC:95-97`、`SPEC:184` |
| SP-10 | `laneOfTarget` 四档寻址：identity → `dispatchIndex` → 宿主 roster → 全 miss；`why` 词表**只增不改**（7 个既有值原样在位，新增 4 值） | 工具面·状态面 | `SPEC:110-121`、`SPEC:143`、`SPEC:183`、`SPEC:161` |
| SP-11 | 接线面「只接身份消费者，名册消费者不动」：`dispatch-register.js` 两处、`intervention-throttle-guard.js`、`provider-dsh/agent.js` 接 `identityIndex`；`wave-plan-tools.js` 与 `host-surface.js` 零 diff | 工具面 | `SPEC:99-108`、`SPEC:132` |
| SP-12 | 每次**放行**的 `send_message` 落 `intervention.observed`，载荷含 `durationMs` / `sinceCheckpointMs` / `hasCheckpoint` / `sinceLastInterventionMs`；缺省 `observe:true` / `enforce:false` / `windowMs:300000` | 状态面·配置面 | `RPT:499-505`、`RPT:503`、`N2ACC:109`、`N2ACC:132` |
| SP-13 | 拒绝面基础设施：`GUARD_SOURCE.INTERVENTION_THROTTLE` + `sourceOfGuardReason` 前缀映射；`event-types.js` 加 `EVT_INTERVENTION_OBSERVED`；第三守卫在 `register.js` **并列**装配 | 工具面·状态面 | `RPT:474-478`、`RPT:214` |
| SP-14 | 判据 fail-open：「活动」只数 `e.lane === lane` 的事件；无基线 / 超窗口 / 有干预外事件 ⇒ 放行；目标解析不回本批 lane ⇒ 放行且**不落事件** | 状态面·工具面 | `RPT:485-497` |
| SP-15 | `batch_status` 单批读面新增 `laneActivity`：每 lane `state` / `terminal` / `runningSince` / `durationMs`；键集等于 `lanes` 键集；终态 `terminal:true` 且 `durationMs:null`；`output.schema` 须同步声明键 | 渲染面·工具面 | `RPT:446-447`、`N2ACC:35`、`N2ACC:65`、`N2ACC:77` |
| SP-16 | 渲染面 `activity=` 段：非终态 `<lane>=<N>m` 或 `<lane>=n/a`；终态只 `(+N terminal)`；`runningSince` 为 `null` 时**禁**渲染成 `0m` | 渲染面 | `N2ACC:83`、`N2ACC:105`、`SPEC:131`、`SPEC:164` |
| SP-17 | 读面边界：多批列表读面**不**投影 `laneActivity`；未派发 lane 仍留在单批投影内且 `runningSince`/`durationMs` 双 `null` | 渲染面 | `N2ACC:77`、`RPT:185` |
| SP-18 | 使用指引写进**工具定义**而非 `discipline.md`：`batch_status.description` 提及 `laneActivity` 且 ≤ **220 字符**；`log_export` 含「成员停摆取证」；`member_settle` 含「只能喊 / 才能收 / 不经过干预节流守卫 / `settle(failed)` 不代表成员已停」 | 工具面·渲染面 | `RPT:537-552`、`RPT:552` |
| SP-19 | `governance.throttle.{observe,enforce,windowMs}` 进配置面，`resolveThrottleConfig` 解析；非法值（含 `windowMs ≤ 0`）回落缺省并**响亮 warn** | 配置面 | `RPT:499-505`、`RPT:477` |
| SP-20 | 台账如实更新：`deps-direction.test.js` 白名单 A3 由 8 增至 10（与新增测试同族、无新依赖方向；该白名单「只许减不许增」须显式留痕）；`baselines/test-baseline.json` 重生成并记 before/after 差值 | 状态面·配置面 | `RPT:519`、`RPT:532`、`SPEC:191` |

## Capabilities

### New Capabilities

- `engine-identity`: 引擎自持的身份寻址能力（四层解析）+ 干预节流的观察面（observe-only 事件）与
  `batch_status.laneActivity` 读面/渲染面契约。四条需求见 `specs/engine-identity/spec.md`。

### Modified Capabilities

（无。仓内此前无 `openspec/specs/` 面，本 change 为首次建立；不改动任何既有 capability 的需求。）

## Non-Goals

以下三条**明确不在本 change 范围内**，列出是为了让 scope 审计不把它们算作本批遗漏：

| 代号 | 内容 | 不纳入的理由 |
|---|---|---|
| SP-21 | `packages/dsh-punky-swarm/cordis.patch.yml` 末尾追加顶层裸 id 行 `- id: agent-team`（`name` + `config:{maxTasks:256}`），承接 `@deepseek-ai/dsh-agent-team` 的 `REMOVED_CONFIG_KEYS` 清洗 | **属另一条在飞批次** `provider-compat-sweep-drop-20261120`（同一工作树）。写进本 change 会造成跨批归属错误 —— 两条批的改动**不得**一并提交。 |
| SP-22 | `lib/index.js` **只删启动扫**（`sweepOnStart` / `sweepOnce` / `sweepOnStartHandle` 归零），保留周期扫；`lib/comms/mailbox.js` 零改动 | 同上，属 `provider-compat-sweep-drop-20261120` 批次 B 线，跨批归属。 |
| SP-23 | subtasks checkpoint 方言：exec lane 逐项 `lane_checkpoint(subtaskId)` 留痕、`GATE_CHECKPOINTS_INCOMPLETE` 拒、`worktree.checkpoint` 带显式 `subtask` 字段、`lane.checkpoint.subtask-hint.covered` | 前序 lane `p1-intent` 已判 **UNRESOLVABLE**：本批工作树**无** `lib/state/resume.js` / `lib/tools/lane-worktree-tools.js` 改动 ⇒ 本批 diff 面零信号。为它编造需求即造假，故只登记为非目标。 |

## Impact

**代码影响：零。** 本 change 是纯文档产物（`openspec/**` 新增），不改任何源码、不跑 git 写操作、不重启宿主。

被**描述**（而非被修改）的代码面，全在 `packages/dsh-punky-swarm/` 下：

| 面 | 文件 |
|---|---|
| 新增模块 | `lib/bridge/identity-index.js`、`lib/tools/intervention-throttle-guard.js` |
| 身份接线 | `lib/index.js`、`lib/bridge/dispatch-register.js`、`lib/provider-dsh/roster.js`、`lib/provider-dsh/agent.js` |
| 节流与守卫 | `lib/governance/config.js`、`lib/governance/guard-receipt.js`、`lib/state/event-types.js`、`lib/tools/register.js` |
| 读面与渲染 | `lib/tools/query-tools.js` |
| 使用指引 | `lib/tools/log-tools.js`、`lib/tools/member-tools.js` |
| 台账 | `test/deps-direction.test.js`、`baselines/test-baseline.json` |
| 新增测试 | `test/identity-index.test.js`、`test/identity-title-harvest.test.js`、`test/identity-title-wiring.test.js`、`test/roster-identity-fallback.test.js`、`test/intervention-throttle.test.js`、`test/batch-status-lane-activity.test.js` |

**明确不动**（前置契约要求零 diff）：`lib/tools/wave-plan-tools.js`、`lib/tools/host-surface.js`、
`lib/engine/dispatch-bind.js`（批归属判定）、`lib/comms/mailbox.js`、
`presets/punky-preset/references/discipline.md`。

**基线**：`81f7b3d`（分支 `refactor/quality-20261108`）。审计对象 = 工作树相对该基线的未提交改动。

**降级传播**：本 change 由**反向**建立，`SP-01`…`SP-20` 的效力仍受 `plan/intent.md` 的 C-1 约束 ——
它们是「可机械校验的断言集」，不是「需求方书面承诺」。`SP-23` 的 `UNRESOLVABLE` 同样随本 change 传播，
任何人不得把它改判为达成或未达成。
