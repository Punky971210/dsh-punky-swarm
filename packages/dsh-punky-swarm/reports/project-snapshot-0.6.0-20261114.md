# 项目快照 · dsh-punky-swarm v0.6.0

> ⚠ **历史快照 · 下列读数已全部过期（2026-12-05 核实，勿当现状引用）**
> - 版本：`0.6.0` → 现为 **0.6.2**（根 `CHANGELOG.md:6`）
> - HEAD：`276c78e` → 现为 `3b302cb`，且 `276c78e` **已非当前分支的祖先**（`git merge-base --is-ancestor` ⇒ NO，落后 173 提交）
> - 全量回归：`2610 / 2600pass / 5skip` → 现为 `2588 / 2582pass / 1skip`
> - **失败集**：原文称「恰 `test/preflight-report.test.js AC-R11`，禁修」——**该结论已失效**（单独跑该件 16 pass / 0 fail）；
>   今日的偶发红与并发压力相关，**不是**同一条。照本行把红当「已知基线、不用管」会漏掉真故障。
> - `:29` 的复跑命令路径 `gates/{targets,exit,command}.js` 已不存在（实在 `lib/state/gates/`）
> - `:37-39` 的 CRG 读数（Files 539 / Nodes 7416）锚在 `276c78e`，本包现无 CRG 索引，不可复现
> 保留本文只为记录 0.6.0 那个时点的状态；**任何「当前如何」请以代码为准**。

- **读数时点**：2026-11-14 00:20（本地）
- **版本**：`0.5.6` → **`0.6.0`**（行为破坏性变更，见 CHANGELOG 0.6.0 段）
- **分支 / HEAD**：`refactor/quality-20261108` @ `276c78e`
- **代码锚**：CRG `built_at_sha=276c78e`、`head_matches_build=true`

> 本文件按仓库策略**不进 git**（`.gitignore:50` 忽略 `docs/**`，且 `package.json#files` 不含 `docs`）。
> 进 git 的发版信息在 `CHANGELOG.md` 的 0.6.0 段。

## 一、本次发版内容

**主题**：checkpoint 判据收口（废除序贯覆盖 / total 方言感知 / 软提示事件 / handoff 展示 / 文案对齐）。

破坏性面：**仅 subtasks 方言批**。legacy 方言（无 `subtasks` 键）判定逐字不变。全仓 548 个存量批中仅 5 批含 `subtasks`（0.9%），且均为本系列验证批。

| 提交 | 内容 |
|---|---|
| `e67016c` | 判据收口主体（11 文件 +579/−54） |
| `276c78e` | mcp-loopback 连接级退避重试（F-04）+ 基线重冻（2 文件 +119/−20） |

## 二、验证读数

| 面 | 读数 |
|---|---|
| 全量回归 | **tests 2610 / pass 2600 / fail 1 / skipped 5 / todo 4** |
| 失败集 | 恰 `{test/preflight-report.test.js AC-R11}`（本仓长期基线红，禁修） |
| 新增用例 | `test/g2-subtask-closeout.test.js` 9 例；**HEAD 上 fail 5**（正例红 / 对照绿）⇒ 真 RED |
| V-2 三门零改动 | `git diff --stat HEAD -- gates/{targets,exit,command}.js` 空 |
| V-3 `sequential` 零残留 | `lib/` 全递归 0 命中（改前 15 行） |
| V-4 `handoff_submit` 零改动 | 定义块 74 行 sha256 `6466501737…82f781` = HEAD，块内 hunk 0 |
| V-6 基线归属 | `baselines/` 唯一内容归本批（276c78e）；此前 10+/10- 属对端 command-exec WIP |
| **活体冒烟**（重启后真模块） | ①单次报末项被 `GATE_CHECKPOINTS_INCOMPLETE` 拒，`missing=['s1','s2']` 按声明序 ②逐项留痕 ⇒ merged ③`subtask-hint` 的 `covered` 递增 `[]→[s1]→[s1,s2]` |

## 三、代码规模（CRG 读数）

