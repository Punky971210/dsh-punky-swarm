# 代码评审报告 · intent-scope-declaration 实现面

> **阶段**：sdflow-code-review（阶段三 · 每次全跑 · 独立冷视角）
> **批次**：`sdflow-review-intent-scope-20261212d`（会话 `session-473c78bb-ed0a-4b60-9a30-2991471a9184`）
> **被审面**：`git diff 302f7f3..HEAD`（HEAD = `752e582`，分支 `slim/publish-surface-20261207`）⇒ **10 文件 +329 / −7**
> **判据源**：`code-review-base.md`（CR-01..CR-12）＋ `domains/llm.md`（CR-LLM-01/02）＋ 本 change 四件套（R-1..R-7）
> **裁决人**：Leader（a1-verdict · 主 session 强档，按 sdflow Step3 不可委托）

## 0. 执行面与降级声明（先读这一节，否则读数会被误读）

| 项 | 读数 | 含义 |
|---|---|---|
| `SDFLOW_HOST` | **`unknown`**（`resolve-models.sh` stderr：`CLAUDECODE` 与 `CODEX_THREAD_ID` 均未设置） | 未走 skill 的 claude/codex 参数构造路径 |
| 多镜 fan-out | **已实际 fan-out 4 条 lane**（s1/m1/m2/m3 各由引擎自派 fresh worker），不是主 session 单镜自查 | 独立性来源 = fresh context（与 skill 设计同源）；参数面差异：无 model/effort 注入，继承主 session |
| `code outside voice`（跨模型第二意见） | **缺席**（`SDFLOW_VOICE_RUNNER` 为空） | 未跑，不冒充已跑 |
| HR-TG 领域 cross-model | **缺席**（同因）；命中读数 `hit=[TG-27]`（declared `[TG-27,TG-28]`） | TG-27 = 工具 wiring 的声称-接线一致性面 |
| 历史镜 | **按处置表跳过**：`git diff --diff-filter=R -M --name-only` 空、无 ≥200 行既有文件改动 | 降采样，非遗漏 |
| `trivial_shape` | **NOT_EXEMPT**（reason `non-doc-markdown:openspec/.../design.md`） | Step2 照常 fan-out，Step1 与 Step2 并行合规 |
| `metrics.enabled` | **`false`**（`openspec/config.yaml:91`） | 按受控条款，本报告**不落** `lens-metric` 与 `sdflow:ref-check` 结构化锚行 |

**另一项如实登记**：本批共重建 4 次（`…12` / `…12b` / `…12c` / `…12d`），前三次分别因 ① exec lane 缺 `consume` 被 `GATE_ENTRY_MISSING` 拒 ② plan 产物无生产者被拒 ③ `standalone` 声明在与 plan 产物同批时不被接受。**`…12c` 的 s1 worker 在批被 abort 后仍跑完并落产物**（`…12c/plan/scope-audit.md` 27435B），其结论未进入本报告（以 `…12d` 为准）；这是 abort 不终止 worker 的已知行为，记入残余风险而非缺陷。

## 1. Step1 · scope 审计（`s1-scope` · fresh worker）

执行位：`subagent`（引擎自派 worker），产物 `plan/scope-audit.md` 29904B ＋ `plan/scope-audit.json` 16000B。

| 轴 | 判据 | 读数 |
|---|---|---|
| 一 · scope-drift | 10 改动文件逐条比对 proposal「What Changes」＋ `tasks.md` 覆盖 | **SCOPE-CREEP = 0**（`scope-audit.json` 的 `scopeDrift.creep ⇒ []`）；10/10 行有授权锚 |
| 一 · Non-Goals | 七条逐条机检 | `GATE_SCOPE_OVERLAP` 在 `lib/**` 命中 0、`softDeps` 命中 0、`lib/state/**` diff 0 件、`SKIP_FIELDS` 仍 4 名 ⇒ 该不做的都没做 |
| 二 · 完成度五态 | `tasks.md` 41 条（1.1–1.5 / 2.1–2.4 / 3.1–3.6 / 4.1–4.19 / 5.1–5.7） | **DONE 38 / CHANGED 2 / PARTIAL 1 / NOT DONE 0 / UNVERIFIABLE 0**（`scope-audit.json` 的 `stateTotals`，`total=41`） |
| 二 · 五态**判定稳定性** | 同一份 `tasks.md`、同一 diff，三个独立 worker 各判一次 | **三种分布**：a 批 s1 ⇒ 40/1/0、c 批 s1 ⇒ 39/0/2、d 批 s1 ⇒ 38/2/1 |
| 三 · 切片偏离 | `design.md` 有无「切片建议」节 | `design.md:277` 记 `BASE-31` **N/A「无切片建议契约面」** ⇒ **无偏离申报可对账**（合法分支） |

