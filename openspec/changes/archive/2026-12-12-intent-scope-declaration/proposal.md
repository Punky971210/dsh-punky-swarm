# Proposal · 事前意图 / scope 声明（plan 层 `intent` ＋ `scope`，纯声明面）

> **状态：PROPOSED（2026-12-11 定方向；2026-12-12 按设计审裁决收窄）**。本 change 立的是「方案与判据」，
> **本轮不实装代码** —— 不改 `lib/**`、不改 `test/**`、不新增 `GATE_*` 码；下批若要推进，按 `design.md` 落实现、按 `specs/` 落判据、按 `tasks.md` 落工序。
>
> 起因：上游调研批 `ext-survey-20261211b` 的采用矩阵把「事前意图 / scope 声明」列为 **I-3**、优先级「高价值低可逆」。
> 范围：仅 `packages/dsh-punky-swarm`（蟛蜞引擎 / 插件）。`punky-edu`、`punky-edu-agent` **不在本 change 范围**。
> 定稿日：2026-12-11 ｜ 收窄日：2026-12-12 ｜ 本仓 HEAD：`bb336b3`

## Why

蟛蜞的**唯一**声明面是**事后**交接断言：`recordHandoff(sessionId, batchId, { from, to, artifacts, assertions })`
（`packages/dsh-punky-swarm/lib/state/store/handoff.js:81`，入参面**无** `scope` / `intent`）。也就是说，
「这条 lane 打算写哪些文件、为了什么」**在建批期没有任何载体**，只能等它写完、交完、结算时由产物与断言反推。
后果是结构性的：

1. **协作面只能事后对账。** 两条 lane 的写域如果说好的边界不一致，引擎没有任何一处能把它**读出来** ——
   因为双方都没声明过边界。现实里这类对账靠「Leader 拆任务时记得」，而记性不是载体。
2. **声明位缺失会向上游传导。** `wave_plan` 的 tasks 元素现有 `consume` / `produce` / `outputs` 全是**产物面**
   （声明交什么），没有**意图面**（声明为什么、动哪里）。于是任务包给成员的只有「做什么」，「为什么」只活在
   `cmd` 的一段自由文本里，无法被读端结构化呈现，也无法被后续审计比对。
3. **上游已把这个缺面指名道姓。** 调研正本 `<v1>`（`…/artifacts/ext-survey-20261211b/exec/external-survey.md`）
   `:109` 的对照表把这一行定为「**事前意图 vs 事后断言**」：MPAC 侧是 `INTENT_ANNOUNCE`（objective + scope(资源集)
   + priority + TTL + optional `basis`）；蟛蜞侧「只有事后交接断言 ⇒ **无 scope-overlap 预检面**」，并标注这是
   「并行写域上**最实质的机制缺口**」。`:113` 一句话收口：「MPAC 是唯一能直接指出蟛蜞『缺一个面』而非『换个做法』的项目
   ——缺的就是事前意图声明」。概念澄清表 **M-3**（`:221`）再次确认「蟛蜞的拒码是**判定结果**，MPAC 的冲突是**待协商实体**，
   二者不能互相替代」。
4. **可移植性已被论证过。** `:203` 明确「该线的两个前提蟛蜞都**不可移植**（S-Bus 要求 HTTP 面；MPAC 要求协议化仲裁），
   **真正可借的只有 MPAC 的事前意图声明这一机制位（I-3）**，因为它不依赖全序协调者」；`:209` 指出唯一的相容落点是
   **派发前重评**（`task_update` 只增不删 / `batch_tasks_add`），「这也是 I-3 的边界」。

**因此本提案要补的是「一个声明载体」，不是「又一条校验」。** 让写域与目标在建批期就被写下、并能在读端结构化呈现 ——
冲突与排期意图此后有据可查，而**不改变任何门的判定面**（见 `design.md` D1 的 ADR：为何不建门）。

## What Changes

