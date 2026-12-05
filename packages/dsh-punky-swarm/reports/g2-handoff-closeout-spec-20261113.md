# G2 + 交接门收口规格（grilling 裁定版 · 2026-11-13）

> 性质：需求规格。来源 = Leader 只读侦察 + 两轮 grilling 裁定（8 项全裁、无待裁项）。
> 批：`punky-g2-closeout-20261113`。基线 HEAD：`c97bbd6`。

## §1 裁定结论（8 项，全部已定）

| 编号 | 议题 | 裁定 | 含义 |
|---|---|---|---|
| G1 | lane/task/subtask 三层结构 | **A** | `subtask ≡ 任务包`，不新增层级；`lane ≡ task` 现状保留 |
| G2 | subtask 字段升格范围 | **C** | `target`/`outputs`/`acceptance` **维持纯留痕**，不进任何任务门 |
| G3 | 判定时机 | **B** | checkpoint 时**软提示**（落事件不拒）+ 结算时**硬拒** |
| G4 | checkpoint × handoff 联动 | **C** | subtask 产物并入 `handoff_view` 的 artifacts 展示面 |
| H1 | 批范围 | 确认 | 只做 G2 收口 + 交接联动 + 文案对齐 + 测试守卫四项；三门零改 |
| H2 | G4 是否参与在场校验 | **A** | **只展示，不校验** ⇒ 与 G2=C 严格一致 |
| H3 | 结算硬拒对象 | **A** | 只拒「id 覆盖不全」，并**废掉序贯覆盖**（G-03） |
| H4 | 软提示载体 | **A** | 新增专用事件 `lane.checkpoint.subtask-hint` |

**关键推论**：因 G2=C + H2=A，`checkTargetsGate` / `checkExitGate` / `checkCommandGate` 三个门文件**零改动**。本批不是「重建门族」，而是「判据收口批」。

## §2 范围

### 做

| # | 改动 | 落点 | 依据 |
|---|---|---|---|
| C1 | 废掉序贯覆盖：`coveredSubtasksOf` 不再出 `sequential`，G2 删序贯放行分支 | `lib/state/resume.js`、`lib/state/gates/checkpoints.js` | H3=A，G-03 探针已复现 |
| C2 | `total.mismatch` 取源方言感知：`(task?.subtasks ?? task?.checkpoints)?.items` | `lib/state/resume.js` | G3=B 前置（否则「按 N 比对」承诺落空） |
| C3 | 新增事件 `lane.checkpoint.subtask-hint`，checkpoint 时落覆盖读数、不阻断 | `lib/state/event-types.js`、`lib/tools/lane-worktree-tools.js` | H4=A |
| C4 | `handoff_view` 增加 subtask 产物展示字段（只读、不参与 `handoff_submit` 校验） | `lib/tools/handoff-tools.js` | G4=C + H2=A |
| C5 | 强制档文案与判据对齐（承诺不得超出卖际判据） | `lib/engine/dispatch-preflight.js` | N-1/N-4 |
| C6 | 新增测试文件（纯新增，e2-11 放行） | `test/g2-subtask-closeout.test.js` | 守卫 + 纯新增策略 |

### 不做（明确排除）

- ❌ 不新增 task 层 / 不改 `wave_plan` schema / 不改 store 结构（G1=A）
- ❌ 不改 `checkTargetsGate` / `checkExitGate` / `checkCommandGate`（G2=C）
- ❌ 不改 `handoff_submit` 的 artifacts 在场校验（H2=A）
- ❌ 不改 `baselines/test-baseline.json`（对端 WIP 占用，且本批不造基线漂移）
- ❌ 不碰 `lib/index.js`（对端 WIP）
- ❌ 不为过 G2 造空提交；不移动既有测试断言

## §3 逐项实施规范

### C1 · 废序贯覆盖

