# 设计评审报告 · intent-scope-declaration（事前意图 / scope 声明）

> 方法：`sdflow-spec-review`（阶段二设计评审编排器）。本文件是本轮唯一报告载体。
> **本轮为「主 session 代跑」单镜降级形态**，原因与边界见 §0.0；所有降级点均已显式标注，未伪装成多镜扇出。

---

## §0 对象与前置

| 项 | 取值 | 取证 |
|---|---|---|
| change_dir | `openspec/changes/intent-scope-declaration/` | 目录内 `proposal.md`（21,474 B / 216 行）＋ `code-review-report.md`（177 行）；**无 design.md / specs/ / tasks.md** |
| 产物完整度 | **1/4 artifacts complete** | `openspec status --change intent-scope-declaration` ⇒ `[x] proposal` / `[ ] design` / `[-] specs (blocked by: design)` / `[-] tasks`；`openspec validate … --strict` ⇒ `ERROR Change must have at least one delta` |
| 评审对象 | `proposal.md` 全文（唯一在册产物） | 四件套缺三件，故镜面按「单件审」收窄，见 §0.0-2 |
| 规则根 | `…/sdflow-skills/sdflow-init/assets/workflow` | `bash ~/.sdflow/hack/resolve-workflow.sh --root <repo>` ⇒ rc=0 |
| 宿主档位 | `SDFLOW_HOST=unknown` | `bash ~/.sdflow/hack/resolve-models.sh` stderr 原文：`resolve-models: ⚠ 宿主判不出（CLAUDECODE 与 CODEX_THREAD_ID 均未设置）——HOST=unknown，MUST NOT 猜测` |
| 度量面 | `metrics.enabled: false` | `openspec/config.yaml:90-91` ⇒ 按 skill 不落 `lens-metric` 锚、不调 emitter |
| 蟛蜞锚基 | 分支 `slim/publish-surface-20261207`，本轮 HEAD `bb336b3` | proposal 内所有 `lib/**.js:<n>` 锚在 `627d2f4` 上取；已实测这些文件自 `627d2f4` 起**零改动**（`git diff --numstat 627d2f4..HEAD -- <7 个被引文件>` ⇒ 全部 `UNCHANGED`，仅 `README.md` +1 行且落在 :166 之后 ⇒ `:47` 锚不受影响） |

## §0.0 降级与诚实边界（必读）

1. **单镜降级（host=unknown）**：按 skill 第零步 3「`SDFLOW_HOST="unknown"` → 不 fan-out」，本轮未派任何子代理。广审双镜（strategy / plan-eng）、领域镜、对抗镜、接地镜全部由**主 session** 完成 ⇒ 存在**自查偏置**，与「独立冷视角」不等价。**不得**把本报告读作多镜独立评审。
2. **镜面收窄的实质原因**：change 只有 proposal，`design.md` 缺席 ⇒ 依赖 design 的判据（BASE-12 三镜决策表体、BASE-19 图、BASE-25 组件清单、BASE-29 scope-check 表、BASE-31 切片建议）**不是「审过没发现」而是「无对象可审」**。本报告统一按 `UNVERIFIABLE（缺 design）` 记，不冒充通过。
3. **通则承载不适用**：无派发 ⇒ 未建 `{change_dir}/.outside-voice/` run 目录、未渲染前缀文件、未落 `prefix-version` 回执比对。（附实测：`git check-ignore -q "openspec/changes/intent-scope-declaration/.outside-voice"` 现为**命中**——`.gitignore:50` 已有 `**/.outside-voice/`，即上一轮 code-review 登记的 D-1 已闭环；将来真 fan-out 不再 fail-loud。）
4. **未跑 outside-voice 跨模型第二意见**：host=unknown 时 `SDFLOW_VOICE_RUNNER` 为空，无可用跨模型通道 ⇒ `design-voice` 站点 `runner="none"`。
5. **本报告不修改被审件**：`proposal.md` 一字未动（本轮零写入该文件）。若需修订，回填路径见 §7。

## §0.5 镜面 roster（实际执行，去掉未跑项）

| 镜 | 是否执行 | 执行位 | 说明 |
|---|---|---|---|
| 广审 strategy 镜 | ✅ | 主 session | base R 项：BASE-01/08/09/10/12/13/14/18/22/26/27/30 ＋ 未列明默认落本镜 |
| 广审 plan-eng 镜 | ✅ | 主 session | base R 项：BASE-05/06/16/17/19/25/28 |
| 领域镜（`devex`） | ✅ | 主 session | TG 判定命中 **TG-28**（`wave_plan` 工具签名新增 3 个字段 ＋ 新增一条面向用户的拒码文案）⇒ `spec-checklists/domains/devex.md` DX-01..DX-05 |
| 对抗镜 ×2 | ✅ | 主 session | 角度 A = 隐藏假设；角度 B = 失败模式与乐观估计（分列 §3.1 / §3.2） |
| 接地镜 ×1 | ✅ | 主 session | 核验 proposal 内**全部**代码事实锚（§4，共 32 处锚点位置 / 9 件，逐处读源） |
| design-voice | ⏭ 未跑 | — | host=unknown ⇒ `SDFLOW_VOICE_RUNNER` 空 |
| hr-tg 专属 cross-model | ⏭ 未跑 | — | HR-TG ∩ = ∅ ⇒ 按公式不声明该站点（见 §0.6） |

## §0.6 机读锚（本轮实际执行面的自述）

<!-- sdflow:fanout-capability v1 host="unknown" subagents="unavailable" mirrors="—" -->
<!-- sdflow:step1-broad-review v1 mode="main-session" -->
<!-- sdflow:hr-tg v1 hit="none" declared="TG-05,TG-12,TG-14,TG-15,TG-19,TG-21,TG-22,TG-23,TG-28" evidence="命中判定依据：TG-28 因 wave_plan 工具签名新增 intent/scope/softDeps 三字段＋新增面向用户拒码 GATE_SCOPE_OVERLAP；TG-23 因 §2 给出 A/B 二选一；TG-12/TG-14 因相交判定分支与新门体组件；HR-TG∩（TG-04/06/07/08/09/16/17/26/27）与 declared 集交集为空" -->
<!-- sdflow:outside-voice v1 site="design-voice" host="unknown" runner="none" reason_code="host-unknown" findings="0" truncated="false" -->
<!-- sdflow:declared-sites v1 declared="design-voice" -->

**锚自述边界**：`host=unknown` ⇒ `design-voice` 站点**未执行**（`runner="none"` / `reason_code="host-unknown"` / `findings="0"`），不是「跑了没找到问题」。`declared-sites` 的期望集由公式 `{design-voice} ∪ {hr-tg if HR-TG∩≠∅}` 算出；本轮 HR-TG∩ = ∅（`hr_tg_intersect.py` 输出 `none｜依据模型判定:[TG-05,...,TG-28]`）⇒ 期望集只有 `design-voice`。

---

## §1 广审 strategy 镜（计划级）