两件事，全部在建批期（`wave_plan` → `buildWavePlan`，`lib/wave-plan.js:1197`）：

1. lane 上新增两个**声明字段** `intent` / `scope`，及其档 2 归一化（`design.md` D2 写死语义）；
2. 读端两处落地：`buildWavePlan` 任务投影（否则字段被静默丢弃）＋ `taskpack_for.fields`（成员任务包可见）。

### 1. 字段：`intent` 与 `scope`（`wave_plan` tasks 面）

现签名（`wave_plan` 工具面）：`wave_plan({ batchId, tasks: [{ id, cmd, deps?, model?, tools?, layer?, role?, skills?, consume?, produce?, outputs?, context?, subtasks? }], assembly?, concurrency?, smoke?, team?, channel? })`。
两字段**加在 tasks 元素上**，与 `consume` / `produce` / `outputs` 同层：

```jsonc
{
  "id": "e2-i2",
  "layer": "exec",
  "role": "coder",
  "cmd": "……",
  "intent": "为事件补 schema 版本常量，并提供只读回放投影（不改写序）",
  "scope": {
    "writes": ["packages/dsh-punky-swarm/lib", "packages/dsh-punky-swarm/test/replay-projection.test.js"],
    "reads":  ["packages/dsh-punky-swarm/lib/state/event-types.js"]
  },
  "deps": ["p1-plan"]
}
```

**形状**（实现语义的单一源是 `design.md` D2，此处只列对外契约）：

- `intent`：`string | null`。`trim()` 后空 / 非字符串 ⇒ `null`；**归一化恒写**（不落 `undefined`）。
- `scope`：`{ writes: string[], reads: string[] | null } | null`。`writes` 缺失 / 空 / 全部条目被丢弃 ⇒ **整个 `scope` 为 `null`**；
  `reads` 缺省恒写 `null`（**不写 `[]`**；全丢时也是 `null`）。
  ⚠ 注意分辨两个「档」：**方案档位 = 2**（用户裁决选的路径语法方案），**归一化档 = 四档**（下面 ①②③④ 是同一方案的内部细则）。