- **CHANGED 2 条**：1.1（`normalizeIntentScope` 多返回 `total`，为 3.1 告警载荷所需）、1.3（档④ 扩「中段 `**` 归④」，依 `spec.md` 档④ 与 `Q-F4` 裁决）。
- **PARTIAL 1 条**：4.12 —— `warnings` 码与计数有断言，但「事件面无 `gate.role_invalid` 增量」以静默集登记（`wave-plan-tools.js:42`）作机制证据，未读事件面本身。
- **五态口径的实现侧依据**：`tasks.md` 全文 41 条仍为 `[ ]`（`tasks.md:4` 自述「勾选由实装批完成并回填，不在本批勾」）⇒ 本审计按 diff 证据判定而非按复选框，这与 spec 的 `## 验收标准` 不冲突。
- **⚠ 五态判定的可重复性缺口（本轮实测，必须登记）**：同一份 `tasks.md` 与同一 diff 交给三个独立 worker，得到三种分布（40/1/0、39/0/2、38/2/1）——差异集中在 1.1（是否算 CHANGED）、4.10/4.12/4.17（是否算 PARTIAL）。三份都判 `NOT DONE = 0` 且 `creep = 0`，**结论方向一致**，但**分布不可重复**。本报告采信 d 批（本批实际派发并结算的那条）的 38/2/1，并把「五态判定缺乏机械锚」记入 §8 残余风险——它不是本 change 的缺陷，是 sdflow 五态协议自身的边界。

## 2. Step2 · 三镜（并行 fan-out，互不消费）

### `m1-base`（base 清单 ＋ LLM delta）

- **verdict = approve**；14 条判据 **11 通过 / 0 违规 / 3 存疑**（存疑 = CR-07 观测面、CR-10 声明面注入、CR-LLM-02 声明-接线一致性）。
- 6 条 SHOULD/FYI ＋ 5 条 dismissed。
- 实测：`node --test test/plan-intent-scope.test.js ⇒ tests 10 / pass 10 / fail 0`；三处变异（删折叠 / 删两行投影 / 删告警登记）全部转红（`exec/m1-base.md:69-71`）。

### `m2-adv-runtime`（运行期爆点）

- **verdict = approve，blocking 0**；五项攻击 A1 部分成立（F-1）、A2/A3/A4/A5 全 refuted。
- 2 条 finding（F-1 low / F-2 info）＋ **7 条观察**（O-1..O-7）。
- 机器门：`node D:/dsh/Punky-multi-agent-engine/packages/dsh-punky-swarm/scripts/dev/m2-runtime-gate.mjs ⇒ 21 PASS / 0 FAIL / exit 0`。
- **门形态修正（Leader 做，须知情）**：原 `gate:` 行是相对路径 `node packages/...`，门在会话 cwd 下找不到脚本 ⇒ `GATE_EXIT_NONZERO`；`cd … &&` 组合被只读守卫黑名单拦（`GATE_EXIT_FORBIDDEN`）；最终改为**绝对路径**，任何 cwd 均可复跑。改的是 gate 指令行，未动任何结论。

### `m3-adv-contract`（契约一致性）

- **verdict = approve，blocking 0**；五项攻击全有结论：三读端对 `intent` 与 `scope.writes` **逐字同值**（refuted 不一致），唯一半真面是 `scope.reads` 只在 fields/落盘可见、正文不渲染。
- 7 条 finding（4 SHOULD ＋ 3 FYI）＋ 5 条 dismissed。
- `findings_ref_check ⇒ pass 7 / fail 0 / uncheckable 0`。

## 3. 机械引用核（主审独立运行，不采信 worker 自报）

| 来源 | 条数 | 读数 |
|---|---|---|
| `exec/m1-base.json` | 6 | `pass 5` ＋ `uncheckable 1`（F-1 走 `evidence_pack`） |
| `exec/m2-adv-runtime.json` | 2 | `pass 2` |
| `exec/m3-adv-contract.json` | 7 | `pass 7` |
| `plan/scope-audit.json` | 7 | 脚本判 **7 × `fail(no-quote-no-evidence)`** |

