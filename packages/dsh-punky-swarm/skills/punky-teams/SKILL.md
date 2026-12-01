---
name: punky-teams
description: |
  蟛蜞模式团队技能总入口（**唯一宿主安装的团队技能**）：五支团队（software / video / design /
  writing / research）的选队路由 ＋ **共用运转与交接口径**（建批 / 角色取件 / 留痕 / 交接 /
  结算收口 / 图变更 / 监管与干预）＋ 引擎工具面速查（成员自用 vs 仅 Leader）。
  子技能按队分文件放 `references/teams/<team>.md`，**只写队特性**（角色集 / 产物契约 /
  交接边 / DoD / 队内坑），共用部分一律以本文件为准、子技能直引不复写。
  当需要决定"该用哪支团队"、或需要知道团队批的通用运转与交接纪律时加载本技能。
version: "1.0.0"
tags: ["team", "swarm", "governance", "handoff"]
---

# punky-teams · 团队技能总入口

> **三层结构（改之前先认这三层，别越层写）**
>
> | 层 | 落点 | 写什么 | 谁能改 |
> |---|---|---|---|
> | 伞（本文件） | `skills/punky-teams/SKILL.md` | 选队路由 ＋ **六块共用口径** ＋ 工具面速查 | Leader 维护 |
> | 子技能 | `skills/punky-teams/references/teams/<team>.md` | **只写队特性**：角色集 / 产物契约 / 交接边 / DoD / 队内坑 | 该队口径变更时同步 |
> | 角色语料 | `skills/<team>/references/roles/<id>.md` | 角色三段（职责 / 授权 / 交付要求），引擎按**文件名**解析 | 只在角色增删时动 |
>
> ⚠ **角色语料目录不能挪**：引擎 `lib/engine/dispatch-role.js:44-57` 只扫 `skills/*/references/roles/`
> 一层，把语料下沉到二级目录即解析不到 ⇒ `GATE_ROLE_UNRESOLVED` 拒派。

---

## 一、选队路由

| 团队 | 什么时候用 | 子技能 | 状态 |
|---|---|---|---|
| **software-team** | 改代码 / 补测试 / 评审 / 验收，产出可核查的代码改动 | `references/teams/software-team.md` | **就绪**（2026-12-01 重写，对齐新引擎） |
| video-team | 出片：分镜 / 配音 / 动效 / 字幕 / 合成 | `references/teams/video-team.md` | **就绪**（2026-12-01 重写：四步前置 + 8 席位含 style-designer） |
| design-team | 设计规格 / 配方 / 视觉资产工作流 | `references/teams/design-team.md` | **待重议** |
| writing-team | 长文 / 论稿 / 改稿 / 审校 | `references/teams/writing-team.md` | **待重议** |
| research-team | 调研 / 取证 / 来源分级 / 覆盖矩阵 | `references/teams/research-team.md` | **待重议** |

> **标「待重议」的含义**：该队正文是从旧技能原文搬运的**历史口径**，其中「进度快照 `progress/NN`」
> 「难度 A/B/C」等说法**已与引擎不符**——读它时以**本文件第二节**为准，冲突处取本文件。
> 逐队重议后去掉该标记。

---

## 二、共用运转口径（六块，全队一致）

### 2.1 建批：任务内容归 Leader，细节与验收规范走 plan 产物

- **Leader 定任务内容**：`wave_plan` 的 `tasks[]`（`id / cmd / layer / deps / role / consume / produce / outputs / context`）
  与 **`subtasks[]` 骨架**（`id / target / acceptance` 三项，粗粒度即可）。
- **plan 层定细节**：`subtasks` 的**细节与验收规范**由 plan 层产出 `plan/<lane>-subtask-spec.md`，
  由 exec lane **consume**、audit 当**契约**用。
- **为什么不是直接改 `subtasks`**：引擎**建批即固定**——`declaredSubtasksOf` 读的就是
  `wavePlan.tasks[].subtasks`（`lib/state/resume.js:264/281`），建批后**无任何工具可改**
  （`task_update` 只加边、`batch_tasks_add` 只增不改）；plan-only 批又因产物无消费方被判 orphan。
  故 `subtasks` 只能由 Leader 在建批时落笔，细节由 plan 产物承载。
- **三层必备**：`plan` → `exec` → `audit`；含 audit 层的批 `assembly.auditLane` **必填**（指向 audit 层 lane id）。
- **`team` 是自由标签**（纯归类，零解析零校验）；**`channel` 不写死**——见 §四。

### 2.2 角色取件：先取件、再拼装，禁手抄