- **路径条目四档归一化（方案取档 2）**：① 精确文件（basename 形如 `name.ext`、点不在首位）原样保留，匹配按**整串全等**；
  ② 其余不含 `*` 的条目**自动补 `/**`**（含 `.github` 这类带点目录）；③ 支持 `**` 尾缀；④ **丢弃**单星 `*` / 绝对路径 / 含 `..` 段 / 含反斜杠 `\` / 空串（计入 `dropped`）。
- **匹配语义**：段边界敏感 —— `a/b/**` 匹配 `a/b/c.js`，**不匹配** `a/bz/c.js`（按路径段逐段相等比较，不用字符串前缀）。
- **归一化零 `throw`（全软）**：形态不合法只降级/丢弃，不拒建批、不打任何门禁码 —— 与 `preflight`
  （`lib/wave-plan.js:1450`）和 `context`（`:1460-1466`）的既有处置逐字同款。
- **不进 `sig`**：`computeTaskSig` 的输入面是 `{id, layer, role, deps, produce, outputs, cmd}`（描述见 `lib/wave-plan.js:1471` 注释，
  实现体在 `lib/sig-fingerprint.js`，调用点 `lib/wave-plan.js:1475`），新字段逐字不在其中 ⇒ **既有 sig 基线零漂移**
  （与 `roster` / `singleArtifactWrite` / `preflight` / `context` 同款取舍）。
- **必填性**：首版**不强制**（`intent` / `scope` 缺失不拒），仅作声明面。理由：存量批全部没有这两个字段，强制会把
  「新建批」变成存量不可比。**并显式披露覆盖率上限**：未声明即不产生任何行为差异（本 change 无门禁消费它，见 `## Non-Goals`）。

### 2. 读端三处必改（缺一即静默失效）

**先分清「成员读什么」**：成员真正读到的是 `composeWorkerPrompt` 生成的**任务包正文**（`text`），不是 `fields` ——
`taskpack_for` 的工具自述已写明 `fields` 是「结构化核对用」（`lib/tools/query-tools.js:323-324` 是 `text` 的生成处）。

| 读端 | 文件 | 为何非改不可 |
|---|---|---|
| 建批投影 | `lib/wave-plan.js`（`:1418` 起的逐键白名单） | `buildWavePlan` 对每个 task **逐键投影**；只加工具 schema 而漏投影 ⇒ 字段被**静默丢弃**（`additionalProperties:true` 不报错、无告警） |
| 任务包渲染入参 | `lib/engine/dispatch-taskpack.js`（`taskpackInputOf`，`:89-116`） | 该函数是**固定键映射**（`context` 在 `:106`）；不加则正文里**没有**两字段，`fields` 有而正文无 |
| 任务包正文段落 | 同上（渲染段，`## 项目上下文` 之前 `:245-249` 附近） | 需新增 `## 意图与写域` 块（仅当字段非空时渲染）；否则成员看不到自己该动哪些文件 |
| 工具 `fields` | `lib/tools/query-tools.js`（`taskpack_for.fields`，`:340-355`） | 供结构化核对与自动化断言；不加则自动化只能解析正文 |
| 工具签名描述串 | `lib/tools/wave-plan-tools.js`（`tasks` 的 description，`:45`） | 该串**逐键枚举**现有字段；不同步 ⇒ 工具面自述与实际能力漂移（DX-03） |

> `batch_status` 侧**无需改动**：它把 `wavePlan` 任务对象直接透传（`lib/tools/query-tools.js:216` `wavePlan: wavePlanOf(b, viewApplied)`，
> 返回 schema `additionalProperties:true`）⇒ 新字段自动可见。这条已实测，不靠推断。

### 3. 复用面（SpecLang 逐条对应）

术语正字为 **`reuse_and_boundary`**（拼作 `reuse` ＋ `and`，**不用过去式 `reused`**）。锚基：
`~/.agents/skills/speclang/speclang-waterfall/assets/MECHANICAL_RULES.md`。

| SpecLang 面 | 锚 | 本提案如何复用 |
|---|---|---|
| **`reuse_and_boundary`** | `MECHANICAL_RULES.md:32`（含 `related_code_artifacts[]` / `api_dependency[]` / `extended_modules_summary[]` / `impacted_files.modified[]` ＋ `impacted_files.created[]`） | 复用面 = 蟛蜞**既有**机制全盘复用、零新建运行时：`context` / `preflight` 的归一化与 IMM-3 兼容机理（`lib/wave-plan.js:1455-1466`）、`consume`/`produce`/`outputs` 的数组缺省 `null` 约定（`:1421/1424/1425`）、`computeTaskSig` 冻结面（`:1471`）、`fields` 读面「键只增不改」（`lib/tools/query-tools.js:347` 注释）。**边界**：不碰 `deps` 语义、不碰 IMM 判据、不碰 `commitBatch` 写序、**不动任何门** |
| **`impacted_files`** | `MECHANICAL_RULES.md:90`（`impacted_files.modified[]` 与 `impacted_files.created[]` 都必须存在） | 若下批实装：`created[]` = 归一化器（`lib/wave-plan.js` 内函数；**不新建文件**，避免为 30 行归一化开新模块）；`modified[]` = `lib/wave-plan.js`（归一化 ＋ 投影）、`lib/tools/query-tools.js`（`fields` 加两键）、`lib/tools/wave-plan-tools.js`（描述串）、`presets/punky-preset/references/discipline.md`（字段说明）、`README.md`（指针）。**本提案阶段两者均为空**（不实装 ⇒ 无 created/modified） |
| **`MC-1`** | `MECHANICAL_RULES.md:13`（六节骨架 `feature_context` / `modularity_design` / `behavioral_contracts` / `ui_layout` / `reuse_and_boundary` / `traceability_and_validation`） | 下批若转成 SpecLang 规格，按 MC-1 六节填写数据形状；本 change 的 `design.md` 已按「数据模型与生命周期 / 组件与依赖 / 决策记录」承接前两节 |
| **`MC-8`** | `MECHANICAL_RULES.md:105`（跨子系统依赖须被调用方 `dependencies` 允许，且目标在 callee 的 `exported`） | 归一化器与投影都在 `lib/wave-plan.js` 内（同一模块自用）；`query-tools.js` 读的是落盘后的 `wavePlan` 任务对象，不引 `wave-plan.js` 的新导出 ⇒ **不产生新跨模块边** |

**生命周期复用（自述承诺，非机检）**：本 change 走 openspec change 生命周期（`proposal.md` → `specs/` delta →
`design.md` → `tasks.md` → 实现 → `openspec archive`）；与之等价的 sdflow 面对应 `sdflow-spec` → `sdflow-spec-review` → `sdflow-ship` 三段。
**两个前提先写明，否则上面的「走生命周期」只是自述。**

**前提一：SpecLang 现为 vendor ＋ recommend 语义。**
`packages/dsh-punky-swarm/README.md:47`：「外部能力层（已 vendor 进仓，**recommend 语义不变**）……**不进引擎装配面、
不在册不构成失败、不影响任何门禁**」。⇒ 上面的 SpecLang 复用面是**方法论对齐**，不是装配依赖：宿主没装 SpecLang
不影响本提案，也不会有门禁检查它。

**前提二：sdflow 目前没有强制点。**
`openspec/changes/engineering-hardening-20261205/proposal.md:15-16`：「**变更没有门。** `openspec/` 存在，但『新变更是否必须
先过 `sdflow-spec` → `sdflow-spec-review` → `sdflow-ship`』**没有强制点**。没有强制点，规范就退化为建议。」
⇒ 本提案的生命周期是**作者自述的承诺**，引擎不校验、不会因漏走而拒任何动作。

### 4. 与 IMM-1 / IMM-2 / IMM-3 的冲突分析

判据源：`lib/state/store.js:337` `assertWavePlanImmutable`，例外集 `SKIP_FIELDS = new Set(['deps', 'owner', 'wave', 'sig'])`
（`:351`），逐字段比较用 `same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)`（`:343`）。

| 不变量 | 与本提案的关系 |
|---|---|
| **IMM-1**（任务集合只增不删，`store.js:353`） | **无冲突**：新字段不改任务集合 |
| **IMM-2**（已派发任务的字段冻结，`:359-365`） | **无冲突**：新字段只在建批期写入，派发后不再改写 |
| **IMM-3**（未派发任务除例外集外任何字段改写即拒，`:359-372`） | **不冲突，前提是三个字段全部「恒写且缺省值为 `null`」**：旧批盘上无该键（`p.intent === undefined`），重归一化后 `n.intent === null`，二者经 `same()` 的 `stringify(a ?? null)` **都是 `"null"`** ⇒ 不触发「字段被改写」。这正是 `context` 字段的既有处置（`lib/wave-plan.js:1455-1458` 注释原文解释了这个机理）。⚠ **`reads` 若写成缺省 `[]` 就会破这条**（`"null" !== "[]"`）—— 故 `design.md` D3 把「恒写 `null`」写成硬约束 |

**结论：`intent` / `scope` 不进 IMM-3 例外集。** 代价与 `deps` 同款 —— **`scope` 建批即定，要改只能重建批次**。
这与「I-3 的唯一入口是派发前重评 + 池内 `task_update` / `batch_tasks_add`」（`<v1>:209`、`:238`）**不矛盾**：
那两个入口改的是 `deps`（已在例外集内）与任务集合，不需要改写 `scope`。

**为何不顺手把 `scope` 加进例外集**：那会把例外集从 4 名扩到 6 名，实质是削弱 IMM-3 的核心承诺
（「未派发任务的内容不可改写」）。若未来确要放宽，最小改法是加一条**只允许 `intent`/`scope` 且 `owner == null`** 的窄通道，
并把「例外集从 4 名扩到 6 名」写进那一批的 spec —— 记为 followup，不属本提案。

### 5. 需求优先级

> 编号与 `specs/plan-intent-scope/spec.md` **逐字一致**（该文件是判据真源；本节只给优先级，不重复判据）。

| 编号 | 需求（与 `specs/` 同名） | 优先级 | 理由 |
|---|---|---|---|
| R-1 | 任务声明字段与缺省值（`intent` / `scope` / `reads` 恒写 `null`，存量批兼容） | **P0** | 没有它整个 change 不成立 |
| R-2 | 四档路径归一化与段边界匹配 | **P0** | R-1 的落盘形态由它定义；判据不可复算则验不出来 |
| R-3 | 成员任务包正文可见（三读端：正文段 / `fields` / `batch_status` 透传） | **P0** | 这是本 change 的**唯一收益面**：成员看不到就等于没做 |
| R-4 | 零门禁后果（不新增码、不动 `gates.js:423`、不进 `sig`） | **P0** | 红线面；破了就等于偷偷建门 |
| R-5 | 归一化丢条只告警，且告警码必须登记进 `WARN_SILENT_CODES` | **P1** | 漏登记会落成错标签的 `gate.role_invalid` 事件（`wave-plan-tools.js:152-155`） |
| R-6 | 开发者面文档同步（工具描述串 / README / discipline 字段说明） | **P2** | 纯文档漂移，不影响行为（DX-03） |

### 6. 验收与回滚

**本提案＋设计＋判据件的验收（机检，只判文档面）**：

| # | 判据 | 命令（PowerShell，仓根） | 期望读数 |
|---|---|---|---|
| P-1 | 四件套齐备 | `openspec status --change intent-scope-declaration` | `Progress: 4/4 artifacts complete` |
| P-2 | delta 合法 | `openspec validate intent-scope-declaration --strict` | `is valid`（rc=0） |
| P-3 | 术语正字（过去式拼写 0 处；判据用字符类写法，以免判据自身把笔误写进被扫文件） | `(Select-String -Path openspec/changes/intent-scope-declaration/*.md,openspec/changes/intent-scope-declaration/specs/**/*.md -Pattern 'reuse[d]_and_boundary' \| Measure-Object).Count` | **0** |
| P-4 | 未实装代码 | `git status --porcelain -- packages/dsh-punky-swarm/lib packages/dsh-punky-swarm/test` | **空** |

**下批实装时的验收项（供实现批直接抄，已在 `specs/` 落成 Scenario）**：

1. **归一化正例**：`writes: ["a/b"]` ⇒ 落盘 `["a/b/**"]`；`writes: ["a/b/c.js"]` ⇒ 原样；`writes: [".github"]` ⇒ `[".github/**"]`；`reads` 缺省 ⇒ `null`。
2. **对照组 A（丢弃面）**：`writes: ["/abs/path", "../up", "a/*.js", "a\\b", ""]` ⇒ 5 条全丢、`scope` 为 `null`（**不是** `{writes: [], reads: null}`）。
3. **对照组 B（存量批兼容）**：对一条无 `intent`/`scope` 的存量批走读盘重归一化 ⇒ 不触发 `IMM-3`；`sig` 与归一化前**逐字相等**。
   **反例**：人为写出非 `null` 的 `scope` ⇒ 必须**拒 `IMM-3`**（证明判据非空转）。
4. **成员正文可见**：`taskpack_for(...).text` 含 `## 意图与写域` 段 —— **反例**：只改 `fields` 不改渲染链 ⇒ `text` 不含该段。
5. **零门禁副作用**：`lib/state/gates.js` 导出面（`:423`）与全部 `GATE_*` 码集**逐字不变**（`git diff --stat -- lib/state/gates.js` 空输出）。
6. **告警不串味**：丢条时 `warnings` 含 `WARN_INTENT_SCOPE_DROPPED`，且事件面**无**非预期 `gate.role_invalid` 增量。

