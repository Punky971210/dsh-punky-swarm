/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

// @ts-check

// lib/state/event-types.js —— 批次事件 type 常量单点：newEvent 调用与事件推导一律引用本模块常量，禁止裸字面量。
// 零依赖纯常量模块：不 import 任何本包模块（避免循环依赖）。
// 纪律：新增事件类型须在本文件登记常量后于调用点引用，禁止散布裸字面量。

export const EVT_BATCH_CREATED = 'batch.created';
export const EVT_BATCH_PHASE = 'batch.phase';
export const EVT_BATCH_FAILED_ESCALATE = 'batch.failed-escalate';
//   载荷：`{ danglingLanes: [laneId...], count }`（载荷键纪律：`type` 键承载**事件名**，载荷**不得**占用它）。
export const EVT_BATCH_ABORT_DANGLING = 'batch.abort_dangling';
//   载荷：`{ batchId }`（载荷键纪律：`type` 键承载事件名，载荷不得占用）。
export const EVT_BATCH_SMOKE = 'batch.smoke';
export const EVT_SYSTEM_RECOVERED = 'system.recovered';
export const EVT_SYSTEM_RESTORED = 'system.restored';

export const EVT_MEMBER_SETTLED = 'member.settled';
export const EVT_MEMBER_DISPATCH = 'member.dispatch';
export const EVT_LANE_SKIPPED = 'lane.skipped';
export const EVT_LANE_NEEDHUMAN = 'lane.needhuman';
export const EVT_LANE_RECYCLED = 'lane.recycled';
export const EVT_HUMAN_DECISION = 'human.decision';
// 【批 `punky-r-closeout-20261127b` · finding `R-3`】**验收豁免放行**的独立事件类型 ——
//   **不得**再用 `EVT_HUMAN_DECISION` 记它。理由：`acceptance-waiver:<任意非空理由>` 只是
//   **settle note 里的一行文本**（任何 agent 都能写），而 `human.decision` 在审计面的语义是
//   「**真人**裁决了这条 lane」——两者混记会让「一行 AI 文本」与「真人裁决」在事件流上不可区分。
//   发射位：`lib/state/store/member-gates.js#runMergedGateChain`（门返回 `waiver` 非空时落一条）。
//   载荷：`{ lane, note: 'acceptance-waiver: <理由原文>', reason: '<理由原文>' }`
//     —— `note` **保留** `acceptance-waiver: ` 前缀（与 `human:` / `handoff-exception:` 同族的
//     「行首标签」纪律：读方靠前缀分辨归属，不靠事件类型猜）。
//   读方影响（显式登记）：`lib/panel/panel-model.js` 与 `lib/client.js` 的「待裁决 lane」推导只把
//     `human.decision` 当「裁决已发生」⇒ 本条豁免**不再**清除 `lane.needhuman` 的待裁决态
//     —— 这正是本 finding 要的方向（豁免不是裁决）：待裁决 lane 仍须真人裁决。
export const EVT_ACCEPTANCE_WAIVER = 'acceptance.waiver';
export const EVT_ASSET_CLAIMED = 'asset.claimed';

