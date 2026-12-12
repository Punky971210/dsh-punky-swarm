# plan-intent-scope Specification

## Purpose
为 `wave_plan` 的任务元素补一个**事前意图载体**：把「这条 lane 打算写哪些文件、为了什么」在建批期落盘，
按四档规则归一化成可读、可比的形态，并让它在**成员实际读到的任务包正文**与结构化读面同时可见，使写域边界与目标此后有结构化出处；
同时约定 audit 层如何消费该写域声明做越界核对。本能力**不产生任何门禁后果** —— 它只增加声明与读数，不改任何门的判定面。

## Requirements

### Requirement: 任务声明字段与缺省值（R-1）

`wave_plan` 的每条 task SHALL 支持两个可选声明字段 `intent`（`string \| null`）与
`scope`（`{ writes: string[], reads: string[] \| null } \| null`），并在建批期归一化后**恒写**进 `wavePlan.tasks[*]`。

缺省值 SHALL 为：`intent` = `null`；`scope` = `null`（**整体**，SHALL NOT 为 `{writes: [], reads: null}`）；
`scope.reads` = `null`（SHALL NOT 为 `[]`）。`writes` 缺失 / 为空 / 全部条目被丢弃 ⇒ `scope` **整体为 `null`**。
SHALL NOT 令 `undefined` 落盘。

#### Scenario: 正例 —— 两字段落盘

- **WHEN** `wave_plan` 入参中某 task 带 `intent: "  补 schema 常量  "` 与 `scope.writes: ["a/b/"]`
- **THEN** 落盘的该 task SHALL 为 `intent: "补 schema 常量"`（已 `trim`）与 `scope.writes: ["a/b/**"]`
- **AND** 该 task SHALL 含 `scope.reads: null`（键在场、值为 `null`）

#### Scenario: 存量批兼容 —— `scope` 整体必须是 `null`

- **WHEN** 一条**存量批**的任务（盘上无 `scope` 键）被重归一化，且入参未给出有效 `writes`
- **THEN** 归一化结果 SHALL 为 `scope: null`
- **AND** `assertWavePlanImmutable` 的顶层键整值比较（`lib/state/store.js:359`／`:361` 对 `scope` 整值做
  `JSON.stringify(a ?? null)`）SHALL 得 `"null" === "null"` ⇒ **不触发** `IMM-3`（未派发 lane）；
  已派发 lane（`owner` 非空）同形比较对应的拒码是 **`IMM-2`**，不是 `IMM-3`（见 `store.js` 的 `reject(dispatched ? 'IMM-2' : 'IMM-3')`）
- **AND** 反例对照：若归一化对该任务写出**任何非 `null` 的 `scope`**（即使 `{writes: [], reads: null}`），比较 SHALL 得
  `"{…}" !== "null"` ⇒ **拒 `IMM-3`**。本 Scenario 守的是 `scope` 这一层的「无键 ⇒ null」，与 `reads` 的取值无关

#### Scenario: 零长降级

- **WHEN** 入参为 `intent: ""` 且 `scope.writes: []`
- **THEN** 落盘 SHALL 为 `intent: null` 且 `scope: null`
- **AND** SHALL NOT 出现 `scope: {writes: [], reads: null}` 这类「空但非 null」形态

#### Scenario: `reads` 全被丢弃

- **WHEN** `scope.writes: ["a/b/"]` 且 `scope.reads: ["a/*.js"]`（`reads` 唯一一条落入档④丢弃）
- **THEN** 落盘 SHALL 为 `scope: {writes: ["a/b/**"], reads: null}`
- **AND** SHALL NOT 为 `reads: []`

### Requirement: 四档路径归一化与段边界匹配（R-2）

`scope.writes[i]` 与 `scope.reads[i]` 的每条 SHALL 按**四档**归一化（在**正斜杠**路径上判定），
档位细则见 Scenario「四档判定细则」。归一化 SHALL 零 `throw`：形态非法只降级或丢弃，SHALL NOT 拒建批、SHALL NOT 打任何门禁码；
且 SHALL 去重并保序（SHALL NOT 排序）。

**目录必须由尾斜杠显式声明**：SHALL NOT 依据「basename 是否像扩展名」推断目录 —— 该类推断无法区分
`.github`（目录）与 `.gitignore`（文件），会把其中一类**静默反向处置**。

#### Scenario: 四档判定细则