**回滚**：本 change **不改代码**，故回滚 = 删除本 change 目录
（`git rm -r openspec/changes/intent-scope-declaration/`）——零残留、零迁移、无外部引用（本目录尚未被
`openspec/specs/` 抬升、`INDEX.md` 未登记）。**一旦下批实装并 archive**，回滚路径变为「新开一批撤归一化 ＋ 恢复三读端」；
`scope` 已进过的批因 IMM-3 不可改写 ⇒ 那些批的回滚 = 重建批次（与 `deps` 同款）。

### 7. 本轮不实装代码（显式声明）

本 change **本轮不实装代码**：不新增 `GATE_*` 码、不改 `lib/**`、不改 `test/**`、不动 `presets/**` 的判据文本、
不改 `package.json`（`version` 保持 `0.6.4`，`files` 不动，不 `npm publish`）。本文件是**提案**，不是实现步骤清单；
下批若采纳，由那一批的 spec 重新给判据与写域，本文件只作设计依据。

## Success Metrics

- **声明面可用**：新建批的每条 lane 可写出「一句话目标 + 写域清单」，且**成员实际读到的任务包正文里能看到**（`text` 含 `## 意图与写域` 段），
  同时在 `taskpack_for.fields` 与 `batch_status` 的 `wavePlan[*].tasks[*]`（透传）两个结构化读面可读。
