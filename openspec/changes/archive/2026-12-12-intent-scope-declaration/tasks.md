# Tasks · plan 层 intent / scope 声明面

> 每条标 Requirement ID（与 `specs/plan-intent-scope/spec.md` 的 R-1..R-7 双向追溯，**无幽灵任务**）。
> 状态口径：本 change **本轮不实装**，故全部任务为**待实装**（`[ ]`）；勾选由**实装批**完成并回填读数，不在本批勾。

## 0. 时序声明（为什么本文件不写 `Blocked-by`）

openspec 的 `tasks.md` **没有 DAG 字段** —— `openspec/config.yaml` 与 `openspec/schemas/` 对
`blocked_by`／`depends_on`／`dag` **零命中**（2026-12-12 实测）；它是 checklist，不是依赖图。

**时序由实装批的 `wave_plan.deps` 表达**（`wave_plan` 的职责原文即「把任务按 DAG 依赖分层为 waves」，
见 `lib/tools/wave-plan-tools.js:44`）。实装批建批时须据此声明以下两条**硬前置**：

| 硬前置 | 原因 |
|---|---|
| `§2.1（任务投影）→ §2.2/2.3/2.4（三读端）` | 投影未落 ⇒ 字段根本不进 `wavePlan`，三个读端读到的是 `undefined` ⇒ **静默空转** |
| `§1.4（段边界匹配工具）→ §4.4/4.5（匹配与 dotfile 判据）` | 匹配函数不在 ⇒ 那两条验收无从执行 |

> 其余任务可按「§1 归一化 → §2 落盘与读端 → §3 告警与文档」的自然顺序串行或并行，无额外硬边。

## 1. 字段与归一化（R-1 / R-2）

- [ ] 1.1 【R-1】在 `lib/wave-plan.js` 的建批归一化段新增局部函数 `normalizeIntentScope(task)`，返回 `{ intent, scope, dropped }`；
      `intent` 走 `trim()` 后空/非字符串 ⇒ `null`，**恒写 `null`**
- [ ] 1.2 【R-1】`scope` 归一化：`writes` 去空 / 去重 / 保序；`reads` 同法且缺省写 **`null`（禁 `[]`）**、全丢时也为 `null`；
      `writes` 缺失或为空或全丢 ⇒ **`scope` 整体为 `null`**（不得落 `{writes: [], reads: null}`）
- [ ] 1.3 【R-2】四档路径归一化：① 不以 `/` 结尾且不含 `*` ⇒ 精确文件；② **以 `/` 结尾** ⇒ 去尾斜杠后补 `/**`；
      ③ 以 `/**` 结尾 ⇒ 原样；④ 单星 / 绝对路径 / `..` / 反斜杠 / 空串 ⇒ 丢弃并计入 `dropped`。**零 `throw`**
- [ ] 1.4 【R-2】段边界匹配工具函数：把 `x/**` 模式**去掉 `/**` 尾缀**后 `split('/')` 得段数组，与目标 path 的段数组做**逐段相等**前缀比较；
      **禁用 `String.prototype.startsWith`**；档① 精确文件条目按**整串全等**比较
- [ ] 1.5 【R-4】`computeTaskSig` 调用点（`lib/wave-plan.js:1475`）**不动**，并在 1.1 的函数注释里写明「不进 `sig`」的理由

## 2. 落盘与三读端（R-1 / R-3）

- [ ] 2.1 【R-1】`buildWavePlan` 的任务**逐键投影段**（`lib/wave-plan.js:1418` 起）新增 `intent:` 与 `scope:` 两键
      — **漏改即静默丢弃**（该段是白名单，非 `{...t}` 透传）
- [ ] 2.2 【R-3】`taskpackInputOf`（`lib/engine/dispatch-taskpack.js:89-116`）的入参映射新增 `intent` / `scope` 两键
- [ ] 2.3 【R-3】`composeWorkerPrompt` 渲染段新增 `## 意图与写域` 块（仅当两字段至少一个非空时渲染；位置在 `## 项目上下文` 之前），
      **且须过** `applyInjectionBudget({ surface: 'taskpack.intentScope', kind: 'perItem' })`
      — 不过预算 ⇒ 该段只受末段 total 上限约束，会挤占 `cmd`/`context`/`preflight` 配额
