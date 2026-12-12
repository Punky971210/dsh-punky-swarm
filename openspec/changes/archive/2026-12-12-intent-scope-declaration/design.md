# Design · 事前意图 / scope 声明（纯声明面）

> 只写已定决策，每条按「决策 / 替代方案 / 为何不选」三段。
> 语义口径源：`proposal.md`（意图）＋ `specs/plan-intent-scope/spec.md`（判据）。本文件承接**实现语义**。
> **版本**：v2（2026-12-12）。v1 经冷复审后修订三处（D1 依据重写、D3 论证重写、D4 增第三改动点并新增 D6），修订点均在对应节内以「⚠ v2 修订」标注，不另立附录。
> 设计审 30 条 findings ＋ 冷复审 12 条新洞的落点见 `## 设计审与冷复审 findings 对账`。

## Compliance

- **规则合规**：遵守仓内「写盘 UTF-8 无 BOM ＋ LF」「禁 git 写（提交归 Leader）」「临时件走临时目录」三条；
  本文件的全部代码事实**逐处读源核验后写入**（见 `## 事实锚清单`）。
- **显式豁免（不沉默例外）**：本 change **无门禁面**（不新增 `GATE_*` 码、不改 `lib/state/gates.js:423` 导出面）。
  这不只是取舍，也是**遵守** `discipline.md:1182` 的 C-6 红线（「不新造 `GATE_*` 拒码」）—— 见 `## D1`。
  仓内另有一条与本 change 相关的既有政策：`test/` 与 `scripts/dev/` 均 `git ls-files` ⇒ **0 件**（不入库），
  故本文件的验收判据**只承诺「本机可复跑」**，不承诺「干净克隆可复跑」—— 该限制登记于 OPEN-2。
- **不动面（红线）**：`commitBatch` 写序（`lib/state/store.js:442`）、`member-gates.js` 八门顺序、IMM-1/2/3 判据、
  `lib/comms/inject-budget.js` 切段放行语义、`lib/state/gates.js:423` 导出面 —— 本设计的 `modified[]` 一个都不含。
- **发布面**：`package.json#version` 保持 `0.6.4`、`files` 不动、不 `npm publish`。

## Context

- 蟛蜞的声明面只有事后交接断言（`lib/state/store/handoff.js:81` `recordHandoff`，入参无 `scope`/`intent`）。
- `wave_plan` 的 tasks 元素现有字段全是**产物面**（`consume` / `produce` / `outputs`）＋ 执行面（`role` / `cmd` / `preflight` / `context`），
  没有**意图面**。
- **字段落到成员眼前要过三道门，三道都是显式白名单**：
  ① `buildWavePlan` 的任务投影（`lib/wave-plan.js:1418` 起）；
  ② `taskpack_for` 的 `fields`（`lib/tools/query-tools.js:340-355`，13 键）——**这是工具返回值，供结构化核对**；
  ③ `taskpackInputOf` 的渲染入参（`lib/engine/dispatch-taskpack.js:89-116`）→ `composeWorkerPrompt` 正文（成员真正读到的东西）。
  这是本设计所有「多点改动」的根源。
- 设计审（`spec-review-report.md`）在原方案（含门）上给出 30 条 findings；用户随后裁决**去掉门与 `softDeps`**。
  补齐四件套后经**冷复审**（独立冷上下文）复核，又发现 12 条新洞（`NR-1..NR-12`），本 v2 已逐条处置。

## 决策

### D1 · 不建门：`scope` 只作声明载体，零门禁后果

- **决策**：本 change 不新增 `GATE_SCOPE_OVERLAP`，不扩展 `GATE_PLAN_CONTRACT`，不做建批期 scope-overlap 预检。
  写域相交由人工 / 审计读端比对，不进任何门链。
- **替代方案**：
  - **A：新码 `GATE_SCOPE_OVERLAP`**（判定体落 `lib/state/gates/scope-overlap.js`，与 `plan-contract.js`/`handoff.js`/`entry.js` 同族）。
  - **B：扩展 `GATE_PLAN_CONTRACT`**（把跨 lane 写域相交塞进 `checkPlanContract`）。
- **为何不选**：

  **A 方案直接撞仓内既有红线（决定性依据）**：`presets/punky-preset/references/discipline.md:1182` 的
  **C-6 拒码面红线**原文为「**不新造 `GATE_*` 拒码**——参数 / 前置 / 终态类拒绝一律抛**无前缀普通 `Error`**…
  **唯一例外** = `GATE_BATCH_TERMINAL`」。新增 `GATE_SCOPE_OVERLAP` 正属该条禁止项。
  同文件 `:1171` 另有归口纪律「新增任何码/事件**必须同批**把档位写进本表」，而 `:1167` 的「附录 A 门禁码表」
  **是存在的真表体**（三列：码 / 触发条件 / 处置→做法锚点，`GATE_HANDOFF_MISSING` 在 `:1215`）—— 也就是说登记动作本身只是加一行，
  不构成阻力；**真正否掉 A 的是 C-6 本身**。
  ⚠ v2 修订：v1 曾以「`discipline.md` 无码表」抬高 A 的代价 —— 该读数**错误**（由截断的 grep 造成），已撤销并改为上条依据。

  **B 方案不新增码、不撞 C-6，但**它会让 `checkPlanContract` 成为仓内第一个**双主体码**
  （「plan 产物缺章节」与「两 lane 写域相交」），且该门是**按 lane 跑**、对非 plan 层在
  `lib/state/gates/plan-contract.js:28-29` 直接 `ok:true` 早退 ⇒ 拒态不可单点断言、日志与面板要二次分诊。
  本设计自己在 `## D1` 用「一门两主体」否掉 B，就不能再在别处制造同类问题（见 NR-10 的处置）。

  **共性限制（对 A/B 同时成立）**：`intent`/`scope` 首版不强制 ⇒ 若建门，两条 lane 都未声明时门**永不拒**，
  门的实际覆盖率 ≈ 声明率。这门在相当长的时间内会是「看起来有、实际很少触发」的形态。