- **WHEN** 条目分别形如下列各档
  - ① 精确文件：**不以 `/` 结尾**，且不含 `*`
  - ② 目录递归：**以 `/` 结尾**（如 `a/b/`、`.github/`）；判定前 SHALL 先做**连续斜杠折叠**（`a/b//` ⇒ `a/b/`、`a//b/` ⇒ `a/b/`）
  - ③ 显式通配：以 `/**` 结尾，且**剥离该尾缀后不含 `*`**（`a/**`、`a/b/**` 属此档；`a/**/**` 剥离后仍含 `**` ⇒ 归 ④）
  - ④ 丢弃：含单星 `*`（非 `**`）／ 含 `**` 但**不以 `/**` 结尾**（中段或尾段后又跟段，如 `a/**/b`、`a/b/**/x`）／ 绝对路径（`/` 开头或盘符 `\w:`）／ 含 `..` 路径段／ 含反斜杠 `\`／ `trim` 后空
- **THEN** ①②③④ SHALL 分别得到「原样保留」「去尾斜杠后补 `/**`」「原样保留」「丢弃并计入 `dropped`」
- **AND** 匹配语义 SHALL 为段边界敏感：档②③ 产出的 `x/**` 模式按「**逐段相等**前缀比较」判定（SHALL NOT 使用 `startsWith`）；
  档① 的精确文件条目按**整串全等**比较（SHALL NOT 做前缀扩展）

#### Scenario: 四档正例（含 dotfile 与点开头目录）

- **WHEN** `writes` 分别为 `["a/b/c.js"]`、`["a/b/"]`、`[".github/"]`、`[".gitignore"]`、`["a/b/**"]`
- **THEN** 落盘 SHALL 分别为 `["a/b/c.js"]`、`["a/b/**"]`、`[".github/**"]`、`[".gitignore"]`、`["a/b/**"]`
- **AND** `.gitignore`（点开头的**文件**）SHALL **保持为精确文件**，SHALL NOT 被补成 `.gitignore/**` ——
  后者会匹配任何以 `.gitignore` 为目录名的路径（实际不存在）⇒ 写域声明静默永不命中

#### Scenario: 连续斜杠折叠（禁止产出永不命中的模式）

- **WHEN** `writes: ["a/b//", "a//b/"]`
- **THEN** 两条 SHALL 均归一为 `["a/b/**"]`（去重后保序，只留一条）
- **AND** SHALL NOT 产出 `a/b//**` 一类模式 —— 其段数组中间多一个空段（`['a','b','','**']`）⇒
  按逐段比较对正常路径（如 `a/b/c.js`）**永不命中**，且它不属档④ ⇒ **不告警**，与「dotfile 被补成 `x/**`」同一失败类
- **AND** 折叠 SHALL NOT 放过逃逸条目：`["//abs/x"]` 折叠后为 `/abs/x`，仍按档④ 「绝对路径」丢弃

#### Scenario: 档④ 丢弃面（含逃逸与跨平台）

- **WHEN** `writes: ["/abs/path", "../up", "a/*.js", "a\\b", "  "]`
- **THEN** 五条 SHALL 全部被丢弃，`dropped` 计数 SHALL 为 **5**，且 `scope` SHALL 降级为 `null`
- **AND** SHALL NOT 保留任何绝对路径、含 `..` 段的条目或含反斜杠的条目

#### Scenario: 中段 / 尾段混合 `**` 归档④

- **WHEN** `writes: ["a/**/b", "a/b/**/x"]`
- **THEN** 两条 SHALL 均被丢弃（计入 `dropped`）、`scope` SHALL 降级为 `null`
- **AND** 判据 SHALL 只看「是否以 `/**` 结尾」这一条语法 —— SHALL NOT 尝试解析中段通配语义

#### Scenario: 段边界反例（不得误判为前缀命中）

- **WHEN** 判定目标 `a/bz/c.js` 是否落在模式 `a/b/**` 的写域内
- **THEN** SHALL 判为**不在**（尽管 `"a/b"` 是 `"a/bz/c.js"` 的字符串前缀）
- **AND** 对照组：目标 `a/b/c/d.js` SHALL 判为**在**

#### Scenario: 档① 按全等、不按前缀

- **WHEN** 写域含精确文件条目 `a/b/c.js`，判定目标为 `a/b/c.js.bak`
- **THEN** SHALL 判为**不在**（全等比较；SHALL NOT 因字符串前缀而命中）

### Requirement: 成员任务包正文可见（R-3）

`intent` 与 `scope.writes` SHALL 在下列三处读面可读，**缺一即视为未满足本 Requirement**：
① 任务包正文（成员实际读到的文本，含 `## 意图与写域` 段）；② `taskpack_for` 返回体 `fields` 的两个新键；
③ `batch_status` 单批返回的 `wavePlan[*].tasks[*]`（透传，无需新增代码）。

`scope.reads` 的承诺面**比上面窄一档**：仅 ② `fields` 与落盘值可见，**任务包正文不渲染**（引擎内无消费方，扩面会引入无读者的新读面）。
`gate_status` 不在承诺面内；三处的实现落点与预算约束见各自 Scenario。

#### Scenario: 成员正文可见（主判据）