export const EVT_LANE_STALLED = 'lane.stalled';
export const EVT_LANE_LONGRUN_CANDIDATE = 'lane.longrun.candidate';
// **不得**用 readUnacked——ack 默认删原消息文件，会把「已消费」读成「不存在」→ 永久误报）→ 产本事件。
export const EVT_LANE_LONGRUN_UNCONSUMED = 'lane.longrun.unconsumed';
// 【N-2 干预节流守卫】每次**放行**的 `send_message` 落一条目标 lane 的状态快照（观察面，零行为变更）。
//   载荷：`{ lane, durationMs, sinceCheckpointMs, hasCheckpoint, sinceLastInterventionMs?, baselineSource? }`
//   语义：本事件的 payload 即「干预时刻的成员状态」。
//   ⚠ **本事件不再是节流基线**（2026-11-22 基线解耦）：它受 `throttle.observe` 门控，而基线不能受该开关
//     门控 —— 二者共用一条事件曾让 `observe:false` 连带关掉 `enforce`（AG-08 的后遗症 U-3）。
//     基线真源现在是下面的 `EVT_INTERVENTION_BASELINE`；本事件仅作存量数据回落面被读**一次**（warn 留痕）。
//   （载荷键纪律：`type` 键承载事件名，载荷字段不得占用它。）
export const EVT_INTERVENTION_OBSERVED = 'intervention.observed';
// 【干预节流基线 · 2026-11-22 基线解耦（用户裁决「真解耦」）】
//   载荷：`{ lane, baselineSource }` —— 时间取自事件自身的 `ts`（与 `intervention.observed` 同口径，无第二时间源）。
//   语义：**引擎自写的节流基线**，回答「该 lane 上一次**投递成功**的干预发生在何时」。
//   与 `EVT_INTERVENTION_OBSERVED` 的三点分工（不可合并）：
//     ① **不受 `throttle.observe` 门控** —— observe 管「记不记状态快照」，本事件管「记不记节流基线」，
//        两开关互相独立（`observe:false + enforce:true` 必须仍能拒）；
//     ② **写入时机 = 投递成功之后**（`tools/post-execute` 且 `result.isError !== true`），不是 execute 之前
//        —— 否则投递失败也建基线，Leader 修好后立即重试会被拒且拒因谎称「自那之后无新活动」（AG-05）；
//     ③ **不算成员活动**（与 `intervention.observed` 同列）：读方 `guard#hasLaneActivityAfter` 与
//        `watch/heartbeat#laneEventActivity` 都把它排除，否则基线事件自己把基线推平 ⇒ 守卫恒放行。
//   读方：`intervention-throttle-guard.js#lastBaselineTsOf`（改 type 字面量即静默断链）。
//   （载荷键纪律：`type` 键承载事件名，载荷字段不得占用它。）
export const EVT_INTERVENTION_BASELINE = 'intervention.baseline';
// 载荷键纪律：`newEvent(type, fields)` 的 `type` 键承载**事件名**（本文件常量），载荷字段**不得**占用它——
export const EVT_LANE_EXEMPT_GRANTED = 'lane.exempt.granted';
//  `exemptClearedAtOf` 按同一字面量反查 ⇒ 改值即静默断链，属红线）。
export const EVT_LANE_EXEMPT_INHERITED = 'lane.exempt.inherited';
export const EVT_LANE_EXEMPT_CLEARED = 'lane.exempt.cleared';
export const EVT_LANE_OVER_BUDGET = 'lane.over-budget';
export const EVT_LANE_CHECKPOINT_TOTAL_MISMATCH = 'lane.checkpoint.total.mismatch';
// 批 `punky-g2-closeout-20261113` · 裁定 H4=A（软提示专用载体；对应 spec §需求 C3）：
//   发射位：`lib/tools/lane-worktree-tools.js#lane_checkpoint` —— 单点实现 `emitSubtaskCoverageHint`，
//     在「`worktree.checkpoint` 事件已落」的两条出口各调一次（正常路径 + `no-worktree` / `no-git` 降级路径）。
//   载荷：`{ lane: string, subtask: string|null, covered: string[], remaining: string[],
//     step: number|null, total: number|null }`（载荷键纪律：`type` 键承载**事件名**，载荷字段**不得**占用它）。
//   语义：**软提示，不阻断** —— 不 throw、不改回执 `ok`、不影响 `committed`；仅
//     `dialectOfLane === 'subtasks'` 且声明非空且 lane 非终态时落；同 lane 的 `remaining` 集合未变则不重复落。
export const EVT_LANE_CHECKPOINT_SUBTASK_HINT = 'lane.checkpoint.subtask-hint';
export const EVT_BUDGET_REJECTED = 'budget.rejected';
// inject.omitted 与上方两枚**语义正交、不得混用**：上方两枚分别属「步数预算」与「mailbox 链环防护」
export const EVT_INJECT_OMITTED = 'inject.omitted';
export const EVT_MEMORY_STALE_RECOMMENDED = 'memory.stale.recommended';
export const EVT_WORKTREE_CREATED = 'worktree.created';
export const EVT_WORKTREE_CHECKPOINT = 'worktree.checkpoint';
export const EVT_WORKTREE_MERGED = 'worktree.merged';
export const EVT_WORKTREE_MERGE_CONFLICT = 'worktree.merge.conflict';
export const EVT_WORKTREE_MERGE_RESOLVED = 'worktree.merge.resolved';

