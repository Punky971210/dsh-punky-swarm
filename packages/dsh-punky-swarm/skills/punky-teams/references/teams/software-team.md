---
name: software-team
description: |
  software-team 子技能（punky-teams 的队特性面）：三层 6 席位
  （plan coordinator·designer / exec coder·tester·reviewer / audit supervisor）的
  角色集与语料位置、五条交接边的运转图、每层动作序、产物契约表、DoD 与队内坑。
  共用运转口径（建批 / 取件 / 留痕 / 交接 / 结算 / 图变更 / 监管）**以伞技能
  `punky-teams` 第二节为准**，本文件不复写、冲突时取伞技能。
---

# software-team · 软件工程团队（子技能）

> 前置：先读 `punky-teams` 的 §二（共用口径）。本文件只写**本队特性**。

---

## 一、角色集（6 席位 + 池化）

| 层 | 角色 | 语料 | 职责一句话 |
|---|---|---|---|
| plan | `coordinator` | `skills/software-team/references/roles/coordinator.md` | 只读侦察、消费方契约摸底、切可并行任务线（写域互斥） |
| plan | `designer` | `…/designer.md` | 出单步任务包 + **`plan/<lane>-subtask-spec.md`**（subtask 细节与验收规范） |
| exec | `coder` | `…/coder.md` | 照包实现（**可池化**，按吞吐分实例） |
| exec | `tester` | `…/tester.md` | 写测试套件（**可池化**） |
| exec | `reviewer` | `…/reviewer.md` | 跑测试 + 对抗审查；**只读不改码** |
| audit | `supervisor` | `…/supervisor.md` | 全量验收（plan 契约 + exec 执行简报）+ 复盘 |

- **已弃用**：`doc-manager`（记忆沉淀与复盘归档由 Leader 承接）。其语料**保留为弃用存根**、不清文件 ——
  `test/engine-dispatch.test.js` 的 `ROLE_IDS` 仍含该名并要求可解析，删文件会让 RO-3/RO-4/RO-11/RO-12 四项变红
  （前车之鉴见 `plan/spec-20261123-caliber-dm-s1.verify.md:45`）。**引擎侧不动，团队面不再列该席位。**
- **池化**：`coder` / `tester` 同类型多实例；席位不足时的合规复用须**登记**（`exec/roster-deviation.md`）＋ lane 记录注明实际执行者。
- **角色语料位置不可改**：引擎只扫 `skills/<team>/references/roles/`，按文件名解析。

## 二、运转图（五条交接边）

```
coordinator ──①──▶ designer ──②──▶ coder ‖ tester ──③──▶ reviewer ──④──▶ supervisor ──⑤──▶ (Leader 收口)
       plan 层                    exec 层（并行）              exec 层            audit 层
```

| 边 | 交出方 → 接收方 | 交什么 | 下游开工前提 |
|---|---|---|---|
| ① | coordinator → designer | 任务线清单 + 摸底（写域互斥） | `handoff_view` 报 READY |
| ② | designer → coder **与** tester | 任务包 + `plan/<lane>-subtask-spec.md` | 同上（两方都消费同一个包） |
| ③ | coder / tester → reviewer | 实现件 / 测试套件 | 同上 |
| ④ | reviewer → supervisor | 测试报告 + MUST/SHOULD/FYI + `verdict` | 同上 |
| ⑤ | supervisor → Leader | `audit/acceptance-report.md` + `audit/gap-list.json` + 复盘 | Leader 终门禁 |

- **交接是硬前提**：`handoff_submit` 写 `batch.handoffs` + `lane.handoff` 事件；`handoff_view` 报 `READY` 才开工（`gates.handoff.entry` 开启时缺边即 `GATE_HANDOFF_MISSING`）。
- **audit 的入边是聚合**：supervisor 吃**全部上游**（plan 契约 + exec 执行简报），不按 subtask 逐项接。

## 三、每层动作序

### plan · coordinator
1. 只读侦察（`read`/`glob`/`grep`/只读 shell）；
2. **消费方契约摸底**：先找被消费方的校验实现，以**报错分支为约束文档**，对照仓库内合规样例，跑最小探针；
3. 切**可并行**任务线，逐线写清**写域**（哪些文件/目录）⇒ **写域互斥**；有依赖画 DAG；
4. 落 `plan/<name>-recon.md`；
5. `handoff_submit` 交 designer。

### plan · designer
1. 读 coordinator 的任务线清单；
2. **逐线出包**（伞技能 §2.1 的字段面）；
3. **出 subtask 细节件** `plan/<lane>-subtask-spec.md`：逐 subtask 写目标描述、验收规范、上下文要点（`subtaskId` 必须与 Leader 建批时写进 `wavePlan.subtasks[].id` **逐字一致**）；
4. `handoff_submit` 交 coder 与 tester。