**对 s1 那 7 条 `fail` 的处置（不机械裁掉，理由登记）**：`fail` 的原因是**字段形态**——`scope-audit.json` 的 finding 用 `anchor`（`文件:行` ＋ `命令 ⇒ 读数` 的复合串）而非脚本要求的 `file`/`line`/`quote` 三元组，不是「引用不实」。主审**手工抽验**三条代表性锚点，全部接地：

- `grep -c "0aa" presets/punky-preset/agent.cordis.yml ⇒ 0`（F-S1 persona 未接线）
- `grep -rn "scopeMatchesPath" lib/ ⇒ 仅 lib/wave-plan.js:764 定义处`（F-S7 零消费者）
- `grep -c "^#### Scenario" .../specs/plan-intent-scope/spec.md ⇒ 24`（F-S4 计数漂移）

⇒ 记 **`uncheckable-schema`**（7 条），不标 `[ref-check]`、不裁掉。**合计：pass 14 / uncheckable 8 / fail 0**（被拒的只有「字段形态」这一层，不是「引用真实性」）。

## 4. Findings · 去重合并后裁决（19 条）

严重度口径：`blocking` 级为「真实运行期错误 / 安全面逃逸 / 数据损坏」；`SHOULD` 为「用户或成员可感知的行为/契约不一致」；`FYI` 为「文档、观测、可维护性」。

