# 缺陷记录：lane id 含 `/` 导致 checkpoint 链不可达

> 发现于批次 `poster-skills-20261129`（宿主会话 `session-05cae8b7`）。
> 记录人：Leader（lead）。状态：**待裁决**（修引擎 / 收紧建批 / 扭曲收口，三选一）。

## 1. 现象

批次的 6 个 lane 采用 `layer/name` 命名（`plan/baseline`、`exec/skill-compose`、
`exec/skill-psd`、`exec/skill-ai`、`exec/skill-troubleshoot`、`audit/skills`）。
`lane_checkpoint` 对其中任何一条都无法调用，一律 `Error: invalid laneId: <id>`。

后果：`worktree.checkpoint` 事件（带 `subtask` 字段）落不了盘，而 merged 链的结算门
`checkCheckpointsSettleGate` 的**唯一**达标面是 `declared ⊆ coveredSubtasksOf().ids`
⇒ 四条 exec lane 全部会被 `GATE_CHECKPOINTS_INCOMPLETE` 拒。

## 2. 复现探针（两组，均零写入）

| # | 调用 | 实得 | 期望含义 |
|---|---|---|---|
| P1 | `lane_checkpoint({batchId:'poster-skills-20261129', laneId:'exec/skill-psd', message:'…'})` | `Error: invalid laneId: exec/skill-psd` | 格式门拒绝 |
| P2（对照组） | 同上但 `laneId:'skill-psd'` | `Error: unknown lane: skill-psd @poster-skills-20261129` | 格式门**通过**，仅查表失败 |

P2 是对照组：它证明 `SAFE_ID` 是唯一拦截点，而不是批次查表或会话解析。

备注：`exec/invalid` 之类含 `/` 的 id 需要真实存在于 `wavePlan.tasks[].id` 才会走到
`unknown lane` 分支 —— 本批 `wavePlan.tasks[].id` 逐字就是 `exec/skill-psd`。

## 3. 根因链（源码实读）

| 文件:行 | 事实 |
|---|---|
| `lib/state/constants.js:44-50` | `SAFE_ID` 字符集 = `[a-zA-Z0-9._:-]`，**不含 `/`**；含 `(?!.*\.\.)` 防空穿越。注释明确这是防路径逃逸的刻意约束。 |
| `lib/tools/lane-worktree-ops.js:43` | `if (!SAFE_ID.test(String(laneId))) throw new Error('invalid laneId: …')` |
| `lib/tools/lane-worktree-tools.js:172` | `lane_checkpoint` 的 `execute` 顶部**无条件**先 `validateIds(...)`，早于 `:177` 起的 B1 降级留痕分支（`no-git` / `no-worktree`）⇒ 降级路径也够不着。 |
| `lib/state/gates/checkpoints.js:129` | 结算门达标面 `const missing = declared.filter((id) => !covered.ids.has(id))`；序贯覆盖通道已按 `punky-g2-closeout-20261113` 裁定 H3=A 整体废除。 |

**校验不一致**：`wave_plan` 建批时不校验 task id 是否满足 `SAFE_ID`（否则本批建不起来），
`lane_dispatch` 与 `member_settle` 也不校验 ⇒ 同一套 id，一部分入口接受、一部分拒。

## 4. 影响面（哪些工具会拒含 `/` 的 laneId）

| 工具 | 拦截点 | 本批是否用到 |
|---|---|---|
| `lane_checkpoint` | `lane-worktree-tools.js:172` | **是（阻塞点）** |
| `lane_worktree_create` | `lane-worktree-tools.js:59` | 否 |
| `lane_worktree_merge` | `lane-worktree-tools.js:293` | 否 |
| `lane_claim` | `tier-gate.js:105` via `assertSafeId(lane,'lane')` | 否（本批直接 dispatch，未取锁） |
| `lane_dispatch` | 无此校验 | 是（通过） |
| `member_settle` | 无此校验 | 待用 |
| `wave_plan` | 无此校验 | 是（通过，故建批成功） |

## 5. laneId 进入路径/名字的三个拼接点

| 点 | 形式 | 含 `/` 后的形态 | 是否合法 |
|---|---|---|---|
| `lane-worktree-ops.js:30` `laneDirOf` | `<batchWtRoot>/<laneId>` | 嵌套子目录 | 合法（需确认 `git worktree add` 能建嵌套路径） |
| `lane-worktree-ops.js:32` `laneBranch` | `punky/<laneId>` | `punky/exec/skill-psd` | 合法 git 分支名 |
| `tier-gate.js:105` 锁文件名 | `<batch>.<lane>.lock` | 路径中多出 `/` ⇒ 造子目录 | **需转义**，否则父目录不存在导致创建失败 |

## 6. 三个处置选项

### A（推荐）放宽下游：新增 `SAFE_LANE_ID`，允许 `/`

- 改动：`constants.js` 加 `SAFE_LANE_ID` + `isSafeLaneId`（允许 `/`，保留禁 `..`／禁绝对／
  禁首尾 `/`／长度 ≤128／Windows 保留名）；`lane-worktree-ops.js:43` 改用它；
  `tier-gate.js:105` 锁文件名把 `/` 转义为 `__`。
- 优点：修的是校验不一致本身；当前批次救活；`layer/name` 命名法（层级一眼可读）保留。
- 代价：laneId 的三个拼接点都要审；锁文件名转义是新增逻辑。
- 验证：`npm test`（test-chain）+ `smoke:host`。

### B 收紧建批：`wave_plan` 用 `SAFE_ID` 校验 task id

- 改动一处，fail-fast（建批即拒，不会跑到中途才发现）。
- 代价：当前批次作废重开（6 lane 重跑）；`layer/name` 命名法作废，退回 `impl-psd` 式扁平命名。

### C 不动引擎，本批扭曲收口

- 四条 exec lane `member_settle(failed)`，note 写清「产物已交付但 checkpoint 结构性不可达」；
  audit lane 正常验收（audit 层豁免 checkpoint）；批次以 audit 结论收口。
- 代价：账本长期失真（产物良好却记 failed），且缺陷留存给下一次批次。

## 7. 未决

本文件同时作为该缺陷的唯一取证面。裁决后在此追加「裁决」小节，并注明修复提交或作废理由。
