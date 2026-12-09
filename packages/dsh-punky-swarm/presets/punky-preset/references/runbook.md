# 治理运行手册（运行侧判据索引）

> **定位**：`discipline.md` 的运行侧配套件——只收「每次都会用到」的判据，供被拒当场、非批任务快速查阅；细则仍回 `discipline.md`，历史口径见该文顶部第二条指针（归档件）。
> **引用约定**：行为层指针走包内相对路径（`presets/punky-preset/references/*`）；蓝图 / 规格真源走工作区绝对路径（`D:\AI_Workspace\DSH\DSH\docs\**`）。
> **唯一真源**：码的【怎么做】正文只在引擎拒态文案里（`lib/**` 的 `problems` 与 `throw`），本件**只给「码 → 一句话做法 → 锚点」**，禁在此抄第二份；与实现冲突时**以引擎 lib 实现为准**。
> **锚点形态**：`文件:行` 给出定位起点（行号会漂，按同行的符号名 / 文案定位）；`#符号` 指 `lib/` 内该函数的实装位。

## A 码 → 一句话做法 → 运行时真源锚点

> 做法全文见锚点处的 `problems` / `throw` 文案；本表只给最短动作。凡落在**建批即固定的声明面**（`consume` / `produce` / `outputs` / `targets` / `deps` / `subtasks` / `assembly` / `channel`）上的缺口，**唯一修法是重建批次**（`task_update` 只能给未派发任务加 `deps`，改不了其余）。

### A.1 建批期（`wave_plan` 之前 / 之中）

| 码 | 一句话做法 | 真源锚点 |
|---|---|---|
| `GATE_ROLE_ASSEMBLY_MISSING` | 三层批补批次级 `assembly:{auditLane:'<audit lane id>'}` 再建批 | `lib/wave-plan.js:297`（`assertAssemblyDecl` 段） |
| `GATE_ASSEMBLY_INVALID` | `assembly` 结构 / `auditLane` 层错配 / lane id 悬空 ⇒ 按错误里的字段名改声明 | `lib/wave-plan.js:159`、`:165` |
| `GATE_CHANNEL_INVALID` | `channel` 只取 `dispatch|team|mixed`，回显里给出实得值 | `lib/wave-plan.js:242` |
| `GATE_CHANNEL_UNRESOLVED` | `team` ⇒ 每条 lane 写非空 `roster`；`dispatch` ⇒ 禁止 `roster` | `lib/wave-plan.js:252`、`:255` |
| `GATE_CONSUME_DEPS_ASYMMETRY` | 消费方的 `consume` 引了谁的产物，就把谁写进其 `deps`（强制域）；只能重建批 | `lib/wave-plan.js:789`（`checkConsumeDepsSymmetry`） |
| `GATE_PLAN_PRESENCE_MISSING` | plan lane 至少声明一件 `plan/` 前缀产物，且形态（文件 / 目录）合规 | `lib/wave-plan.js:725` |
| `GATE_ORPHAN_PRODUCT` | plan 产物必须有下游 `consume` 引用，否则删掉该声明（或用 `smoke:true` 整批豁免） | `lib/wave-plan.js:739` |
| `GATE_AUDIT_INPUT_MISSING` | audit lane 的 `consume` 加一件 `plan/` 前缀件（正文须含裸标题 `## 验收标准`） | `lib/state/gates/entry.js:150` |
| `GATE_BATCH_REQUIRES_C` | 先 `assign_check` 写 `difficulty:'C'`/`'D'`（A/B/未评估一律拒建批） | `lib/tools/tier-gate.js:43`（两码共用同一 `throw`，做法全文在 `:48-51`） |
| `GATE_MEMBER_REQUIRES_C` | 结算/派发成员前，调用方会话须已有自身 C/D 档 | `lib/tools/tier-gate.js:43`（同上，非 `:171`） |
| `GATE_DIFFICULTY_MISMATCH` | 声明档与布尔特征推出的 `derived` 不等时补 `deviation:{feature,counterpoint,direction}` | `lib/tools/assign-tools.js:120` |
| `GATE_MODE_INACTIVE` | 当前 preset 不在 `modes.gate` 白名单 ⇒ 换蟛蜞模式会话，治理写面一律不生效 | `lib/dispatch-mode.js:40` |