- [ ] 2.4 【R-3】`taskpack_for` 的 `fields`（`lib/tools/query-tools.js:340-355`）新增 `intent` 与 `scope` 两键；
      **不改** `batch_status` 分支（已实测 `:216` 透传）

## 3. 告警、文档与 audit 消费（R-5 / R-6 / R-7）

- [ ] 3.1 【R-5】`dropped > 0` 时向 `warnings` 推入 `{ code: 'WARN_INTENT_SCOPE_DROPPED', dropped, total }`
- [ ] 3.2 【R-5】同批把 `WARN_INTENT_SCOPE_DROPPED` 登记进 `lib/tools/wave-plan-tools.js:37` 的 `WARN_SILENT_CODES`
      — **漏登记会落成错标签的 `gate.role_invalid` 事件**（`:152-155` 的兜底，`:34-36` 注释已警告同类坑）
- [ ] 3.3 【R-6】`lib/tools/wave-plan-tools.js:45` 的 `tasks` 描述串同步两个新字段
- [ ] 3.4 【R-6】`packages/dsh-punky-swarm/README.md` 文档表加一行指针
- [ ] 3.5 【R-6】`presets/punky-preset/references/discipline.md` 补字段说明（**只加说明、不动附录 A 码表、不新增码**）
- [ ] 3.6 【R-7】`presets/punky-preset/references/layers/audit.md` 增一节：audit lane 读本 lane 与入边的 `scope.writes` 做越界核对，
      **只出结论（gap-list / 报告正文），不打 `GATE_*` 码、不阻结算**

## 4. 验收（每条给命令原文 ＋ 期望读数 ＋ 对照组）

- [ ] 4.1 【R-1】归一化正例：`writes: ["a/b/"]` ⇒ 落盘 `["a/b/**"]` 且 `reads: null`（键在场、值为 `null`）
- [ ] 4.2 【R-1】**存量批兼容**：对一条无 `intent`/`scope` 的存量任务重归一化 ⇒ 落盘 `scope: null`；
      `assertWavePlanImmutable` 不触发 `IMM-3`；`sig` 与归一化前逐字相等。
      **反例对照**：人为让归一化对同一任务写出非 `null` 的 `scope` ⇒ 必须**拒 `IMM-3`**（证明判据非空转）
- [ ] 4.3 【R-2】丢弃面：`writes: ["/abs/path", "../up", "a/*.js", "a\\b", "  "]` ⇒ 5 条全丢、`dropped = 5`、`scope = null`
- [ ] 4.4 【R-2】段边界反例：模式 `a/b/**` 对目标 `a/bz/c.js` ⇒ **不命中**；对照 `a/b/c/d.js` ⇒ **命中**；
      档① 全等：条目 `a/b/c.js` 对目标 `a/b/c.js.bak` ⇒ **不命中**
- [ ] 4.5 【R-2】**dotfile / 点开头目录对照**：`writes: [".gitignore"]` ⇒ 落盘 `[".gitignore"]`（**不得**补 `/**`）；
      `writes: [".github/"]` ⇒ 落盘 `[".github/**"]`
- [ ] 4.6 【R-1】`reads` 全丢：`writes: ["a/b/"]` ＋ `reads: ["a/*.js"]` ⇒ `{writes: ["a/b/**"], reads: null}`
- [ ] 4.7 【R-3】**正文可见**（主判据）：`taskpack_for(...).text` 含 `## 意图与写域` 段且出现落盘的 `intent` 原文；
      **反例对照**：只改 `fields` 不改渲染链时 `text` 不含该段 —— 该反例须作为一条断言存在
- [ ] 4.8 【R-3】新段受 per-item 预算约束：构造超长 `scope.writes` ⇒ 该段带 `…[omitted NB @ taskpack.intentScope]` 标记；
      **反例对照**：不过预算时该段无独立 `surface` 记录，只受 total 上限约束