- **零漂移**：既有批的 `sig` 逐字不变（`computeTaskSig` 输入面未动）；存量批重归一化不触发 `IMM-3`；
  `deps` 语义与 `GATE_HANDOFF_MISSING` 判据不变；**`lib/state/gates.js:423` 导出面逐字不变**。
- **归一化可判**：四档规则（精确文件 / 补 `/**` / `**` 尾缀 / 丢弃面）各有正反例，且
  「`writes` 全丢 ⇒ `scope` 整体 `null`」「`reads` 全丢 ⇒ `reads: null`」各有独立断言。
- **不制造新假绿**：本 change **不新增任何拒码、不新增任何门**（`GATE_*` 码集逐字不变）——
  这条本身可由 `git diff --stat -- lib/state/gates.js` 空输出机械证明，不靠自述；告警码登记后事件面无串味增量。

## Non-Goals

> 每条都附**可证伪假设**（BASE-13 要求「逐项列 defer 工作 + 一句理由；每条附可证伪假设」）。
> 失效形态统一写「什么读数出现即该判断被推翻」。

- **不建门（2026-12-12 用户裁决，明确否决了 A 新码 / B 扩码两方案）**：本 change **不新增 `GATE_SCOPE_OVERLAP`**、
  **不扩展 `GATE_PLAN_CONTRACT`**、不做 scope-overlap 建批期预检。`scope` 只作声明载体；写域相交由人工 / 审计读端比对。
  可证伪假设：**若实装后连续 ≥3 个批次无人读 `scope`（可由 `batch_status` 的声明率与审计记录实测），则「声明面本身有价值」被推翻，应另立 change 重新评估建门**。
