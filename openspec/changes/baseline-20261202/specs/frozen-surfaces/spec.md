# Spec Delta

## Purpose

定义 19 件已弃用但暂不可删的冻结面、三面各自的删除前置与解冻/删除程序，使「哪件不能动、动了要留什么痕」成为可复核断言。

## ADDED Requirements

### Requirement: 三个冻结面共 19 件逐名冻结

三个面共 19 件 SHALL 逐名冻结，且每件源码头 SHALL 含标记 `【已弃用面 · 冻结中】`：watch / heartbeat 面 14 件、mailbox 面 3 件、aip 面 2 件。冻结意为停止继续投资，不意为「以后再说」。

逐名清单（19 行，路径相对包根 `packages/dsh-punky-swarm/`）：

| # | 面 | 相对路径 |
|---|---|---|
| 1 | watch / heartbeat | `lib/watch/lane-heartbeat.js` |
| 2 | watch / heartbeat | `lib/watch/heartbeat/activity.js` |
| 3 | watch / heartbeat | `lib/watch/heartbeat/context.js` |
| 4 | watch / heartbeat | `lib/watch/heartbeat/evidence.js` |
| 5 | watch / heartbeat | `lib/watch/heartbeat/judge.js` |
| 6 | watch / heartbeat | `lib/watch/heartbeat/longrun.js` |
| 7 | watch / heartbeat | `lib/watch/heartbeat/notice.js` |
| 8 | watch / heartbeat | `lib/watch/heartbeat/primitives.js` |
| 9 | watch / heartbeat | `lib/watch/heartbeat/reasons.js` |
| 10 | watch / heartbeat | `lib/watch/heartbeat/replay.js` |
| 11 | watch / heartbeat | `lib/watch/heartbeat/scan.js` |
| 12 | watch / heartbeat | `lib/watch/heartbeat/stalled.js` |
| 13 | watch / heartbeat | `lib/watch/heartbeat/state-surface.js` |
| 14 | watch / heartbeat | `lib/watch/heartbeat/verdict.js` |
| 15 | mailbox | `lib/comms/mailbox.js` |
| 16 | mailbox | `lib/comms/mailbox-paths.js` |
| 17 | mailbox | `lib/mailbox-paths.js` |
| 18 | aip | `lib/aip/agent-descriptor.js` |
| 19 | aip | `lib/aip/tool-descriptor.js` |

#### Scenario: 标记计数与逐名可查

- **WHEN** 在 `packages/dsh-punky-swarm` 复跑 `Get-ChildItem -Recurse -File -Filter *.js lib | Where-Object { (Get-Content -Encoding UTF8 $_.FullName -Raw) -match '【已弃用面 · 冻结中】' }`
- **THEN** 读数 SHALL 为 19；每一命中件的相对路径 SHALL 在本 spec 内可查，缺失数 SHALL 为 0

#### Scenario: 三面件数守恒

- **WHEN** 审计把 19 件按面归类
- **THEN** 归类结果 SHALL 为 14 / 3 / 2（watch / mailbox / aip），任一面件数变化 SHALL 判为越基线

### Requirement: 三面各自有删除前置

删除 SHALL 在前置全部满足后才执行：watch / heartbeat 面 = ① 新监控架构设计就绪 ② mailbox 替代方案落地 ③ 引用模块全部迁移；mailbox 面 = 同 ①②，且 ③ 的规模为 23 个引用模块；aip 面 = ACPs 接入重新规划完成。

#### Scenario: 顺序不可颠倒

- **WHEN** 在 mailbox 替代方案未落地时删 watch 面
- **THEN** 该删除 SHALL 撞在 mailbox 的 23 个引用方上；该形态 SHALL 判为越基线

#### Scenario: P-04 的术语归属

- **WHEN** 引用 `P-04`
- **THEN** 它 SHALL 表示冻结批次编号（落点是 mailbox 面与其 `lib/comms/` 分界），SHALL NOT 被当作可执行验收项