- `resume.js#coveredSubtasksOf` 返回值由 `{ids, sequential}` 改为 `{ids}`；删除 L256 注释与 L269-270 计算。
- `gates/checkpoints.js#checkCheckpointsSettleGate`：删 L107 注释中的「∨ 序贯覆盖」、删 L131-133 序贯放行分支、删 problems L149 的序贯说明。
- `sequential` 全仓读端只有这两处（已 grep 确认），无第三读端。
- **风险面**：members 若历史依赖「单次报末项」过关，现在会被拒。这是**有意的行为变更**，须在强制档文案（C5）中**显式披露**。

### C2 · total.mismatch 方言感知

- `checkpointTotalMismatchOf`：`const items = (task?.subtasks ?? task?.checkpoints)?.items;`
- `recordCheckpointTotalMismatch` 的 `source` 字段应区分取源（`subtasks.items` / `checkpoints.items`），便于审计。
- **守卫**：legacy 批（无 `subtasks` 键）行为逐字不变 —— `??` 左侧 undefined 时回落右侧，语义等价。
- **注意**：`lane-checkpoint-total-mismatch.test.js` 现有断言只涉及 `checkpoints.items` 路径，不改该文件。

### C3 · 软提示事件

- `event-types.js` 追加 `export const EVT_LANE_CHECKPOINT_SUBTASK_HINT = 'lane.checkpoint.subtask-hint';`（按既有登记纪律：先登记常量，调用点禁裸字面量）。
- 发射位：`lane-worktree-tools.js#lane_checkpoint` 的 `execute`，在 `progress`/`subtaskId` 已解析、事件已落之后追加判定：
  - 条件：`dialectOfLane(batch, laneId) === 'subtasks'` 且 `declaredSubtasksOf(batch, laneId).length > 0`
  - 载荷：`{ lane, subtask: subtaskId|null, covered: string[], remaining: string[], step: number|null, total: number|null }`
  - **不 throw、不改 `ok`、不阻断**（软提示语义）
  - 去重：同 lane 的 `remaining` 集合未变化时**不重复落**（避免刷屏）
- 依赖方向：`lane-worktree-tools.js` 已 import `resume.js` 的多个函数，新增 import 不引入新环（已核 `esm-first-eval` 不变量）。
- **必须**：终态 lane 不再落该事件（复用 `TERMINAL` 守卫口径）。

### C4 · handoff_view 展示

- `handoff_view` 返回体新增 `subtaskOutputs: [{ id, outputs: string[], present: boolean[] }]`（本 lane 各 subtask 的 `outputs` 与逐件在场读数）。
- **严禁**：不得把该字段接入 `handoff_submit` 的 artifacts 校验路径；`handoff_submit` 入参、判据、错误码逐字不变。
- 无 `subtasks` 声明的 lane ⇒ 该字段缺省不出现（不返回空数组冒充「已声明 0 项」）。

### C5 · 文案对齐（N-1/N-4）

`renderCheckpointsBlock` 强制档逐句核对，**只允许承诺门真的会判的事**：

| 现文案 | 处置 |
|---|---|
| L173「结算门按 `subtaskId` 逐项核，未逐项留痕即拒 settle」 | **C1 后成立**（序贯通道已废），保留 |
| L175-178「total 必须等于 N……不等即留痕 `lane.checkpoint.total.mismatch`」 | **C2 后成立**，保留，但补一句「遗留（legacy）批不校验」的边界说明 |
| L179「不得自建进度规划」 | 保留（约束性要求，无需门兜底） |
| L181「无 worktree 仍记事件、照算完成」 | 保留（B-1/B-2 已实测成立） |
| L182「未覆盖的 subtask id 会被结算门点名」 | **C1 后严格成立**，保留 |
| 新增 | 补一句「每次 checkpoint 会落 `lane.checkpoint.subtask-hint` 读数（不阻断）」—— 让成员知道软提示机制存在 |

**判据**：强制档每一句可执行承诺，都能在 `gates/checkpoints.js` 找到对应 `if`；反之每一条拒绝路径都能在文案里找到说明（N-1 双向可追溯）。

## §4 不变量（机械可核）