### A.2 派发期（`lane_dispatch` / 入口门）

| 码 | 一句话做法 | 真源锚点 |
|---|---|---|
| `GATE_ENTRY_MISSING` | 二选一：`consume` 指向的产物先在上级产物根落盘；或确实零上游 ⇒ 重建批写 `standalone:true` + 非空 `standaloneReason` | `lib/state/gates/entry.js:102`（零依赖）、`:122`（产物缺失） |
| `GATE_HANDOFF_MISSING` | 上游按**出边口径**（B2）逐边 `handoff_submit`；`artifacts` 逐件须在场、`assertions` 非空 | `lib/state/gates/entry.js:76` |
| `GATE_AUDIT_CRITERIA_MISSING` | 判据源（`plan/` 件）正文补**裸标题行** `## 验收标准`（内容可空；不得在本 lane 自造判据） | `lib/state/gates/entry.js:188` |
| `GATE_CHECKPOINTS_REQUIRED` | exec lane 必须有 `subtasks`（非空）；建批期不校验 ⇒ 漏声明只能重建批 | `lib/state/gates/checkpoints.js:88` |
| `GATE_STANDALONE_UNJUSTIFIED` | 声明了 standalone 却仍有可用上游 ⇒ 改 `consume` 上游件（或写清 `standaloneReason`） | `lib/state/gates/entry.js:96` |
| `GATE_TOKEN_UNKNOWN` | `reason` 用词表已登记 token，或先登记再跑 | `lib/state/gates/entry.js:63`（词表 `lib/state/vocabulary.json`） |

### A.3 merged 门链（8 门，门序见 C1）

| 码 | 一句话做法 | 真源锚点 |
|---|---|---|
| `GATE_EXIT_MISSING_*` / `GATE_ARTIFACT_*` | 声明的产物真的落在本批产物根内且非空（空件须给理由） | `lib/state/gates/exit.js:73`（判定序）、`lib/state/gates.js:209` |
| `GATE_TARGET_MISSING` / `GATE_TARGET_UNCHANGED` | target 真的落盘且内容变过；不该由本 lane 改的 target 只能重建批移出 | `lib/state/gates/targets.js:91`、`:94` |
| `GATE_EXIT_NONZERO` / `GATE_EXIT_TIMEOUT` / `GATE_EXIT_SPAWN_FAIL` | `gate:` 行须 **cwd 无关**（产物根执行）：自带 `cd /d <包根>` 或用绝对路径 | `lib/state/gates/command.js:226`、`:214`、`:218`；cwd 真源 `lib/state/gates.js#commandCwd` |
| `GATE_EXIT_NO_COMMAND` / `GATE_EXIT_FORBIDDEN` / `GATE_SCRIPT_CHANGED` | 空命令 ⇒ 写实命令或用 `gate: false` 显式关闭；黑名单命令不执行；脚本内容须与 `gate-script-sha256:` 锚一致 | `lib/state/gates/command.js:168`、`:210`、`:120` |
| `GATE_NEEDHUMAN_PENDING` | 产物含独立行 `needHuman: true` ⇒ merged 的 `note` 须带 `human:<裁决人>:<时间>:<结论>` | `lib/state/store/member-gates.js:235` |
| `GATE_SETTLE_NOTE_MISSING` | `review → failed/skipped/conflict` 必带非空 `note`（写理由，供审计复盘） | `lib/state/store/member.js:89` |
| `GATE_SETTLE_EMPTY_OUTPUT` | merged 的 `note` 须有结论实质（零信息值如 `ok`/`done` 被拒）＋产物非空壳 | `lib/state/gates/settle-output.js:100` |
| `GATE_CHECKPOINTS_INCOMPLETE` | 逐项 `lane_checkpoint({subtaskId})` 把**声明的每个** subtask id 各留痕一次（禁攒批、禁自造 id） | `lib/state/gates/checkpoints.js:136` |
| `GATE_ACCEPTANCE_UNCOVERED` | 每个 `subtasks[].acceptance` 都被某次 checkpoint 的 message 接住；确不可覆盖 ⇒ settle note 写 `acceptance-waiver:<理由>` | 门体 `lib/state/gates/acceptance-coverage.js:454`；做法在抛点 `lib/state/store/member-gates.js:305` |
| `GATE_PLAN_CONTRACT` | plan 产物正文含六个**裸标题**（`## 概述/问题/方案/需求/验收标准/约束`，内容可空、一个不能缺） | `lib/state/gates/plan-contract.js:131` |
| `GATE_HANDOFF_MISSING`（结算侧） | 先 `handoff_view` 看 blocking 逐条补齐；**边未声明 ⇒ 结构上不存在，只能重建批**（`handoff_accept` 只收「运行中追加的后置 lane → audit」） | `lib/state/gates/handoff.js:70`（`problems` 组装点） |

