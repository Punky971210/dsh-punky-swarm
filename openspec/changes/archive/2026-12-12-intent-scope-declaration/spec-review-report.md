# 设计评审报告（第二轮）· intent-scope-declaration v2

> 方法：`sdflow-spec-review`（阶段二设计评审编排器）。本文件是本轮唯一报告载体。
> **对象是 v2**（提交 `c97ecc3` 之后的四件套）。第一轮报告已改名保留为 `spec-review-report.r1.md`（362 行，含冷复审 §9），本轮不覆盖它。
> **本轮为「主 session 代跑」单镜降级形态**，原因与边界见 §0.0；所有降级点显式标注，未伪装成多镜扇出。

---

## §0 对象与前置

| 项 | 取值 | 取证 |
|---|---|---|
| change_dir | `openspec/changes/intent-scope-declaration/` | `proposal.md` 241 行 ／ `design.md` 336 行 ／ `specs/plan-intent-scope/spec.md` 172 行（6 Requirement / 18 Scenario）／ `tasks.md` 69 行 |
| 产物完整度 | **4/4 artifacts complete** | `openspec status --change intent-scope-declaration` ⇒ `[x] proposal / [x] design / [x] specs / [x] tasks` |
| delta 合法 | **valid** | `openspec validate intent-scope-declaration --strict` ⇒ `Change 'intent-scope-declaration' is valid` |
| 本轮基线 | 分支 `slim/publish-surface-20261207`，HEAD `2f43fe9` | v2 三笔提交：`088babe`（补 4/4）→ `c97ecc3`（v2 修订）→ `2f43fe9`（LR-10） |
| 规则根 | `…/sdflow-skills/sdflow-init/assets/workflow` | `bash ~/.sdflow/hack/resolve-workflow.sh --root <repo>` ⇒ rc=0 |
| 宿主档位 | `SDFLOW_HOST=unknown` | `resolve-models.sh` stderr 原文：`⚠ 宿主判不出（CLAUDECODE 与 CODEX_THREAD_ID 均未设置）——HOST=unknown，MUST NOT 猜测` |
| 度量面 | `metrics.enabled: false` | `openspec/config.yaml:90-91` ⇒ 不落 `lens-metric` 锚、不调 emitter |

## §0.0 降级与诚实边界（必读）

1. **单镜降级（host=unknown）**：skill 第零步 3 规定 `SDFLOW_HOST="unknown"` → 不 fan-out。本轮未派子代理；广审双镜、领域镜、对抗镜、接地镜全由**主 session** 完成 ⇒ **存在自查偏置**。不得把本报告读作多镜独立评审。
2. **本轮是「自己审自己刚改的东西」**：v2 的 470 行改动由主 session 在上一轮完成。这一层的独立性为零 —— 这正是上一轮 §9 请冷上下文 subagent 代审的原因。本轮价值在于**机械面与判据面**（锚点、判据有牙性、计数自洽），不在「视角新颖度」。
3. **不重复审 v1 的 42 条**：v1 的 30 条设计审 findings ＋ 冷复审 12 条新洞已在 `design.md` 的 `## 设计审与冷复审 findings 对账` 表逐条给落点。本轮**抽检 8 条**（见 §5.2），未逐条重跑 —— 该边界如实登记，不冒充全覆盖。
4. **未跑 outside-voice 跨模型第二意见**：`SDFLOW_VOICE_RUNNER` 为空。
5. **本轮零写入被审件**：`proposal.md` / `design.md` / `specs/` / `tasks.md` 一字未动；唯一文件操作是把上一轮报告 `git mv` 为 `spec-review-report.r1.md`（避免覆盖留痕）。

## §0.5 镜面 roster（实际执行，去掉未跑项）

| 镜 | 是否执行 | 执行位 | 说明 |
|---|---|---|---|
| 广审 strategy 镜 | ✅ | 主 session | BASE-01/08/09/10/12/13/14/18/22/26/27/30 ＋ 未列明默认 |
| 广审 plan-eng 镜 | ✅ | 主 session | BASE-05/06/16/17/19/25/28 |
| 领域镜 `devex` | ✅ | 主 session | TG-28 命中（`wave_plan` 工具签名新增字段 ＋ 工具描述串同步）⇒ DX-01..05 |
| 对抗镜 ×2 | ✅ | 主 session | 角度 A = 判据有无牙（能不能空转通过）；角度 B = 声明与载体是否对得上 |
| 接地镜 ×1 | ✅ | 主 session | 核验 v2 新增/沿用的代码事实锚（§5.1 共 14 处） |
| design-voice | ⏭ 未跑 | — | host=unknown ⇒ runner 空 |
| hr-tg 专属 cross-model | ⏭ 未跑 | — | HR-TG ∩ = ∅（见 §0.6） |

## §0.6 机读锚（本轮实际执行面的自述）

<!-- sdflow:fanout-capability v1 host="unknown" subagents="unavailable" mirrors="—" -->
<!-- sdflow:step1-broad-review v1 mode="main-session" -->
<!-- sdflow:hr-tg v1 hit="none" declared="TG-05,TG-19,TG-21,TG-22,TG-23,TG-28" evidence="TG-28：wave_plan 工具签名新增 intent/scope 两字段且要求同步 tools 描述串（developer-facing 交付面）；TG-05：plan 任务对象新增字段；TG-19：需求拆为 R-1..R-6 六条；TG-21：OPEN-1..OPEN-4；TG-22：AS-1..AS-3；TG-23：D1 三候选门方案。HR-TG∩（TG-04/06/07/08/09/16/17/26/27）与 declared 集交集为空" -->
<!-- sdflow:outside-voice v1 site="design-voice" host="unknown" runner="none" reason_code="host-unknown" findings="0" truncated="false" -->
<!-- sdflow:declared-sites v1 declared="design-voice" -->

