# Design · 事件 schema 版本化 ＋ 完成判据设计声明 ＋ 唤醒消息来源戳

> 本文件只写**已定决策**（非候选方案），每条按「决策 / 替代方案 / 为何不选」三段。
> 追溯性 change：决策均在实现前判据源（批次 `ext-survey-fix-20261211b` 的 `plan/spec.md` §4.2 与用户裁决）中已作出，
> 此处如实转写并补写**实现时新增**的一条（D4，来自评审 finding F-01）。

## Context

- `packages/dsh-punky-swarm` 的状态面是**单份批 JSON**（`commitBatch` 唯一写点：CAS → IMM 守卫 → 交接完整性 → 策略守卫 → atomicWrite），事件是其中 `events[]` 数组，不是独立日志文件。
- 事件形状无版本标识：`schemaVersion` 在 `lib/` 命中 **0**（对照 `schema` 201 行 / 77 文件，证明扫描有判别力）。
- 外部调研给出的两个可借形态：Agentao 的「事件 schema 冻结版本 + append-only 轨迹」，MPAC 的「状态引用前后置哈希做 OCC」。本仓**已有** rev CAS（`lib/state/store.js:444-450`），缺的只是事件侧的可版本化与可折叠读面。
- 完成判据此前只存在于实现里：`member-gates.js:184-360` 是 8 个 `gates.check*Gate(...)` 逐门 `throw`，末尾 `:338-360` 的 preflight 带 `soft: true` 仅 `log.warn`。纪律正文从未写下这一判据。
- 约束：`test/**` 被 `.gitignore:83` 忽略 ⇒ 测试改动不可 diff 复核；`EVENT_SCHEMA_VERSION` 这个名字在 `scripts/dev/test-chain.mjs` 的 `READOUT` 另有一处同名键（语义无关）。

## Goals / Non-Goals

**Goals:** 让事件面可版本比对；让「完成 = 引擎侧证据 + 门链合取」成为可引用的成文判据；让 Leader 唤醒消息可按来源区分。

**Non-Goals:** 不让投影参与任何判定（它只读）；不外置轨迹文件；不改写序与八门顺序（见 proposal Non-Goals）。

## Decisions

### D1 · 版本放事件对象上，不新建轨迹文件

**决策**：`newEvent` 在返回体追加 `schema: EVT.EVENT_SCHEMA_VERSION`，常量落 `event-types.js`。

**替代方案**：另写 append-only JSONL 轨迹文件（Agentao 形态）；或把版本放批级 `batch.schemaVersion`。

**为何不选**：外置文件要在 `commitBatch` 之外新增写路径与失败面（写半截、并发写、清理），而本轮红线是「不动写序」；批级版本无法表达「半批带版本、半批不带」这种真实过渡态。追加一个整数键是**零写序改动**的最小面，且 `lib/**` 47 处 `events.push(` 全经 `newEvent`、字面量直推 0 处 ⇒ 改一处即全覆盖，不存在绕过路径。

### D2 · 投影返回恰好四键，且每键都是闭集

**决策**：`projectReplay` 返回 `{verdict, lanes, anomalies, schemaVersion}`；`verdict` 6 值、`anomalies[].kind` 4 值均 `Object.freeze` 常量化；`lanes` 按 lane id 字典序排序。

**替代方案**：返回事件数组的浅拷贝（等于把正文搬出去）；或返回可自由扩展的对象（`...extra`）。

**为何不选**：投影的用途是**机器比对**（跨版本 / 跨批次），自由扩展会让「同输入两次投影不同形状」成为可能，排序则保证可复算。四键是「结论 + 逐 lane 现状 + 异常 + 版本」的最小完备集；`anomalies` 只写 `kind` 与定位字段，不搬事件正文（与纪律「只写元数据不复制正文」同源）。

### D3 · 状态闭集单点复用 `lib/schema.js`，不另立字面量表

**决策**：`MEMBER_STATES` / `isMemberTerminal` / `canTransitionMember` 全从 `lib/schema.js` 引入；`INITIAL_LANE_STATE` 取 `MEMBER_STATES[0]`。

**替代方案**：在投影模块内写一份 8 态数组与迁移表（抄一份更快）。

**为何不选**：仓内已有「禁第二套真源」的硬纪律（`machine-rules.js` 加载期完备性断言 + 棘轮只许收紧）。抄一份会在状态机新增态时静默漂移，且投影的 `illegal-transition` 判据会与引擎实际迁移表分叉——那会让「投影说非法、引擎说合法」成为常态。

### D4 · 唤醒消息只在 provider 边界盖章，且只对平凡对象展开