| # | 来源镜 | 严重度 | 一句话实质（现象 ⇒ 后果） | 裁决 | critique（裁决理由） |
|---|---|---|---|---|---|
| **C-1** | m2 F-1 | low | `a/**/**` 以 `/**` 结尾、按 `spec.md:61` 档③应「原样保留」，实测被归档④丢弃（`lib/wave-plan.js:700` 剥尾后仍拦 `body.includes('*')`） | **采纳** | 实现取保守丢弃是**对的**——保留会得到含 `**` 段的模式，对真实路径永不命中且不告警，正是 spec 自己在「连续斜杠折叠」Scenario 禁止的失败类。故改 **spec 措辞**（档③ 补「且剥离尾部 `/**` 后不含 `*`」），不改码 |
| **C-2** | m3 F-1 ＋ m1 F-4 | SHOULD | `wave-plan-tools.js:50` 的描述串把档③ `/**` 写入「不以 `/` 结尾 ⇒ 按精确文件」的同一句里，且丢弃枚举漏「含 `**` 但不以 `/**` 结尾」与连续斜杠折叠 | **采纳** | 描述串是作者读的第一手契约：按它写作会写出被静默丢弃的声明（写域悄然变窄）。`discipline.md:1174` 已有正确表述 ⇒ 把描述串对齐到 §0aa，不需要新语义 |
| **C-3** | m1 F-3 | SHOULD | 声明面文本原样拼进成员正文，**换行未隔离**：`intent` 含 `\n## 伪造段` 时该行在正文里成为顶层标题，与引擎注入的 `## 红线`/`## 纪律` 结构上不可区分（探针 P3：正文 `## ` 行 10→11） | **采纳（本批最该修）** | 威胁模型弱于「外部不可信输入」——`intent` 由 Leader 写，但 Leader 常直接转贴用户/外部文本 ⇒ 只需在渲染时折叠/转义换行即可闭合，属低风险高收益 |
| **C-4** | m1 F-5 ＋ s1 F-S1 | SHOULD | `discipline.md:1169` 自称「persona 注入面留一句纪律＋指针」，实测 `grep -c "0aa" presets/punky-preset/agent.cordis.yml ⇒ 0` | **采纳** | 条文承诺了未接线的东西 ⇒ 读者会把 §0aa 读成已有常驻强制。二选一：补 persona 一行指针，或把条文改成「仅 §0aa 权威定义面可见」 |
| **C-5** | m1 F-1 | SHOULD | 丢条告警载荷只有 `{code, dropped, total}`，无 `task`/lane 归因（`lib/wave-plan.js:1528-1532`）；同批多 lane 各丢条目时作者无法反推是哪条 lane 的写域被削弱 | **defer** | 观测面增强，不影响建批正确性；且该告警本就不落盘（R-5 明确边界），加归因需扩载荷形状。交 issues 池 |
| **C-6** | m1 F-2 | SHOULD | 返回体把 warnings 总数印成 `role warnings: N`（`wave-plan-tools.js:53`），而本批新增码与既有 `GATE_PAIRING_CARDINALITY_DRIFT` 都不是角色告警 | **采纳** | 作者会误判为席位/角色配错。改标签为 `warnings:` 即可，零语义变更 |
| **C-7** | m2 F-2 | info | `scope:{writes:"a/b/"}`（少写方括号）⇒ `scope` 整体 `null`、`dropped=0`、连返回体都零告警 | **裁掉（假需求）** | **需求溯源**：`spec.md:14` 明写 `scope` 的类型是 `{ writes: string[], reads: string[] \| null } \| null` ⇒ `writes` **必须是 `string[]`**，传字符串是**调用方违约**，不是引擎的合法输入。spec 的 R-5 只在「**条目**被档④ 丢弃」时承诺告警，从未承诺「容器级类型错误」也告警；R-1 只说「`writes` 缺失/为空/全丢 ⇒ scope 整体 null」——实现按「缺失」处理**完全符合 R-1**。故本条不是缺陷：拿一个不合规输入去要求引擎告警，属把「调用方笔误」错记成「引擎静默失效」 |
| **C-8** | m3 F-3 | SHOULD | `R-3` 主体句说「`intent`/`scope` 在三处读面可读」，但其 Scenario 只承诺 `intent` ＋ `scope.writes`，`scope.reads` 正文不渲染（`dispatch-taskpack.js:185` 只有 writes 分支） | **采纳** | spec 自相矛盾：主体句比 Scenario 宽。改主体句为「`intent` 与 `scope.writes` 三处可读，`reads` 仅结构化读面可见」，不改码 |
| **C-9** | m3 F-4 | SHOULD | 「三读端」两份权威文档定义不同：`spec.md:107-109` 第三面 = `batch_status`；`discipline.md:1176` 第三面 = 工具签名 | **采纳** | 同一概念两套定义 ⇒ 后续读者按任一文档核对都会得出「另一方漏了」。统一到 spec 口径并让 §0aa 引用之 |
| **C-10** | m3 F-2 | SHOULD | `R-6` 的 Scenario「工具签名自述与实际能力一致」只断言两个字段名**同行出现**（`spec.md:195/198`），对 C-2 类不一致零覆盖 ⇒ 恒绿 | **采纳** | 判据名不副实：名字承诺「自述与能力一致」，内容只核名字在场。补一条「描述串声称的档位语义与实现一致」的断言，或把 Scenario 改名收窄 |
| **C-11** | s1 F-S3 ＋ m3 F-5 | SHOULD/FYI | 文档行锚被本次改动顶偏：`discipline.md` +16 行使 `design.md:355-358` 引的 `:1167/1181/1182/1215` 实测为 `:1183/1197/1198/1231`；`spec.md:164` 引 `wave-plan.js:1500` 已被 +150 行顶偏 | **采纳** | 仓内约定「禁按行号引用，行号会随追加而漂」，本次自己踩了。改为符号锚（函数名/唯一字符串）或重新校准 |
| **C-12** | s1 F-S4/S5/S6 | FYI | ① Scenario 实测 24 而 `design.md:314`/`spec-review-report.md:319` 仍写 22 ② proposal 读端计数三写不一（「两处」`:40` / 「三处」`:79` / 5 行表 `:84-90`）③ `tasks.md` 41 条复选框全未回填 | **采纳** | 三条都是收尾清理项，零行为影响。按「台账读数须按实测订正后再提交」的既有习惯一并订正 |
| **C-13** | s1 F-S7 ＋ m3 F-6 | FYI | `scopeMatchesPath` 以 `export` 落 `lib/wave-plan.js:764`，`grep -rn "scopeMatchesPath" lib/ ⇒ 仅定义处`（仓内零生产消费者） | **裁掉** | 两条原始理由都不成立：① **对外导出面未被扩大**——`package.json#exports` 是白名单（`.`/`./client`/`./provider-dsh`/`./panel`/`./guard`/`./package.json`），`lib/index.js` 零 `wave-plan` re-export ⇒ 该 export 仅包内可见；② `proposal.md:105` 的 `MC-8` 讲的是**跨模块依赖须被 callee `exported` 允许**，其原文结论是「`query-tools.js` 不引新导出 ⇒ 不产生新跨模块边」——这是事实陈述而非「禁新导出」的禁令，实测该事实仍成立。③ 「audit 无工具可用」是把 audit 当成程序：audit lane 是 LLM 成员，按条文语义读代码自核即可，不需要可调用函数。**保留导出**（供测试与包内未来消费），建议 design 侧一句话登记其定位 |
| **C-14** | m1 F-6 | FYI | 预算开启且未配 `headBytes` 时 perItem 截断**只保尾部**（`inject-budget.js:117`）⇒ 超长 `scope.writes` 会把同段「意图」行先裁掉 | **既有（非本 change）** | **需求溯源**：`spec.md:121` 明写「该段 SHALL 按 `applyInjectionBudget({ surface: 'taskpack.intentScope', kind: 'perItem' })` 截断」——实现**照做即合规**，截断只保尾是 `inject-budget.js` 的**既有语义**（本 change 未改该文件，`git diff --stat 302f7f3..HEAD -- lib/comms/inject-budget.js` 为空）。按 sdflow「既有」三条件成立：真实问题 ＋ 不在改动行 ＋ 非本 change 触发 ⇒ 不修、不阻塞，记既有债 |
| **C-15** | m3 F-7 | FYI | §0aa 与 R-1 把「零长形态」的拒态一律记 `IMM-3`；已派发 lane 上实码记 `IMM-2`（`store.js:361` 的 `reject(dispatched ? 'IMM-2' : 'IMM-3')`） | **采纳** | 文档与实码不一致，读者按文档排查会查错码。改文档 |
| **C-16** | s1 F-S2 | SHOULD | 4.5/4.6/4.9/4.10/4.12 的读数靠人读或源码形态：`test/plan-intent-scope.test.js` 对 `.gitignore`/`.github/` 0 命中、无 `reads` 全丢断言、无 13 键在场断言、无事件面增量断言 ⇒ 变异可静默回归 | **采纳（严重度留待裁决）** | 与已关闭的 LR-15 F-1 同型。本批 m1 的三处变异证明**有**牙，但恰好没覆盖这五条。升 `blocking` 与否取决于「判据有牙」是否算发布门禁——**本条留待裁决** |