### Requirement: 解冻与删除的三步程序

解冻 SHALL 先改冻结登记节（写明弃用裁定为何变化、谁批准），再撤 19 件短头标记；删除 SHALL 按既有两段式「先移归档再删」，并在 `scripts/_archive/<批次>/README.md` 登记理由与证据；因阻断级缺陷必须修冻结面时，提交信息 SHALL 带 `FROZEN-FIX:` 前缀与阻断理由。

#### Scenario: 只撤短头不构成解冻

- **WHEN** 未改登记节而只撤销头标记
- **THEN** 该状态 SHALL 判为部分解冻，SHALL NOT 视为本面已解冻

#### Scenario: FROZEN-FIX 缺理由即越基线

- **WHEN** 提交信息命中 `FROZEN-FIX:` 前缀
- **THEN** 同一提交 SHALL 含阻断理由；缺理由 SHALL 判为越基线

### Requirement: lib/comms 分界与 mailbox 引用规模

`lib/comms/` 四件中 SHALL 只有两件属冻结面（`mailbox.js` / `mailbox-paths.js`）；`aip-format.js`（AIP 消息格式）与 `inject-budget.js` SHALL 为在役件。删除 `lib/aip/` SHALL NOT 连带删除 `aip-format.js`。mailbox 的引用规模 SHALL 为 23 个 `lib/` 模块。

#### Scenario: 口径可复算

- **WHEN** 复算 mailbox 引用规模（口径：`lib/**/*.js` 全文含 `mailbox` 子串的文件数减去自身 3 件）
- **THEN** 读数 SHALL 为 23；该数 SHALL 作为 watch 面删除的硬前置，不得被跳过

### Requirement: heartbeat 渗透面是活代码

heartbeat 渗透面 SHALL 为 **26** 件，其中 **12** 件不在 lib/watch/ 下：lib/index.js、lib/state/batch-feed.js、lib/state/event-types.js、lib/schema.js、lib/assembly/schema.js、lib/panel/api.js、lib/panel/main.js、lib/panel/stream.js、lib/client.js、lib/mailbox-paths.js、lib/tools/intervention-throttle-guard.js、lib/tools/query-tools.js。其中后两者是**真实静态 import 方**（分别 import ../watch/heartbeat/primitives.js 与 erdict.js）。
> **订正留痕（2026-12-02 · 1-verify 的 G-1）**：初稿写「14 件 / 9 件」源自 docs/frozen-surfaces.md 文档登记；机检现值为 **26 / 12**，且漏项含 2 个真实 import 方。文档侧订正属 packages/**（C-3 禁碰）留后续批。

#### Scenario: 删 watch 面的断链风险

- **WHEN** 只删 `lib/watch/` 而不处理 9 件渗透件
- **THEN** 装配 SHALL 断链；该形态 SHALL 判为越基线

#### Scenario: 2026-11-29 的部分解冻不构成通行解冻

- **WHEN** 审计看到 2026-11-29 的解冻记录（只撤 watch 面「不扩测试」，只覆盖 `test/watch-state-surface-red.test.js` 的 `RS-1` / `RS-9` 两处声明面）
- **THEN** 19 件短头 SHALL 仍全部在位、`§四` 流程 SHALL 仍未走完；该记录 SHALL NOT 被当作「本面已解冻」的通行结论

### Requirement: 冻结登记自带自省条款

冻结面登记 SHALL 带自省条款：冻结目的是停止继续投资，不是把该面固化成永久状态；若 6 个月仍无人改动，SHALL 重评「弃用裁定是否仍成立」。

#### Scenario: 长期零改动触发重评

- **WHEN** 某冻结面连续 6 个月无任何改动
- **THEN** SHALL 记录一次「弃用裁定是否仍成立」的重评结论，SHALL NOT 让它静默成为永久状态
