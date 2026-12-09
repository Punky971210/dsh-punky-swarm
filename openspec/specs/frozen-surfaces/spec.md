# Spec 基线

<!-- 追溯性 capability：`frozen-surfaces` —— 本文件描述 packages/dsh-punky-swarm 已登记的**不可变面**（冻结面）
     与其解冻/删除程序。真源 = `docs/frozen-surfaces.md`（唯一真源）+ 19 个文件的 `【已弃用面 · 冻结中】` 短头。
     本文件只收编现状（IS-4），不提出任何改动，也 MUST NOT 取代 `docs/frozen-surfaces.md` 的真源地位。 -->

## Purpose

定义本仓「已裁定弃用但不可立即删除」的不可变面清单与解冻程序：三面共十九件逐名冻结、每面各带删除前置、解冻与删除三步留痕，使「哪些文件不许投入、要恢复投入该走什么程序」不再依赖每次重读一份 160 行文档。

## Requirements

### Requirement: 三个冻结面共十九件逐名冻结

被冻结的文件 SHALL 恰为十九件，分属三个面；每件文件头 MUST 含 `【已弃用面 · 冻结中】` 短头（四行），完整说明 SHALL 只在 `docs/frozen-surfaces.md` 单点维护。
逐名清单是本需求的一部分，MUST NOT 被缩写成目录通配。

**面一 · watch / heartbeat（14 件）**

- `lib/watch/lane-heartbeat.js`
- `lib/watch/heartbeat/activity.js` · `lib/watch/heartbeat/context.js` · `lib/watch/heartbeat/evidence.js` · `lib/watch/heartbeat/judge.js` · `lib/watch/heartbeat/longrun.js` · `lib/watch/heartbeat/notice.js` · `lib/watch/heartbeat/primitives.js` · `lib/watch/heartbeat/reasons.js` · `lib/watch/heartbeat/replay.js` · `lib/watch/heartbeat/scan.js` · `lib/watch/heartbeat/stalled.js` · `lib/watch/heartbeat/state-surface.js` · `lib/watch/heartbeat/verdict.js`

**面二 · mailbox（3 件）**

- `lib/comms/mailbox.js` · `lib/comms/mailbox-paths.js` · `lib/mailbox-paths.js`

**面三 · aip（2 件）**

- `lib/aip/agent-descriptor.js` · `lib/aip/tool-descriptor.js`

#### Scenario: 短头命中数与清单一致

- **WHEN** 在包根扫描 `lib/**/*.js` 中全文含 `【已弃用面 · 冻结中】` 的文件
- **THEN** 命中数 SHALL 等于 19
- **AND** 清单中每一条路径 SHALL 在命中集内，且命中集 MUST NOT 有清单外文件
- **AND** 逐面件数 SHALL 为 14 / 3 / 2

#### Scenario: 单点真源不复制全文

- **WHEN** 需要冻结面的完整说明
- **THEN** 唯一真源 SHALL 是 `docs/frozen-surfaces.md`
- **AND** 十九份完整副本 MUST NOT 被创建（「19 份副本 = 19 个维护点」正是被消灭的形态）

#### Scenario: 删除清单里的任一件即判红

- **WHEN** 从本清单移除任一条路径（如在临时副本上删掉 `lib/aip/tool-descriptor.js` 一行）
- **THEN** 「清单内每条都命中短头集」的校验 SHALL 变红
- **AND** 该红 SHALL 可复现，MUST NOT 依赖人工判断

### Requirement: 每面各自携带删除前置，顺序不可颠倒

三个面各自 MUST 带删除前置，且前置之间 SHALL 构成一条**链**（下层不满足，上层不可执行）：

| 面 | 删除前置 |
|---|---|
| watch / heartbeat（14 件） | ① 新监控架构设计就绪 ② mailbox 替代方案落地 ③ 引用模块全部迁移完成 |
| mailbox（3 件） | 同 ① ②，另加 ③ **23 个引用模块**迁移完成 |
| aip（2 件） | ACPs 接入重新规划完成 |

#### Scenario: mailbox 是 watch 的硬前置

- **WHEN** 评估「能否先删 watch 面」
- **THEN** 结论 SHALL 是「不能」—— mailbox 三件被 23 个 `lib/` 模块引用，跳过替代方案落地即撞在这些引用模块上
- **AND** 顺序 SHALL 为 `新监控架构就绪` ← `mailbox 替代方案落地` ← `删代码`