| **C-17** | a 批 s1 F-A | SHOULD | `tasks.md:27-28`（1.2/1.3）仍写 v2 四档——档④ 只有「单星 / 绝对路径 / `..` / 反斜杠 / 空串」，未同步 `spec.md:60/62` 已授权的「连续斜杠折叠」与「含 `**` 但不以 `/**` 结尾」两条 | **采纳** | 与 C-1/C-2 同根因的第三个载体：判据源（spec）、工序（tasks）、描述串三处对同一语义三种写法。按 tasks 文字施工会漏掉两条 |
| **C-18** | a 批 s1 F-B | SHOULD | `proposal.md:4` 仍写「**本轮不实装代码** —— 不改 `lib/**`」，而 HEAD 已有 4 件 `lib` 改动 | **采纳** | change 状态陈述过期 ⇒ 任何按 proposal 开头判断「这是不是已实装」的读者都会误判。改状态行即可 |
| **C-19** | a 批 s1 F-C | SHOULD | `proposal.md:220` 的开放问题 `Q-B`（`intent` 的**长度上限**与「正文搬进 intent」的防滥用判据，状态「实装批开工前」）逾期未处置——实装批已收官，`intent` 至今无长度约束 | **采纳（与 C-3 合并处理）** | 这不是文档问题而是能力缺口：`intent` 无上限 ⇒ C-14 的预算挤占与 C-3 的正文膨胀都无兜底。**修 C-3 时应一并给 `intent` 加单行化 + 长度上限**（与 `scope.writes` 条数上限同一处） |

**裁决统计**：采纳 **14** ／ 采纳且需定策 **1**（C-16）／ defer **1**（C-5）／ 裁掉 **2**（C-7 / C-13）／ 既有 **1**（C-14）。
**blocking = 0**：无一条构成「真实运行期错误 / 安全面逃逸 / 数据损坏」。

## 5. 已裁掉（`dismissed`）

**10 条，主审逐条过目、全部同意**（m1 5 条 ＋ m3 5 条），详见各镜 JSON 的 `dismissed`。挑三条最可能有争议的说明为何同意：

- `m1 D-1`（`scopeMatchesPath('a/b/**','a/b')===true`）：目录自身命中属**前缀覆盖的预期语义**，且 `test/plan-intent-scope.test.js:173` 已把该行为钉为断言 ⇒ 判成缺陷会连带改判据。
- `m3 D-1`（`query-tools.js:355`）：实测落盘、`fields`、正文三面对 `intent` 与 `scope.writes` **逐字同值** ⇒ 攻击项「fields 有值但正文不渲染」对该两字段不成立。
- `m1 D-5`（`dispatch-taskpack.js:185` 不渲染 `reads`）：代码注释与 `layers/audit.md` 均只声明 `writes` ⇒ 扩面会引入无消费者的新读面。**注意**：这条 dismissed 与 finding **C-8** 不冲突——C-8 骂的是 spec 主体句写宽了，不是骂实现少渲染。