| 编号 | 不变量 | 核法 |
|---|---|---|
| V-1 | legacy 方言批判定逐字不变 | 既有 2601 例除 `AC-R11` 零新增失败 |
| V-2 | 三门文件零改动 | `git diff --stat` 不含 `gates/{targets,exit,command}.js` |
| V-3 | `sequential` 符号在 `lib/` 内零残留 | `grep -r sequential lib/` 无命中 |
| V-4 | `handoff_submit` 校验面不变 | 其文件与测试零改动 |
| V-5 | 新事件常量单点 | `lane.checkpoint.subtask-hint` 字面量只出现在 `event-types.js` |
| V-6 | 不写基线 | `baselines/` 零 diff |

## §5 测试策略

- **纯新增** `test/g2-subtask-closeout.test.js`（`e2-11` 纯新增放行，不改基线指标）。
- 必备用例（每条都要可达构造 + 对照组）：
  1. 废序贯覆盖：声明 3 项 + 单次 `{step:3,total:3}` 无 `subtaskId` ⇒ `ok:false`、`missing` 三项全列；**对照组**：逐项传 `subtaskId` ⇒ `ok:true`。
  2. total.mismatch 方言：subtasks 声明 3 + `total:1` ⇒ `mismatch:true`；**对照组**：legacy `checkpoints` 路径读数逐字不变。
  3. 软提示：subtasks 批 checkpoint 后落 `lane.checkpoint.subtask-hint` 且回执 `ok:true`；**对照组**：legacy 批不落。
  4. handoff_view：subtasks lane 返回 `subtaskOutputs` 且在场读数正确；**对照组**：无 subtasks 的 lane 该字段不出现。
- **禁止数量断言**（用户纪律）：断言行为与判据，不断言事件条数/节点数。

## §6 验收判据

1. **RED**：新用例在 `c97bbd6` 上必须红（当前 `sequential:true` ⇒ 用例 1 断言 `ok:false` 会失败）。
2. **GREEN**：新用例全绿。
3. **回归**：`node --import ./test/helpers/isolated-home.preload.mjs --test test/*.test.js` ⇒ `fail` 仅 `AC-R11`（本仓长期基线红），无新增失败。
4. **活体冒烟**：起一个 subtasks 批，成员单次 `lane_checkpoint({progress:{step:3,total:3}})` 不传 `subtaskId` ⇒ `member_settle(merged)` 必须被 `GATE_CHECKPOINTS_INCOMPLETE` 拒；逐项传 `subtaskId` ⇒ 放行。同时确认 `lane.checkpoint.subtask-hint` 事件已落。
5. **V-2/V-3/V-4/V-6** 机械核通过。

## §7 风险与回滚

| 风险 | 缓解 |
|---|---|
| 历史成员依赖序贯覆盖 ⇒ 突然被拒 | 强制档文案显式披露（C5）；本批自身即用逐项留痕示范 |
| `sequential` 删除漏改读端 | V-3 grep 锁死 |
| 软提示刷屏 | `remaining` 集合去重 |
| 交接展示被误当成校验 | V-4 + 用例 4 对照组 |
| 对端 WIP 冲突 | 本批写域与 `baselines/`、`lib/index.js`、`tool-ban.js`、`shell-text.js`、`command-exec.js`、`command-exec.test.js` 零重叠（已核 `git status --porcelain`） |

**回滚**：全部改动为源码级，`git revert` 单提交即可回滚；无 schema 迁移、无持久数据变更、无不可逆面。

## §8 施工期勘误与裁决（exec 三条 lane 回报后回写）

### A-1 · V-4 口径修正：只锁定义块，不锁整个文件