export const EVT_GATE_ENTRY_MISSING = 'gate.entry.missing';
export const EVT_GATE_EXIT_MISSING = 'gate.exit.missing';
export const EVT_GATE_PASSED = 'gate.passed';
export const EVT_GATE_TARGET_BLOCKED = 'gate.target_blocked';
export const EVT_GATE_TARGET_PASSED = 'gate.target.passed';

//   （唯一写路径内，与 `batch.handoffs` 同一次 atomicWrite ⇒ 「交了」与「记了」不可分叉）。
//   故批 id 写 `handoffBatch`（不得占用 `type`；引擎多处按 `e.type` 读事件名，占用即失名）。
export const EVT_LANE_HANDOFF = 'lane.handoff';
export const EVT_LANE_HANDOFF_GAP = 'lane.handoff.gap';

// ── 锁事件（批 `punky-handoff-hardening-20261204` · 方案 C）─────────────────────────────────────
// 为什么需要它们（问题 P-2）：`lane_claim` / `lane_release` 与 `handoff_submit` 原先**一个事件都不落**，
//   于是「交接顺手占了别人的锁」在事件日志里查不出来，只能靠产物根 `.locks/` 的文件在场与否反推，
//   且与 TTL 回收混在一起不可分辨。
// 命名沿用 `<域>.<动作>` 形态（与 `asset.claimed` / `worktree.created` 同族）。
// 载荷纪律（**唯一载荷形态**在 `state/store/events.js` 的三个 builder 里）：
//   · 只给 `holder` = `sha256(token)` 前 12 位**不可逆摘要**；**禁落 token 明文** ——
//     事件日志是长期留痕面，明文 token 等于把释放凭据写进日志。token 只落交接真源 `contract.lockBorrow`。
//   · 事件 append 一律**旁挂**：失败不得使 lane_claim / lane_release / handoff_submit 失败或改返回体。
// 发射位：claim ← `tools/member-tools.js#lane_claim` 成功分支；release ← 同文件 `lane_release`；
//   handoff-borrow ← `tools/handoff-tools.js#handoff_submit` 的 `borrowToLock:true` 成功分支。
export const EVT_LANE_LOCK_CLAIM = 'lane.lock.claim';
export const EVT_LANE_LOCK_RELEASE = 'lane.lock.release';
export const EVT_LANE_LOCK_BORROW = 'lane.lock.handoff-borrow';

export const EVT_SWARM_REPORT = 'swarm.report';
export const EVT_SWARM_CC = 'swarm.cc';
export const EVT_LANE_BINDING_GAP = 'lane.binding_gap';
export const EVT_GATE_EXIT_BLOCKED = 'gate.exit_blocked';
export const EVT_GATE_EXIT = 'gate.exit';
export const EVT_GATE_NEEDHUMAN_BLOCKED = 'gate.needhuman_blocked';
export const EVT_GATE_COMPLETE_BLOCKED = 'gate.complete_blocked';
//   高并发不得被限流）。
export const EVT_GATE_CONCURRENCY_BLOCKED = 'gate.concurrency_blocked';
export const EVT_GATE_ROLE_INVALID = 'gate.role_invalid';
export const EVT_GATE_COMPLETE_OUTCOMES_EMPTY = 'gate.complete_outcomes_empty';

//     `checkPlanContract` 调用，故该边界必须由「只产载荷」结构性保证，而非调用点自觉）；
export const EVT_GATE_CONTRACT_MISSING = 'gate.contract_missing';

export const EVT_GOVERNANCE_REFUSAL = 'governance.refusal';
export const EVT_BATCH_GOVERNANCE_ESCALATE = 'batch.governance-escalate';

export const EVT_GATE_ESCAPE = 'gate.escape';
export const EVT_GATE_DEGRADE = 'gate.degrade';