**另有 2 条由主审裁决裁掉（非机械裁掉）**：

- **C-13**（s1 F-S7 ＋ m3 F-6，`lib/wave-plan.js:764` `scopeMatchesPath` 零消费者）：两镜的事实读数正确（`grep -rn` 仅定义处），但**归因错误**——`package.json#exports` 白名单使该 export 不出现在包外，`MC-8` 也不是禁导出条款，且 audit 是 LLM 成员无需可调用函数。按「裁决对 finding 只能降级不得静默丢弃」，此条记入本区并保留两镜原始读数，供后续若有人主张「删掉它」时反查。
- **C-7**（m2 F-2，`scope:{writes:"a/b/"}` 静默降级）：**假需求**——`writes` 在 spec 里被声明为 `string[]`，传字符串是调用方违约；spec 从未承诺「容器级类型错误」也告警，而实现按 R-1 的「writes 缺失 ⇒ scope null」处理**正确**。用户质疑此条是否 AI 幻觉造出的测试输入，核实结论：**是**。保留原始读数以免后人重复提出。

**机械裁掉 0 条**：无一条因「引用不实」被 `[ref-check]` 裁掉（详见 §3）。

## 6. 既有问题

**1 条**（按 sdflow「既有」三条件同时成立：真实问题 ＋ 不在改动行 ＋ 非本 change 触发）：

- **C-14**（m1 F-6，`lib/comms/inject-budget.js:117` 的 `headBytes` 缺省为 0 ⇒ perItem 截断只保尾）：`git diff --stat 302f7f3..HEAD -- lib/comms/inject-budget.js` 为空，本 change 未碰该文件；而 `spec.md:121` 明令该段必须走这个 helper ⇒ 实现合规、缺陷在既有 helper 语义。**不修、不阻塞**，记既有债（recorder 不可用，见 §7 表头），与 C-3/C-19 的「intent 长度上限」在下一轮一并处理更合适。

其余既有债（`test/` 不入库 = OPEN-2、`codeViewOf` 去注释器缺陷 = LR-15）属已登记项，不在本轮 findings 内。

## 7. 修复 / defer 台账

> **recorder 不可用（fail-loud 登记）**：sdflow 的 defer 入池入口 `~/.claude/skills/sdflow-issues/scripts/issues_v2.py` 在本机**不存在**，`openspec/issues/` 目录也不存在 ⇒ 本表两条 defer **未入任何池**，按 sdflow 规则记「**待人工补录**」，**不得**读作「已入 todolist/buglist」。

| # | 处置 | 落点 | 备注 |
|---|---|---|---|
| C-1 | 改 `spec.md` 档③ 措辞 | `specs/plan-intent-scope/spec.md:61` 附近 | 不改码 |
| C-2 | 对齐描述串到 §0aa | `lib/tools/wave-plan-tools.js:50` | 不改语义 |
| C-3 | 渲染时折叠/转义换行 | `lib/engine/dispatch-taskpack.js:184` 附近 | 唯一动代码的采纳项 |
| C-4 | 补 persona 指针或改条文 | `presets/punky-preset/agent.cordis.yml` 或 `discipline.md:1169` | 二选一 |
| C-5 | **defer → 待人工补录**（recorder 未装） | — | 观测面增强；入池动作待 `issues_v2.py` 可用时补 |
| C-6 | 改渲染标签 `role warnings` → `warnings` | `lib/tools/wave-plan-tools.js:53` | 零语义 |
| C-7 | **裁掉（假需求）** | — | 见 §5；`writes` 类型违约是调用方错误 |
| C-8 | 改 R-3 主体句 | `spec.md:107-109` | 不改码 |
| C-9 | 统一三读端定义 | `spec.md` ＋ `discipline.md:1176` | |
| C-10 | 补/收窄 R-6 断言 | `spec.md:195` | |
| C-11 | 行锚改符号锚或重校准 | `design.md:355-358`、`spec.md:164` | |
| C-12 | 订正三处计数与状态 | `design.md:314`、`proposal.md:40/79/84-90`、`tasks.md` | |
| C-13 | **裁掉**（理由见 §5） | — | 保留导出，建议 design 登记其定位 |
| C-14 | **既有（不修不阻塞）** | — | 见 §6；`spec.md:121` 明令走该 helper |
| C-15 | 改文档 IMM-2/IMM-3 记法 | `discipline.md` §0aa / `spec.md` R-1 | |
| C-16 | **待裁决**：补五条常驻断言／是否升 blocking | `test/plan-intent-scope.test.js` | 测试不入库（OPEN-2） |
| C-17 | 同步 tasks.md 1.2/1.3 到 spec 授权规则 | `tasks.md:27-28` | 与 C-1/C-2 同批改 |
| C-18 | 订正 proposal 状态行 | `proposal.md:4` | 零风险 |
| C-19 | 与 C-3 合并：`intent` 单行化 ＋ 长度上限（`scope.writes` 条数上限同处） | `lib/engine/dispatch-taskpack.js` / `lib/wave-plan.js` | 本条动代码，与 C-3 同批 |