| 场景 | 取件口 | 要点 |
|---|---|---|
| 自写任务包 / 拉席位前 | `role_guide({ role })` | 取回三段（`## 你的职责` / `## 你被授权决定` / `## 交付要求`）**原样**拼入 prompt，禁手抄 |
| 取某 lane 的完整任务包 | `taskpack_for({ batchId, lane })` | 与引擎自派路径**同一渲染函数**，逐字同源 |
| 查角色语料 | `skills/<team>/references/roles/<id>.md` | 引擎按**文件名**解析；必填 `id/title/layer/mission/responsibilities` |

> 语料缺失 = **拒派**（`GATE_ROLE_UNRESOLVED`），不会静默退回硬编码骨架。新增角色 = 新增一个语料文件。

### 2.3 留痕：真源是 checkpoint 事件，不是 progress 文件

- **exec lane 必须声明 `subtasks[]`**（新方言）：缺声明 ⇒ 派发门 `GATE_CHECKPOINTS_REQUIRED` **拒派**。
- **逐项留痕**：每个 subtask 完成 ⇒ **一次** `lane_checkpoint({ batchId, laneId, message, subtaskId: '<原声明 id>' })`；
  `progress={step,total}` 的 `total` = `subtasks.length`。**缺一项即拒 settle**（`GATE_CHECKPOINTS_INCOMPLETE`），
  「只在最后报一次末项」「不带 `subtaskId`」**都不算覆盖**。
- **续跑查询唯一入口** = `lane_checkpoint_status({ batchId, laneId })`（只读，事件面优先）。
- **`<lane>/progress/NN-*.md` 是可选项**：人读补充，**不作判据**、不进结算门与长跑判定。已存在的文件不删。

### 2.4 交接：出件 → 交边 → 下游 READY 才开工

| 动作 | 工具 | 硬约束 |
|---|---|---|
| 上游交件 | `handoff_submit({ batchId, from, to, artifacts[], assertions[] })` | `artifacts` **逐个必须在场**，缺则拒并落 `lane.handoff.gap`；`assertions` **非空**、只写下游可核事实、**禁搬正文**（代码围栏 / 多行会被判疑似正文） |
| 下游自查 | `handoff_view({ batchId, lane })` | 逐边看 `submitted` / `pending`、产物绝对路径、上游 assertions；**报 `READY` 才开工** |
| 后置 lane 补入边 | `handoff_accept({ batchId, from, to })` | 只用于**批运行中新增**的 lane（须在 `plan.mutated.added[]` 内），`to` 须为 audit 层 |

- **执行简报 = exec lane 的产出件 ＋ `handoff_submit` 的 assertions**（不另立简报文件）。
- **顺序**：先 `handoff_submit`，再 `swarm_report` / `send_message`；反了会被判缺口并停轮（`gates.handoff.entry` 开启时）。
- **成员只能写出边**，越权 ⇒ `GATE_HANDOFF_UNAUTHORIZED` 且**零写入**。

### 2.5 结算与收口

- `member_set_status(review)` → `member_settle(status, note)`：**`note` 必填**，一句话说清「改了什么 / 验了什么 / 结论」；
  零信息值（`ok` / `done`）等同未表态，会被 `GATE_SETTLE_EMPTY_OUTPUT` 拒。
- **audit 层不自动结算**：必须显式 `review` → `settle`，否则批永久挂 `running`。
- **可声明 `gate: <命令>`**：merged 前引擎确定性执行，`exit 0` 放行，非零留 `review`。
- **`needHuman: true` 独立行**：merged 的 note 须带 `human:<裁决人>:<时间>:<结论>`（缺则 `GATE_NEEDHUMAN_PENDING`）。
- **批相位**：`planning → running → complete`（`complete` 前置 audit 层验收齐备；`planning → complete` 非法）。
- **止轮**：`batch_control(pause)`（非终态、可逆）；收口顺序 = **先了结成员态，再迁相位**。

### 2.6 图变更与漏项：只加不删，禁重开批

| 情况 | 工具 | 约束 |
|---|---|---|
| 漏了任务线 | `batch_tasks_add({ batchId, tasks[] })` | 只增不改；新任务 owner 缺省 null（在池内），须 `lane_dispatch` 才出池 |
| 某池内任务要加依赖 | `task_update({ batchId, edges[] })` | **只加边不删边**；仅限未派发任务；上游结算后缺边**永久不可补** |
| 看池内还有什么 | `task_pool({ batchId })` | 只读视图：未派发任务 + 可派发性 |

> **已派发/已启动的任务冻结**：要换人 = 作废 + 池内新增替代 + 进 gap-list；**不要重开批**。

### 2.7 监管与干预（软阶梯）