export const EVT_AUTO_SETTLE_TRIGGERED = 'auto.settle.triggered';
export const EVT_AUTO_SETTLE_PAUSED = 'auto.settle.paused';
export const EVT_AUTO_SETTLE_SKIPPED = 'auto.settle.skipped';

export const EVT_TASK_OWNER_ASSIGNED = 'task.owner.assigned';

export const EVT_PLAN_MUTATED = 'plan.mutated';


//   `type` 键承载事件名，载荷字段**不得**占用它（同既有约定）。
export const EVT_GATE_CONSUME_DEPS_ASYMMETRY = 'gate.consume_deps_asymmetry';

// ── batch `layer-guidance-impl-20261208` · 层级指引通道面（设计 §2.3 / Q3=A）────────────────────
// 发射位：`lib/engine/dispatch-core.js#dispatchLaneCore`（**每 lane 成功派发后各一条** selected；
//   `system → prompt` 真降级时在选道途中先落 degraded）。载荷键纪律：`type` 键承载事件名，
//   载荷**不得**占用它（同既有约定）。
//   · `guidance.channel.selected`：`{ lane, layer, channel, bytes, version }`，`channel ∈ {system, prompt}`
//     （Q3=A：`preset` 首版延后 ⇒ 不在闭集内）。
//   · `guidance.degraded`：`{ lane, layer, from, to, reason, policy }`（首版只有 `system → prompt`）：
//     `reason` = `system-attempt-failed: <本次真实异常首行>`（**不写死 provider 不承载 persona**，
//     否则宿主 push 失败 / 句柄失效 / 网络错误都会被归成同一种成因）；`policy` =
//     `config.dispatch.layerGuidancePolicy` 的**真读**（首版恒 `degrade`，`reject` 只留位置）。
//     降级判据**来自真调用失败，不读能力位快照**（`host.*` 读数恒 unknown）。
//   · `guidance.rejected`：**只留常量、无发射位**（首版策略恒 `degrade`；`reject` 留作后续策略）。
export const EVT_GUIDANCE_CHANNEL_SELECTED = 'guidance.channel.selected';
export const EVT_GUIDANCE_DEGRADED = 'guidance.degraded';
export const EVT_GUIDANCE_REJECTED = 'guidance.rejected';

export const EVT_PREFLIGHT_REPORT_MISSING = 'gate.preflight.report.missing';

// ── batch `punky-checkpoint-enforce-20261112` · checkpoint 强制化（四码三码 + 一处建批告警）─────────
// 登记纪律：新增事件名先在此登记常量，调用点一律引用本常量（禁散布裸字面量）；载荷字段**不得**占用
//   `type` 键（`type` 承载事件名，占用即失名 —— 见上方同款约定）。
// 发射位：EVT_GATE_CHECKPOINTS_REQUIRED / EVT_GATE_CHECKPOINTS_INCOMPLETE / EVT_WORKTREE_AUTOCREATE_FAILED
//   由 e2-gate 的门与自动建 worktree 模块发射；EVT_BATCH_CHECKPOINT_DIALECT_LEGACY 由 e1-schema 在
//   `wave_plan` 建批后扫（只落事件，**不拒建批**）。
export const EVT_GATE_CHECKPOINTS_REQUIRED = 'gate.checkpoints.required';
export const EVT_GATE_CHECKPOINTS_INCOMPLETE = 'gate.checkpoints.incomplete';
export const EVT_WORKTREE_AUTOCREATE_FAILED = 'worktree.autocreate.failed';
//   载荷：`{ lane: string|null, declared: string[] }`（lane=null ⇒ 批级告警；declared = 声明了 checkpoints 的 lane 列表）
export const EVT_BATCH_CHECKPOINT_DIALECT_LEGACY = 'batch.checkpoint.dialect.legacy';