> ⚠ 引擎的 `subtasks[]` **建批即固定、批内无写面**：designer **不改** `subtasks` 本身，只产出细节件；要增删 subtask 只能由 Leader 走图变更（`batch_tasks_add` 新任务 / 或下一批）。

### exec · coder / tester（并行，互不等待）
1. **读批**：`batch_status({ batchId, session: '<批次归属 session 键>' })`（不带 `session` 会 `batch not found`）；
2. 照包开工；`consume` 读 `plan/<lane>-subtask-spec.md` 取细节与验收规范；
3. **逐项留痕**：每完成一个 subtask ⇒ 一次 `lane_checkpoint({ batchId, laneId, message, subtaskId })`（**禁攒批**；不另落 progress 文件）；
4. **落盘只用 `write`/`edit`**（本机 `pwsh` 写盘会被护栏拒：L3）；
5. **自证**：每条结论配**原始回显**（不转述、不美化、未验证就写「未验证」）；
6. `handoff_submit` ⇒ 再 `swarm_report` + `send_message`（**双写回报**）。

### exec · reviewer
1. 等 coder 与 tester **都出件**；
2. **① 跑测试**：真实环境执行 tester 的套件，产出测试报告（命令原文 + 原始输出 + 通过/失败清单）；
3. **② 对抗审查**：对照包挑缺陷，输出 MUST/SHOULD/FYI + 结构化 `verdict`（approve/reject + blocking + followup）；
4. **只读不改码**：缺陷走报告，**修复须新批次 exec**（`review → running` 已从状态机去除）；
5. `approve ≠ 批验收通过` —— 总体验收归 audit 层。

### audit · supervisor
1. **读判据源**：plan 契约（`plan/<lane>-subtask-spec.md` 的验收规范）＋ exec 执行简报（产出件 + handoff assertions）；
2. **逐条核对**（不做二次评审）；**独立复现**关键读数（测试自己重跑）；
3. **漂移评判**：未实现内容 + 任务实现漂移 + 通过/返工建议；
4. 出 `audit/acceptance-report.md` + `audit/gap-list.json` + 复盘；
5. **未决项只进 gap-list**（标 blocking / followup），**不得以「继续调查」收尾**；
6. **显式结算**：`member_set_status(review)` → `member_settle(merged|conflict, note)`（audit 不自动结算）。

## 四、产物契约（目录前缀即 layer 契约）

| 层 | 目录 | 典型产物 |
|---|---|---|
| plan | `plan/` | `<name>-recon.md`、`<name>-taskpack-<n>.md`、`<lane>-subtask-spec.md`、`task-tree.json` |
| exec | `exec/<lane>/` | 实现件、测试套件、`review.md`（测试报告 + verdict） |
| audit | `audit/` | `acceptance-report.md`、`gap-list.json`、复盘 |

> 产物类型名与 `lib/artifact-types.js` 注册表一致；详细映射见 `skills/software-team/references/workflow.md` 的产物契约表。

## 五、DoD（完成判据）

1. `subtasks` 逐项都有 `lane_checkpoint(subtaskId)` 留痕（缺一项即拒 settle）；
2. 五条交接边**全部 `submitted`**，audit 入边齐；
3. supervisor 的 `acceptance-report.md` 按 plan 契约逐条给结论，`gap-list.json` 有 blocking/followup 分级；
4. `reviewer` 的测试报告是**真跑**（命令原文 + 原始输出），不是转述；
5. audit lane 已**显式 settle**，批相位才可 `complete`。

## 六、队内坑（务必读）

| # | 坑 | 真相 |
|---|---|---|
| 1 | 拿 `progress/NN-*.md` 当留痕凭证 | 引擎**不读**它；判据是 `worktree.checkpoint` 事件的 `subtaskId` 覆盖 |
| 2 | 想在建批后补 subtask | 建批即固定、无写面；要补只能新增任务或开下一批 |
| 3 | `handoff_submit` 的 `assertions` 写正文 | 会被判疑似搬正文；只写下游可核事实 |
| 4 | `reviewer` 直接改码 | 只读审查；修复走新批次 exec |
| 5 | audit 不 settle | 批永久挂 `running`，`complete` 迁不过去 |
| 6 | 越权交别人的边 | `GATE_HANDOFF_UNAUTHORIZED` 且**零写入**（安全，不是 bug） |
| 7 | 用 `pwsh` 写盘 | 被 L3 护栏拒；一律 `write`/`edit` |