- **WHEN** 对一条声明了 `intent` 与 `scope` 的 lane 调用 `taskpack_for`
- **THEN** 返回体 `text` SHALL 含 `## 意图与写域` 段，且段内 SHALL 出现落盘的 `intent` 原文与 `scope.writes` 的归一化条目
- **AND** 反例对照：只改 `fields` 而不改渲染链时，`text` SHALL **不含**该段（该反例 SHALL 作为一条断言存在，防止落点回退）

#### Scenario: 新段受 per-item 预算约束（防挤占）

- **WHEN** 某 lane 的 `scope.writes` 条目总字节数远超注入预算的 `perItemBytes`
- **THEN** `## 意图与写域` 段 SHALL 按 `applyInjectionBudget({ surface: 'taskpack.intentScope', kind: 'perItem' })` 截断，
  并带 `…[omitted NB @ taskpack.intentScope]` 标记
- **AND** 反例对照：若该段**不过** per-item 预算，它 SHALL 只受末段 total 上限约束 ⇒ 可挤占 `cmd`／`context`／`preflight`
  等既有段的配额（即「本段超长导致成员看到的开工指令被截断」）

#### Scenario: 结构化读面可见

- **WHEN** 同一次调用取 `fields`
- **THEN** `fields.intent` SHALL 逐字等于落盘值，`fields.scope` SHALL 为归一化后的对象或 `null`
- **AND** 既有 `fields` 键（`cmd` / `consume` / `produce` / `outputs` / `context` / `preflight` / `resume` / `targets` /
  `singleArtifactWrite` / `hasCheckpoints` / `checkpoints` / `hasSubtasks` / `subtasks`）SHALL 全部仍在场且语义不变（键只增不改）

#### Scenario: `batch_status` 自动可见（对照组，证明未改也能读）

- **WHEN** 该改动的 `git diff --stat -- lib/tools/query-tools.js` 只含 `fields` 一处（未动 `batch_status` 分支）
- **THEN** `batch_status` 的单批 `wavePlan` 中 SHALL 仍能看到 `intent` / `scope`
- **AND** 该读数 SHALL 被读作「透传生效」，SHALL NOT 被读作「`batch_status` 侧也改了代码」

### Requirement: 零门禁后果（R-4）

本能力 SHALL NOT 新增任何 `GATE_*` 码、SHALL NOT 修改 `lib/state/gates.js` 的导出面（`:423`）、
SHALL NOT 参与 `computeTaskSig` 的输入面、SHALL NOT 改变 `GATE_HANDOFF_MISSING` 的判据。
本 Requirement 只承担**零门禁后果**这一主体；告警行为由 R-5 承担，audit 消费约定由 R-7 承担。

#### Scenario: 导出面与码集零漂移

- **WHEN** 实装该能力后执行 `git diff --stat -- packages/dsh-punky-swarm/lib/state/gates.js`
- **THEN** SHALL 输出为空（无任何改动）
- **AND** `batch_status` 观测到的门码集合 SHALL 与实装前逐字相等

#### Scenario: sig 零漂移

- **WHEN** 对同一 task 分别在「带 `intent`/`scope`」与「不带」两种入参下建批
- **THEN** 两次 `computeTaskSig` 的读数 SHALL **逐字相等**（输入面 `{id,layer,role,deps,produce,outputs,cmd}` 未含新字段）
- **AND** 对一条存量批走读盘重归一化后，其 `sig` SHALL 与归一化前逐字相等

### Requirement: 归一化丢条只告警，且该告警码必须登记（R-5）

归一化丢弃 ≥1 条路径条目时，SHALL 向 `wave_plan` 返回体的 `warnings` 数组推入一条告警，码名 SHALL 为
`WARN_INTENT_SCOPE_DROPPED`，且该码**必须同批**登记进 `lib/tools/wave-plan-tools.js` 的 `WARN_SILENT_CODES` 集合。
建批 SHALL 仍然成功（SHALL NOT 抛错、SHALL NOT 打 `GATE_*` 码）。

**可见性边界（必须明写，不得夸大）**：该告警**只在当次 `wave_plan` 返回体内可见**。
引擎侧不持久化：`buildWavePlan` 只把 `warnings` 作为其返回对象的键（不写进批次文档），
批次文档**不写** `warnings` 键；且该码在 `WARN_SILENT_CODES` 内 ⇒ **不发事件**。
故 SHALL NOT 把本告警描述为「可在事后审计面查到」。

#### Scenario: 丢条只告警、不拒

- **WHEN** 归一化丢弃了 2 条路径条目
- **THEN** `wave_plan` 返回体的 `warnings` SHALL 含一条 `code === 'WARN_INTENT_SCOPE_DROPPED'` 的元素，且 `dropped` 计数为 2
- **AND** 建批 SHALL 成功（无抛错、无 `GATE_*` 码）

#### Scenario: 未登记会发错标签事件（反例，必须被断言拦住）