**决策**：`SWARM_WAKE_SOURCE_KIND` 常量 + 在 `notifyLeader` 调 `followup` 前新建 `stamped` 对象（不原地改 `message`）；`message.source` 仅在是**平凡对象**时展开，否则当空对象。

**替代方案**：在各处调用点各自设置 `source.kind`；或直接 `{...message, source: {...message.source, kind}}`（无类型守卫）。

**为何不选**：散在各调用点会漏盖（`swarm_report` / `swarm_cc` / 唤醒重试多条路径），且无唯一盖章点就无法机械断言「插件注入消息一定带该值」。无类型守卫的展开是评审 finding F-01 实测的问题：`{...'ab'}` 会被展开成 `{0:'a',1:'b'}`，等于把宿主传来的畸形 `source` 静默改写成伪结构——修法见 `lib/provider-dsh/agent.js:354-357`。

### D5 · 完成判据写正文，不改注入面

**决策**：新节落 `presets/punky-preset/references/discipline.md` §0b 正文，`README` 只加一行指针；`cordis.patch.yml` 与 `presets/punky-preset/agent.cordis.yml` 两个注入面**不动**。

**替代方案**：把判据句加进 persona 注入面（每个会话必进系统提示）。

**为何不选**：仓内 §13 的既有分层是「注入面 = 规范句 + 指针；正文 = 细则」，且 §13 明写两注入面必须逐字同文、手工维护。把 9 行细则塞进注入面会同时抬高每会话固定开销并制造两处必须同步的副本；实测两个注入面均无 `0b` 字面命中，正文按需读是被设计好的路径。

### D6 · 三条评审残差显式排除，不夹带

**决策**：F-02（非整数 `schema` 静默落旧批）、F-03（混合批无 anomaly）、F-04（`source` 回落到初值时误标 `declared`）**不在本 change**。

**替代方案**：顺手改掉（三条合计约 10 行）。

**为何不选**：三条都要动**已声明的闭集**（`ANOMALY_KINDS` 加 `schema-invalid` / `source` 加 `initial`）并同步文件头契约与测试；夹带会让本 change 的「可判定断言」与实现对账面变模糊，且违反「一次 change 一件事」。它们已在评审报告 §4 登记为 defer。

### D7 · 三条残差合并一个 change，且 `schema-invalid` 与 `legacy-schema` 分工并存

**决策**：① F-02（非法 `schema` 静默落旧批）/ F-03（混合批无批级读数）/ F-04（`source` 把兜底初值标成 `declared`）由用户裁决**合并进本 change**，实现面只动 `lib/engine/replay-projection.js` + 其本机测试 + 该文件的四段闭集声明（`ANOMALY_KINDS` 4 → 6、`source` 2 → 3）。② 批级 `legacy-schema` 的触发条件**一字不改**，故「全部事件都带非法 `schema`」的批会同时得到**逐条** `schema-invalid` 与**一条** `legacy-schema`；两者分工写死为：`schema-invalid` 回答「哪条错、错成什么」（带 `index` + `schema` 原值），`legacy-schema` 回答批级「整批有没有可用版本」。

**替代方案**：① 三条各开一批（三次建批 + 三次审计 + 三次回写同一段文件头）；② 让 `legacy-schema` 在存在任一 `schema-invalid` 时让位（两条批级判据互斥改造）。

**为何不选**：① 三条合计约 10 行，且**共用同一处闭集声明**——分批会让同一段文件头被改写三次，并制造「声明已改、实现未改」的中间态窗口（D6 排除它们的理由在「一次 change 一件事」上仍然成立；D7 **取代** D6 的结论，D6 如实保留为当批裁决记录）；② 为让位要在批级判据里新增一个与逐条异常面耦合的谓词，等于在批级判据再造一处真源：非法版本值同样意味着「无可用的版本」，把它读成「老数据（legacy）」与读成「无异常」都是失真，而两条读数并存恰好让审计同时拿到「定位」与「批级结论」。

## Risks

| 风险 | 影响 | 缓解 |
|---|---|---|
| 宿主 profile 未登记 `plugin:punky-swarm` | 唤醒消息落进「未知来源」路径 | 文档写明为部署前提；当前部署已在 `~/.dsh/profiles/next/cordis.patch.yml:423-425` 登记 |
| `discipline.md` +9 行导致外部行锚漂移 | `openspec/ledgers/**` 14 处按行引用偏移 +9 | 仓内既有约定「禁按行号引用」，`runbook.md` 与 `lib/**` 实测 0 处行锚；已登记 followup |
| 旧批与新批事件形状不同 | 审计侧需区分 | 投影给 `schemaVersion` + `legacy-schema` anomaly，两条读面即可区分 |