**三镜决策（BASE-12 / TG-23 要求的主次判定）**：

| 镜 | A 新码 | B 扩码 | C 不建门（选定） |
|---|---|---|---|
| 系统镜（耦合 / 依赖 / 复杂度 / 可回退） | **违反 C-6 红线**（`discipline.md:1182`），需用户单独裁决授权；另需 `gates.js:423` 导出面 ＋ 任务投影双点改动，缺一静默失效 | 零新增模块，但**语义耦合**变差：一门两主体、拒态不可单点断言 | **零耦合**：只加字段与读端，不动任何判定面；回退＝删字段 |
| 用户镜（体验 / 可感知行为 / 干扰） | 建批期多一条拒码，误报直接阻断开工；档 2 之前判据有三处未定义（`A-2`）⇒ 误杀风险实在 | 同 A，且拒码文案要同时表达两义 ⇒ problem/cause/fix 三段写不干净 | 无新拒码、无新阻断；代价是「冲突不会自动报」 |
| 开发循环镜（心智负担 / 是否靠人 / 流程开销 / 复用） | 需维护码表、门测试、discipline 文档三处同步；且要破 C-6 一次例外 | 需重新界定既有门的测试与文档锚点 | 只维护归一化与三个读端；**复用** `context`/`preflight` 的既有归一化机理 |

- **主次判定**：本决策**系统镜优先，开发循环镜次之，用户镜最后**。理由：A 方案不是「代价高」而是**违红线**——
  在这一层之上再讨论误杀率与维护成本都不成立；B 方案虽不违红线，但它继承「双主体码」的语义债，
  而本 change 的收益（一个可读的声明载体）并不需要门来实现。
- **代价（明写）**：`scope` 若长期无人填写、无人比对，本 change 的收益为零（假设 AS-1 的失效形态）。

### D2 · 路径条目的归一化（四档 ＋ 段边界匹配）

- **决策**：`scope.writes[]` / `scope.reads[]` 的每条按**四档**归一化，**零 `throw` 全软**：