- **WHEN** 该码只做 `warnings.push` 而**未**进 `WARN_SILENT_CODES`
- **THEN** `lib/tools/wave-plan-tools.js:152-155` 的兜底 `WARN_EVENT_OF[w.code] ?? EVT.EVT_GATE_ROLE_INVALID` SHALL 把它落成
  **`gate.role_invalid` 事件**（错标签、污染告警面）
- **AND** 故本 Scenario SHALL 以「事件面无非预期 `gate.role_invalid` 增量」为断言存在

#### Scenario: 不持久化是已知边界，不是缺陷（对照组）

- **WHEN** 建批成功后在批次文档中检索 `WARN_INTENT_SCOPE_DROPPED` 或 `warnings` 键
- **THEN** SHALL 检索不到（`lib/state/store/*.js` 无该键）
- **AND** 该读数 SHALL 被读作「R-5 的作用域就是当次返回体」，SHALL NOT 被读作「告警丢失 bug」

### Requirement: 开发者面文档同步（R-6）

新增的两个字段是 **developer-facing 交付面**（`wave_plan` 工具签名的一部分），故下列三处文档 SHALL 同批同步：

1. `lib/tools/wave-plan-tools.js` 的 `tasks` 描述串（该串**逐键枚举**现有字段，`:45`）；
2. `packages/dsh-punky-swarm/README.md` 的文档表（加一行指针）；
3. `presets/punky-preset/references/discipline.md` 的字段说明（**只加说明；SHALL NOT 动附录 A 码表、SHALL NOT 新增码**）。

#### Scenario: 工具签名枚举了新增字段名（定序双字段，不得用下界断言）

- **WHEN** 读 `lib/tools/wave-plan-tools.js` 的 `tasks` 描述串所在行
- **THEN** 该行 SHALL **同时**出现 `intent` 与 `scope` 两个字段名（两者在同一行、顺序不限，各计一次）
- **AND** 判据 SHALL NOT 用 `grep -c 'intent\|scope' 文件 ≥ 1` 这类**下界断言** —— 实测该文件在改动前对
  `intent\|scope` 已命中 **1** 次（`assign_check({ … scope:"full" })` 示例串），下界断言恒真、任何实现都过
- **AND** 因此判据 SHALL 锚定在 `tasks` 描述串的**所在行**（而非整文件计数），或给出「改动前 / 改动后」两列读数
- **AND** 本 Scenario **只承诺字段名在场**：描述串声称的四档语义是否与 `normalizeScopeEntry` 的判序一致，
  属**文档面**，靠代码评审人工核对，不设机械断言（同名 Scenario 曾因自称「自述与能力一致」而被误读为覆盖了语义一致性）

#### Scenario: 不动码表（按文本，不按行号）

- **WHEN** 检查该改动的 diff 是否触及 `discipline.md` 的附录 A 门禁码表
- **THEN** `git diff -U0 -- presets/punky-preset/references/discipline.md` 的增删行 SHALL **不含**
  `## 附录 A 门禁码表` 这一表头行本身，也 SHALL 不含以 `| ` 开头且含 `GATE_` 的码表表体行
- **AND** 判据 SHALL NOT 使用行号（`1167` 之类）—— 仓内约定「禁按行号引用，行号会随追加而漂」，
  本 change 自身亦在 `design.md` 援引该约定

### Requirement: audit 层消费写域声明做越界核对（R-7）

audit 层纪律文件（`presets/punky-preset/references/layers/audit.md`）SHALL 增加一节，规定 audit lane 在核对验收时
**读取本 lane 与其入边的 `scope.writes`**，并对「实际改动的文件是否落在声明写域内」给出核对结论。

该约定 SHALL 为**告警级**：写域越界 **SHALL NOT** 产生 `GATE_*` 拒码、SHALL NOT 阻断结算（承 R-4 的零门禁后果）；
结论 SHALL 落在 audit 产物的 gap-list 或报告正文中，`blocking` / `followup` 由 audit 自行判。

#### Scenario: audit 有写域读端

- **WHEN** 检索 `presets/punky-preset/references/layers/audit.md`
- **THEN** SHALL 至少命中 1 处对 `scope.writes` 的引用，且该处 SHALL 说明「越界只出结论、不拒结算」
- **AND** 反例对照：实装前该文件对 `scope` 的命中数为 **0**（本轮实测）—— 实装后的命中数 SHALL ≥1，故该判据可转红

#### Scenario: 越界不产生拒码

- **WHEN** audit 判定某 lane 的实际改动超出其 `scope.writes`
- **THEN** SHALL NOT 出现任何新增 `GATE_*` 码（`git diff --stat -- lib/state/gates.js` 仍为空）
- **AND** 该结论 SHALL 可在 audit 产物中读到（gap-list 或报告正文）