## 8. 残余风险与未验证面（不得读作已覆盖）

1. **R-7 写域越界的阳性路径仍无实例**：实现批 6 条 lane 的 `scope` 全为 `null`（自举缺口）；本复核批 5 条 lane 已真实声明（本 lane `plan/**`），但**没有一条 lane 真的越界**，故 audit 写域核对的「判越界」分支从未被真实数据走通 ⇒ 记 `UNKNOWN`。
2. **`test/` 与 `scripts/dev/` 不入库**（`.gitignore:89` / `:84`）：`node --test test/plan-intent-scope.test.js` 的 10 pass 与全链 `npm test` GREEN 均只承诺**本机可复跑**，不承诺干净克隆可复跑。
3. **跨模型第二意见缺席**（host=unknown、VOICE_RUNNER 空）：本轮所有结论均来自单一模型族，无外部视角纠偏。
4. **abort 不终止 worker**：`…12c` 的 s1 在批 abort 后仍跑完并落产物（27435B），其结论未采信。批治理面「abort 即停」不成立，属引擎既有行为。
5. **门形态依赖 cwd**：m2 的 `gate:` 行原为相对路径，在会话 cwd 下必然 `GATE_EXIT_NONZERO`。同类 lane 若不自带绝对路径，结算会被卡——建议后续把「gate 命令 cwd 中立」写进 exec 纪律。
6. **`metrics.enabled=false`** ⇒ 本轮不落 `lens-metric` / `ref-check` 结构化锚，度量面与后续复评的口径不可比。
7. **五态判定不可重复**：三个独立 worker 对同一 `tasks.md` 与同一 diff 判出 40/1/0、39/0/2、38/2/1 三种分布（§1）。方向一致（NOT DONE 0 / creep 0）但分布不稳 ⇒ **不得用「DONE 条数」做跨批复评指标**。
8. **探针落点与归档**：m2 的 6 支探针原落 `packages/dsh-punky-swarm/scripts/dev/`（`.gitignore:84` 覆盖 ⇒ `git status` 零新增）。按 N12「探针属可弃件、禁进仓」的实质，主审已把 6 支**归档到批次产物根 `probes/` 并从仓内删除**；因此 m2 报告里 `node packages/.../scripts/dev/m2-runtime-*.mjs` 这条可复跑命令**现在指向已删除路径**，复跑请改用 `probes/` 下的同名文件。`packages/dsh-punky-swarm/tmp/` 另有 3 项历史残留（`probe-rv.mjs` 2026-12-02、`audit-lg/`、`e1-core/`），均**非本批产生**，属既有卫生债，不在本轮处置面内。

## 9. 结论

**verdict = approve，blocking = 0。**

- 意图轴：**零出圈**（creep 0）、41 条任务 **DONE 38 / CHANGED 2 / PARTIAL 1 / NOT DONE 0**。
- 行为轴：三镜均 approve；零门禁红线四条**全部实测成立**（`gates.js` / `event-types.js` / `lib/index.js` diff 全空、`SKIP_FIELDS` 仍 4 名、`sig` 零漂移）。
- 19 条裁决：14 条采纳（其中 12 条只改文档/描述串，唯 C-3 ＋ C-19 动代码）、1 条 defer、1 条需定策、**2 条裁掉**（C-7 假需求 / C-13 归因错）、**1 条既有**（C-14）、0 条 blocking。
- **合入建议**：C-3（换行注入，连 C-19 的 `intent` 长度上限）与 C-6（标签误称）属低成本高收益，建议推送前一并修；其余 12 条采纳项以文档一致性为主，可先推送后随收尾批订正——**两条取舍路径见批内裁决对接清单**。