- Files **539** · Nodes **7416**（Function 3873 / Test 2999 / Class 5 / File 539）· Edges **102369**
- 边类型：CALLS 57064 / TESTED_BY 34844 / CONTAINS 7050 / IMPORTS_FROM 3201 / REFERENCES 210
- CALLS 解析：**direct 17930 / unresolved 39134**（解析率 31.4% —— 动态 import 与工厂返回对象拉低，属既知口径）

## 四、待修项 × 核心功能相关性（CRG 定点结论）

**结论：无一项严重影响功能，不阻塞发布。**

| 待修项 | CRG 定点读数 | 与核心相关性 | 发布判定 |
|---|---|---|---|
| A-1 门族 `prims` fail-open | `checkCheckpointsDispatchGate` 生产调用 **1 处**（`member.js:124`）；`checkCheckpointsSettleGate` **1 处**（`member-gates.js:243`）；两处均恒定传 `CHECKPOINT_PRIMITIVES` | 低（耦合面=1×2，且不可达） | 不阻塞 |
| A-2 展示面方言判据手写 | `subtaskOutputViewsOf` 仅 `handoff_view` 单点消费 | 低 | 不阻塞 |
| A-4/A-5 + 口径冲突 8 条 | 纯文档/审计判据面，无运行时节点 | 无 | 不阻塞 |
| B-2 基线写者无仲裁 | 无运行时调用链（协作面：两会话交替重冻同一文件） | 无 | 不阻塞（**过程风险**） |
| untested_hotspots：`runMergedGateChain`(73) / `setMember`(72) | 属**核心门链**，但经 `createStore` 间接覆盖（非直接单测） | 高 | 不阻塞，记观察项 |

**核心中枢（本批未触碰其函数体）**：`buildWavePlan`(423) / `createStore`(410) / `apply`(206) / `setMember`(72) / `runMergedGateChain`(73) —— 本批只改它们调用的 gate 内部判据，未改调用结构。

## 五、已论证不修（重开前必读 `docs/design-boundaries.md`）

| 残余 | 平台根因 |
|---|---|
| 写面 fencing（批级 rev CAS 窗口） | Windows 无 `renameat2(RENAME_NOREPLACE)`；K-1 否决文件锁进批级写路径 |
| TOCTOU（`log_export` 的 `writeTo`） | Node 跨平台无 `openat`/`O_NOFOLLOW` |
| `claimAsset` 重试耗尽孤儿 | 「跨卷复制 + 事件落盘」两步无单事务原语 |
| `lib/watch/**` SCC1 环（8 模块 / 24 环内边） | 需重构心跳聚合关系；`esm-first-eval.test.js` 7/7 作长期防线 |

## 六、已知分析噪音（不是缺陷，勿当债处理）

1. **`lib/client.js` 是构建产物**：文件头自述「由 `scripts/assemble-panel.mjs` 从 `lib/panel/*.js` 八段拼装生成」。CRG 里 `GovernanceConfigSection` / `ClusterWorkbench` 在 `client.js` 与 `panel/*` 各出现一次 ⇒ 源与产物副本，非双份实现。
2. **`ok` 函数 degree 1493**：`assert.ok` 被归为普通函数，噪音。
3. **thin_communities 20 条 size=0 / isolated_nodes 50**：集中在 `scripts/` 与 `test/` 辅助函数。

## 七、待你裁定的两项（阻塞其余排期）

| 编号 | 内容 | 来源 |
|---|---|---|
| A-4 | 4 条对外类零消费者死符号删否 | cohesion-audit `G-06 · D-4` |
| A-5 | 「本轮只看不改」是否破例修 | cohesion-audit `G-05 · D-3` |

## 八、推送前检查清单

| # | 项 | 状态 |
|---|---|---|
| 1 | version 0.5.6 → 0.6.0 | ✅ |
| 2 | CHANGELOG 0.6.0 段（含破坏性标注） | ✅ |
| 3 | 全量回归无新增失败 | ✅ |
| 4 | 活体冒烟三判据 | ✅ |
| 5 | 工作区仅剩对端 WIP（5 项，零触碰） | ✅ |
| 6 | 两份代码索引对齐 HEAD | ✅ |
| 7 | **推送目标未定** | ❌ 远程仅 `main`；本地 `refactor/quality-20261108` 无 upstream；本地 `main` 领先 `origin/main` 181 提交 |