// ── batch `punky-wave2b-settle-gates-20261125` · 空产物门（B-3.a）──────────────────────────────
// 发射位：`state/store/member-gates.js` 的 `runMergedGateChain`（空产物门拒态）。
// `gate.*` 前缀 ⇒ `lib/client.js` 的 `/^gate\./` 人话兜底映射自动生效，**不需**新增 locale 键、也不改映射表。
//   载荷：`{ lane, code, problems: string[], declared: string[], present: string[], skipped?: string }`。
export const EVT_GATE_SETTLE_EMPTY_OUTPUT = 'gate.settle.empty_output';

// ── batch `punky-wave2b-settle-gates-20261125` · 验收项覆盖反查门（B-J5）────────────────────────
// 发射位：`state/store/member-gates.js` 的 `runMergedGateChain`（验收覆盖门拒态；排在 checkpoint 门**之后**、
//   handoff 门**之前**）。与 `EVT_GATE_CHECKPOINTS_INCOMPLETE` **正交并列、不合并**（两个不同的问题）。
// `gate.*` 前缀 ⇒ `lib/client.js` 的 `/^gate\./` 人话兜底映射自动生效，**不需**新增 locale 键、也不改映射表。
//   载荷：`{ lane, code, uncovered: string[], covered: [{id, evidence, source}], acceptance: [{id, acceptance}],
//            problems: string[], corpusProblems?: string[] }`。
export const EVT_GATE_ACCEPTANCE_UNCOVERED = 'gate.acceptance.uncovered';

// ── batch `infra-guards` · 题二「规格要了、没人产」覆盖守卫（owns）────────────────────────────────
// 命名纪律（判据源 = `plan/infra-speclang.yaml` 的 `modules[owns_dispatch_hook]`）：常量名一律
//   `EVT_<NAME>`（与本文件既有 70 条同一约定），调用点写 `EVT.EVT_<NAME>`。**不得**写成
//   `EVT.OWNS_RECORDED` —— 那会引入一个不带 `EVT_` 前缀的常量名，破坏本文件约定。
// 发射位（三处，全部由**调用方**发射；门与扫描器自身零事件）：
//   · `EVT_GATE_OWNS_BLOCKED` ← `state/store/member.js#setMember` 的 G2 派发门拒态
//   · `EVT_OWNS_RECORDED`     ← `tools/owns-tools.js#owns_coverage` 落账（写 `batch.owns` 台账）
//   · `EVT_OWNS_SCAN`         ← `tools/owns-tools.js#owns_coverage` 只读扫描 / `clearOwns` 清除
// `gate.*` 前缀 ⇒ `lib/client.js` 的 `/^gate\./` 人话兜底映射自动生效（后两个是工具面留痕、
//   不是门禁拒态，故不带该前缀）。
//   载荷（BLOCKED）：`{ lane, code, problems: string[], reportOnly, waived, duplicateOwners, deadWaiver, staleSource }`。
export const EVT_GATE_OWNS_BLOCKED = 'gate.owns.blocked';
export const EVT_OWNS_RECORDED = 'owns.recorded';
export const EVT_OWNS_SCAN = 'owns.scan';

// ── 事件 schema 版本（批 `ext-survey-fix-20261211b` · I-2）──────────────────────────────────────
// **语义**：批次事件**载荷结构**的版本号，由 `state/store/events.js#newEvent` 统一写入每条事件的
//   `schema` 字段（**纯追加键**，`ts` / `type` / `...fields` 的覆盖语义不变 —— `fields` 显式给
//   `schema` 时仍以调用方为准）。读取侧单点 = `lib/engine/replay-projection.js#projectReplay()`
//   的 `schemaVersion`（取批内事件 `schema` 的最大值；**无该字段的旧批 ⇒ 0，不抛错**）。
// **命名避碰**：`scripts/dev/test-chain.mjs` 的 `READOUT` 里另有一个同名读面版本键，那是**测试链
//   读面**版本，与本常量（事件载荷 schema）**语义无关**，勿互相引用；`lib/wave-plan.js` 的
//   `SCHEMA_VERSION` 是 wavePlan 模块私有的计划结构版本，同样独立，不复用本常量。
// **递增纪律**：仅当事件载荷键集发生**不向后兼容**变更时才 +1；新增可选键不需要升版。
export const EVENT_SCHEMA_VERSION = 1;