| 档 | 形态判定（在**正斜杠**路径上判） | 归一化结果 |
|---|---|---|
| ① 精确文件 | **不以 `/` 结尾**，且不含 `*` | 原样保留；匹配时按**全等**（不做前缀扩展） |
| ② 目录递归 | **以 `/` 结尾**（`a/b/`、`.github/`）；判定前先做**连续斜杠折叠**（`a/b//` ⇒ `a/b/`） | 去尾斜杠后**补 `/**`**（`a/b/` ⇒ `a/b/**`） |
| ③ 显式通配 | 以 `/**` 结尾 | 原样保留 |
| ④ 丢弃 | 含单星 `*`（非 `**`）／ **含 `**` 但不以 `/**` 结尾**（`a/**/b`、`a/b/**/x`）／ 绝对路径（`/` 开头或盘符 `\w:`）／ 含 `..` 路径段／ 含反斜杠 `\`／ `trim` 后空 | 丢弃该条，计入 `dropped` |

- **匹配语义（段边界敏感）**：模式 `a/b/**` 表示「以段 `a`、`b` 开头」。实现：把模式尾缀去掉（`a/b/**` ⇒ `a/b`），
  `split('/')` 得段数组，与被比目标 path 的段数组做**前缀段比较**（逐段 `===`），**不使用 `String.prototype.startsWith`**。
  反例（必须不命中）：模式 `a/b/**` 对目标 `a/bz/c.js` —— 字符串前缀关系成立、段边界不成立。
  档① 的精确文件条目则按**整串全等**比较。
- **为何改成「尾斜杠显式」**：v2 曾用「basename 是否像扩展名」推断目录（并加「点不在首位」例外），
  但这条路**在名字层面无解** —— `.github` 是**目录**、`.gitignore` 是**文件**，二者同属「点开头、无扩展名形态」。
  任何阈值或例外都只能顾一头：修好 `.github` 就会把 `.gitignore` 补成 `.gitignore/**`（该路径作为目录不存在）⇒ **声明静默永不命中且不告警**。
  故改为**由作者用尾斜杠显式声明目录**：判定纯语法、无例外、两类对象各得其所。
- **残留边界（登记 OPEN-4）**：作者若写 `a/b`（无尾斜杠）表达的其实是目录，则按档① 当精确文件处理 ⇒ 只匹配名为 `a/b` 的文件。
  该形态**不静默改语义**（按字面理解），但会在 `a/b/c.js` 这类目标上不命中 —— 故约定「写目录一律带尾斜杠」。
- **不变式（两条都要守）**：① `writes` 缺失 / 为空 / 全部被丢弃 ⇒ `scope` **整体为 `null`**；
  ② `reads` 全部被丢弃 ⇒ `reads = null`（**不是 `[]`**）。前者是 IMM-3 的硬要求（见 D3），后者是风格一致性。
- ⚠ v2 修订：v1 的匹配实现句写成「把模式尾缀 `/**` 换成 `/**` 后比较」——替换前后同形、实现者读不出该 strip 什么，已按上文重写。

### D3 · `scope` 整体「无键 ⇒ `null`」；`reads` 缺省写 `null`（风格一致，**不是** IMM 判据）

- **决策**：`intent` 缺省 `null`；`scope` 在不成立时**整体为 `null`**；`scope.reads` 缺省写 `null`。
- **真机理（`scope` 层）**：`assertWavePlanImmutable` 按**顶层任务键的并集**逐键比较 ——
  `for (const k of new Set([...Object.keys(p), ...Object.keys(n)]))`（`lib/state/store.js:359`），
  每个键用 `same(p[k], n[k])` 做**整值** `JSON.stringify(a ?? null)` 比较（`:343`/`:361`）。
  存量批任务盘上**无 `scope` 键** ⇒ `stringify(undefined ?? null)` = `"null"`；若归一化写出**任何非 `null` 的 `scope`**
  （哪怕 `{writes: [], reads: null}`）⇒ `"{…}" ≠ "null"` ⇒ 拒 `IMM-3`。
  ⇒ **不变式 = 「无有效 `writes` ⇒ `scope` 整体 `null`」**，由 D2 的档④与不变式①兑现。
- **`reads` 为何写 `null` 而不是 `[]`（正确理由）**：`reads` 是 `scope` 的**嵌套键**，从不被单独比较。
  选 `null` 只有两条理由：① 与 `consume`/`produce`/`outputs` 的「数组缺省 `null`」约定同形
  （`lib/wave-plan.js:1421/1424/1425`：`Array.isArray(x) ? […x] : null`）；
  ② 若将来 `scope` 进入更细粒度的比较面，`null`（未声明）比 `[]`（声明为空）语义更准确。
- ⚠ **v2 修订（勘误）**：v1 把 IMM-3 论证错挂在 `reads` 上（写「`reads` 写成 `[]` 会破坏 IMM-3」）。
  冷复审实测纠正 —— `reads` 从不进入比较；**任何**非 `null` 的 `scope` 无论 `reads` 取何值都会拒，
  与 `reads` 的 `null`/`[]` 取值无关。结论（恒写 `null`）不变，论证已按上文重写，对应 Scenario 也已改为「`scope` 整体降级」而非「`reads` 取值」。

### D4 · 读端三处必改，一处无需改

成员真正读到的是 `composeWorkerPrompt` 生成的**任务包正文**（`text`），不是 `fields`；
`taskpack_for` 的工具自述已写明 `fields` 是「结构化核对用」（`lib/tools/query-tools.js:278`）。
故「成员可见」必须落在这三处：

| # | 读取面 | 文件 | 决策 | 漏改的后果 |
|---|---|---|---|---|
| ① | 建批投影 | `lib/wave-plan.js`（`:1418` 起的逐键白名单） | **加两键** | 字段**静默丢弃**（`additionalProperties:true` 不报错、无告警） |
| ② | 任务包渲染入参 | `lib/engine/dispatch-taskpack.js`（`taskpackInputOf`，`:89-116`） | **加两键** | 正文里**没有** `intent`/`scope`；`fields` 有、正文无 ⇒ 成员看不到 |
| ③ | 任务包正文段落 | 同上（渲染段，`## 项目上下文` 之前 `:245-249` 附近） | **加一个 `## 意图与写域` 块**，仅当两字段非空时渲染；且 SHALL 过 `applyInjectionBudget({ surface: 'taskpack.intentScope', kind: 'perItem' })` | 同上；且成员无法据 `scope` 判断「我该不该动这个文件」；**不过 per-item 预算**则该段只受末段 total 上限约束，可挤占 `cmd`/`context`/`preflight` 配额 |
| ④ | 工具 `fields` | `lib/tools/query-tools.js`（`:340-355`） | **加两键**（供结构化核对与自动化断言） | 自动化读不到，只能解析正文 |
| — | `batch_status` | `lib/tools/query-tools.js:216` | **不改** | 无：已实测透传（`wavePlan: wavePlanOf(b, viewApplied)`，schema `additionalProperties:true`） |
| ⑤ | 工具签名描述串 | `lib/tools/wave-plan-tools.js:45` | **改描述串** | 工具面自述与实际能力漂移（DX-03） |

- **替代方案**：只改 `fields`（v1 的写法）。
- **为何不选**：`fields` 是给程序核对的；成员（agent）读的是 `text`。只改 `fields` 会让 Success Metrics 的
  「成员任务包可见」变成半真 —— 这是冷复审 `NR-1`（high）指出的落点错误。
  对照：`context` 之所以成员可见，正因 `dispatch-taskpack.js:106` 转发 ＋ `:242-248` 渲染。

### D5 · 不新建模块

- **决策**：归一化器写成 `lib/wave-plan.js` 内的局部函数（与 `normalizePreflight` / `normalizeRoster` / `context` 的 IIFE 同处），**不新建文件**。
- **替代方案**：新建 `lib/wave-plan/intent-scope.js`。
- **为何不选**：归一化约 40 行、无独立复用面、与投影在同一函数体内就近阅读更清楚；新建文件会引入一次 `lib/` 目录结构变更，
  而 `arch-check`（`.punky/arch.yml` 棘轮）对新目录的跨域边判定需额外核。
  注：`created[]` 因此**不含模块文件**，但**含一个测试文件**（见 `## 影响面` 与 OPEN-2 —— 该测试文件受 `test/` 不入库政策影响）。

### D6 · `dropped` 告警必须**登记**，否则会发错标签事件

- **决策**：把「归一化丢弃条目」这条告警实现为一条 `warnings` 元素，码名定为 **`WARN_INTENT_SCOPE_DROPPED`**，
  并**同批**做登记 —— 在 `lib/tools/wave-plan-tools.js` 的 `WARN_SILENT_CODES` 集合里加入该码
  （见该文件 `:37` 现有的 `WARN_ROSTER_UNKNOWN` / `WARN_SEAT_LAYER_COLLISION` 两个先例）。
- **为何必须登记**：`wave-plan-tools.js:152-155` 对每条 `warnings` 元素做
  `store.appendEvent(…, WARN_EVENT_OF[w.code] ?? EVT.EVT_GATE_ROLE_INVALID, …)`。
  `WARN_EVENT_OF` 只登记了 `GATE_COMPLETE_OUTCOMES_EMPTY`（`:29-31`）⇒ **未登记的码一律兜底成 `gate.role_invalid` 事件**。
  该文件 `:34-36` 的注释原文警告过这个坑：「只做 push 不做登记 ⇒ 每条**合法**的 team 席位复用都会落一次 `gate.role_invalid` 事件，噪声把真告警埋掉」。
- **替代方案 A**：不登记码，直接 `warnings.push({ code: 'WARN_...' })`（v1 的隐含写法）。
- **替代方案 B**：登记进 `WARN_EVENT_OF` 并新增一个事件类型。
- **为何不选**：A 会产出**错标签事件**（`gate.role_invalid`），与「不新增事件类型」的宣称相反且污染告警面；
  B 要新增 `EVT.*` 常量与事件类型登记，属「新增事件类型」，与本 change 的最小化目标冲突。
  ⇒ 进 `WARN_SILENT_CODES`（只出现在 `wave_plan` 返回体的 `warnings` 数组里，作者可见，不落事件）。
- ⚠ v2 新增：v1 只写「不新增日志通道、不新增事件类型、不新增拒码」，**没说码要登记**，照做会踩上述兜底。
- **可见性边界（v3 收窄，2026-12-12 裁决）**：该告警**只在当次 `wave_plan` 返回体内可见，引擎侧不持久化**。
  实测依据：`buildWavePlan` 只把 `warnings` 作为返回值（`lib/wave-plan.js:1500`），`lib/state/store/*.js` 对 `warnings` **0 命中**（批次文档不写该键）；
  且该码进 `WARN_SILENT_CODES` ⇒ 不发事件。⇒ **SHALL NOT** 把本告警描述为「可在事后审计面查到」或「作者一定能看到」。
  若要让它事后可查，需在「新增顶层任务键（进 IMM 面）」与「新增事件类型」之间二选一 —— 均超出本 change 的最小声明面，登记为 **OPEN-5**。

### D7 · audit 层消费写域声明（OPEN-3 并入，2026-12-12 裁决）

- **决策**：`presets/punky-preset/references/layers/audit.md` 增加一节，规定 audit lane 在核对验收时**读取本 lane 与其入边的 `scope.writes`**，
  对「实际改动是否落在声明写域内」出结论。该约定为**告警级**：不产生 `GATE_*` 码、不阻断结算（承 D1 的零门禁后果）。
- **替代方案**：① 另开独立 change；② 只在 `design.md` 记一句、不落 `audit.md`。
- **为何不选**：① 现在开 change 时 `scope` 尚不存在 ⇒ 无对象可锚，空转一轮（这是 2026-12-12 裁决「并入实装批」的直接理由）；
  ② 不落 `audit.md` 就等于「设计了消费方但没人真的去读」—— 正是 `B-3` / I-6 那类「写入无读端」缺陷。
- **代价（明写）**：本 change 因此**跨两个层**（plan 字段 ＋ audit 纪律），不再是单 capability 的最小 change。
  为控制这一点，`specs` 的 R-7 只规定**读什么 ＋ 越界后果的级别**，不规定 audit 的 gap-list 骨架与分档规则（那是 audit 层自有纪律）。

## 数据模型与生命周期（TG-05）

| 字段 | 类型 | 缺省（恒写） | 写入时机 | 可改写 |
|---|---|---|---|---|
| `wavePlan[*].tasks[*].intent` | `string \| null` | `null` | 建批期（`buildWavePlan` 归一化） | 未派发：受 IMM-3 冻结 ⇒ **不可改**；已派发：IMM-2 冻结 ⇒ 不可改 |
| `wavePlan[*].tasks[*].scope` | `{ writes: string[], reads: string[] \| null } \| null` | `null`（**整体** `null`，不是 `{writes:[],…}`） | 同上 | 同上 |
| `scope.writes[i]` | `string`（仓根相对、正斜杠、四档之一） | —（父级为 `null` 时不存在） | 同上 | 同上 |
| `scope.reads` | `string[] \| null` | `null`（**不写 `[]`**；全丢时也是 `null`） | 同上 | 同上 |

**生命周期**：建批入参 → 归一化（D2）→ 落盘 `wavePlan.tasks[*]` → 三个读端（D4）→ 批结束随批归档。
**无删除路径**：字段一旦落盘只随批次存续；`scope` 语义变更 = 重建批次（与 `deps` 同款）。

**归一化前后对照（v_old / v_new）**：

| 入参（作者写） | 落盘（v_new） | 说明 |
|---|---|---|
| `intent: "  补 schema 常量  "` | `"补 schema 常量"` | trim |
| `intent: ""` / 非字符串 | `null` | 降级 |
| `scope.writes: ["a/b/c.js"]` | `{writes: ["a/b/c.js"], reads: null}` | 档 ① 精确文件 |
| `scope.writes: ["a/b/"]` | `{writes: ["a/b/**"], reads: null}` | 档 ② 去尾斜杠后补 `/**` |
| `scope.writes: [".github/"]` | `{writes: [".github/**"], reads: null}` | 档 ②（目录须尾斜杠显式） |
| `scope.writes: [".gitignore"]` | `{writes: [".gitignore"], reads: null}` | 档 ①（点开头**文件**按精确文件，不补 `/**`） |
| `scope.writes: ["a/b/**"]` | `{writes: ["a/b/**"], reads: null}` | 档 ③ |
| `scope.writes: ["a/*.js"]` | `null`（该条丢弃、无有效条目） | 档 ④ 不支持单星 |
| `scope.writes: ["/abs", "../up", "a\\b", ""]` | `null` | 档 ④ 绝对路径 / `..` / 反斜杠 / 空 |
| `scope.writes: ["a/b", "a/b"]` | `{writes: ["a/b"], reads: null}` | 去重后保序；**无尾斜杠 ⇒ 档① 精确文件**，不做前缀扩展（见上表 ②③④ 的判定序） |
| `scope: {reads: ["x/y"]}`（无 writes） | `null` | writes 缺失 ⇒ 整体降级 |
| `scope: {writes: ["a/b"], reads: ["a/*.js"]}` | `{writes: ["a/b/**"], reads: null}` | reads 全丢 ⇒ `null`（**不是 `[]`**） |

## 组件与依赖

```
  wave_plan(tool)                         ← 工具签名（tasks 描述串同步：D4 ⑤ / DX-03）
        │
        ▼
  buildWavePlan(lib/wave-plan.js:1197)    ← 建批单点
        ├── normalizeIntentScope()        ← 新增局部函数（D5：不新建模块）
        │      ├── 四档归一化 / 丢弃（D2）
        │      └── 「无有效 writes ⇒ scope 整体 null」（D3 不变式①）
        ├── dropped>0 ⇒ warnings.push({code:'WARN_INTENT_SCOPE_DROPPED'})  ← 必须进 WARN_SILENT_CODES（D6）
        ├── tasks[*] 逐键投影（:1418 起）  ← 必须加两键，否则静默丢弃（D4 ①）
        └── computeTaskSig（lib/sig-fingerprint.js）← **输入面不变**（不参与 sig）
        │
        ▼
  batch.wavePlan ──┬── batch_status（query-tools.js:216 透传，**无需改**）
                   ├── taskpack_for.fields（query-tools.js:340-355，**须加两键**：D4 ④）
                   ├── taskpackInputOf（dispatch-taskpack.js:89-116，**须加两键**：D4 ②）
                   │      └── composeWorkerPrompt 正文（**须加 `## 意图与写域` 块**：D4 ③）
                   ├── IMM-3 比对（store.js:359/361 顶层键整值比较）← scope 整体 null ⇒ 存量批不误拒
                   └── audit lane（presets/…/layers/audit.md）：读本 lane 与入边的 scope.writes 做越界核对
                          └── 只出结论（gap-list/报告正文），**不打 GATE_* 码、不阻结算**（D7 / R-7）

  不动面：gates.js:423（导出面）· lib/state/gates/**（门判定）· member-gates.js（八门顺序）· store.js:442（写序）
```

**依赖方向**：`wave_plan` 工具（适配层）→ `buildWavePlan`（建批面）→ 局部归一化函数（建批面内）；
两个读端（`query-tools.js` / `dispatch-taskpack.js`）只读落盘后的任务对象，**不 import** `wave-plan.js` 新导出 ⇒ 无新增跨模块边（MC-8 通过）。

## 失败模式与错误路径（BASE-06 四路径）

本设计**无 IO、无网络、无并发共享态**，故四路径收敛为「入参形态」四类：

| 路径 | 触发 | 行为 | 可观测 |
|---|---|---|---|
| happy | 合法 `intent` ＋ `writes` 含 ≥1 有效条目 | 归一化落盘 | 三个读端可见 |
| nil | `intent`/`scope` 完全缺失（存量批与多数新批） | 恒写 `null`；**无告警**（声明面不强制，见 AS-1） | 读端见 `null` |
| 零长 | `intent: ""` / `writes: []` | 各自降级；`writes` 空 ⇒ `scope = null` | 读端见 `null` |
| 形态非法 | 单星 / 绝对路径 / `..` / 反斜杠 / 非字符串 | 丢弃该条；全丢 ⇒ `scope = null`；**不 throw、不打拒码** | `warnings` 里一条 `WARN_INTENT_SCOPE_DROPPED`（D6）——**仅当次返回体内可见**：不落盘、不发事件（v3 收窄，见 OPEN-5） |
| 上游失败 | — | **不存在**（纯函数、零依赖） | N/A |

## 设计审与冷复审 findings 对账

### 设计审 30 条（`spec-review-report.md` §1–§6）

| 原 finding | 处置 |
|---|---|
| `S-1`（A/B 缺三镜与主次判定） | **已闭环** → `## D1` 三镜表 ＋ 一句主次判定 |
| `S-2`（假设未列、无失效影响） | **已闭环** → `proposal.md` `## 假设（含失效影响）` AS-1..AS-3 |
| `S-3`（Non-Goals 缺可证伪假设） | **v2 已闭环** → `proposal.md` Non-Goals 六条**逐条**附可证伪假设（v1 只补了 2 条，被冷复审判 `NOT-CLOSED`） |
| `S-4`（实现细节落 proposal） | **已闭环** → 实现语义全部在本文件 |
| `S-5` / `BASE-19`（零图） | **已闭环** → `## 组件与依赖` 图 ＋ `## 数据模型与生命周期` 对照表 |
| `S-6` / `GR-1`（`gates.js` 漏列） | **消解** → 不建门 ⇒ `gates.js` 本就不需改；由 `proposal.md` 验收第 4 条机检兜住 |
| `S-7`（实装者缺信息） | **消解**（v1 误记为「已闭环」）→ S-7 三项全是门体专属（新门体挂 `gates.js` / 拒态 `problems` 形态 / 拒码三段文案），无门即不存在 |
| `P-1`（缺真实失败场景） | **仍挂账** → OPEN-1（机制性论证已给，一手事故读数仍缺） |
| `P-2`（冲突对报一条还是全报） | **消解**（v1 误记为「已闭环」）→ 不建门 ⇒ 无冲突对回显面 |
| `P-3`（无 NFR 数字化） | **已闭环** → 纯函数、无 IO；归一化 O(条目数)，解析式已给 |
| `P-4`（需求→task 追溯断） | **v2 已闭环** → `tasks.md` 幽灵任务已删/改绑、缺失任务已补、错标已订正（v1 只做到「标了 ID」，被冷复审判 `NOT-CLOSED`） |
| `P-5`（无组件清单） | **已闭环** → `## 组件与依赖` 逐框标注职责 |
| `P-6`（逃逸校验缺失） | **已闭环** → D2 档④ 丢弃绝对路径 / `..` / 反斜杠 |
| `D-1`（新拒码无三段文案） | **消解** → 无新拒码 |
| `D-2`（`softDeps` 缺省未定义） | **消解** → `softDeps` 已砍 |
| `D-3`（工具描述串漂移） | **已闭环** → D4 ⑤ |
| `GR-2`（登记落点不存在） | **原 finding 不成立（v2 证伪）** → `discipline.md:1167` 的「附录 A 门禁码表」是**真表体**（三列，`GATE_HANDOFF_MISSING` 在 `:1215`）。v1 的「无码表」读数错在 grep 管道被前 10 条命中占满。**真正否掉 A 方案的是同文件 `:1182` 的 C-6 红线**（见 D1） |
| `GR-3`（`gate_status` 读不到） | **已闭环** → `proposal.md` Success Metrics 只承诺 `batch_status` ＋ `taskpack_for` |
| `GR-4`（双点改动未列） | **已闭环并扩为三点** → D4 ①②③ ＋ `## 组件与依赖` 图 |
| `GR-5` / `GR-6`（行锚精度） | **已订正** → `:1471` 标为注释、hardening 提案引 `:15-16` |
| `A-1`（`softDeps` 撞 IMM-3） | **消解；机理迁移已纠正** → 原机理（顶层数组键缺省 `[]` 确实破 IMM-3）成立，但搬到嵌套的 `scope.reads` 就不成立（冷复审 `NR-3`）。D3 已按正确层重写 |
| `A-2`（路径判据三处未定义） | **已闭环** → D2 四档 ＋ 段边界反例 ＋ 档① 全等语义（`NR-5` 已并入） |
| `A-3`（§1/§2 单星矛盾） | **已闭环** → D2 档④「不支持单星」 |
| `B-1`（`rule` 枚举矛盾） | **消解** → 无 `rule` 字段 |
| `B-2`（覆盖率 fail-open 未披露） | **已闭环** → `proposal.md` §1 必填性段 ＋ AS-1 |
| `B-3`（`softDeps` 无读端） | **消解** → `softDeps` 已砍 |
| `B-4`（`smoke` 跳过理由未写） | **消解** → 无预检可跳 |
| `B-5`（测试文件不入库） | **仍挂账** → OPEN-2（并扩为「`test/` 与 `scripts/dev/` 均 untracked ⇒ `npm test` 不可从干净克隆复跑」） |
| `BASE-12/19/25/29/31` UNVERIFIABLE | **前 3 项已有对象可审**（D1 三镜 / 组件图 / 组件清单）；**后 2 项 N/A**（无版本化多文件协议变更；无切片建议契约面） |

### 冷复审 12 条新洞（`NR-1..NR-12`）的处置

| ID | 处置 |
|---|---|
| **`NR-1`**（high）成员可见落错点 | **v2 已闭环** → D4 扩为三改动点（①②③）＋ 图内 `composeWorkerPrompt` 链路 |
| **`NR-2`**（mid）`dropped` 告警撞 warnings 闭集 | **v2 已闭环** → 新增 `## D6`（码名 `WARN_INTENT_SCOPE_DROPPED` ＋ 必须进 `WARN_SILENT_CODES`） |
| **`NR-3`**（mid）R-1 反例不可复算 | **v2 已闭环** → D3 重写（`scope` 层才是 IMM-3 面）；`specs` 对应 Scenario 已换为「`scope` 整体降级」 |
| **`NR-4`**（mid）`created[]=空` 与「新增测试文件」矛盾 ＋ 判据不可从干净克隆复跑 | **v2 已闭环** → `## 影响面` 明确 `created[]` = 1 个测试文件；OPEN-2 写明只承诺本机可复跑 |
| **`NR-5`**（mid）档① 匹配语义未定义 | **v2 已闭环** → D2 档①「按整串全等比较」 |
| **`NR-6`**（mid）`reads` 全丢形态未定义 ＋ 「三个字段缺省」指代不明 | **v2 已闭环** → D2 不变式② 明写 `reads = null`；`specs` 改用逐字段列举的写法 |
| **`NR-7`**（low）「档」字三义 ＋ 三档/四档矛盾 | **v2 已闭环** → 本文件统一称「四档」；`proposal.md` 改为「四档归一化（方案取档 2）」，把「方案档位」与「归一化档」在词面上分开 |
| **`NR-8`**（low）匹配实现句自指空转 | **v2 已闭环** → D2 重写为「把模式尾缀去掉（`a/b/**` ⇒ `a/b`）后按段数组前缀比较」 |
| **`NR-9`**（low）带点目录被档①误判 ＋ 反斜杠未处置 | **v2 部分闭环** → D2 加「点不在 basename 首位」判据 ＋ 反斜杠进档④；`lib/v1.0` 这类残留边界登记 OPEN-4 |
| **`NR-10`**（low）R-4 一需求两主体 | **v2 已闭环** → `specs` 把「warnings 告警」从 R-4 拆出为 **R-5**；`tasks.md` 相应改绑 |
| **`NR-11`**（low）报告内 P 编号撞名 | **v2 已闭环** → `spec-review-report.md` §8.2 加一行消歧（「本表的 `P-1..P-4` 指 `proposal.md` 验收表，与 findings 的 `P-1..P-4` 同名不同物」） |
| **`NR-12`**（mid）D1 依据含错误读数、漏掉真正红线 | **v2 已闭环** → D1 改用 `discipline.md:1182` C-6 作为决定性依据，并明标 v1 读数错误 |

### 第二轮设计门 9 条（`R2-1..R2-9`，见 `spec-review-report.md` §9 的 N11 核实）

| ID | N11 核实 | 处置（2026-12-12 裁决「全修 7 条」） |
|---|---|---|
| `R2-1` | **真** | `tasks` 4.12 改「`tasks` 描述串所在行须同时出现 `intent` 与 `scope`」，禁下界断言（`wave-plan-tools.js:85` 已有 `scope:"full"`） |
| `R2-2` | **真**（后果订正） | D4 ③ 增 `applyInjectionBudget({ surface: 'taskpack.intentScope', kind: 'perItem' })`；`specs` R-3 增反例 Scenario「不过预算则挤占 cmd/context」 |
| `R2-3` | **真** | D6 收窄为「仅当次返回体内可见、不持久化」；`specs` R-5 增「可见性边界」段与对照组 Scenario；新开 OPEN-5 |
| `R2-4` | **真**（实例订正为 dotfile） | D2 改「尾斜杠显式」判据；`specs` R-2 增 `.gitignore` 与 `.github/` 对照 Scenario |
| `R2-5` | **假**（原文已写两处「且」） | **撤销，不修**（见 `spec-review-report.md` §9.1） |
| `R2-6` | **真** | `specs` R-6 的「不动码表」判据改为按**表头行文本 ＋ 表体行形态**，去行号 |
| `R2-7` | **真** | 修 `spec-review-report.r1.md` 两处「已闭环 19」→ **17**（`30 − 消解 11 − 挂账 2`） |
| `R2-8` | **假**（「实测」未承诺机检） | **撤销，不修**（`batch_status` 透传后人读即可数） |
| `R2-9` | **真（极低）** | `design.md` 去「`:278` 附近」的「附近」二字 |

### 2026-12-12 四条裁决的落点

| 裁决 | 落点 |
|---|---|
| 开实装批 | 四件套已按裁决收口为 7 Requirement / 22 Scenario，可直接作实装批的判据源 |
| 全修 7 条 | 见上表；`R2-5` / `R2-8` 经 N11 核实为假需求，改为撤销 |
| `R2-3` 收窄承诺 | D6 的「可见性边界（v3 收窄）」段 ＋ `specs` R-5 同段 ＋ OPEN-5 |
| `Blocked-by` 不补 | `tasks.md` 增「时序声明」段：openspec 的 `tasks.md` 无 DAG 字段（`config.yaml` 与 `schemas/` 对 `blocked_by\|depends_on\|dag` 零命中），时序由实装批的 `wave_plan.deps` 表达 |
| OPEN-3 并入 | D7 ＋ `specs` R-7（audit 层读 `scope.writes`，告警级、不产拒码） |

## 开放问题（TG-21）

| ID | 问题 | 负责人 | 截止 | 不解决的后果 |
|---|---|---|---|---|
| OPEN-1 | `P-1` 缺一手失败场景读数（价值论证只有机制性推理） | Leader | 实装批开工前 | 若实装后无人使用，无法区分「设计不够」与「价值本来就不存在」 |
| OPEN-2 | `test/` 与 `scripts/dev/` 均 `git ls-files` ⇒ **0 件**（`.gitignore:89`）；`npm test` 入口 `scripts/dev/test-chain.mjs` 不在库 ⇒ 本文件与本 change 的验收判据**只承诺本机可复跑**，不承诺干净克隆可复跑 | Leader | 不在本 change | 测试面在版本控制上不可审计；本条为**既有政策**，本 change 只登记不处置 |
| OPEN-3 | 「无门」的声明面是否需要 audit 层消费约定（读 `scope` 做越界核对） | Leader | 实装批开工前 | 无消费约定 ⇒ AS-1 的失效概率上升 |
| OPEN-4 | 档①/② 的残留边界：作者若写 `a/b`（无尾斜杠）表达目录，会按精确文件处理 ⇒ 在 `a/b/c.js` 上不命中。判定必须纯语法、不做 IO 探测，故只能靠「目录带尾斜杠」的写作约定规避 | Leader | 实装批开工前 | 该形态的写域声明会按字面理解、不命中子项（不静默改语义，但不告警） |
| OPEN-5 | `WARN_INTENT_SCOPE_DROPPED` 的事后可见性：当前只在当次 `wave_plan` 返回体内可见（不落盘、不发事件）。要让其事后可查，须在「新增顶层任务键（进 IMM-3 比较面，须恒写缺省 `null`）」与「新增事件类型（动 `EVT.*` 与登记面）」之间二选一 | Leader | 实装批开工后按实际使用反馈定 | 丢条提示若长期无人读 ⇒ 写域声明被静默削弱的可能性上升 |

## 事实锚清单（逐处读源核验）

| 锚 | 读数 |
|---|---|
| `lib/state/store/handoff.js:81` | `function recordHandoff(sessionId, batchId, { from, to, artifacts, assertions, officialTaskId = null, overwrite = false, caller = null } = {}) {`（**无** `scope`/`intent`） |
| `lib/wave-plan.js:1197` | `export function buildWavePlan({ batchId, tasks, concurrency = 5, team, assembly, smoke = false, handoffGate = undefined, hostRoster = [] }) {` |
| `lib/wave-plan.js:1418` | `layer: t.layer ?? null,`（逐键投影段起点之一） |
| `lib/wave-plan.js:1421/1424/1425` | `consume: Array.isArray(t.consume) ? [...t.consume] : null,` / `produce: …` / `outputs: …`（数组缺省 `null` 约定） |
| `lib/wave-plan.js:1455-1458` | IMM-2/3 兼容注释（恒写 `null` 的机理说明） |
| `lib/wave-plan.js:1460-1466` | `context: (() => { … })(),`（归一化零 throw 的既有范例） |
| `lib/wave-plan.js:1471` | **注释行**：`//   ② 计算 \`sha256(canonicalJSON({id,layer,role,deps,produce,outputs,cmd}))\` 前 16 hex` |
| `lib/wave-plan.js:1475` | `sig: (ownerDecl ? sigOf(t) : null) ?? computeTaskSig({` |
| `lib/state/store.js:337/343/351/353` | `assertWavePlanImmutable` / `same()` / `SKIP_FIELDS`（4 名）/ IMM-1 |
| `lib/state/store.js:359/361` | `for (const k of new Set([...Object.keys(p), ...Object.keys(n)]))` / `if (!same(p[k], n[k])) reject(…)` —— **顶层键整值比较**（D3 的机理依据） |
| `lib/state/store.js:442` | `commitBatch`（不动面） |
| `lib/state/gates.js:423` | 单行导出面（19 键，`presenceJudge` 为简写、定义在 `:185`）—— 本 change **不动** |
| `lib/state/gates/plan-contract.js:24/28-29/30-31` | `checkPlanContract` / 非 plan 层早退 / `smokeOf` 豁免 |
| `lib/tools/query-tools.js:216` | `… wavePlan: wavePlanOf(b, viewApplied), …`（`batch_status` 透传） |
| `lib/tools/query-tools.js:323-324` | `text = composeWorkerPrompt(taskpackInputOf({…}))`（**正文 ≠ fields**） |
| `lib/tools/query-tools.js:340-355` | `fields` 恰 13 键（`cmd`/`consume`/`produce`/`outputs`/`hasCheckpoints`/`checkpoints`/`hasSubtasks`/`subtasks`/`context`/`preflight`/`resume`/`targets`/`singleArtifactWrite`） |
| `lib/engine/dispatch-taskpack.js:89-116` | `taskpackInputOf` 固定键映射（含 `:105` `preflight`、`:106` `context`；**无** `intent`/`scope`） |
| `lib/engine/dispatch-taskpack.js:242-248` | `## 项目上下文` 渲染段（`context` 之所以成员可见的原因） |
| `lib/tools/wave-plan-tools.js:29-31/37` | `WARN_EVENT_OF = { GATE_COMPLETE_OUTCOMES_EMPTY: … }` / `WARN_SILENT_CODES = new Set(['WARN_ROSTER_UNKNOWN','WARN_SEAT_LAYER_COLLISION'])` |
| `lib/tools/wave-plan-tools.js:152-155` | `for (const w of plan.warnings ?? []) { if (WARN_SILENT_CODES.has(w.code)) continue; store.appendEvent(…, WARN_EVENT_OF[w.code] ?? EVT.EVT_GATE_ROLE_INVALID, …) }` |
| `lib/tools/wave-plan-tools.js:45` | `tasks` 描述串（逐键枚举）；`:47` 返回 schema 含 `warnings` |
| `presets/punky-preset/references/discipline.md:1167` | `## 附录 A 门禁码表（码 → 触发条件 → 处置锚点）`（**真表体存在**） |
| `presets/punky-preset/references/discipline.md:1171`、`:1181` | 归口纪律（新增码/事件必须同批写入本表、档位只许收紧） |
| `presets/punky-preset/references/discipline.md:1182` | **C-6 拒码面红线**：不新造 `GATE_*` 拒码，唯一例外 `GATE_BATCH_TERMINAL` |
| `presets/punky-preset/references/discipline.md:1215` | 码表内 `GATE_HANDOFF_MISSING` 行（证明表体为真） |
| `packages/dsh-punky-swarm/README.md:47` | SpecLang vendor ＋ recommend 语义 |
| `openspec/changes/engineering-hardening-20261205/proposal.md:15-16` | 「变更没有门」＋「没有强制点，规范就退化为建议」 |
| `~/.agents/skills/speclang/speclang-waterfall/assets/MECHANICAL_RULES.md:13/32/90/105` | MC-1 / `reuse_and_boundary` / `impacted_files` / MC-8 |
| `.gitignore:89` | `/packages/dsh-punky-swarm/test/`；实测 `git ls-files packages/dsh-punky-swarm/test` ⇒ 0、`…/scripts/dev` ⇒ 0 |

## 影响面（impacted_files）

- `created[]`：`packages/dsh-punky-swarm/test/plan-intent-scope.test.js`（**1 件**；无模块文件，见 D5）。
  ⚠ 该路径受 `.gitignore:89` 影响 ⇒ 落盘后不入库（OPEN-2 已登记，不在本 change 处置）。
- `modified[]`（下批实装时才生效）：
  - `packages/dsh-punky-swarm/lib/wave-plan.js` —— 归一化函数 ＋ 任务投影加两键；
  - `packages/dsh-punky-swarm/lib/engine/dispatch-taskpack.js` —— `taskpackInputOf` 加两键 ＋ 渲染 `## 意图与写域` 块（D4 ②③）；
  - `packages/dsh-punky-swarm/lib/tools/query-tools.js` —— `taskpack_for.fields` 加两键（D4 ④）；
  - `packages/dsh-punky-swarm/lib/tools/wave-plan-tools.js` —— `tasks` 描述串同步（D4 ⑤）＋ `WARN_SILENT_CODES` 登记（D6）；
  - `packages/dsh-punky-swarm/presets/punky-preset/references/discipline.md` —— 字段说明（**不新增码、不动附录 A 码表**）；
  - `packages/dsh-punky-swarm/presets/punky-preset/references/layers/audit.md` —— 增 audit 层读 `scope.writes` 做越界核对的一节（D7 / R-7，告警级）；
  - `packages/dsh-punky-swarm/README.md` —— 文档表指针。
- `reportOnlyModified[]`（只报不拦）：无。