1. **三读数**：`batch_status`（`laneActivity` 哪条跑得久）＋ `log_export`（该 lane 最后一条是合法长命令还是无进展）＋ 产物根 mtime；`list_agents` 判存活。**缺一不判卡死**。
2. **软纠偏**：`send_message` **一条**自包含纠正；一次干预等一轮再追问。
3. **账本收口**：`member_set_status(review)` → `member_settle(failed, note)`；`note` 写诊断与取证，**禁写「已终止」**（结算不代表成员已停）。
4. **`interrupt_agent`**：**最后手段**，仅在用户明确要求或成员真失控时使用；正常干预阶梯**不用它**。
5. **收口后派替代者**：须先确认旧 worker 不再写（`inactive` / mtime 静默 / 收到终报，任一满足），否则禁派。

---

## 三、引擎工具面速查

### 3.1 成员（worker）可用

| 工具 | 用途 | 坑 |
|---|---|---|
| `batch_status` | 读批次/成员态 | **必须带 `session` 键**，否则 `batch not found` |
| `gate_status` | 逐 lane 门禁投影 | 不做批级聚合；`orphan` = 悬空 lane |
| `role_guide` | 取角色三段 | 禁手抄 |
| `taskpack_for` | 取完整任务包 | 与引擎自派同源 |
| `task_pool` | 池视图 | 只读，不授权不认领 |
| `lane_checkpoint` | 逐项留痕 | 必带 `subtaskId`；禁攒批 |
| `lane_checkpoint_status` | 续跑查询 | 续跑前唯一入口 |
| `handoff_submit` | 交件给下游 | artifacts 须在场、assertions 禁正文 |
| `handoff_view` | 上下游入边自查 | `READY` 才开工 |
| `handoff_accept` | 接受后置 lane 为入边 | 仅限 `plan.mutated.added[]` |
| `swarm_report` | 回报 Leader（落事件） | **必须带 `batchId`**，否则不落事件流 |
| `swarm_cc` | 抄送批 owner | 异常 / 待裁决 / 长跑候选 |
| `send_message` | 真推送 / 派活唤醒 | 团队批派活唯一正式通道 |
| `artifact_types` / `asset_claim` / `log_export` | 产物类型注册表 / 归位 / 导出日志 | 以只读为主 |
| `lane_worktree_create` | 建 lane worktree 物理隔离 | 须显式传 `repoRoot` |

### 3.2 仅 Leader 可用（下表 `memberDeny`）

| 工具 | 用途 |
|---|---|
| `assign_check` | 难度路由评估（**每轮必评**） |
| `wave_plan` | 建批（含 `subtasks` 骨架、`assembly.auditLane`） |
| `member_set_status` / `member_settle` | lane 账本推进与终态 |
| `batch_phase` / `batch_control` | 批次相位 / 停轮 |
| `lane_dispatch` / `lane_claim` / `lane_release` | 派发与单写者锁 |
| `batch_tasks_add` / `task_update` | 图变更（只增不改 / 只加边） |
| `spawn_teammate` | 拉起 durable 席位（成员**不得**自行拉起） |
| `list_agents` / `wait_agent` / `interrupt_agent` | 席位名册 / 等待 / 打断（最后手段） |
| `subagent` / `subagent_fork` / `lane_worktree_merge` | 一次性子代理 / 合并 worktree |

> 临时维护件 `owns_coverage` / `suite_selfcheck` 同属仅 Leader，但**计划删除**，不写入团队纪律、不作为流程依赖。

---

## 四、难度与通道：不在技能内判

- **难度不写**：档位（A/B/C/D）由 Leader 用 `assign_check({ difficulty, rationale, scope: 'full' })` **现场评**，
  判据见包内 `presets/punky-preset/references/discipline.md` §0。技能**不判档、不复述档位表**，避免口径再漂。
- **通道不写死**：引擎维持**两档派发**（durable 席位 / oneshot worker），宿主侧两者已合并、Subagent 成员可续接；
  **选型由 Leader 按批自主决定**——oneshot 省上下文但成员缺背景，durable 有连续性但上下文过长易触发需求漂移。
  统一口径待 Leader 侧上下文管理能力落地后再定。

---

## 五、维护纪律

1. **改共用口径** → 只改本文件；**子技能只留队特性**，发现子技能里复写了共用段落 = 该删。
2. **改角色集** → 动 `skills/<team>/references/roles/`（增删文件）＋ 同步子技能的角色表；**目录层级不许下沉**。
3. **改了本文件或子技能** → 跑两条机检：
   - `node scripts/check-skill-frontmatter.mjs`（`name`/`description` 非空、围栏合法）
   - `node --test test/engine-dispatch.test.js`（RO 系列：角色语料可解析、三段标题齐备）
4. **资产同步表**（`presets/punky-preset/asset-manifest.json` ＋ `lib/assets.js` 的 `DEFAULT_ASSETS`）：
   本技能落进清单前宿主看不到它；两处必须**同形同序**，且与 `test/assets.test.js` 的期望一致。