#### Scenario: 一面满足不连带另一面

- **WHEN** 某面的三条前置各自达成
- **THEN** 别的面 SHALL 仍需各自满足其自身前置
- **AND** MUST NOT 以「同属弃用面」为由合并推进

### Requirement: 解冻与删除必须留三步痕

解冻与删除 SHALL 按 `docs/frozen-surfaces.md` §四的三条程序执行，且每步 MUST 留痕：

1. **解冻**（要恢复投入）：MUST 先改该节说明「为什么弃用裁定变化 + 谁批准的」，再撤掉 19 个文件的短头；
2. **删除**（彻底移除）：三条前置全部满足后，MUST 按 `scripts/_archive/` 既有两段式 —— **先移归档再删**，并在 `scripts/_archive/<批次>/README.md` 登记理由与证据；
3. **违反禁令的改动**：若因阻断级缺陷必须修冻结面，提交信息 MUST 带 `FROZEN-FIX:` 前缀与阻断理由。

#### Scenario: 解冻须先改登记再撤短头

- **WHEN** 恢复对某冻结面的投入
- **THEN** 修改顺序 SHALL 为「先改 §四 说明变更理由与批准人」→「再撤 19 个短头」
- **AND** 只撤短头不改说明 MUST 判为程序未走完

#### Scenario: 删除走两段式

- **WHEN** 某面三条前置全部满足并执行删除
- **THEN** MUST **先移归档再删**，MUST NOT 直接删
- **AND** MUST 在 `scripts/_archive/<批次>/README.md` 留下理由与证据

#### Scenario: 阻断级修复带前缀

- **WHEN** 因阻断级缺陷必须改动冻结面内的文件
- **THEN** 提交信息 MUST 带 `FROZEN-FIX:` 前缀
- **AND** MUST 同时写明阻断理由

### Requirement: `lib/comms/` 四件只有两件属冻结面

`lib/comms/` SHALL 含四件，其中只有 `mailbox.js` 与 `mailbox-paths.js` 属冻结面；`aip-format.js`（AIP **消息格式**）与 `inject-budget.js`（注入预算）SHALL 为在役面。
删除 `lib/aip/` MUST NOT 连带 `aip-format.js`。

#### Scenario: 分界表逐件可核

- **WHEN** 枚举 `lib/comms/` 下的文件与冻结态
- **THEN** 结果 SHALL 为 4 件：`mailbox.js` ❄ / `mailbox-paths.js` ❄ / `aip-format.js` ✅ / `inject-budget.js` ✅
- **AND** `lib/mailbox-paths.js`（lib 根）SHALL 另属冻结面 —— 它是 mailbox 落盘根的单一派生点

#### Scenario: topic 两件已迁出不含在四件内

- **WHEN** 复核 `lib/comms/` 的件数
- **THEN** 件数 SHALL 为 4（`topic.js` / `topic-runtime.js` 已迁入 `lib/panel/`）
- **AND** 分界表 MUST NOT 再列这两件

### Requirement: mailbox 的 23 个引用方是硬前置

mailbox 三件 SHALL 被 23 个 `lib/` 模块引用（口径 = `lib/**/*.js` 全文含 `mailbox` 子串的 26 个文件 − 自身 3 件）。
该 23 个引用方迁移完成 MUST 视作 mailbox 删除的**唯一中间前置**，跳过即撞在引用方上。

#### Scenario: 引用方计数可复算

- **WHEN** 统计 `lib/**/*.js` 中全文含 `mailbox` 子串的文件
- **THEN** 命中数 SHALL 为 26
- **AND** 减去自身 3 件后 SHALL 为 23，即 23 个引用方

#### Scenario: 引用方清单可逐条对到文件

- **WHEN** 逐条核引用方清单
- **THEN** 每条 SHALL 能在 `lib/` 下找到对应文件
- **AND** 清单条目数 SHALL 等于 23，MUST NOT 只给一个数字而无清单

### Requirement: heartbeat 渗透面 26 件，其中 12 件在冻结面外