**锚自述边界**：`design-voice` 站点**未执行**（`runner="none"`），不是「跑了没发现问题」。`declared-sites` 期望集由 `{design-voice} ∪ {hr-tg if HR-TG∩≠∅}` 算出；本轮 HR-TG∩ = ∅（`hr_tg_intersect.py` 输出 `none｜依据模型判定:[TG-05,TG-19,TG-21,TG-22,TG-23,TG-28]`）。

---

## §1 广审 strategy 镜（计划级）

### 1.1 通过面（先说过的）

| R 项 | 结论 | 判据 |
|---|---|---|
| BASE-09 清晰度 | **过** | 两个「档」的歧义已在 `proposal.md` §1 显式消歧（方案档位 = 2 / 归一化档 = 四档）；四档判定细则在 `specs` 有独立 Scenario |
| BASE-10 范围 / YAGNI | **过** | 收窄后只加字段与读端，未夹带门、未夹带依赖分级 |
| BASE-12 三镜决策 | **过** | `design.md` D1 有 A/B/C × 三镜表 ＋ 一句主次判定（「系统镜优先，开发循环镜次之，用户镜最后」） |
| BASE-13 不在范围内声明 | **过** | `proposal.md` Non-Goals 六条**逐条**附可证伪假设（上一轮 `S-3` 判 `NOT-CLOSED`，本轮已闭环） |
| BASE-14 显式假设 | **过** | AS-1..AS-3 每行带「若不成立方案如何失效」 |
| BASE-18 分解 | **过** | 单一 capability |
| BASE-22 无实现细节混入 | **过** | 实现语义（四档、恒写、失败模式、D6）全在 `design.md`；proposal 只留对外契约 |
| BASE-30 正文即最终态 | **过** | v2 把 v1 的修订说明以「⚠ v2 修订」就地标注 —— 这是**评审可追溯**所需，且每条都另附「正确表述」，未给错值留正当性（对照判据②：删掉这些句子正文仍完整）。判「可接受、非考古层」 |

### 1.2 findings

| ID | 规则 | 一句话实质 | 严重度 |
|---|---|---|---|
| **R2-7** | BASE-07 内部一致性（落 strategy 镜的默认规则） | **第一轮报告的计数自相矛盾**：`spec-review-report.r1.md:357` 写「已闭环 **19**」，同句自列却只有 **17** 个 ID，且把 `GR-1`/`S-6` 同时计入「消解 11」——两侧重复计数。按 `30 − 消解 11 − 挂账 2` 应为 **17**。同一错值在 `:286` 又出现一次 | **高** |
| **R2-6** | BASE-08 外部一致性 | **本轮新引入的自撞**：`specs` R-6 的「不动码表」Scenario 用**行号**做机检判据（`specs/plan-intent-scope/spec.md:171`「hunk 头 SHALL 不含 `1167` 之后的码表行号段」），而本 change 在 `design.md` / `proposal.md` 里反复引用仓内约定「禁按行号引用（行号会随追加而漂）」⇒ 判据自身违反自己援引的约定 | 中 |
| **R2-8** | BASE-01 完整性（承 BASE-10） | Success Metrics 写「读数可在 `batch_status` 实测『声明率』」，但**没有任何载体实现声明率**（`grep 声明率\|declaredRate lib/` ⇒ 0）⇒ 与本会话已裁的 I-6「对外登记无消费方 = 假需求」同型：承诺了一个无人交付的读数 | 低  → **§9.1 核实：假需求，撤销（「实测」未承诺机检，原判过严）** |
| **R2-9** | BASE-09 清晰度 | `design.md:121` 写「（`lib/tools/query-tools.js:278` **附近**）」——「附近」不是可核锚；该行恰是 `taskpack_for` 的 description，应直接去掉「附近」 | 低 |

## §2 广审 plan-eng 镜（工程级）

| ID | 规则 | 一句话实质 | 严重度 |
|---|---|---|---|
| **R2-3** | BASE-06 错误处理完备性 | **「作者能看到丢条」这个承诺没有持久载体**：`warnings` 由 `buildWavePlan` **只 return**（`lib/wave-plan.js:1500` `warnings, // role 校验告警…`），`lib/state/store/*.js` 里**零** `warnings` 键 ⇒ 不落盘；而 D6 又把新码放进 `WARN_SILENT_CODES`（⇒ **不发事件**）。两者叠加 ⇒ 丢条提示**只存活于那一次 `wave_plan` 的返回体**，Leader 不读返回就永久丢失。`design.md` 失败模式表与 D6 的「作者能看到」须收窄为「该次返回体内可见、不持久化」 | **高** |
| **R2-2** | BASE-05 可行性（与既有约定一致性） | 新增 `## 意图与写域` 段**未声明 `injectBudget` surface**：同文件其余七处都走 `applyInjectionBudget` 且各有 surface 名（`taskpack.cmd` / `leaderPrompt` / `archContext` / `context` / `preflight` / `layerGuidance` / `total`）⇒ 新段只受 `:366` 的 total 兜底，切段读数会归到 `total`，审计时分不清是哪段被砍 | 中  → **§9.1 核实：需求真，后果表述订正** |
| **R2-5** | BASE-27 时序可执行性 | 档① 的两个条件是 **AND**（正则命中 ∧ 点不在 basename 首位），但 `specs` 表内并列书写、未显式写 AND ⇒ 实现者只抄正则就会把 `.github` 判成精确文件（`node -e` 实测 `/\.[A-Za-z0-9]{1,8}$/.test('.github')` ⇒ **true**） | 低  → **§9.1 核实：假需求，撤销** |
| **R2-4** | BASE-27 / BASE-06 | 扩展名正则的 8 位上限有副作用：`a.typescript`（10 位）⇒ 不匹配档① ⇒ 落档② 被当**目录**补 `/**`（静默误转，无告警）。阈值 8 的理由未写 | 低  → **§9.1 核实：需求真，实例订正为 dotfile** |
| **R2-1** | BASE-03 可测试性 | `tasks.md` 4.12 的判据**无牙**：`grep -c 'intent\|scope' lib/tools/wave-plan-tools.js ≥ 1` —— 该文件**改动前就已是 1**（`wave-plan-tools.js:85` 的 `scope:"full"`，来自 `assign_check` 调用示例串）⇒ 断言恒真、任何实现都过 | 中 |