### 1.1 已过的项（先说通过面，避免只报问题）

| R 项 | 结论 | 判据 |
|---|---|---|
| BASE-09 清晰度 | **过** | 三个新字段的形状、默认、归一化、豁免规则、IMM 兼容机理逐条写死；`scope` 相交的三个举例可直接落到实现断言 |
| BASE-10 范围 / YAGNI | **过** | 四件事都在同一机制位（建批期声明＋静态预检），未夹带运行期改造；`softDeps` 显式避开 `deps` 语义变更 |
| BASE-18 分解 | **过** | 单一 capability（建批期意图面），未跨独立功能域 |
| BASE-30 正文即最终态 | **N/A** | 触发条件是「改一份已存在的设计/决策文档」；本件为首次创建 |

### 1.2 findings

| ID | 规则 | 一句话实质 | 严重度 |
|---|---|---|---|
| **S-1** | BASE-12（TG-23 命中） | §2 的 A/B 二选一只有「方案 / 做法 / 代价」三列，**缺三镜展开与一句主次判定**；而 TG-23（≥2 合理方案）命中时三镜 + 主次判定 MUST 书面写。当前文本只说「选 A 的实质理由是一枚码一个判据面」，属单镜（系统镜）论证 | **高** |
| **S-2** | BASE-14（TG-22 命中） | 未验证前提只列了「前提一 / 前提二」两条，且**都没写「若不成立方案如何失效」**；另有两条隐含假设未列：① 路径前缀判据足以覆盖真实写域；② 两两比对规模可承受 | 中 |
| **S-3** | BASE-13 | Non-Goals 5 条给了理由但**没有一条附可证伪假设**（BASE-13 要求逐项附） | 低 |
| **S-4** | BASE-22 | 归一化实现细节（`trim()` / 去空 / 去重 / 保序 / 零 `throw`）落在 proposal 层；本 change 无 `design.md` ⇒ 这些内容无处安放，只能留在意图层 | 中 |
| **S-5** | BASE-19（TG-12 / TG-14 命中） | 全文零图（`grep -c '┌\|└\|├\|-->'` ⇒ 0）。相交判定是分支逻辑、新增门体是新增组件，两处都无图 | 中 |
| **S-6** | BASE-01 | 受影响模块识别不全——漏了 `lib/state/gates.js`（门导出面，GR-1）与 `lib/tools/wave-plan-tools.js`（工具签名描述串，GR-4） | **高** |
| **S-7** | BASE-27 | 实装者第 1 小时缺三项：新门体如何挂到 `gates.js` 导出面、拒态 `problems` 的数组形态约定、拒码文案三段怎么写 | 中 |

**S-1 的补证（为什么它不是「样板税」）**：TG-23 的触发条件在 trigger-catalog 里是「≥2 合理方案 / 非显然设计选择」，本件恰是二选一且改的是**门禁判定位置**（B 方案会让一枚码表示两个主体），属非显然选择。BASE-12 的「琐碎决策不强制」豁免在此不成立。

**S-2 的补证**：提案第 136/141 行的两个「前提」实际上写的是「SpecLang 是 vendor 语义」「sdflow 无强制点」，两条都是**已核实事实**（GR 面已逐条通过），不是「认为为真但未验证」的假设 ⇒ 真正的假设面（路径判据充分性、规模）反而没进列表。这是 BASE-14 的实质缺口，不是格式缺口。

## §2 广审 plan-eng 镜（工程级）

| ID | 规则 | 一句话实质 | 严重度 |
|---|---|---|---|
| **P-1** | BASE-05 | 缺「真实生产失败场景」：I-3 的价值论证是结构性的（「靠 Leader 拆任务时记得兜住，而记性不是判据」），**没有一条一手事故读数**。BASE-05 要求每个新 codepath 描述一个真实失败场景 | 中 |
| **P-2** | BASE-06 | 冲突对**报一条还是全报**未定：回显 `{laneA, laneB, overlap, rule}` 是单对形态；而仓内既有取向是「`problems` 逐条留全，不因多码并存而只报首条」（`lib/tools/handoff-assert-guard.js:213` 注释原文）。两两比对下冲突对可能多个，修一条撞下一条会拉长返工循环 | 中 |
| **P-3** | BASE-16 | 无 NFR 数字化：两两比对是 O(n²)，`grep 'O(n\|复杂度\|耗时\|ms\|性能'` ⇒ 0 命中，没给 lane 量级或耗时上限 | 低 |
| **P-4** | BASE-17 | 需求→task 追踪链断：`openspec status` ⇒ 1/4，`tasks.md` 缺席 ⇒ 「需求 ↔ task」这一跳不存在（这是 1/4 结构缺口，见 Q-3） | **高** |
| **P-5** | BASE-25 | 无组件清单：新门体只在 §2 一句「判定体落 `lib/state/gates/scope-overlap.js`」，没有名称/职责/依赖方向的成表；§4 的 MC-8 只有一句依赖方向 | 中 |
| **P-6** | BASE-28 | 无安全面显式声明（N/A 也要声明），且**实际有安全面**：`scope.writes` 的归一化是「零 `throw` 全软」，对**绝对路径与 `..` 逃逸零处置** ⇒ 写了 `../../x` 会被静默当合法模式接受，之后判定逻辑面对绝对路径无定义行为 | 中 |

**P-2 的对照组**：`handoff-assert-guard.js` 的 `problems` 是「逐条留全」，`GATE_PLAN_NO_DECLARATION` 是单条。仓内两种形态都有，故本条不是「一定要全报」，而是「提案没选、也没写为什么选单对」。

## §3 领域镜 `devex`（TG-28）

| ID | 规则 | 一句话实质 | 判定 |
|---|---|---|---|
| **D-1** | DX-02 | 新拒码 `GATE_SCOPE_OVERLAP` 是**面向用户的错误文案**，但提案只给了码名与回显字段，**problem / cause / fix 三段原文全缺**。仓内既有门文案的 fix 句形态可对照 `lib/state/gates/handoff.js:78-80`（「唯一修法是重建批次…」） | **FAIL** |
| **D-2** | DX-03 | `softDeps` 的**名称有对照、默认值无定义**：`intent` / `scope` 都写了归一化与缺省，`softDeps` 只写「新增 `softDeps: string[]`」——缺省什么、非法怎么降级、进不进盘面全部未写 | **FAIL** |
| **D-3** | DX-03 | `wave_plan` 工具的 `tasks` 描述串**逐键枚举现有字段**（`lib/tools/wave-plan-tools.js:45`，`[... , context?, subtasks?]`），新增三字段后不同步 ⇒ 工具面自述与实际能力漂移（`grep -c 'intent\|softDeps' 该文件` ⇒ 0） | **FAIL** |
| **D-4** | DX-01 / DX-04 / DX-05 | N/A：无首次上手路径变更、无废弃/变更既有面、不动 `SKILL.md` | N/A（合规） |

## §4 接地镜（代码事实核验，32 处锚点位置逐处读源）