- **不做依赖分级**：不做 `softDeps`（2026-12-12 用户裁决「砍掉」），不把分级写进 `deps`，不让任何边绕过 `GATE_HANDOFF_MISSING`。
  可证伪假设：**若实装后出现「Leader 把排序偏好写成硬边」的实证事故 ≥1 次，则该判断被推翻，`softDeps` 应重新立项**。
- **不做协议化仲裁**：`RESOLUTION` / 冲突生命周期 / 协调者全序（MPAC 的形态）**明确不引入** —— `<v1>:113` 已判定其代价结构比蟛蜞重，且 `:203` 指出该前提不可移植。
  可证伪假设：**若蟛蜞出现「两条 lane 写域相交且靠人工比对失效」的实际损失 ≥1 次，则「不需要协议化仲裁」被推翻**。
- **不改 `deps` 语义、不改 IMM-1/2/3**：不扩例外集（若要扩，另立 change）。
  可证伪假设：**若实装后出现「`scope` 建批后必须改」的合法需求 ≥1 次（即 IMM-3 冻结被证明过紧），则「不扩例外集」被推翻**。
- **不做跨批 scope 账本**：声明只在批内可读，不跨批持久化写域占用表。
  可证伪假设：**若出现「跨批同名写域冲突」的实际事故 ≥1 次，则「批内够用」被推翻，需另立跨批账本 change**。