**R2-1 为何算「无牙」而非「弱」**：BASE-03 要求验收标准「可观察、可测试」。`≥1` 这种下界断言在**基线已满足**时不可能转红，属典型的空转判据；改成精确模式（如断 `description` 串内含 `intent` 与 `scope` 两字段名的定序形态）或做「改动前 / 改动后」两列读数才有效。

## §3 领域镜 `devex`（TG-28）

| ID | 规则 | 一句话实质 | 判定 |
|---|---|---|---|
| DX-02 | 错误信息三件套 | **N/A（合规）**：本 change 不新增/修改任何面向用户的错误文案 —— 无新拒码（承 D1）、告警码进 silent 集合不外显。上一轮 `D-1`（新码缺 problem/cause/fix）随「不建门」消解，本轮复核为真消解（`grep GATE_SCOPE_OVERLAP` 仅剩否定句） | N/A |
| DX-03 | 命名可猜性 / 默认值 | **PASS**：`intent` / `scope` / `reads` 三个命名与同层 `consume` / `produce` / `outputs` 风格一致；缺省值理由在 `design.md` D3 给出（并已按冷复审 `NR-3` 纠正到正确层：`null` 是为与数组字段约定同形，不是 IMM-3 判据） | PASS |
| DX-04 | 升级路径 | **N/A**：新增字段为加法，无废弃/变更既有面 | N/A |
| DX-01 | TTHW | **N/A**：不涉首次上手路径 | N/A |
| DX-05 | SKILL.md DX | **N/A**：不动 `SKILL.md` | N/A |
| — | 补充（TG-28 面） | **R2-1 同源问题在 DX 面的影子**：工具描述串的同步要求（R-6 #1）**没有可判的验收** —— 现有 4.12 判据被既有命中污染。这使 R-6 成为本 change 里唯一「要求了但验不了」的需求 | 见 R2-1 |

## §4 对抗镜（两角度）

### 4.1 角度 A · 判据有没有牙（能否空转通过）

逐条扫描 `tasks.md` §4 的 14 条验收 + `specs` 的 18 个 Scenario，找「基线已满足」或「无法转红」的：

| 检查 | 结论 |
|---|---|
| `4.1` 归一化正例（`a/b` ⇒ `a/b/**`） | **有牙**：改动前 `scope` 不存在，断言必红 |
| `4.2` 存量批 `scope: null` ＋ 反例「写非 null ⇒ 拒 IMM-3」 | **有牙**：反例把判据钉在**双向**（正例过、反例红），是本批最扎实的一条 |
| `4.3` 丢弃面 5 条 | **有牙** |
| `4.5` `.github` ⇒ `[".github/**"]` | **有牙**（正是 `R2-5` 要守的点，但判据本身成立） |
| `4.10` `gates.js` diff 空输出 | **有牙**（改动前也空，但它是**红线守卫**，空输出即期望，属合法形态） |
| `4.12` 描述串 `grep -c ≥ 1` | **无牙** → `R2-1` |
| `4.13` / `4.14` 测试与全量回归 | **有牙但边界受限**：`test/`、`scripts/dev/` 均 `git ls-files` ⇒ 0 件，只承诺本机可复跑（`design.md` OPEN-2 已登记） |
| `R2-8` 的「声明率」读数 | **无载体** ⇒ 该 Success Metric 无法验 |

### 4.2 角度 B · 声明与载体是否对得上

沿「承诺 → 载体 → 可观测」三段逐条追：

| 承诺 | 载体 | 结论 |
|---|---|---|
| 成员在任务包正文看到 `intent`/`scope` | `dispatch-taskpack.js` 渲染段 | **对得上**（v2 的 D4 三改动点已补；上一轮 `NR-1` 的 high 已修） |
| 丢条时「作者能看到 N 条丢 M 条」 | `wave_plan` 返回体 `warnings` | **对不上**：不落盘、不发事件 ⇒ **R2-3** |
| 归一化后写域可「人工比对」 | `batch_status` 透传 ＋ `fields` | **对得上**（`query-tools.js:216` 透传已实测） |
| 「声明率可在 `batch_status` 实测」 | 无 | **对不上** ⇒ **R2-8** |
| 告警不会串味成 `gate.role_invalid` | `WARN_SILENT_CODES` 登记 | **对得上**（v2 的 D6 ＋ R-5 已写死，且 `specs` 有反例 Scenario） |

**一句话**：五条里对得上三条，两条对不上都属「承诺大于载体」，不是架构错 —— 修法是把承诺收窄到真实载体，或补一个最小载体。

## §5 接地镜（代码事实核验）

### 5.1 本轮读源核过的锚（14 处，逐处相符）