### 4.1 通过的锚（32 处锚点位置，逐字相符）

`lib/state/store/handoff.js:81`（`recordHandoff` 入参确无 `scope`/`intent`）｜`lib/state/gates/handoff.js:81`（`return { ok:false, code:'GATE_HANDOFF_MISSING' … }`，**行号精确**）｜`lib/state/store/member-gates.js:322`（`const shg = gates.checkSettleHandoffGate(…)`）｜`lib/wave-plan.js:1197`（`export function buildWavePlan(…)`）｜`:1450`（`preflight: normalizePreflight(t.preflight),`）｜`:1455-1458`（IMM-2/3 兼容注释，逐字）｜`:1460-1466`（`context` 归一化 IIFE）｜`:206`（「不参与 `sig`」注释）｜`:238-261`（`normalizeChannelDecl`，`GATE_CHANNEL_INVALID` @ `:242`、`GATE_CHANNEL_UNRESOLVED` @ `:250/253/256`）｜`lib/state/gates/plan-contract.js:24`（`checkPlanContract`）｜`:28-29`（`t.layer !== 'plan'` 早退）｜`:30-31`（`smokeOf(batch)` 豁免）｜`:36-57`（`contract.required_sections` 解析段）｜`lib/state/store.js:337`（`assertWavePlanImmutable`）｜`:343`（`same = (a,b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)`）｜`:351`（`SKIP_FIELDS = new Set(['deps','owner','wave','sig'])`，4 名）｜`:353`（IMM-1）｜`:359-365`（IMM-2）｜`:359-372`（IMM-3）｜`packages/dsh-punky-swarm/README.md:47`（SpecLang vendor ＋ recommend 语义）｜`~/.agents/skills/speclang/speclang-waterfall/assets/MECHANICAL_RULES.md:13/:32/:90/:105`（MC-1 / `reuse_and_boundary` / `impacted_files` / MC-8，四行逐字）｜上游 `<v1>`（`…/artifacts/ext-survey-20261211b/exec/external-survey.md`）`:109/:113/:203/:209/:221/:238/:239/:279`（8 处逐字，含 I-3 与 I-4 行、M-3 概念澄清表、B-2 待证伪项）

### 4.2 不符项

| ID | 位置 | 提案所述 | 实测 | 严重度 |
|---|---|---|---|---|
| **GR-1** | `lib/state/gates.js:423` | `impacted_files.modified[]` 只列 `lib/wave-plan.js` / `discipline.md` / `README.md` | 门导出面是**单行 19 键白名单**（`:423` `return { checkEntryGate: parts.checkEntryGate, … }`）。新门体不挂进这一行 ⇒ `gate_status` / 结算链**根本看不到它**。该文件不在 `modified[]` | **高** |
| **GR-2** | `presets/punky-preset/references/discipline.md` | 「须在 `discipline.md` 的**码表**登记」 | 该文件**没有码表**：`GATE_HANDOFF_MISSING` 8 处命中全在散文行（`:287/:340/:393/:445/:523/:541/:590/:600`），全文仅 `:3` 一处提到「码表」作为**下落目标**，无表体 | **高**（登记落点不存在） |
| **GR-3** | `lib/tools/query-tools.js` | Success Metrics：「读端（`batch_status` / `gate_status`）能看到它们」 | `batch_status` 会**自动透传**（`:216` `wavePlan: wavePlanOf(b, viewApplied)`，schema `additionalProperties:true`）⇒ 这一半成立；但 `gate_status` 只输出门禁面（layer / consume·produce·outputs 缺口 / plan 契约问题 / 装配声明），**不含任务声明字段** ⇒ 除非改 `query-tools.js`，否则 `gate_status` 看不到。该文件不在 `modified[]` | 中 |
| **GR-4** | `lib/tools/wave-plan-tools.js:45` ＋ `lib/wave-plan.js:1418` | 「两字段**加在 tasks 元素上**，与 `consume` / `produce` / `outputs` 同层」 | 工具 schema 是 `additionalProperties: true` ⇒ 新字段会被工具面**静默接受**；而 `buildWavePlan` 的任务投影是**逐键白名单**（`:1418` 起 `layer:`/`role:`/`consume:`/… 逐个 `t.x` 投影）⇒ **只加 schema、忘了投影 = 字段被静默丢弃**（无报错、无告警）。提案未点出这个**双点改动**要求 | **高** |
| **GR-5** | `lib/wave-plan.js:1471` | 「`computeTaskSig` 的输入面是 `{…}`（`lib/wave-plan.js:1471`）」 | `:1471` 是**注释行**（「② 计算 `sha256(canonicalJSON({id,layer,role,deps,produce,outputs,cmd}))` 前 16 hex」）；`computeTaskSig` 定义在 `lib/sig-fingerprint.js`（`lib/wave-plan.js:58` import）、调用点在 `:1475`。输入集读数正确，但语义归属偏差 | 低 |
| **GR-6** | `openspec/changes/engineering-hardening-20261205/proposal.md:15` | 引文「变更没有门…没有强制点，规范就退化为建议」锚 `:15` | `:15` 只有首句；「没有强制点。」在 `:16` ⇒ 引文跨 `:15-16` | 低 |

## §5 机械引用核（实跑）

命令：`python <RULES_ROOT>/tools/findings_ref_check.py --input <tmp>/sr-findings-intent-scope.json --root <repo>`
回执：`{"result":"ok", …}` — **23 条**：14 条 `pass`（GR-1 / GR-3 / GR-4a / GR-5 / GR-6 / A-1 / A-2 / A-3 / B-1 / B-2 / B-3 / D-1 / D-2 / S-4），9 条 `uncheckable(evidence-pack)`（GR-2 / P-4 / S-1 / S-2 / S-5 / P-3 / P-6 / D-3 / B-5），**机械裁掉 0 条**。

> 探针卫生：该 findings JSON 落在系统临时目录 `C:/Users/Administrator/AppData/Local/Temp/`，**未进仓**（`git status --porcelain` 无新增 `*probe*`/`*.json` 探针，见 §7 读数）。

---

## §3 对抗镜（两角度）

### 3.1 角度 A · 隐藏假设（默认 refuted=true，找不到爆点才放过）