- **不实装**：本 change 无代码改动，见第 7 节。
  可证伪假设：**若本 change archive 后 30 天内无人开实装批，则「该设计已足够开工」被推翻，应回炉重审 design**。

## 开放问题

| ID | 问题 | 负责人 | 决策截止 |
|---|---|---|---|
| Q-A | 「无门」的声明面是否需要一条**审计侧消费约定**（例如 audit lane 读 `scope` 做写域越界核对）？本 change 不定义，留给 audit 层纪律 | Leader | 实装批开工前 |
| Q-B | `intent` 的长度上限与「正文搬进 `intent`」的防滥用判据（当前零 throw 全软，超长不拒） | Leader | 实装批开工前 |

## 假设（含失效影响）

| ID | 假设 | 若不成立方案如何失效 |
|---|---|---|
| AS-1 | Leader 会在建批时**实际填写** `intent`/`scope`（字段不强制 ⇒ 可能长期为空） | 声明面退化为永不使用的空槽；本 change 的收益（可读的结构化意图）为零。缓解：Success Metrics 要求两读端可读，读数可在 `batch_status` 实测「声明率」 |
| AS-2 | 段边界匹配语义（`a/b/**` 不匹配 `a/bz/c.js`）足以覆盖真实写域表达 | 若真实写域需要跨段通配（`**/x.js`），档 2 表达力不足 ⇒ 需回到档 3（引入 glob），属新 change |
| AS-3 | `taskpack_for.fields` 加两键不会打破既有「键只增不改」约定 | 若某些消费方对 `fields` 做**键集精确断言**，新增键会转红；缓解：该文件既有注释 `:347` 已声明「读面透出（键只增不改）」 |

## Compliance

- **仓库纪律**：写盘 UTF-8 无 BOM ＋ LF；未执行任何 `git` 写操作（提交归 Leader）；未重启宿主；未落临时探针进仓。
- **发布面**：`package.json#version` 保持 `0.6.4`、`files` 不动、未 `npm publish` —— 本 change 不触发发布面。
- **码面**：本 change **不新增任何 `GATE_*` 码、不改任何门的判定面**（`lib/state/gates.js:423` 导出面零改动）。
- **豁免声明（显式，不沉默）**：本 change **不满足**「新能力必须有门禁保护」这一类**外部**期望 —— 这是 2026-12-12 用户裁决的
  有意取舍（理由与可证伪假设见 `## Non-Goals` 第 1 条），不是遗漏。仓内**没有**任何规则强制「新字段必须配门」，
  故本条不构成对既有规范的违反。
- **术语**：SpecLang 正字 **`reuse_and_boundary`**（过去式拼写不采用，全文 0 处；判据见第 6 节 P-3，按字符类写法扫以免判据自身污染被扫文件）；
  `intent` / `scope` 字段名与 `impacted_files` 键名逐字沿用各自既有出处。
- **前提披露**：SpecLang 的 vendor ＋ recommend 语义（`packages/dsh-punky-swarm/README.md:47`）与 sdflow 无强制点
  （`openspec/changes/engineering-hardening-20261205/proposal.md:15-16`）已在第 3 节明写，不假装这两条链路有机检约束。