| 锚 | 读数 | 用途 |
|---|---|---|
| `lib/tools/wave-plan-tools.js:85` | `+ '② 确属引擎自派 ⇒ 显式降级：重评 assign_check({ … scope:"full" })'` | **证伪 `tasks` 4.12 判据**（R2-1） |
| `lib/wave-plan.js:1500` | `warnings, // role 校验告警（GATE_ROLE_INVALID，warning 语义：不阻断建批；事件留痕由调用方落批次）` | R2-3：`warnings` 仅 return |
| `lib/state/store/*.js`（全目录） | `warnings` **0 命中** | R2-3：不落盘 |
| `lib/engine/dispatch-taskpack.js:202/207/210/213/243/366` ＋ `dispatch-preflight.js:225` | 七处 `applyInjectionBudget({ surface: 'taskpack.…' })` | R2-2：新段缺 surface |
| `lib/tools/query-tools.js:278` | `taskpack_for` 的 description（含「`fields`（结构化核对用）」） | R2-9：锚存在，但原文用了「附近」 |
| `lib/state/store.js:442` | `function commitBatch(sessionId, batchId, batch) {` | 不动面锚正确 |
| `lib/state/store.js:359` / `:361` | 顶层键并集比较 / `same(p[k], n[k])` 整值比较 | `NR-3` 纠正后的 D3 依据正确 |
| `presets/punky-preset/references/discipline.md:1167` / `:1215` | `## 附录 A 门禁码表…` / 表内 `GATE_HANDOFF_MISSING` 行 | **上一轮 `GR-2` 勘误的锚，本轮复核成立** |
| `presets/punky-preset/references/discipline.md:1182` | C-6 拒码面红线（不新造 `GATE_*`，唯一例外 `GATE_BATCH_TERMINAL`） | D1 的决定性依据，锚正确 |
| `lib/wave-plan.js:1421/1424/1425` | `consume`/`produce`/`outputs` 的 `Array.isArray(x) ? […x] : null` | D3「数组缺省 null」约定，锚正确 |

### 5.2 抽检 v1 对账表（8 条，未逐条重跑）

| 抽检项 | 对账表宣称 | 本轮抽检 |
|---|---|---|
| `S-3` | v2 已闭环（Non-Goals 六条逐条可证伪） | **成立**：`proposal.md` Non-Goals 六条各有一条「可证伪假设：若…则被推翻」 |
| `P-4` | v2 已闭环（幽灵任务已删/改绑） | **成立**：`tasks` §3 三条均标 R-5/R-6；§1/§2 标号与 `specs` 六条 Requirement 双向对得上 |
| `S-7` / `P-2` | 消解（v1 误记为已闭环） | **成立**：两项均为门体专属，`grep GATE_SCOPE_OVERLAP\|rule:` 仅剩否定句 |
| `GR-5` | 已订正（`:1471` 标注释、实现体在 `sig-fingerprint.js`） | **成立** |
| `GR-6` | 已订正（引 `:15-16`） | **成立** |
| `A-1` | 消解，机理迁移已纠正 | **成立**（且 D3 已按 `NR-3` 改到 `scope` 层） |
| `NR-2` | 已落 D6/R-5 | **落点成立**，但**载体不足** ⇒ 升级为 R2-3 |
| `NR-9` | 部分闭环（`lib/v1.0` 登记 OPEN-4） | **成立**；本轮补出「扩展名 >8 位」这条同类边界 ⇒ R2-4 |

## §6 机械引用核（实跑）

命令：`python <RULES_ROOT>/tools/findings_ref_check.py --input <tmp>/sr2-findings.json --root <repo>`
回执：`{"result":"ok"}` — **10 条**：6 条 `pass`（`R2-1` / `R2-3a` / `R2-6` / `R2-7a` / `R2-7b` / `R2-9`），4 条 `uncheckable(evidence-pack)`（`R2-2` / `R2-4` / `R2-5` / `R2-8`），**机械裁掉 0 条**。

> 探针卫生：findings JSON 落系统临时目录，**未进仓**（`git status --porcelain` 无新增 `*probe*`）。

---

## §7 决策登记区

```
  spec-review-report（第二轮）· 拍板三问
  ┌───────────────────────────────────────────────────────────────────┐
  │ Q-scope 范围划界认不认？                                              │
  │   自答：锚 proposal `## Non-Goals`（六条、逐条附可证伪假设）—— 范围划得清，且「不建门」  │  [ ] 认  [ ] 不认
  │   有仓内红线背书（`discipline.md:1182` C-6），不是自定义收缩。                            │
  │ Q-deps  依赖/顺序认不认？                                             │
  │   自答：**部分可锚** —— `tasks.md` **没有 `Blocked-by` 段**，顺序只由「§1 归一化 →      │  [ ] 认  [ ] 不认
  │   §2 落盘与读端 → §3 告警与文档」的编号次序隐含；R-2 是 R-1 的形态前提，R-3 依赖 §2.1。  │
  │   缺显式依赖声明本身记为**本轮未修项**（未进 findings，因无 Requirement 要求它）。        │
  │ Q-risk  风险赌注与对策认不认？                                         │
  │   自答：锚 `sdflow:hr-tg` hit="none" ＋ 本轮 9 条 findings（高 2 / 中 3 / 低 4）；        │  [ ] 认  [ ] 不认
  │   高风险两条（R2-3 载体不足、R2-7 记账错）都不动架构，属可随一轮修订清掉。               │
  └───────────────────────────────────────────────────────────────────┘