- **原口径**（本规格 §4 V-4「`handoff_submit` 校验面不变」+ 派发指令里「定义块约 :1-124 区域零 hunk」）**字面不可满足**。
- **成因**：C4 要求走归一单点（`normalizeCheckpoints`），而 ESM 静态 `import` 只能写在模块顶层；`handoff_submit` 的**工具定义块**位于 `return [ ... ]` 数组内，物理上不可能在块内引入 import ⇒「hunk 全落块内」与「走归一单点」语法互斥。
- **修正后口径**：V-4 = **`handoff_submit` 定义块正文 sha256 与 HEAD 逐字相同**，且 `git diff -U0` 中**落入该定义块内的 hunk 数 = 0**。文件头新增 `import` 与模块级辅助函数**允许**。
- **禁止的走捷径方式**：不得用 `await import()` 把依赖藏进 `execute` 内规避判据（属判据表面化）。
- **e3-handoff 实测**：定义块 74 行正文 sha256 = `6466501737…82f781` 与 HEAD 相同（行区间 51..124 → 93..166）；7 hunk 中块内 = 0 ⇒ **V-4 达标**。

### A-2 · 展示面方言判据与 `dialectOfLane` 是两个判据面（登记 F-1）

- G1/G2 的 `dialectOfLane(batch, lane)` 语义是「lane 有 `subtasks` 键 ⇒ subtasks，**否则回落批级方言**」（`resume.js:201-217` 注释明示「数学上恒等于批级判决」），这是门侧**有意**设计。
- 但 C4 要求「无 `subtasks` 的 lane ⇒ `subtaskOutputs` 键**不出现**」。若复用 `dialectOfLane`，**混合方言批**里未声明的 lane 会被批级判成 subtasks ⇒ 键以空数组出现，契约③对照组失效。
- ⇒ e3-handoff **有意**改用「`'subtasks' in laneTask`」直接判键在场。必要分叉，但违反 §4 N-3「判据单点」字面。**登记 F-1（followup，不阻塞本批）**：后续可在 `resume.js` 增语义明确的 `declaresSubtasksOf(batch, lane)`（纯键在场、不回落批级）供展示面单点调用。

### A-3 · 编译面本地不可用（登记 F-2）

- 本地 `node_modules` 无 `typescript`，`npx tsc` 会拉到 `tsc@2.0.4` 假包（同名不同物）⇒ **不得**用任何替代命令冒充编译通过。`node --check` 只算语法级中间自检。**登记 F-2**。

### A-4 · C5 归属裁决：在 e1-verdict，不是 e2-hint

- p1-spec 规格 §方案编排表把 **C3+C5 同派 e2-hint**，与 Leader 实际任务包（C5 在 e1-verdict 的 `s4-copy-align`）**不一致**。e2-hint 据此报了「AC-7 无人承接」，属**规格编排表错误**而非实现缺口。
- **实际归属**：C5 已由 e1-verdict 完成 —— 强制档 sha `28893d46→279ea6b3`，**建议档 sha `00a60cb2` 逐字节未变**，三禁词全 false。**AC-7 已承接，不补派 lane。**
- **规格缺陷登记（F-3）**：p1-spec 编排表与 Leader 任务包不一致，后续规格须以 `wave_plan` 的 subtasks 声明为唯一编排真源。

### A-5 · E1-D1 裁决：接受「如实边界句」，驳回原句回退

- 原句「遗留（legacy）批**不校验**该 total」与实测不符：`recordCheckpointTotalMismatch`（**`lib/state/resume.js:150`**，2026-12-05 订正锚点；`lib/tools/lane-worktree-tools.js:22` 只是 import）**无方言分支**，legacy 同样判 mismatch。
- 若照抄原句 ⇒ 出现「文案承诺与判据不符」，直接违反 N-1。e1-verdict 改写为如实边界句（legacy 不渲染本段 + 其结算门不核逐项留痕 + total 两方言都留痕）**更准确**。
- **裁决：接受**。判据面不回退。

### A-6 · E1-D3 裁决：接受裸数组形态的判定变化

- `legacy` 裸数组 `checkpoints` 形态由「静默不判」变为「判出 `declared`」。因落盘恒为 `{items:[…]}`（B-6 幂等分支原样返回）⇒ **持久化 legacy 批量读数逐字不变**，既有 total-mismatch 6 例全绿。**裁决：接受**。