## 10. 需求溯源（回应「是否有 AI 幻觉实现内容」的核查）

**核对方法**：把实现里每个新增符号与每处行为改动用 `grep` 反查 `tasks.md` 的工序号；再反向核「需求 → 实现」有无漏项。**不采信任何镜的自述**，只认 tasks 条目与 diff。

### 10.1 实现 → 需求（有无凭空实现）

| 实现落点 | tasks 锚点 | 判定 |
|---|---|---|
| `normalizeScopeEntry`（`lib/wave-plan.js:675`） | 1.3 | 有锚 |
| `normalizeScopeList`（`:715`） | 1.2（去重保序） | 有锚 |
| `normalizeIntentScope`（`:733`） | 1.1 | 有锚（多返回 `total` 见下） |
| `scopeMatchesPath`（`:764`） | 1.4（「段边界匹配**工具函数**」） | 有锚；`export` 修饰无显式锚 → 见 C-13 已裁掉 |
| `renderIntentScopeText`（`dispatch-taskpack.js:178`） | 2.3 | 有锚 |
| `taskpackInputOf` 两键（`:113-114`） | 2.2 | 有锚 |
| `fields` 两键（`query-tools.js:355-356`） | 2.4 | 有锚 |
| `WARN_SILENT_CODES` 第三项（`wave-plan-tools.js:42`） | 3.2 | 有锚 |
| `warnings.push({code,dropped,total})`（`wave-plan.js:1528`） | 3.1 | 有锚（含 `total`，见下） |
| `tasks` 描述串（`wave-plan-tools.js:50`） | 3.3 | 有锚 |
| `discipline.md` §0aa | 3.5 | 有锚 |
| `layers/audit.md` 写域核对节 | 3.6 | 有锚 |
| `README.md` 指针行 | 3.4 | 有锚 |

**结论：无凭空实现的代码。** 13 个落点全部能追到 `tasks.md` 的工序号。

### 10.2 反向核（有无漏实现）

41 条任务五态 **DONE 38 / CHANGED 2 / PARTIAL 1 / NOT DONE 0** ⇒ **无漏实现**。两条 CHANGED 的授权依据已逐条核实：

- **1.1 多返回 `total`**：`tasks.md:46`（3.1）要求告警载荷含 `total` ⇒ 归一化器不返回它，3.1 就无法实现。**是需求推出来的，不是加戏**。
- **1.3 档④ 扩「中段 `**`」**：`spec.md:62` 与 LR-16 的 `Q-F4=A` 裁决明确要求（「含 `**` 但不以 `/**` 结尾 ⇒ 丢弃」）⇒ 实装时按 spec 写、到 `fc44da6` 才补台账授权（先实装后追认，方向保守）。

### 10.3 与「现状」是否相符（有无改了不该改的）

| 检查面 | 读数 |
|---|---|
| 改动是否越出 proposal scope | `creep = 0`（§1） |
| 是否改了既有行为 | `query-tools.js` 只加 2 键（既有 13 键零改动）；`wave-plan-tools.js` 只加静默集 1 项与描述串；`wave-plan.js` 只加新函数与投影两行；三处均无既有逻辑改写 |
| 零门禁红线 | `gates.js` / `event-types.js` / `lib/index.js` diff **全空**；`SKIP_FIELDS` 仍 4 名；`sig` 带/不带声明逐字相等 |
| 是否碰了不该碰的文件 | `git diff --name-only ⇒ 10 件`，全部在 `design.md` 的 `modified[]` 或 LR-16 授权面内 |

### 10.4 对「findings 本身是否幻觉」的核查结论

用户质疑两条：**C-7 是否 AI 幻觉造的输入** ⇒ **是**（`writes` 声明为 `string[]`，传字符串是调用方违约，spec 从未承诺容器级告警），已裁掉。**是否还有别的幻觉** ⇒ 复核后又揪出 1 条归因错（C-13：`package.json#exports` 白名单已挡住对外暴露）与 1 条错判为 defer 的既有项（C-14：spec 明令走该 helper，实现合规）。**其余 16 条均能追到实际存在的矛盾**（spec 与实现、spec 与 tasks、代码与描述串、文档与实码之间的可复跑读数），不属幻觉。