`heartbeat` 概念 SHALL 渗透到 `lib/` 内共 **26** 个文件，其中 **12** 个 MUST NOT 在 `lib/watch/` 下：`lib/index.js` · `lib/state/batch-feed.js` · `lib/state/event-types.js` · `lib/schema.js` · `lib/assembly/schema.js` · `lib/panel/api.js` · `lib/panel/main.js` · `lib/panel/stream.js` · `lib/client.js` · `lib/mailbox-paths.js` · `lib/tools/intervention-throttle-guard.js` · `lib/tools/query-tools.js`。
这 12 件 SHALL 均为**活代码**，其中 `lib/tools/intervention-throttle-guard.js`（`import '../watch/heartbeat/primitives.js'`）与 `lib/tools/query-tools.js`（**同样** `import '../watch/heartbeat/primitives.js'`，`:35` 实测）是**真实静态 import 方**；删 `lib/watch/` 时必须逐个处理，MUST NOT 假定「删目录即删能力」。

> **订正留痕（2026-12-02 · `a1-verify` 的 `G-1`）**：本 Requirement 初稿写「14 件 / 其中 9 件面外」，源自 `docs/frozen-surfaces.md` §2.1 的**文档登记读数**；实测机检口径为 **26 件 / 12 件面外**（`lib/**/*.js` 全文含 `heartbeat` 子串）。文档侧 14/9 已过期，但 `docs/frozen-surfaces.md` 属 `packages/dsh-punky-swarm/**`（本批 `C-3` 禁碰面）⇒ 该侧订正留后续批；**本节以机检现值为准**。原 9 条清单漏的 3 件里 2 件是真实 `import` 方，照原清单删 `lib/watch/` 会断链 —— 正是本 Requirement 要防的形态。

#### Scenario: 删目录不等于删能力

- **WHEN** 删除 `lib/watch/`
- **THEN** 上述 **12** 个活代码文件 SHALL 被逐个处理（改引用 / 摘字段），其中 2 个是真实 import 方（tools/intervention-throttle-guard.js / tools/query-tools.js）
- **AND** 未处理即会导致装配断链，该后果 MUST NOT 被描述为「无影响」

#### Scenario: 渗透面件数可复算

- **WHEN** 复核 `docs/frozen-surfaces.md` §2.1 的「渗透点清单」
- **THEN** 清单 SHALL 逐名列出 **12** 条面外文件，且每条能在 `lib/` 下找到
- **AND** 面内件数 SHALL 由「**26** 件渗透面 − **12** 件面外」而非另立第二份计数推导（26 为**机检现值**；文档登记 14 已过期，见上方订正留痕；机检口径 = 12 条逐名在场）
- **AND** 若某条面外文件已不存在，SHALL 按文档订正登记，MUST NOT 静默改数

### Requirement: 部分解冻不构成通行解冻结论

2026-11-29 的一次「部分解冻」SHALL 只撤 watch 面的「不扩测试」一条，且范围 MUST 仅覆盖 `test/watch-state-surface-red.test.js` 的 `RS-1` / `RS-9` 两处**用例体补体**（不删段头、实现零改动）。
19 个短头一条未撤、§四 程序未走完 ⇒ 该事件 MUST NOT 被读作「本面已解冻」。

#### Scenario: 只撤一条禁令

- **WHEN** 复核 2026-11-29 解冻的生效范围
- **THEN** 被撤的 SHALL 只有「不扩测试」一条，且只覆盖两处声明面
- **AND** 「不加新功能」与「不修非阻断级缺陷」两条 SHALL 逐字保留、未解除

#### Scenario: 未撤短头即未解冻

- **WHEN** 判断「watch 面是否已解冻」
- **THEN** 结论 SHALL 为「未解冻」—— 19 个短头一条未撤、§四 流程未走完
- **AND** 该判断 MUST NOT 因存在例外登记而放宽

#### Scenario: mailbox 与 aip 两面未解冻

- **WHEN** 复核另外两面的「不扩测试」禁令
- **THEN** 两者 SHALL 均**未**解除
- **AND** 只撤 watch 面一条 MUST NOT 连带另两面

### Requirement: 冻结登记自身带重评条款

`docs/frozen-surfaces.md` 的登记 SHALL 自带生命周期条款：冻结目的是**停止继续投资**，不是「以后再说」；MUST 明确「本登记不该长期存在」。
若 6 个月后该文件仍在且无人改动，SHALL 重评「弃用裁定是否还成立」——重新评估必须给出两个方向之一（恢复维护 / 先解掉 mailbox 依赖）。

#### Scenario: 冻结不得被固化成永久状态

- **WHEN** 冻结登记存在超过 6 个月且无人改动
- **THEN** MUST 触发一次重评
- **AND** 结论 SHALL 落在「恢复维护」或「先解依赖再删」二者之一，MUST NOT 维持原状而不留痕