| ID | 一句话实质 | 严重度 | 未被反驳的理由 |
|---|---|---|---|
| **A-1** | **`softDeps` 的缺省形态没写，而它决定存量批会不会被 IMM-3 打回**：仓内数组字段的约定是「缺省 `null` 而非 `[]`」（`lib/wave-plan.js:1421/1424/1425` 的 `consume`/`produce`/`outputs` 全是 `Array.isArray(x) ? […x] : null`）。若实装者按 JS 直觉写 `[]`，则存量批重归一化时 `same(undefined, [])` = `"null" === "[]"` **为假** ⇒ `reject('IMM-3')`（`lib/state/store.js:343` 的 `stringify(a ?? null)`）。提案 §5 只对 `intent`/`scope`（都走 `null` 缺省）做了 IMM-3 论证，**漏了 `softDeps`** | **高** | 反证尝试：若实装者照抄 `consume` 的写法就安全。但「照抄」不是契约——proposal 是本轮唯一的意图载体，它没写就等于没约束，且 IMM-3 的失效是**静默打回存量批**，代价在对账面而非报错面 |
| **A-2** | **相交判据三处未定义，任一处置不同都会让门要么误杀要么漏判**：① 「路径前缀」是否按**路径段边界**判未定义 —— 字面串前缀下 `lib` 与 `library/x.js` 会被判相交（误杀）；② 无 `**` 尾缀的条目（如 `packages/…/lib`）按**字面文件**还是**目录**处理未定义（按字面文件 ⇒ 漏判，与该门存在的目的直接冲突）；③ §1 只允许 `**` 尾缀（`proposal.md:70`），§2 举例却用 `a/b/*.js` 单星（`:86`） | **高** | 反证尝试：三个举例（`a/b/**` vs `a/b/c.js`、`a/b/*.js` vs `a/b/c.js`、字面不同前缀）在**实现者自行选定语义**后都自洽。但正是「自行选定」这件事说明判据不可复算，实装批的两组验收（正例/对照组）无法仅凭本 proposal 写出期望读数 |
| **A-3** | **§1 与 §2 的语法口径互相矛盾**：`proposal.md:70` 写「允许 `**` 尾缀」（单星不在语法内），`:86` 的判定举例却以 `a/b/*.js` 相交为真 | 中 | 反证尝试：可读作「`**` 尾缀是额外能力，单星是一般 glob」。但 §1 那句是**排他式**表述（「每条是仓根相对路径模式，允许 `**` 尾缀」），未留单星位置 ⇒ 实装批必须二选一，属必须消歧项 |

### 3.2 角度 B · 失败模式与乐观估计

| ID | 一句话实质 | 严重度 |
|---|---|---|
| **B-1** | **`rule` 枚举自相矛盾**：`proposal.md:84` 把 `rule: 'shared' \| 'ancestor'` 写进**拒绝**回显，但 `ancestor`（祖先关系）在 `:87` 是**豁免放行**条件——放行的东西不会出现在拒绝回显里。要么回显只给 `shared`，要么 `rule` 是「判定依据分类」而非「拒绝原因」，两读的实装结果不同 | 中 |
| **B-2** | **门的实际覆盖率 ≈ 声明率，且这个 fail-open 面未披露**：`intent`/`scope` 首版「不强制」（`proposal.md:78`），而 `GATE_SCOPE_OVERLAP` 只能比对**声明了 `scope.writes` 的** lane ⇒ 两条 lane 都没声明时门永不拒。提案既没写「未声明」的留痕（gap-list / 告警 / 面板标记），也没在 Success Metrics 里给覆盖率读数 ⇒ 「建批期能判出冲突」这条承诺的实际适用范围不明 | **高** |
| **B-3** | **`softDeps` 的「派发顺序提示」没有承载体**：`batch_status` 会透传（§4.2 GR-3），但**派发面** `taskpack_for` 的 `fields` 是固定键白名单（`lib/tools/query-tools.js:340-355`，含 `consume`/`produce`/`outputs`/`hasCheckpoints`/`context`/`preflight`/`resume`/`targets`/`singleArtifactWrite`，**不含 `softDeps`**）⇒ Leader 派发时看的是任务包，而任务包里没有 `softDeps`。⇒ 写入有、读端无 | **高** |
| **B-4** | `smoke: true` 跳过本预检的理由未写：smoke 批豁免的是**产物契约类门**，而写域互相覆盖在 smoke 批里同样发生 | 低 |
| **B-5** | `created[]` 声明含「其测试文件」，但 `/packages/dsh-punky-swarm/test/` 被 `.gitignore:89` 忽略 ⇒ 该交付物在版本控制面不可见（**既有政策，非本 change 引入**，仅提示不要在验收里把它当可审计产物） | 低 |

**反静默压制声明**：以上 6 条（B-1..B-6 编号内 5 条）与 A-1..A-3 均**未被静默丢弃**；被裁掉的条目连同理由见 §6.3。

---

## §6 决策登记区

```
  spec-review-report.md · 拍板三问（决策登记区最顶端，人在设计 HARD-GATE 逐项勾选认/不认）
  ┌───────────────────────────────────────────────────────────────────┐
  │ Q-scope 范围划界认不认？                                              │
  │   自答：锚 proposal `## Non-Goals`（:201-207）——五条非目标把「协议化仲裁 / 改 deps 语义 /    │  [ ] 认  [ ] 不认
  │   改 IMM / 实装 / 跨批 scope 账本」明确划出；但**缺一条**「不做路径通配的语义完备性保证」    │
  │   （见 A-2），该边界目前由实现者自由解释。                                                 │
  │ Q-deps  依赖/顺序认不认？                                             │
  │   自答：**无法自答**——`tasks.md` 缺席（1/4 artifacts），无 Blocked-by、无任务边界。        │  [ ] 认  [ ] 不认
  │   现存顺序信息只有 `## What Changes` 的四条编号与「I-1/I-2 已在 :88 说明为何排在 I-3 前」。   │
  │ Q-risk  风险赌注与对策认不认？                                         │
  │   自答：锚 `sdflow:hr-tg` 的 hit="none"（HR-TG∩=∅）＋ A-1/-2/-3、B-1/-2/-3 六条高/中风险    │  [ ] 认  [ ] 不认
  │   项；对策目前**只有 S-1..S-7 的建议**，proposal 内无对策条目。                              │
  └───────────────────────────────────────────────────────────────────┘
