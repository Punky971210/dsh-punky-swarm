# Design · 引擎自持身份与干预节流观察面

> 本文件只写**已定决策**（非候选方案），每条按「决策 / 替代方案 / 为何不选」三段。追溯性 change：
> 决策均在实现前文档中已作出，此处如实转写，不新增、不改写。来源锚点见各条末的 `src`。

## Context

- 目标包 `packages/dsh-punky-swarm` 是一套基于 DSH 宿主的集群治理引擎。它的身份面原先**完全寄生在宿主**：
  要拿到「某个 teammate 名 → 会话 id」，必须调宿主 `listMembers`。宿主面缺席时该能力整体失效。
- 干预节流此前**不存在**。Leader 反复 `send_message` 追问卡死成员没有任何引擎侧约束，只能靠 Leader 自律。
- `batch_status` 此前不给「这条 lane 已经跑了多久」，停摆判定只能靠人肉比对时间戳（`batch_status` 回执 +
  `log_export` + 产物根 mtime 三读数），判据不机械。
- 约束：`batch_status` 的 `output.schema` 是 `additionalProperties:false` —— 漏声明的新键会被宿主**静默剥掉**，
  于是「加了字段但 Leader 读不到」是一种不会让测试变红的退化形态。

## Goals / Non-Goals

**Goals:**

- 身份寻址不再依赖宿主名单：引擎自持一张索引即可解析目标名，宿主面在场时**降级**为最后一档而非唯一一档。
- 干预节流先以**观察者**身份上线：只落事件、不改行为，等观察数据积累后再谈 enforce。
- 「lane 跑了多久」成为单批读面的结构化字段，且**同时**进入回执文本 —— 两层面各自可判，不可互相替代。

**Non-Goals:**

- 不做跨批次全局身份表；不做身份表持久化（进程内 Map 即可，重启后由派发重新播种）。
- 不做节流的自适应阈值调参；`enforce` 的灰度开关只留配置位，不在本 change 内启用。
- 不动名册消费者（`wave-plan-tools.js` / `host-surface.js`）的形状 —— 身份行混进宿主名册会让每次
  `wave_plan` 发 `WARN_ROSTER_UNKNOWN`，属于「改动看起来更统一、代价是刷屏毒化」的反例。

## Decisions

### 决策 1：引擎自持 `identityIndex`，采用四层寻址 id → name → title → roster

**决策**：在 `lib/index.js` 装配期与 `dispatchIndex` **并列**建一张 `new Map()`，同一引用经 deps 透传给写点
（`mountDispatchRegistration`）、工具面（`installTools`）、守卫读点（`installInterventionThrottle`）。解析序固定为
**id → name → title → 宿主 roster**，`title` 命中时回 `via:'title'`；同名 title 取插入序最后一条并落一条 warn；
四层全 miss 返回 `null`，**不猜**。索引本身**不得**用于批归属判定 —— 批归属的唯一真源仍是 `dispatchIndex`。

**替代方案**：① 直接扩宿主 `listMembers` 的返回形状，把自持身份塞进名册；② 只做 name 单层匹配（放弃 id/title）；
③ 把身份表做成持久化文件，重启后回填。

**为何不选**：① 会污染名册面 —— 身份行混入后 `wave_plan` 每次发 `WARN_ROSTER_UNKNOWN`，且 handoff 身份面被污染，
形同「用一个面修好另一个面、代价是弄坏下游两个面」；② 派发链路拿到的常是会话 id（`workerSessionId`），而
`send_message` 的调用方拿的是 name 或 title —— 单层匹配会让最常见的一档直接落进 roster 反查，宿主缺席即失效；
③ 持久化引入一级状态真源（文件 + 进程内 Map）与失效回收问题，而重启后派发本就会重新播种，收益不抵复杂度。

`src: SPEC:110-121`、`SPEC:123-125`、`SPEC:183`、`SPEC:161`

### 决策 2：干预节流默认 observe-only（`observe:true` / `enforce:false`）

**决策**：每次**放行**的 `send_message` 落一条 `intervention.observed` 事件，载荷含 `durationMs` /
`sinceCheckpointMs` / `hasCheckpoint` / `sinceLastInterventionMs`；缺省 `observe:true`、`enforce:false`、
`windowMs:300000`。判据 **fail-open**：只数 `e.lane === lane` 的事件；无基线、超窗口、或自基线后有干预外事件
⇒ 放行；目标解析不回本批 lane ⇒ 放行且**不落事件**。

**替代方案**：① 直接以 `enforce:true` 上线（窗口内二次干预即拒）；② 只落事件但去掉 `enforce` 配置位（彻底不做拒绝面）；
③ 判据用「窗口内事件计数 ≥ N」而非「同 lane 事件」。

**为何不选**：① 拒绝面一旦误判就**阻塞 Leader 的纠偏能力**，而节流判据的假阳性率在真实批里未知 ——
先拒绝等于拿最贵的失败模式做试跑；② 无 `enforce` 位意味着将来启用要改判据与工具面，属「以后必付的返工」；
③ 窗口内计数会把批级事件与他 lane 事件算进「活动」，恰好把「成员真在动」误判成「在动所以不用管」，
方向反了 —— fail-open 要的是「拿不准就放行」，不是「有动静就放行」。

`src: RPT:499-505`、`RPT:485-497`、`N2ACC:109`、`N2ACC:132`

### 决策 3：`activity=` 走 render 面（结构化字段不能替代回执文本）