- [ ] 4.9 【R-3】`fields` 两键逐字等于落盘值；既有 13 键全在场（键只增不改）
- [ ] 4.10 【R-3】`batch_status` 单批 `wavePlan` 可见两字段，且 `git diff --stat -- lib/tools/query-tools.js` 只含 `fields` 一处
- [ ] 4.11 【R-4】`git diff --stat -- packages/dsh-punky-swarm/lib/state/gates.js` ⇒ **空输出**；观测到的门码集合与实装前逐字相等
- [ ] 4.12 【R-5】丢条时 `warnings` 含 `code === 'WARN_INTENT_SCOPE_DROPPED'`；建批成功；
      **断言**：事件面无「非预期 `gate.role_invalid` 增量」（证明 3.2 的登记生效）
- [ ] 4.13 【R-5】对照组（已知边界）：建批成功后在批次文档检索 `WARN_INTENT_SCOPE_DROPPED` ⇒ **检索不到**；
      该读数读作「R-5 的作用域就是当次返回体」，不读作告警丢失
- [ ] 4.14 【R-6】**定序双字段（禁下界断言）**：`tasks` 描述串**所在行**须同时出现 `intent` 与 `scope`；
      反例：不得用 `grep -c 'intent\|scope' 文件 ≥ 1` —— 该文件改动前对 `intent\|scope` 已命中 **1** 次（`:85` 的 `scope:"full"` 示例串）
- [ ] 4.15 【R-6】`discipline.md` 的 diff 增删行不含 `## 附录 A 门禁码表` 表头行、也不含以 `| ` 开头且含 `GATE_` 的表体行（**按文本判，禁行号**）
- [ ] 4.16 【R-7】`layers/audit.md` 对 `scope.writes` 命中 ≥1；反例对照：实装前该文件对 `scope` 命中数为 **0**（本轮实测）
- [ ] 4.17 【R-7】audit 判定写域越界 ⇒ 无任何新增 `GATE_*` 码（`gates.js` diff 仍空），且结论可在 audit 产物中读到
- [ ] 4.18 【R-1..R-7】`node --test test/plan-intent-scope.test.js` ⇒ `fail 0`；反例对照组须至少一条**期望转红**的断言
- [ ] 4.19 【R-1..R-7】提交后复跑 `npm test` ⇒ `READOUT` 的 `newRed: []` 且 `exitCode: 0`

> ⚠ **验收复跑的边界（如实登记，不粉饰）**：`packages/dsh-punky-swarm/test/` 与 `scripts/dev/` 实测 `git ls-files` ⇒ **0 件**
> （`.gitignore:89`），`npm test` 的入口 `scripts/dev/test-chain.mjs` 不在库 ⇒ **4.18 / 4.19 只承诺「本机可复跑」，
> 不承诺干净克隆可复跑**。此为既有政策（`design.md` OPEN-2），本 change 只登记、不处置。

## 5. 显式排除（不在本 change 做）

- [ ] 5.1 【不建门】不新增 `GATE_SCOPE_OVERLAP`（且它撞 `discipline.md:1182` 的 C-6 红线）、不扩 `GATE_PLAN_CONTRACT` —— 2026-12-12 用户裁决，见 `design.md` D1
- [ ] 5.2 【不做依赖分级】不做 `softDeps`、不改 `deps` 语义、不让任何边绕过 `GATE_HANDOFF_MISSING` —— 同日裁决
- [ ] 5.3 【不改 IMM】不扩例外集（`SKIP_FIELDS` 保持 4 名）
- [ ] 5.4 【不做跨批账本】声明只在批内可读
- [ ] 5.5 【不新建模块】归一化器留在 `lib/wave-plan.js` 内（`design.md` D5）
- [ ] 5.6 【不持久化丢条告警】不加顶层任务键、不加事件类型 ⇒ 告警仅当次返回体可见（`design.md` D6 / OPEN-5）
- [ ] 5.7 【不写 `Blocked-by`】openspec tasks 无 DAG 字段，时序由实装批 `wave_plan.deps` 表达（见 §0）