### A-7 · 并发窗口误报（治理教训）

- e2-hint 报告 `checkpoints-gate.test.js:223` 红（五键 vs 四键），Leader 实测该文件 **11/11 全绿**。成因：e2 在 e1-verdict 改写断言的**中间态**窗口内跑到了该文件（`stampGateLaneSnapshot` 给所有 `gate.*` 事件补 `lanes`）。
- **教训**：并行 lane 之间若共享测试文件，成员观测到的红可能是**他人半成品**。后续派发应在任务包中声明「哪些测试文件由哪条 lane 独占」，或要求跨 lane 的测试读数标明观测时间点。

## §9 followup 登记（统一编号，不阻塞本批）

收口时两批合并归一：主批 `punky-g2-closeout-20261113`（aborted，audit reject 留档）+ 复核批 `punky-g2-reverify-20261113`（complete，approve）。原 `F-1~F-3` 与 `F-01~F-07` 两套编号统一如下。

| 编号 | 内容 | 级别 | 状态 |
|---|---|---|---|
| **F-01** | **活体宿主冒烟未验证**：`subtask-hint` 落事件、单次报末项被 `GATE_CHECKPOINTS_INCOMPLETE` 拒、逐项留痕放行 —— 三样都须重启宿主后取（宿主持旧模块快照，进程内测试无法替代） | **P1** | **未验证**（唯一未验项） |
| **F-02** | 展示面「`subtasks` 键在场」判据收口到 `resume.js#declaresSubtasksOf`：当前 `handoff-tools.js` 手写 `'subtasks' in laneTask`，与 N-3「判据单点」字面有张力（必要分叉，见 A-2） | P2 | 待办 |
| **F-03** | 编译面 `tsc` 未验：本地 `node_modules` 无 `typescript`，`npx tsc` 会拉 `tsc@2.0.4` 假包 ⇒ 不得用替代物冒充 | P2 | 环境阻塞 |
| **F-04** | 并发窗口偶发红：`test/mcp-loopback.test.js` AC-10（webServer 缺席）一次、`test/checkpoints-gate.test.js:223` 一次，均单跑转绿；非本批引入，但会污染并行 lane 的读数 | P2 | 待办（观测手段） |
| **F-05** | 规格编排表须以 `wave_plan` 的 subtasks 声明为唯一真源：本次因 p1 规格编排表把 C3+C5 同派 e2-hint，误报「AC-7 无人承接」 | P3 | 待办（流程） |
| **F-06** | e2-hint 的交接断言「V-5 恰 1 命中」当时读数失准（实为 3 命中）：现已随 B-01 修实现转为**真值** | P3 | **可关单** |
| **F-07** | 软提示双出口（`:209` 降级路径 / `:252` 正常路径）需登记在案，避免后续只改一处 | P3 | 已登记 |

### 已闭合项（留档）

| 编号 | 内容 | 闭合方式 |
|---|---|---|
| **B-01** | V-5 机械核 3 命中 vs 期望 1（`dispatch-preflight.js:190` 用户文案裸字面量、`lane-worktree-tools.js:79` 注释裸字面量） | Leader 裁决**修实现不改判据**（判据可达则须满足）；改 2 处为常量名后恰 1 命中，复核批 `a1-verify` approve |

### 判据可达性裁决原则（本批确立，后续沿用）

> **判据存在可达构造时必须满足；只有证明其不可满足才允许改判据口径，且改口径必须留下「不可满足」的证明。**

- **A-1**（V-4「定义块 `:1-124` 零 hunk」）：ESM 静态 `import` 只能写模块顶层，而工具定义在 `return [...]` 数组内 ⇒ **语法上不可满足** ⇒ 改口径为「定义块 sha256 逐字相同 + 块内 hunk=0」。
- **R-2**（「`git diff` 逐 hunk 看修复是否只改注释字符串」）：bug 态与修复态均未提交 ⇒ diff 相对 HEAD 看不到修复；且两文件 diff 必然混着前序 lane 的合法改动 ⇒ **观测手段不可满足** ⇒ 改用 2a/2b/2c 三条可执行判据。
- **B-01**（V-5 字面量单点）：改 2 处纯文本即可满足 ⇒ **有可达构造** ⇒ **必须满足，不准改口径**。
- 三者区别就是这条原则的三种情形：语法不可满足 / 观测不可满足 / 可满足。**不得把前两种的结论挪用到第三种。**