### A.4 complete / 终态 / 交接写入面

| 码 | 一句话做法 | 真源锚点 |
|---|---|---|
| `GATE_EXIT_PENDING_AUDIT` | 先把 audit 层 lane 显式结算（audit 不走 auto-settle）再 `batch_phase(complete)` | `lib/state/gates/complete.js:37` |
| `GATE_COMPLETE_NO_AUDIT` / `_NO_TIER` / `_EXEC_PENDING` / `_OUTCOMES_EMPTY` / `_AUDIT_FAILED` | 按码补齐对应面：audit lane / 三层齐备 / exec 全终态 / audit 产出 outcome / audit verdict 不为 fail | `lib/state/gates/complete.js:35`、`:26`、`:58`、`:47` |
| `GATE_BATCH_TERMINAL` | 批已 `complete`/`aborted` ⇒ 任何成员迁移一律拒；返工 = **开新批次** | `lib/state/store/handoff.js:85` |
| `GATE_HANDOFF_ARTIFACT_MISSING` / `_UNAUTHORIZED` / `_IDENTITY_UNKNOWN` / `_OVERWRITE_UNDECLARED` | 见 B2/B3：`artifacts` 逐件在场；写方须有该 lane 出边写权；重交须显式 `overwrite:true` | `lib/state/store/handoff.js:45-48`（码表）、`:101`–`:127`（拒点） |

## B 建批期固定语义（改不了，只能重建批）

- **B1 声明面建批即定**：`consume` / `produce` / `outputs` / `targets` / `deps` / `subtasks` / `assembly` / `channel` 全部在建批时定死；`wave_plan` 建批后**不重算**。`task_update` 只对**未派发**任务加 `deps`（只增不删）；`batch_tasks_add` 只增不改。
- **B2 出边口径（唯一判据）**：下游 = 「`deps` 含本 lane」∪「声明入边（`handoff_accept` 补的条）含本 lane」∪「`next` 指向本 lane」。**不是**「全部含 audit 的边」——没有声明的边交不进去（见 B3）。锚点：`lib/state/gates/helpers.js:199`（`downstreamLanesOf` 单点；`gates/handoff.js:32` 只剩一行调用）。
- **B3 写入面只认建批期种下的条**：`handoff_submit` 要求 `batch.handoffs[to]` 存在且其中有 `from` 的条；缺条 ⇒ 拒（错不在调用姿势，在边没声明）。锚点：`lib/state/store/handoff.js:119`–`:122`。补法只有两条：重建批（建批期 `deps`），或下游 `handoff_accept` —— 后者**只服务「批运行中追加的后置 lane → audit lane」这一个缺口**，对建批期已存在的上游一律拒（`lib/state/store/handoff-accept.js:72-75`），勿当通用补边工具。
- **B4 `consume` × `deps` 对称性三域**：消费非 plan 层产物 ⇒ **强制**补 `deps`（拒建批 `GATE_CONSUME_DEPS_ASYMMETRY`）；消费 plan 层且消费方非 audit ⇒ **观察面**（放行 + 回显 `consumeDepsAsymmetry`）；消费 plan 层且消费方是 audit ⇒ **静默豁免**。锚点：`lib/wave-plan.js#validateLayerContract`。
- **B5 checkpoint 方言**：批内任一 task 含 `subtasks` 键 ⇒ 整批 subtasks 方言；lane 方言 = 该 lane 含该键，否则回落批方言。单点 `lib/state/resume.js#dialectOf`；禁在别处另写 `subtasks != null` 判据。
- **B6 交接时序**：先 `handoff_submit`，后 `swarm_report`；反序会被入口门拦（`GATE_HANDOFF_MISSING`）并停轮。
- **B7 交接断言**：只写下游可核事实（`文件:行` 或「命令 ⇒ 期望读数」），不搬产物正文；上游一经 `submitted`，重交须显式 `overwrite:true`。