```

<!-- sdflow:gate-questions v1 q="scope,deps,risk" -->

### 7.1 自动决策（主审已定，可覆盖）

| ID | 决策 | 理由 |
|---|---|---|
| **D-b1** | `R2-7`（报告计数错）判**必须修**：把 `spec-review-report.r1.md:357`／`:286` 的「已闭环 19」改为 **17**，并写明 `17 + 消解 11 + 挂账 2 = 30` 的算式 | 这是**账本自洽**问题。评审报告的计数被下游当「闭环率」引用，错值会直接传导成假账；且它与「反假绿」的整个立意冲突 |
| **D-b2** | `R2-3`（`warnings` 不落盘）判**必须修，但不许加事件类型**：把「作者能看到」收窄为「该次 `wave_plan` 返回体内可见、不持久化」，并新增 OPEN-5 让用户裁决是否要持久化 | 加事件类型要动 `EVT.*` 与登记面，超出本 change 的「最小声明面」范围；而**不修**等于把一个不存在的载体写进 Success Metrics |
| **D-b3** | `R2-1`（判据无牙）判**必须修**：4.12 改为对 `description` 串做**定序双字段**断言（或「改动前 / 改动后」两列读数），不得用 `≥1` 下界 | BASE-03 明文要求可观察可测试；下界断言在基线已满足时不可能转红 |
| **D-b4** | `R2-6`（行号判据自撞）判**必须修**：改成「附录 A 码表的**表头行文本不变** ∧ 门码集合逐字不变」，去行号 | 判据自身违反本 change 反复援引的仓内约定，属自撞，修法成本一行 |
| **D-b5** | `R2-2` / `R2-4` / `R2-5` / `R2-8` / `R2-9` 判**随同一轮修订一并清掉**（低/中，不改架构） | 五条都是「补一句/改一句」的粒度 | → 其中 `R2-5`/`R2-8` 经 §9.1 核实为**假需求**，改为**撤销**而非修；`R2-1`/`R2-2`/`R2-4`/`R2-6`/`R2-9` 照修。

### 7.2 需拍板（Q-n）

**Q-R2-1｜`R2-3` 的载体问题：收窄承诺，还是补一个最小持久载体？**
- 背景与触发：`design.md` D6 的 `warnings` 提示（`specs` R-5）会让 Leader 看到「写了 N 条丢 M 条」，但 `warnings` 由 `buildWavePlan` 只 return（`lib/wave-plan.js:1500`），`lib/state/store/*.js` 无该键 ⇒ 不落盘；D6 又把码放进 `WARN_SILENT_CODES` ⇒ 不发事件。两者叠加，提示只在那一次工具返回里存在。
- 选项与代价：
  - **A（推荐）收窄承诺**：把 D6 / 失败模式表 / R-5 的表述改为「该次 `wave_plan` 返回体内可见、**不持久化**」，并开 OPEN-5。代价＝零代码面；缺点＝Leader 不读返回就永不知道。
  - **B 补最小持久载体**：把 `dropped` 计数写进该 lane 的任务对象（如 `scopeDropped`）。代价＝**新增一个顶层任务键 ⇒ 直接进 IMM-3 比较面**，必须同样「恒写且缺省 `null`」，否则重归一化打回存量批（正是 `A-1`/`NR-3` 那个坑）。
  - **C 加事件类型**：在 `WARN_EVENT_OF` 登一个映射并落事件。代价＝新增 `EVT.*` 常量与登记，超出「最小声明面」，且与 Compliance 的「不新增事件类型」冲突。
- 推荐：**A**。理由＝本 change 的收益是「声明可见」，丢条提示是**质量辅助信息**而非契约；为它引入一个进 IMM 面的新键（B）或一个新事件类型（C），代价与收益不成比例。若将来真出现「丢条无人知导致写域遗漏」的事故，再按 B 立项。
- 影响面与可逆性：A 只改文档，可逆；B/C 会触碰 IMM 面或事件面，回收成本高。
- 不裁决的后果：`R2-3` 挂着不动，Success Metrics 里那条「作者能看到」继续是**承诺大于载体**的假账。

**Q-R2-2｜`tasks.md` 缺 `Blocked-by` 依赖声明，补不补？**
- 背景与触发：本轮 Q-deps 自答时发现 `tasks.md` 无 `Blocked-by` 段（skill 契约要求 Q-deps 锚「tasks 任务边界与 Blocked-by」）。当前顺序只由编号隐含：R-2 是 R-1 的形态前提、R-3 只能在 §2.1 投影落地后才可验。
- 选项与代价：
  - **A（推荐）补一段显式 `Blocked-by`**：3 行，把「§2.1 → §2.2/2.3/2.4」「§1.4 → §4.4/4.5」两条硬前置写明。代价＝三行文档。
  - **B 不补**：依赖靠编号次序隐含。代价＝实装批若并行开出多 lane，会出现「读端先落、投影未落」的静默空转（正是 `GR-4` 那类失效）。
- 推荐：**A**。理由＝本 change 的失效形态全是**静默**的（漏改不报错），显式 Blocked-by 是低成本防呆。
- 影响面与可逆性：纯文档，可逆。
- 不裁决的后果：实装批拆多 lane 时无人知道哪条必须先落。

### 7.3 已裁掉（反静默压制：原始发现 + 裁掉理由）

| ID | 原始发现 | 裁掉/降级理由 |
|---|---|---|
| **X-b1** | 「`design.md` 里大段『⚠ v2 修订』属 BASE-30 禁止的考古层」 | **降级为「通过」并说明**：BASE-30 判据②是删除测试 —— 删掉这些句子正文仍完整（正文另给正确表述），故它们不是「给废弃方向正当性」的考古层，而是**评审可追溯标记**。保留，记入 §1.1 |
| **X-b2** | 「`specs` 6 条 Requirement 里 R-4/R-5/R-6 都是约束型而非行为型，属样板」 | **不成立**：三条各有可机检的对照（`gates.js` diff 空、事件面无 `gate.role_invalid` 增量、描述串定序双字段）。约束型 Requirement 在有机械判据时是有效 Requirement，不是样板 |
| **X-b3** | 「`R2-8` 只是文档措辞，不必进 findings」 | **不成立，保留为低**：它承诺了一个**无人交付的读数**，与本会话已裁的 I-6 同型；措辞问题在此会变成「下批以为有此读数」的误导 |

### 7.4 拒判清单（dismissed：审视过、判为不构成问题）

| 位置 | 理由 |
|---|---|
| `specs` R-1 用 `\|` 转义竖线（`string \| null`） | 生成侧写法；Markdown 渲染为 `\|`（CommonMark 对 ASCII 标点做反斜杠转义），不影响 `openspec validate` 解析（本轮 `is valid` 已证） |
| `specs` R-1 / R-2 正文曾超 500 字符触发 `--strict` 告警 | 已在 v2 修掉（把细则搬进 Scenario 并拆分），本轮复跑 `is valid` ⇒ 非现存问题 |
| `design.md` 引用 `query-tools.js:278 附近`（R2-9） | 已列 finding（低）；锚本身真实存在，只是措辞不准，不构成「引用不实」 |
| `tasks.md` 4.10「`gates.js` diff 空输出」属基线已满足 | **不裁**但**不算无牙**：它是**红线守卫**（期望值就是「零改动」），与 `R2-1` 的「下界断言碰巧为真」性质不同 |

## §8 结论

**一句话**：**v2 的架构与判据已成型，但有两处「账不实」必须修 —— 一条是高严重度的载体缺失（`R2-3`）、一条是评审报告自身的计数错（`R2-7`）；其余 7 条可随同一轮清掉。建议「修完即放行实装」，不再单独开第三轮设计门。**

1. **成型面**：v2 相对 v1 的实质进步有机械读数支撑 —— 4/4 artifacts、`validate --strict` valid、6 Requirement / 18 Scenario、每 Requirement 都有反例对照组；上一轮冷复审的 high（`NR-1` 成员可见落错点）已修成三改动点并有反例断言。
2. **两处高**：`R2-3`（`warnings` 不落盘 ⇒ 「作者能看到丢条」无载体）与 `R2-7`（第一轮报告 19 vs 17 计数错、且 `GR-1`/`S-6` 双侧重复计数）。两者都**不动架构**，但都是「把不存在的当成存在的」这一类，与本项目反假绿的立意正面冲突。
3. **不建议再开第三轮设计门**：本轮 9 条里 7 条是「补一句/改一句」，`R2-3` 的修法只是收窄表述（Q-R2-1 推荐 A）。再跑一轮的边际收益低于成本；**建议改为：修完 → 由冷上下文 subagent 做一次轻量复核（只核这 9 条 ＋ 有没有新引入矛盾）→ 直接进实装批**。
4. **本轮读数（可复跑）**：
   - `openspec status --change intent-scope-declaration` ⇒ `4/4 artifacts complete`
   - `openspec validate intent-scope-declaration --strict` ⇒ `is valid`
   - `python <RULES>/tools/findings_ref_check.py --input <tmp>/sr2-findings.json --root <repo>` ⇒ `{"result":"ok"}`（6 pass / 4 uncheckable / 0 fail）
   - `python <RULES>/tools/hr_tg_intersect.py --tg-set "TG-05,TG-19,TG-21,TG-22,TG-23,TG-28" --trigger-catalog <RULES>/trigger-catalog.md` ⇒ `none`
   - `git status --porcelain` ⇒ 4 条既有 video-team 脏件（3 改 1 删）＋ 本轮改名（`spec-review-report.md` → `.r1.md`）＋ 本报告；无新增探针

---

## §9 待办需求真实性核实（按 N11 两问，2026-12-12）

> **口径与效力**：本节按纪律 N11 的两问逐条核实 —— ①**编号可解析**（能落到 `文件:行` 或可跑命令）；②**后果可复现**（有命令 ＋ 期望读数 ＋ 对照组）。
> 核实不到即判**假需求**，不入排期、不得被下游当既有缺口引用。
> **本节是权威口径**：§1/§2 的 9 条原文保留以留痕（它记录「当时提了什么」），但与本节冲突时**以本节为准** —— 这条纪律本身就是 `R2-7` 教的（两处计数不一致会直接生成假账）。
> 核实结论汇总：**9 条 findings → 真 7 / 假 2**；**4 条 OPEN → 保留 1 / 关闭 2 / 转出 1**。

### 9.1 九条 findings 逐条核实

| ID | ① 编号可解析（锚/命令） | ② 后果可复现（证据 ＋ 对照） | 核实判定 |
|---|---|---|---|
| **`R2-1`** | `lib/tools/wave-plan-tools.js:85` | `grep -c 'intent\|scope' lib/tools/wave-plan-tools.js` ⇒ **1**（`+ '② 确属引擎自派 ⇒ 显式降级：重评 assign_check({ … scope:"full" })'`）；**对照**：该处 `scope` 属 `assign_check` 示例串、与 `wave_plan` 的 `tasks` 描述串无关 ⇒ 断言 `≥1` 在改动前已成立 | **真需求**（判据无牙，需改） |
| **`R2-2`** | `lib/engine/dispatch-taskpack.js:243` 等 7 处 `applyInjectionBudget({ surface: 'taskpack.…' })` | 七处 surface 命名齐备；**但**：`dispatch-taskpack.js:366` 只取 `.text`（`return applyInjectionBudget(composed, {…}).text;`）⇒ taskpack 侧的 `omissions[].surface` **无消费方**（`handoff-tools.js:37-48` 消费的是**交接断言**面的 omissions，不是任务包面的）。**真正的后果不是「审计分不清哪段被砍」而是**：新段未过 per-item 预算 ⇒ 只受 `:366` 的 total 上限约束，超长 `scope` 会**挤占 `cmd`/`context` 的 total 配额** | **真需求，但后果表述须订正**（原句「审计分不清」不成立 —— 该面本就无人读 surface） |
| **`R2-3`** | `lib/wave-plan.js:1500` `warnings, // role 校验告警…` | `lib/state/store/*.js` 对 `warnings` **0 命中** ⇒ 不落盘；`wave-plan-tools.js:152-155` 对 `WARN_SILENT_CODES` 成员 `continue` ⇒ 不发事件。⇒ 丢条提示只在该次 `wave_plan` 返回体存在 | **真需求**（高，承诺大于载体） |
| **`R2-4`** | `specs/plan-intent-scope/spec.md` 档①② 行 | 原举例 `a.typescript` 在本仓**不存在**（`git ls-files` 扩展名统计：`.js` 204 / `.md` 182 / `.yaml` 45 / `.json` 17 …，长度 >8 的只有 `.gitignore`）。**真实例是 dotfile**：`git ls-files` 含 `.gitignore`，按档② 会落成 `.gitignore/**` ⇒ 声明的写域**永不命中任何文件**（静默失效） | **真需求，但实例须订正**（不是「扩展名过长」，是「dotfile 被判成目录」—— 这正是「点不在首位」那条为修 `.github` 而引入的规则的**反面代价**） |
| **`R2-5`** | `specs/plan-intent-scope/spec.md` 档① 行 | 原文为「basename 匹配 `/\.[A-Za-z0-9]{1,8}$/`，**且**该点不在 basename 首位，**且**不含 `*`」—— 两处「且」显式写死。我在 §2 断言「表内并列书写、未显式写 AND」**与实际文本不符** | **假需求（我方误判，撤销）** |
| **`R2-6`** | `specs/plan-intent-scope/spec.md:171` | 原文用 `1167` 之后的行号段做判据；而本 change 在 `design.md`／`proposal.md` 反复援引「禁按行号引用」；**对照**：仓内 `runbook.md`／`lib/**` 对 `discipline.md` 的行锚实测 0 处（同口径见 LR-4 的 `F-06`） | **真需求**（自撞，需改） |
| **`R2-7`** | `spec-review-report.r1.md:357`／`:286` | `:357` 写「已闭环 19」，同句自列 **17** 个 ID；`GR-1`/`S-6` 同时出现在「消解 11」⇒ 双侧重复。**对照算式**：`30 − 消解 11 − 挂账 2 = 17`（17+11+2=30 自洽） | **真需求**（高，账本自洽） |
| **`R2-8`** | `proposal.md` `## Success Metrics` | 「读数可在 `batch_status` 实测『声明率』」：`batch_status` 单批返回**直接透传** `wavePlan[*].tasks[*]`（`lib/tools/query-tools.js:216`）⇒ 声明率**人读即可数**（数非 null `scope` 的 lane 数）。原文说的是「实测」而非「机检」，**未承诺机检载体** ⇒ 我的原 finding 把它读成了「必须有脚本」 | **假需求（我方过判，撤销）** |
| **`R2-9`** | `design.md:121` | 原文「（`lib/tools/query-tools.js:278` **附近**）」；该行恰是 `taskpack_for` 的 description（`query-tools.js:278`）⇒ 锚真实，仅「附近」二字使锚不可精确定位 | **真需求（极低）**，随修订顺手去掉「附近」 |

### 9.2 四条 OPEN 的核实

| OPEN | 原表述 | 核实读数 | 判定与处置 |
|---|---|---|---|
| **OPEN-1** | 缺一手失败场景读数（`P-1`） | `grep -rn "写域冲突\|写域相交\|scope-overlap\|overlap" openspec/ledgers/ openspec/changes/`（排除本 change）⇒ **0 命中** ⇒ 仓内确实**没有**写域冲突的一手事故记录 | **真缺口、但不可用补证据关闭** ⇒ 保留为 OPEN，标注「只能等实装后观察」；**不属于待办**（无排期动作） |
| **OPEN-2** | `test/` 与 `scripts/dev/` 不入库 | `git ls-files packages/dsh-punky-swarm/test` ⇒ **0**；`…/scripts/dev` ⇒ **0**（`.gitignore:89`） | **非待办，关闭**：这是**既有发布面政策**且有明确用户裁决（「仓库 == npm 发布面」，测试/脚本不入库），不是缺口。与 `B-5` 同源，合并关闭 |
| **OPEN-3** | 「无门」的声明面是否需要 audit 层消费约定 | `packages/dsh-punky-swarm/presets/punky-preset/references/layers/audit.md` 对 `scope` ⇒ **0 命中** | **真需求，但跨域转出**：属 audit 层纪律面，不在本 change（本 change 只立 plan 层声明面）。转记到「下一步」而非本 change 的待办 |
| **OPEN-4** | `lib/v1.0` 型「带点且点不在首位」的目录会被档① 判成文件 | `git ls-files` 的**目录**名去重后，带点者只有 `.github` 与 `.punky`，两者点**均在首位**（已被「点不在首位」规则排除）；`lib/v1.0` 型目录在本仓**不存在** | **假需求（观察性）⇒ 关闭**。⚠ 但它与 `R2-4` 是**同一规则的两面**：修 `R2-4`（dotfile 须按文件处理）时必须同时保住 `OPEN-4` 的原始意图（`.github` 须按目录处理）—— 二者无法靠名字区分，须引入第三个信号（见 §9.3） |

### 9.3 `R2-4` 与 `OPEN-4` 的冲突：靠名字判不出来，须换判据

`档①/②` 只靠「basename 是否像扩展名」分流，而 `.github`（目录）与 `.gitignore`（文件）**在名字层面不可区分**。三种可选判据：

| 方案 | 规则 | 代价 |
|---|---|---|
| **A（推荐）尾斜杠显式** | 条目以 `/` 结尾 ⇒ 目录（补 `/**`）；不以 `/` 结尾 ⇒ 按精确文件；`**` 尾缀仍支持 | 要求作者写 `a/b/` 表达目录；与既有「零 throw 全软」兼容（不符即丢弃） |
| B 白名单式 | 保留「点不在首位」+ 对 `/.` 开头的条目单独规定「按文件」 | 又造一组特例，`.github` 与 `.gitignore` 仍然混在一个桶里 |
| C 保留现状 | dotfile 一律当目录 | `.gitignore` 类声明静默失效（`R2-4` 的真后果），且**不告警** |

**本条与 `R2-4` 一并处置**：`R2-4` 的修法应当就是 A，而不是「把 8 位阈值调大」—— 调阈值只解决 `a.typescript`（本仓不存在），解决不了 dotfile（本仓存在）。

### 9.4 核实后的待办口径（唯一权威计数）

| 档 | 条目 | 数量 |
|---|---|---|
| **真需求 · 待修** | `R2-1` `R2-2`（后果订正）`R2-3` `R2-4`（实例订正）`R2-6` `R2-7` `R2-9` | **7** |
| **假需求 · 撤销** | `R2-5`（原文已写「且」）、`R2-8`（「实测」未承诺机检） | **2** |
| **真缺口 · 非待办**（无排期动作） | `OPEN-1` | 1 |
| **关闭**（既有政策/观察性） | `OPEN-2`（含 `B-5`）、`OPEN-4` | 2 |
| **转出**（跨域，不在本 change） | `OPEN-3` → audit 层纪律面 | 1 |
| **需用户拍板**（非真伪问题） | `Q-R2-1`（`R2-3` 修法）、`Q-R2-2`（补不补 `Blocked-by`） | 2 |

> 与 §8 的关系：§8 的 9 条计数不变（那是「提了几条」），本节给的是「核完几条为真」。两者不冲突；`R2-7` 的教训是**同一口径不要在两处各写一遍**，故闭环/真伪的权威计数只在本节。

---

## §10 裁决与修订回填（2026-12-12）

> 本段记录 §9 之后用户的五条裁决，以及据此对四件套做的 v3 修订。**§1/§2 的 findings 原文与 §9 的核实口径均保留**，本段只记「裁决后怎么做」。

### 10.1 五条裁决

| 裁决 | 内容 | 落点 |
|---|---|---|
| **D-1** | **开实装批**，把声明面做出来 | 四件套收口为 **7 Requirement / 22 Scenario**，直接作实装批的判据源 |
| **D-2** | **全修 7 条**真需求 | `R2-1`/`R2-2`/`R2-3`/`R2-4`/`R2-6`/`R2-7`/`R2-9` 逐条修（见 10.2）；`R2-5`/`R2-8` 经 §9.1 核实为假需求，**改为撤销** |
| **D-3** | `R2-3` 走**收窄承诺** | `design.md` D6 增「可见性边界（v3 收窄）」段；`specs` R-5 增同段 ＋ 对照组 Scenario；新开 **OPEN-5** |
| **D-4** | **不补 `Blocked-by`** ——「上游 DAG 可以表达任务时序的话，下游 subtask 不需要」 | `tasks.md` 增 **§0 时序声明**：实测 openspec 的 `tasks.md`/`schemas/` 对 `blocked_by\|depends_on\|dag` **零命中**（无 DAG 字段），时序由实装批的 `wave_plan.deps` 表达（`wave-plan-tools.js:44` 原文「按 DAG 依赖分层为 waves」），并列出两条硬前置 |
| **D-5** | OPEN-3 **并入 I-3 实装批** | `design.md` **新增 D7** ＋ `specs` **新增 R-7**（audit lane 读 `scope.writes` 做越界核对，**告警级、不产拒码**）＋ `tasks` 3.6/4.16/4.17 |

### 10.2 七条修订的落点（逐条可核）

| ID | 修订 | 文件:位置 |
|---|---|---|
| `R2-1` | 4.12 改「`tasks` 描述串**所在行**须同时出现 `intent` 与 `scope`」，并明写禁用 `grep -c ≥ 1`（`wave-plan-tools.js:85` 已有 `scope:"full"`） | `tasks.md` 4.14 |
| `R2-2` | D4 ③ 增 `applyInjectionBudget({ surface: 'taskpack.intentScope', kind: 'perItem' })`；`specs` 增反例 Scenario「不过预算则挤占 cmd/context」 | `design.md` D4、`specs` R-3 |
| `R2-3` | D6 收窄为「仅当次返回体内可见、不持久化」＋ OPEN-5；`specs` R-5 增「可见性边界」段与对照组 Scenario | `design.md` D6、`specs` R-5 |
| `R2-4` | D2 改「**尾斜杠显式**」判据（放弃「按 basename 是否像扩展名推断目录」）；`specs` 增 `.gitignore`（文件）与 `.github/`（目录）对照 Scenario | `design.md` D2、`specs` R-2 |
| `R2-5` | **撤销**（原文已写两处「且」） | §9.1 |
| `R2-6` | 「不动码表」判据改按 **表头行文本 ＋ 表体行形态**，去行号 | `specs` R-6 |
| `R2-7` | `spec-review-report.r1.md` 两处「已闭环 19」→ **17**，补算式 `17 + 11 + 2 = 30` 与 §9.5 勘误段 | `spec-review-report.r1.md` §8.3／§9.4／§9.5 |
| `R2-8` | **撤销**（`batch_status` 透传后人读即可数，原文「实测」未承诺机检） | §9.1 |
| `R2-9` | 去掉「`:278` 附近」的「附近」二字 | `design.md:121` |

### 10.3 修订后体检（可复跑）

| 判据 | 命令 | 读数 |
|---|---|---|
| delta 合法 | `openspec validate intent-scope-declaration --strict` | `Change 'intent-scope-declaration' is valid` |
| 规模 | `grep -c '^### Requirement' / '^#### Scenario'` | **7** Requirement / **22** Scenario |
| 决策面 | `grep -c '^### D' design.md` | **7**（D1..D7，无重复段） |
| 门禁锚 | `anchor_lint.py --report …/spec-review-report.md --layer spec-review` | `{"result":"CLEAN"}` |

### 10.4 一句话结论

**v3 可作实装批的判据源。** 7 条真需求已全修、2 条假需求已撤销并留证据；`OPEN-3` 以 D7/R-7 并入（audit 告警级消费）；
`Blocked-by` 按「DAG 表达时序」的口径改由实装批 `wave_plan.deps` 承载，`tasks.md` 用 §0 声明该事实并列出两条硬前置。
**下一步是建实装批**（`wave_plan` 建批时把 §0 的两条硬前置写成 `deps`）。