**决策**：`laneActivity` 作为**结构化字段**进单批读面（`state` / `terminal` / `runningSince` / `durationMs`，
键集等于 `lanes` 键集；终态 `terminal:true` 且 `durationMs:null`；未派发 lane 双 `null`），**同时**在回执文本
新增 `activity=` 段：非终态 lane 形如 `<lane>=<N>m` 或 `<lane>=n/a`，终态只计数形如 `(+N terminal)`，
`runningSince` 为 `null` 时**禁**渲染成 `0m`。多批列表读面**不**投影 `laneActivity`。

**替代方案**：① 只加结构化字段，靠 Leader 自己从 `runningSince` 算时长；② 只改回执文本，不加字段；
③ 单批与多批都投影 `laneActivity`。

**为何不选**：① Leader 读的是回执文本，不是 JSON —— 字段进 `execute` 返回体而不进 `render` 等于「字段存在但
人读不到」，这正是本仓历史上「加了字段、Leader 说没看到」的成因；反过来只改文本则机器不可判，无法做 AC 断言。
两面必须同时在场且各自可判；② 同 ①（机器判不了）；③ 多批列表要扫整目录，投影 `laneActivity` 会把一次列表
放大成 O(lanes) 的时长计算，而列表读面的用途是「挑批次」不是「看每 lane 进度」—— 放大成本换不来对应价值。

`src: RPT:446-447`、`N2ACC:83`、`N2ACC:105`、`N2ACC:77`

### 决策 4：使用指引落工具定义面，`batch_status.description` 卡 220 字符上限

**决策**：使用指引写进**工具定义**（`batch_status` / `log_export` / `member_settle` 的 `description`），
**不**改 `presets/punky-preset/references/discipline.md`。`batch_status.description` 长度上限 **220 字符**（用户裁定）。

**替代方案**：① 把同样的指引写进 `discipline.md`（纪律索引里已有 31 条，扩一条成本最低）；② 不设长度上限，
让描述自然生长；③ 把指引塞进工具返回体的 help 段。

**为何不选**：① `discipline.md` 是**每轮注入**面，往注入面加文本会挤占所有 lane 的上下文预算，而「`log_export`
是停摆取证工具」「`member_settle` 才是收口」属于**用到时才需要**的知识 —— 工具定义面才是按需可见的正确落点；
② 工具描述**也在注入面**（工具目录随 system prompt 进入上下文），无上限会让它变成第二个纪律索引 ——
220 字符是让「说清 laneActivity 语义」刚好够用、又不至于把每个工具变成文档的上界；③ 塞进返回体会把指引变成
一次性噪声（只在调用后可见，而需要它的时机恰在**调用前**）。

`src: RPT:537-552`、`RPT:552`

## Risks / Trade-offs

| 风险 | 缓解 |
|---|---|
| 身份表与 `dispatchIndex` 双表并存 ⇒ 同一 `workerSessionId` 在两表可能不一致 | 写入点强制**同函数、同一幂等守卫**（`register()` 内与 `dispatchIndex.set` 并列），不一致只能来自外部直改 Map |
| 身份表进程内 Map ⇒ 宿主重启后为空 | fail-open 语义：空表时 `available` 仍为 `true`（能力位在），但 `read()`/`identityRows()` 都回空数组 ⇒ 行为退化为「查不到」而非「报错」；重启后由派发重新播种 |
| `laneActivity` 键集须与 `lanes` 对齐，漏 key 会被 `additionalProperties:false` 静默剥掉 | 判据侧要求「键集等于 `lanes` 键集」的**集合语义**断言，而非「能不能读到某个键」 |
| `enforce` 配置位存在但本 change 不启用 ⇒ 死配置 | 明写为 Non-Goal：灰度开关先留位，观察数据积累后再谈启用；配置位本身带缺省值与非法值回落，不启用也已被判据覆盖 |
| `description` 220 字符上限会挤压后续说明 | 上限是用户裁定值，先按 220 卡死；若语义确实说不清，走新批次改判据，不在本批事后放宽 |

## 切片建议

供 scope 审计对账 —— 本 change 的四条 capability 需求与 8 个任务组之间不是一一映射，按**能力面**切比按文件切更可判：

| 切片 | 覆盖任务 | 覆盖需求 | 可独立判定性 |
|---|---|---|---|
| S1 身份自持 | 1.1 / 1.2 / 1.3 / 2.1 / 2.2 / 2.3 | `engine-identity` 需求 1（四层寻址） | 可独立：纯模块 + 装配，静态可核 |
| S2 端口接线 | 3.1 / 3.2 / 3.3 | 需求 1（roster 作为最后一档） | 依赖 S1 的 `identityIndex` 引用；可静态可核 |
| S3 守卫落地 | 4.1 / 4.2 | 需求 1（`why` 词表）+ 需求 2 的守卫装配面 | 依赖 S2 的 `sessionOf`/`identityRows` |
| S4 节流本体 | 5.1 / 5.2 / 5.3 / 5.4 | 需求 2（observe 事件） | 依赖 S3 的 `laneOfTarget`；事件面须活体读数 |
| S5 读面渲染 | 6.1 / 6.2 / 6.3 | 需求 3（`activity` 渲染） | **独立于 S1–S4**：`batch_status` 单批读面自成一体 |
| S6 指引与台账 | 7.1 / 8.1 / 8.2 | 需求 4（description 上限） | 独立：工具描述 + 台账，静态可核 |

**切片偏离**：无。`SP-21`/`SP-22` 已按跨批归属排除在切片外，`SP-23` 按 `UNRESOLVABLE` 排除 —— 三者都不计入
本 change 的任何切片，故切片覆盖面与 `SP-01`…`SP-20` 完全对齐，无遗漏、无多算。