#### Scenario: 重评动作留痕

- **WHEN** 完成一次重评
- **THEN** 结果 SHALL 写回 `docs/frozen-surfaces.md`
- **AND** MUST 注明重评日期与结论

## 真源对账 (Evidence)

> 锚：`HEAD = 05451a5`（2026-12-02 实测）。命令在包根 `packages/dsh-punky-swarm` 执行。

| 断言 | 真源锚 | 复跑命令 | 现值 |
|---|---|---|---|
| 冻结件 19 | 19 个文件头的 `【已弃用面 · 冻结中】` | `$m = Get-ChildItem -Recurse -File -Filter *.js lib \| Where-Object { (Get-Content -Encoding UTF8 $_.FullName -Raw) -match '【已弃用面 · 冻结中】' }; $m.Count` | `19` |
| 三面件数 14 / 3 / 2 | 同上命中清单 | `$m \| ForEach-Object { $_.FullName.Replace((Get-Location).Path + '\','').Replace('\','/') } \| Sort-Object` | watch 14（`lane-heartbeat.js` + `heartbeat/` 13）/ mailbox 3 / aip 2 |
| 逐名路径可对到文件 | 清单 19 条 | 上一条命令输出的逐行清单 | 与本文清单逐条相等 |
| 冻结短头 4 行/件 | `docs/frozen-surfaces.md` §一 | `Get-Content -Encoding UTF8 docs\frozen-surfaces.md \| Select-Object -First 10` | 「19 个被冻结文件的头部只有 4 行短头」 |
| `lib/comms/` 4 件 2 冻结 | `docs/frozen-surfaces.md` §三（分界表） | `(Get-ChildItem lib\comms -File -Filter *.js).Name` | `aip-format.js` / `inject-budget.js` / `mailbox-paths.js` / `mailbox.js` |
| mailbox 引用方 23 | `docs/frozen-surfaces.md` §2.2 | `$all = Get-ChildItem -Recurse -File -Filter *.js lib \| Where-Object { (Get-Content -Encoding UTF8 $_.FullName -Raw) -match 'mailbox' }; "$($all.Count) - 3 = $($all.Count - 3)"` | `26 - 3 = 23` |
| heartbeat 渗透 **26** / 面外 **12** | `docs/frozen-surfaces.md` §2.1「渗透点清单」 | `Get-Content -Encoding UTF8 docs\frozen-surfaces.md \| Select-String -Pattern '渗透点清单' -Context 0,20` | 表列 **12** 条面外文件逐名在场；26 为机检现值（面内 14 = 26 − 12）；文档登记 14/9 已过期见订正留痕 |
| 解冻三步程序 | `docs/frozen-surfaces.md` §四（1/2/3 条） | `Get-Content -Encoding UTF8 docs\frozen-surfaces.md \| Select-Object -Skip 143 -First 8` | 三条原文在场（含 `FROZEN-FIX:` / 先移归档再删） |
| 2026-11-29 部分解冻 | `docs/frozen-surfaces.md` §2.1「例外登记」＋ §四 第 1 条括注 | `Select-String -Path docs\frozen-surfaces.md -Pattern '部分解冻'` | 命中 2 行 |
| 重评条款 | `docs/frozen-surfaces.md` §五 | `Get-Content -Encoding UTF8 docs\frozen-surfaces.md \| Select-Object -Last 8` | 「6 个月后……应当重新评估」在场 |

## 约束

| # | 约束 | 复核方式 |
|---|---|---|
| FS-C1 | 19 件 MUST 逐名在场，MUST NOT 以降级为目录通配的方式省略 | 每条路径在命中清单内；命中集无清单外文件 |
| FS-C2 | 本文件 MUST NOT 取代 `docs/frozen-surfaces.md` 的真源地位（不复制全文） | 本文件不含 19 份完整副本，只给清单 + 程序要点 |
| FS-C3 | 「禁止改动冻结面」MUST NOT 被写成「禁止任何触碰」——阻断级修复有 `FROZEN-FIX:` 通道 | 三条程序齐全 |
| FS-C4 | 「2026-11-29 部分解冻」MUST 与「本面已解冻」严格区分 | 两条分别在场且互相排斥 |
| FS-C5 | 引用件数 MUST 写「锚 + 复跑命令 + 现值」三件套 | 本文件全部数量断言均带命令 |