## C 结算与证据纪律

### C1 结算门链：8 道有序门（门名门序即是判据，勿凭记忆数门）

`checkExitGate` → `checkTargetsGate` → `checkCommandGate` → `checkNeedHumanGate` → `checkSettleOutputGate` → `checkCheckpointsSettleGate` → `checkAcceptanceCoverage` → `checkSettleHandoffGate`

- 实装唯一真源：`lib/state/store/member-gates.js#runMergedGateChain`（门名有序序列另见 `lib/state/store/member.js` 的 `GATE_SETTLE_NOTE_MISSING` 文案注释块）。
- 任一门拒 ⇒ 已落事件 + `commitBatch` 后才 `throw`，lane **停在 `review`**；`merged` 只能从 `review` 进入（`running → merged` 不在迁移表内）。
- **audit 层 lane 不自动结算**：`auto-settle` 的 `audit-explicit-settle-required` 只留痕，须 Leader 显式 `member_set_status(review)` → `member_settle`。

### C2 结算表态

- `note` 必填且须有实质：改了什么 / 验了什么 / 结论；只留元数据，不复制产物正文。
- `settle(failed)` **只表示账本收口**，不代表成员已停 —— 禁写「已终止」。
- 完成发现靠三查（`batch_status` / `log_export` / 产物根 glob），不凭回执；`aborted` 批的悬挂 lane 属**预期残留**。

### C3 探针与核实纪律

- **证据 = 可重跑命令 ＋ 期望读数 ＋ 对照组**，不是探针文件本身。缺对照 ⇒ 结论只能记 `UNKNOWN`，不得判「已复现」/「已修好」。
- 对照组 = 同一条命令在「修前版本 / 参照物 / 已知反面样本」上再跑一次，两次读数并列给出。
- 临时探针落临时目录或 `<lane>/probes/`，**禁进仓**（`git status` 出现新 `*probe*` 即违规）；判据 = 「删掉探针后仍能复跑」。
- 跨批检索的扫描面**不得含批次产物根**，否则同一 needle 两次跑出不同数。
- 核实先于排工：任何「下批 / 待办」条目进排期前须**编号可解析**（`编号@短码` → 载体 → 行）＋ **后果可复现**（命令 + 期望读数 + 对照组）；核实责任归**引用方**，核实不到即判假需求。

### C4 信息呈现口径

- 每条编号 / 条目 / 结论都须**自足**：同行带一句话实质（现象 ＋ 后果）与可核锚点（`文件:行` 或命令），脱离上下文可独立读懂；禁只给编号、编号区间或「见某文件」。
- 未决项进 `gap-list`，骨架定死四节：`## 汇总` → `## blocking` → `## followup` → `## 验收结论`；条目标 `blocking`（不满足即无法判定某条验收标准）/ `followup`。