## §10 B-01 处置记录（a1-audit verdict=reject 后）

### 审计结论

- verdict = **reject**，唯一 blocking = **B-01 · V-5 机械核未达**：`git grep -n "lane.checkpoint.subtask-hint" -- lib/` 命中 **3** 处（期望 1）——`event-types.js:62`（合规定义）、`dispatch-preflight.js:190`（用户文案裸字面量）、`lane-worktree-tools.js:79`（注释裸字面量）。两处溢出均为本批新增（HEAD 上 0 命中），**行为零影响**（调用点 `:100/:102` 已用常量名）。〔2026-12-05 订正：今日 `grep` 该字面量 ⇒ **恰 1 处**，位于 **`lib/state/event-types.js:93`**（原注 `:62` 已漂移）；两处溢出确已清理，V-5 单点复立。〕
- 其余全过：AC-1~AC-10 = approve 10 / reject 0 / skip 0 / unverified 0；V-2 / V-3 / V-4 / V-6 四条硬核不变量全过；全量 run2 `2610 / 2600 / 1`，失败集 `{AC-R11}`，新增差集 ∅。

### 裁决：走「修实现」，**驳回**改判口径

audit 给了二选一：①改 2 处纯文本；②按 A-1 先例改判 V-5 口径。**采纳 ①，驳回 ②**。

判据分野：
- **A-1 是不可满足**：ESM 静态 `import` 只能在模块顶层，而工具定义块在 `return [...]` 数组内 ⇒ 判据字面物理上不可达，只能改口径。
- **B-01 是可满足**：改 2 处纯文本即可达成，有可达构造。

> **原则**：判据存在可达构造时，必须满足判据；只有判据被证明不可满足时才允许改判据。否则「改判据」会变成过门捷径，V-5 这类机械不变量将逐条失效。

### 修复与复验

| 项 | 处置 |
|---|---|
| `dispatch-preflight.js:190` | 用户文案改为「覆盖读数事件（常量 `EVT_LANE_CHECKPOINT_SUBTASK_HINT`，事件名定义见 `lib/state/event-types.js`）」—— 用**常量名 + 文件路径**替代事件名字面量，成员仍可查到，可读性不损失 |
| `lane-worktree-tools.js:79` | 注释改为「落成软提示事件（常量 `EVT_LANE_CHECKPOINT_SUBTASK_HINT`）」 |
| 复验 1 | `git grep -n 'lane.checkpoint.subtask-hint' -- lib/` ⇒ **恰 1 命中**（仅 `event-types.js:62` 定义） |
| 复验 2 | `node --check` 两文件 exit 0 |
| 复验 3 | 受影响面 5 文件 `checkpoint-render` / `taskpack-single-source` / `worktree-checkpoint-degrade` / `g2-subtask-closeout` / `checkpoints-gate` ⇒ **32 tests / 32 pass / 0 fail** |
| 前置核查 | 改前已确认无字节级文案锁（`grep 28893d46|279ea6b3|00a60cb2` 空）与无 `subtask-hint` 文案断言 ⇒ 改动不会打红既有断言 |

### 遗留

- **活体冒烟（F-01）**：宿主持旧模块快照，`subtask-hint` 与 `GATE_CHECKPOINTS_INCOMPLETE` 的活体读数须**用户重启宿主**后取。部署面静态已核（宿主 profile 的 `dsh-punky-swarm` 是 junction → 本仓，磁盘即新码）。
- 本批以 audit **conflict** 收口（不篡改 reject 事实），B-01 的最终验收以「重跑 audit 复核」或「重启后活体冒烟」之一闭合，不造假通过。