```

<!-- sdflow:gate-questions v1 q="scope,deps,risk" -->

### 6.1 自动决策（主审已定，附理由，可覆盖）

| ID | 决策 | 理由 |
|---|---|---|
| **D-a1** | GR-2（码表不存在）判**成立且必须修**，不因「散文里也提了码」放过 | 提案把登记落点写成 `discipline.md 的码表`，这是**实装批的原文依据**。落点不存在 ⇒ 实装者要么自造一个码表（造第二真源），要么跳过登记（码无权威出处）。两者都比「改一句落点」贵 |
| **D-a2** | GR-1 / GR-4 判**成立**，且**合并为一条实装要求**：新增门体必须同时改 `gates.js:423` 导出面 ＋ `buildWavePlan` 任务投影，缺一即静默失效 | 两处都是「加错了不会报错」的类型（导出面漏挂 = 门不可达；投影漏改 = 字段被丢），正是最该在计划期写死的面 |
| **D-a3** | S-4（实现细节落 proposal）判**不要求本轮改写** | 本 change 无 `design.md`，硬把细节搬到「不存在的 design」不现实。正确顺序是先补 artifacts（Q-3），再在 design 里承接 |
| **D-a4** | BASE-12 / 19 / 25 / 29 / 31 判 **UNVERIFIABLE（缺 design）**，不判 PASS、不判 FAIL | 无对象可审 ≠ 审过没问题。按 §0.0-2 记 |
| **D-a5** | GR-5 / GR-6（行号与跨行引文偏差）判**低优先、可随修订顺带订正** | 两处读数语义正确，只是锚点形态不精确；仓内既有约定「禁按行号引用」也提示不应为行号偏差单开返工 |

### 6.2 需拍板（Q-n，人工设计门逐项勾）

**Q-1｜`GATE_SCOPE_OVERLAP` 该不该新建码（A 方案）还是扩展 `GATE_PLAN_CONTRACT`（B 方案）？**
- 背景与触发：`proposal.md:89-98` 给了 A/B 二选一，但缺三镜展开与主次判定（S-1）。触发面是 `lib/state/gates/plan-contract.js:24` 的 `checkPlanContract` 是**按 lane 跑**且对非 plan 层 `:28-29` 早退 ⇒ 塞进去会让一枚码表示两个主体。
- 选项与代价：
  - **A（新码）**：一枚码一个判据面，与 `GATE_CHANNEL_INVALID`/`GATE_ROSTER_INVALID`/`GATE_ASSEMBLY_INVALID` 同族。代价＝新码必须同时落 `gates.js:423` 导出面 ＋ 码表登记（而码表不存在，GR-2）＋ 文案三段（D-1）。
  - **B（扩 `GATE_PLAN_CONTRACT`）**：零新码。代价＝造出仓内第一个**双主体码**（「plan 产物缺章节」与「两 lane 写域相交」），拒态不可单点断言，既有测试与文档锚点需重新界定。
- 推荐：**A**，但**前提是先把 GR-2 的登记落点定下来**（否则 A 的代价里有一项根本无处落地）。
- 影响面与可逆性：只影响建批期；`scope` 一旦进批即受 IMM-3 冻结 ⇒ 语义回退须重建批次（与 `deps` 同款）。代码层可回退（删调用点）。
- 不裁决的后果：I-3 无法进入实装批；`scope` 字段即使先落也无判据消费，等于造一个纯写入字段（与 §6.3 裁掉的 I-6 同型缺陷）。

**Q-2｜`softDeps` 保留还是砍掉？**
- 背景与触发：`proposal.md:108-118` 提出 `softDeps` 作「派发顺序提示」，明确不进 `deps` / 不进 `commitTaskSig` / 不进 wave 分层 / 不产生门禁后果。但 B-3 实测：派发面任务包 `fields` 是固定键白名单（`query-tools.js:340-355`），`softDeps` 不进去 ⇒ 写入有、读端无。
- 选项与代价：
  - **保留＋补读端**：把 `softDeps` 加进 `taskpack_for` 的 `fields`（一行）＋ 任务包渲染段落。代价＝`query-tools.js` 进 `modified[]`，读面多一个键。
  - **保留但明写「无读端，仅落盘备查」**：代价＝与本次会话已裁的 I-6「对外登记无消费方 = 假需求」自相矛盾。
  - **砍掉**：`softDeps` 出提案，只保留 `intent`/`scope` 两字段 ＋ 一个门。代价＝「排期偏好被迫冒充硬边」这个动机面不解决。
- 推荐：**保留＋补读端（一行）**，理由：一个字段的读端成本是一行白名单，而「声明了却看不见」会立刻制造第二个「无消费方字段」。
- 影响面与可逆性：`query-tools.js` 只增键不改语义（该文件既有注释 `:347` 明写「读面透出（键只增不改）」）⇒ 可逆。
- 不裁决的后果：`softDeps` 按现状进实装批即产出无读端字段，验收时「零门禁副作用」能过、「派发顺序提示生效」无法核。

**Q-3｜先补 design/specs/tasks 再过设计门，还是就 proposal 单件定方向？**
- 背景与触发：`openspec status` ⇒ 1/4 artifacts；`openspec validate --strict` ⇒ `ERROR Change must have at least one delta`。本报告 §0.0-2 的镜面收窄即由此而来。
- 选项与代价：
  - **先补 artifacts 再复审**：`design.md`（承接 S-4/S-5/P-5 的实现细节与图）＋ `specs/`（delta：新字段形状、门判据、`softDeps` 零后果）＋ `tasks.md`（供 Q-deps 自答与 BASE-17）。代价＝一轮额外的 openspec 生成 + 一次复审；收益＝本报告 6 条 UNVERIFIABLE 项变成可审项。
  - **就 proposal 定方向**：直接用本报告 30 条 findings 决定 I-3 去/留，artifacts 留给实装批自己补。代价＝A-1/A-2/B-1 这类「判据不可复算」的洞要在实装期才暴露，那时改 `scope` 语义已受 IMM 冻结。
- 推荐：**先补 artifacts 再复审**，理由＝本报告的最高价值 findings（A-1/A-2/B-1）全部落在「判据必须写死才能实现」的面上，而 design 正是写死它的载体；proposal 层再迭代也压不住这三条。
- 影响面与可逆性：纯新增文件，不动既有面；可逆（删目录即回退，proposal `:183-186` 已声明）。
- 不裁决的后果：I-3 停在 1/4，任何「下批实装」都要在缺判据的情况下开工。

**Q-4｜`scope.writes` 的路径语法收敛到哪一档？**
- 背景与触发：A-2/A-3——段边界语义、无尾缀条目的目录语义、单星是否支持，三处未定义，且 §1 与 §2 自相矛盾。
- 选项与代价（三档，按实现成本升序）：
  - **档 1（最窄）**：只认两种形态——`path/to/file.ext`（精确文件）与 `path/to/dir/**`（目录递归）；其他形态归一化为 `null`（走既有「零 throw 全软」）。代价＝作者必须写全 `/**`，写漏就静默失效（B-2 的 fail-open 面变大）。
  - **档 2（推荐）**：加一条**归一化规则**——无 `*` 尾缀且不含扩展名的条目自动补 `/**`；段边界敏感匹配（`lib` 不命中 `library/x.js`）；**不支持单星**（并把 `:86` 的举例改掉）。代价＝多一条归一化分支 ＋ 一条需写进判据的边界约定。
  - **档 3（最宽）**：完整 glob（单星 + 双星 + `?`）。代价＝要自带匹配器或引依赖；`package.json` 目前无 glob 依赖，属新增依赖面。
- 推荐：**档 2**，理由＝它把「作者少写 `/**` 就静默失效」这个最大 fail-open 面堵掉，且不引入依赖。
- 影响面与可逆性：纯建批期判定，可逆。
- 不裁决的后果：实装批只能自选一档，选窄档则门覆盖率低（与 B-2 叠加），选宽档则多一条依赖面。

### 6.3 已裁掉（反静默压制：原始发现 + 裁掉理由，可审计）

| ID | 原始发现 | 裁掉/降级理由 |
|---|---|---|
| **X-1** | 「GR-1（`gates.js` 导出面未列入 `modified[]`）不构成缺陷——`impacted_files` 只是提实现计划，实装时自然会加」 | **不成立**。`impacted_files` 的功能正是「该改却漏列」的防线（`MECHANICAL_RULES.md:90` 要求 modified/created 双存在）。导出面是本设计**唯一可达性入口**，漏列会让实装批的验收清单缺一项，而缺项不报错 |
| **X-2** | 「S-3（Non-Goals 缺可证伪假设）与 S-5（零图）属样板税，可免」 | **降级为低/中，不裁**。S-3 按 BASE-13 明文要求「每条附可证伪假设」⇒ 保留但低；S-5 的 TG-12/TG-14 是本件**自己声明命中**的触发（相交判定是分支、新门体是组件）⇒ 保留中 |
| **X-3** | 「A-1（`softDeps` 缺省 `[]` 会撞 IMM-3）是伪问题——仓内既有数组字段全用 `null`」 | **降级为反证面，不裁**。反证成立（照抄 `consume` 即安全），但 proposal 是本轮唯一意图载体，未写即未约束；且 IMM-3 失效的代价是**静默打回存量批**而非报错。已把该反证写进 A-1 的「未被反驳的理由」列 |
| **X-4** | 「B-2（未声明 ⇒ 门 fail-open）属设计选择，不是缺陷」 | **不成立**。「不强制」确实是明文选择，但**未披露覆盖率后果**且 Success Metrics 用了「建批期能判出冲突」这种无限定语 ⇒ 读者会误以为门是全覆盖的。降级为「须补一句适用范围声明」而非改设计 |

### 6.4 拒判清单（dismissed：审视过、判为不构成问题）

| 位置 | 理由 |
|---|---|
| 不新增 `GATE_*` 码的纪律是否被本提案违反 | 不违反。`proposal.md:93/213` 明写「R-X-6 只在该批生效，落实现时由那一批 spec 授权」；本次会话 A-1 批也只是**扩表**未新增码，无冲突 |
| `intent`/`scope` 不进 `computeTaskSig` 会不会漏掉内容变更 | 不会。`sig` 的职责是「任务内容指纹」用于冻结判定，而 `intent`/`scope` 本身受 IMM-3 冻结（建批后不可改）⇒ 不靠 `sig` 也冻得住 |
| `reads?` 字段是否应参与相交判定 | 不应。并发冲突只由写域产生；读-写不冲突是 MPAC 侧的既有口径（`<v1>:109` 的 scope 是资源集，本提案收窄到 writes 是合理简化） |
| `smoke: true` 批跳过本预检是否破坏对称性 | 不破坏对称性本身（与 `smokeOf` 豁免同构），只缺一句理由（已记 B-4，低） |
| `scope` 与 `subtasks[].target` 是否重复声明写域 | 不重复。`target` 是单文件 mtime 判据面（核「改没改」），`scope.writes` 是跨 lane 冲突面（核「会不会撞」），两者主体不同 |

## §7 结论

**一句话**：**方向成立、判据未成型 ⇒ 不放行实装，先补 design/specs/tasks 再过一次设计门。**

1. **成立面**：核心机制位选得准（事前声明 vs 事后断言，`<v1>:113` 的原话），入口边界也守住（派发前重评 + 池内 `task_update`/`batch_tasks_add`，不在运行期改图）；**32 处锚点位置逐处读源、全部命中且逐字相符**（跨 9 件），说明提案不是凭印象写的。
2. **不成型面**：**30 条 findings（高 10：S-1 / S-6 / P-4 / GR-1 / GR-2 / GR-4 / A-1 / A-2 / B-2 / B-3；中 11：S-2 / S-4 / S-5 / S-7 / P-1 / P-2 / P-5 / P-6 / GR-3 / A-3 / B-1；低 6：S-3 / P-3 / GR-5 / GR-6 / B-4 / B-5；域镜 FAIL 3 未标档：D-1 / D-2 / D-3）**——10 条高档全部指向同一件事——**判据边界没写死**：路径匹配语义（A-2/A-3）、未声明时的行为（B-2）、`softDeps` 的缺省形态（A-1）、门的可达性（GR-1/GR-4）、登记落点不存在（GR-2）。这些在 proposal 层再迭代也压不住，必须在 design 层写死。
3. **结构性前提**：change 处于 1/4 artifacts（`openspec status`），`design.md` 缺席使 BASE-12/19/25/29/31 五项判据**无对象可审**——本报告按 `UNVERIFIABLE` 记，不冒充通过。
4. **建议的下一步顺序**：① 答 Q-1/Q-4（判据口径）→ ② 补 `design.md`（承接 S-4/S-5/P-5、写死 A-1/A-2/B-1）＋ `specs/` delta ＋ `tasks.md` → ③ 复审（第二轮设计门）→ ④ 才决定是否开实装批。Q-2/Q-3 可随 ②一起定。
5. **本轮读数（可复跑）**：
   - `openspec status --change intent-scope-declaration` ⇒ `Progress: 1/4 artifacts complete`
   - `python <RULES_ROOT>/tools/findings_ref_check.py --input <tmp>/sr-findings-intent-scope.json --root <repo>` ⇒ `{"result":"ok"}`，23 条（14 pass / 9 uncheckable / 0 fail）
   - `python <RULES_ROOT>/tools/hr_tg_intersect.py --tg-set "TG-05,TG-12,TG-14,TG-15,TG-19,TG-21,TG-22,TG-23,TG-28" --trigger-catalog <RULES_ROOT>/trigger-catalog.md` ⇒ `none｜依据模型判定:[…]`
   - `git status --porcelain` ⇒ 4 条既有 video-team 脏件（3 改 1 删）＋ 本报告（`?? openspec/changes/intent-scope-declaration/spec-review-report.md`）；**无新增探针、`proposal.md` 未被改动**（仓库卫生红线：临时 findings JSON 落系统临时目录，未进仓）

---

## §8 裁决与残差处置回填（2026-12-12，同轮闭环）

> 本段为**同一轮内**的回填，不改动 §1–§7 的原始判定（它们是对「只有 proposal」那个工作面的结论）。
> 事实变化：用户对 §6.2 的四条 Q 全部裁决，随后补齐了 `design.md` / `specs/plan-intent-scope/spec.md` / `tasks.md`。
> 因此 §0 的「1/4 artifacts」「4 条 UNVERIFIABLE」在**本段之后不再成立** —— 保留为取证历史。

### 8.1 用户裁决（四条）

| Q | 裁决 | 对原 findings 的影响 |
|---|---|---|
| **Q-1** 新码 vs 扩码 | **两种都不选：不新增门，`scope` 只作声明字段** | `S-1`（三镜）转为「为何不建门」的 ADR（`design.md` D1）；`GR-1`/`GR-2`/`B-1`/`B-4`/`D-1` 随「无门」消解 |
| **Q-4** 路径语法档位 | **档 2**：无扩展名条目自动补 `/**`、段边界敏感、不支持单星 | `A-2`/`A-3` 由 `design.md` D2 的四档表 ＋ 段边界反例闭环 |
| **Q-2** `softDeps` 去留 | **砍掉**，只留 `intent`/`scope` | `A-1`/`B-3`/`D-2` 随字段删除消解；但 `A-1` 的 **IMM-3 恒写 `null` 机理被保留并升级为硬约束**（`design.md` D3） |
| **Q-3** I-3 下一步 | **先补 `design/specs/tasks` 再复审** | 本段 §8.2 即补齐结果；§7 建议顺序的 ②已执行，③（第二轮设计门）待开 |

### 8.2 artifacts 补齐读数（原 §0 的 1/4 已不成立）

> **编号消歧（必读）**：本表左列的 `P-1..P-4` 指 **`proposal.md` 的验收判据表**，与本报告 §1/§2 里的 findings 编号 `P-1..P-4`（`P-1` 缺一手失败场景 / `P-4` 需求→task 追溯）**同名不同物**。核 19/9/2 计数时请勿混读。

| 判据 | 命令 | 读数 |
|---|---|---|
| 四件套齐备（原 `P-1`） | `openspec status --change intent-scope-declaration` | `Progress: 4/4 artifacts complete`（`[x] proposal` / `[x] design` / `[x] specs` / `[x] tasks`） |
| delta 合法（原 `P-2`） | `openspec validate intent-scope-declaration --strict` | `Change 'intent-scope-declaration' is valid` |
| 术语正字（原 `P-3`） | `grep -rnE 'reuse[d]_and_boundary' openspec/changes/intent-scope-declaration/ \| wc -l` | **0**（正字 `reuse_and_boundary` 在 proposal 4 处、design 1 处） |
| 未实装代码（原 `P-4`） | `git status --porcelain -- packages/dsh-punky-swarm/lib packages/dsh-punky-swarm/test` | **空输出** |

规模：`proposal.md` 221 行 · `design.md` 256 行 · `specs/plan-intent-scope/spec.md` 120 行 · `tasks.md` 48 行。

### 8.3 30 条 findings 的逐条归宿

> ⚠ **本表的计数已被 §9 冷复审订正**：原记「已闭环 19 / 消解 9 / 挂账 2」（**该 19 为错值，正确 17**，见 §9.4），实测应为 **已闭环 15 / 消解 11 / 未闭环 4**（`S-3`、`P-4` 从「已闭环」落到未闭环；`S-7`、`P-2` 实为「消解」却记进已闭环）。差额已由 §9 与 `design.md` v2 逐条修掉，本表保留为**当时的自述**以备审计。

| 归宿 | 条目 | 说明 |
|---|---|---|
| **已闭环（随补齐对象）** | `S-1` `S-2` `S-3` `S-4` `S-5` `S-7` `P-2` `P-3` `P-4` `P-5` `P-6` `D-3` `GR-3` `GR-4` `GR-5` `GR-6` `A-2` `A-3` `B-2` | 落点见 `design.md` 的 `## 设计审 findings 对账` 表（逐条给处置与载体） |
| **随用户裁决消解（不做就没有）** | `S-6` `GR-1` `GR-2` `D-1` `D-2` `A-1` `B-1` `B-3` `B-4` | 不建门 ⇒ 无新码、无码表登记、无门可达性、无 `rule` 枚举、无 `softDeps`；其中 `A-1` 的机理**升级**为 `design.md` D3 的硬约束 |
| **仍挂账（既有政策/已知弱点）** | `P-1`（缺一手事故读数）、`B-5`（`test/` 被 `.gitignore:89` 忽略） | 记入 `design.md` `## 开放问题` 的 OPEN-1 / OPEN-2，不在本 change 处置 |
| **由 UNVERIFIABLE 转为已审** | `BASE-12`（D1 三镜＋主次判定）、`BASE-19`（组件与依赖图）、`BASE-25`（组件清单）、`BASE-29`（N/A：无版本化多文件协议变更）、`BASE-31`（N/A：无切片建议契约面） | 前 3 项已有对象可审；后 2 项按 N/A 显式记（合规声明已在 `design.md` 的 `## Compliance`） |

### 8.4 一句话结论（更新 §7）

**原判「方向成立、判据未成型 ⇒ 不放行实装」在裁决前成立**；裁决后范围收窄为「两个声明字段 ＋ 档 2 归一化 ＋ 两个读端」，
判据边界已由 `design.md` D2/D3/D4 写死。**仍未放行的是「实装」这一步** —— 下一道门是 §8.2 之后的**第二轮设计门**（Q-3 的第 ③ 步），
不是代码评审。

---

## §9 冷复审（独立冷上下文）及其结果 —— 含一条**我方勘误**

> 方法：按 `assign_check` 判 B 档，派**单个 subagent**（fresh context，不带本会话种子）做对抗式复核，
> 目标是**设法推翻** §8.3 的闭环宣称。交办面：轴一逐条核 30 条 findings；轴二查新写的四件套自身有没有新洞。
> 它的原始交付未做改写，其结论摘录与我的复核如下。

### 9.1 冷复审结论摘要

| 面 | 它的判定 |
|---|---|
| 闭环率 | 真闭环 **15** / 消解 **11** / 未闭环 **4**（对比 §8.3 原宣称 19/9/2） |
| 新洞 | **12 条**（high 1 / mid 5 / low 6，编号 `NR-1..NR-12`） |
| 一句话 | 原版**不能进入实装** —— `NR-1` 把「成员可见」改在了错的地方、R-1 的反例在真实代码路径上构造不出来 |

### 9.2 我方勘误 · `GR-2` 原判**不成立**（这是我记错了）

| 面 | 我 §4.2 的原记录 | 实测复核（本轮） |
|---|---|---|
| 码表是否存在 | 「`discipline.md` **无码表**」（判 **高**，并在 §6.1 D-a1 定「成立且必须修」） | **存在**：`presets/punky-preset/references/discipline.md:1167` = `## 附录 A 门禁码表（码 → 触发条件 → 处置锚点）`；`:1215` 即表内 `GATE_HANDOFF_MISSING` 行 |
| `GATE_HANDOFF_MISSING` 命中数 | 「8 处，全在散文行」 | **10 处**：`287 340 393 445 523 541 590 600 830 1215`，其中 `:1215` 在码表内 |

**错因（如实登记）**：我当时的命令是 `grep -n "GATE_HANDOFF_MISSING\|码表\|GATE_CHANNEL_INVALID" … | head -10` ——
前十行恰好被 `GATE_HANDOFF_MISSING` 的命中占满，`:1167` 的码表**从未进入输出**。**截断造成的假阴性，我写成了「不存在」。**
这是一次「读数单位/截断未声明」的典型误判，与我在本报告 §4 通则里自己写的「只给数字不给单位的读数按不可复现处理」是同一类错误。

**连带订正**：
- §6.1 的 **D-a1**（「GR-2 判成立且必须修」）**撤销**。
- 真正能支撑「不建门」的仓内依据，比原 `GR-2` 有力且**是既有红线**：
  `discipline.md:1182` 的 **C-6 拒码面红线** ——「**不新造 `GATE_*` 拒码**……**唯一例外** = `GATE_BATCH_TERMINAL`」；
  配合 `:1171` 的归口纪律（新增任何码/事件必须同批写入本表）。`design.md` 的 D1 已据此重写。

### 9.3 冷复审 12 条新洞的处置（全部已落，落点在 `design.md` 的 `## 设计审与冷复审 findings 对账`）

| ID | 严重度 | 一句话 | 处置落点 |
|---|---|---|---|
| `NR-1` | **high** | 成员实际读到的是 `composeWorkerPrompt` 生成的**正文**，而 `taskpackInputOf` 是固定键映射（`dispatch-taskpack.js:89-116`，`context` 在 `:106`）⇒ 只改 `fields` 时正文里仍无两字段 | `design.md` D4 扩为**三改动点**（渲染入参 / 正文段 / `fields`）＋ 组件图补 `composeWorkerPrompt` 链路；`specs` R-3 增「反例对照：只改 `fields` 时 `text` 不含该段」 |
| `NR-2` | mid | 新告警码不登记会走 `WARN_EVENT_OF[w.code] ?? EVT.EVT_GATE_ROLE_INVALID` 兜底，落成**错标签** `gate.role_invalid` 事件（`wave-plan-tools.js:152-155`，`:34-36` 注释已警告） | 新增 `design.md` **D6**＋`specs` **R-5**＋`tasks` 3.1/3.2 |
| `NR-3` | mid | R-1 的「`reads` 写 `[]` 破 IMM-3」**不可复算**：`store.js:359` 只按顶层键并集比较、`:361` 整值比较 ⇒ `reads` 从不被单独比；且存量任务无 `scope` 键 ⇒ 归一化必得 `null` | `design.md` D3 **重写**（IMM-3 面在 `scope` 层，不在 `reads` 层）；`specs` 对应 Scenario 换成「`scope` 整体降级」 |
| `NR-4` | mid | `created[] = 空` 与 tasks 4.6「新增测试文件」矛盾；且 `test/`、`scripts/dev/` 均 `git ls-files` ⇒ 0 件 ⇒ 判据不可从干净克隆复跑 | `design.md` `## 影响面` 改为 `created[]` = 1 个测试文件；OPEN-2 明写「只承诺本机可复跑」；`tasks` 4.13 下加同一声明 |
| `NR-5` | mid | 档① 精确文件的匹配语义未定义（只写了 `**` 模式的段边界） | `design.md` D2 档①「按整串全等比较」；`specs` R-2 增 Scenario「档① 按全等、不按前缀」 |
| `NR-6` | mid | `reads` 全丢时的落盘形态未定义；`specs`「三个字段缺省」指代不明 | `design.md` D2 不变式②；`specs` R-1 改逐字段列举 ＋ Scenario「`reads` 全被丢弃」 |
| `NR-7` | low | 「档」字三义（方案档位 / 归一化档 / 档 2）＋ 三档/四档自相矛盾 | `proposal.md` §1 增一句「方案档位 = 2、归一化档 = 四档」显式消歧；全change 统一「四档」 |
| `NR-8` | low | 匹配实现句自指空转（「把 `/**` 换成 `/**`」） | `design.md` D2 重写为「去掉 `/**` 尾缀后按段数组逐段比较」 |
| `NR-9` | low | `.github` / `node_modules/.bin` 这类带点目录会被档①误判为精确文件 ⇒ 静默漏判；反斜杠未进丢弃面 | `design.md` D2 加「点不在 basename 首位」判据 ＋ 反斜杠进档④；残留边界（`lib/v1.0` 型目录）登记 OPEN-4 |
| `NR-10` | low | R-4 一个需求两个主体（零门禁后果 ＋ 告警行为），与本设计自己否掉 B 方案的理由同型 | `specs` 把告警拆成 **R-5**；`tasks` 相应改绑 |
| `NR-11` | low | 本报告 §8.2 的 `P-1..P-4`（proposal 验收表）与 findings 的 `P-1..P-4` 撞名 | 本节上游的 §8.2 已加「编号消歧」引用块 |
| `NR-12` | mid | D1 的 ADR 依据含错误读数（就是 9.2 的 `GR-2`），且漏掉真正成立的仓内红线 `discipline.md:1182` | `design.md` D1 改用 C-6 作决定性依据，并明标 v1 读数错误 |

**冷复审另推翻的相邻判断（我接受）**：`GR-2` 全条（见 9.2）。**它没有推翻、我也确认成立的**：`A-1` 的原机理
（`softDeps` 若作**顶层**任务键，缺省 `[]` 对无该键的存量任务确实得 `same(undefined,[]) === false`）——
出问题的只是把它原样搬到**嵌套**的 `scope.reads`（即 `NR-3`）。

### 9.4 订正后状态

- 30 条 findings 归宿：**已闭环 17**（`S-1 S-2 S-3 S-4 S-5 P-3 P-4 P-5 P-6 D-3 GR-3 GR-4 GR-5 GR-6 A-2 A-3 B-2`）、**消解 11**（`S-6 S-7 GR-1 GR-2 B-1 B-3 B-4 D-1 D-2 A-1` 与 `P-2`）、**仍挂账 2**（`P-1`、`B-5`）——**算式：17 ＋ 11 ＋ 2 = 30**（`GR-1`/`S-6` 只计入「消解」一侧，v1 曾两侧重复计数致误报 19，见 §9.5）。
  注：`GR-2` 属「原 finding 被证伪（记不成立）」，不计入闭环率分子，避免把「提错了」算成「改对了」。
- 冷复审 12 条新洞：**12/12 已落**（落点见 9.3）。**无一条被判为「驳回不改」**。
- 四件套体检：`openspec status` ⇒ `4/4 artifacts complete`；`openspec validate --strict` ⇒ `is valid`（见 §9.5 本轮复跑）。
- **是否可进实装**：原版**不可**（冷复审判 high 的 `NR-1` 会让唯一收益面落空）；本 v2 已逐条修，**但仍建议再过一轮冷复审**
  —— 我自己刚改完的 12 处，独立性又回到零，与 §9 的初衷相同。

### 9.5 计数勘误（第二轮设计门 `R2-7` 指出，2026-12-12 修正）

- **错值**：§9.4 原写「已闭环 19」，而该句自列只有 **17** 个 ID，且 `GR-1`/`S-6` 同时出现在「消解 11」里 ⇒ 双侧重复计数。
- **正解**：`30 − 消解 11 − 挂账 2 = 17`；`17 + 11 + 2 = 30` 自洽。§9.4 已改。
- **教训**：闭环率的分子分母必须在**同一处**给算式；只给一个总数会让「提错了」与「改对了」混算。
  另：`GR-2` 属「原 finding 被证伪」，按口径**不进**闭环率分子（避免把提错算成改对）。
