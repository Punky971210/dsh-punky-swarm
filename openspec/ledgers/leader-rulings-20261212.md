# 裁决台账 · 2026-12-12（外部调研后续迭代方向）

> 记 2026-12-12 两轮 sdflow 评审残差的裁决。每条含「编号 / 内容 / 依据 / 处置」；依据一律可复跑或可读源。

## LR-1 · F-08（全畸形批被报成「旧批」）→ 改规范措辞，实现不动

- **内容**：`legacy-schema` 只看 `schemaBearing === 0`，全畸形批也会得一条 `legacy-schema{count:N}`。
- **依据**：规范原先未定义「批级槽 vs 结构维」口径；`anomalies` 在 `lib/` **零消费方**；`malformed-event` 已带 `index` 可区分。
- **处置**：`specs/event-schema/spec.md` 新增 Requirement「批级聚合槽只回答版本面」；文件头 `:55` 措辞改「本批无可用版本」。实现零逻辑改动（`249e760`）。

## LR-2 · F-09（`mixed-schema.total` 含 malformed）→ 判假需求（规范内行为）

- **内容**：`total` 含 malformed 事件。
- **依据**：spec `:65-66` **明写**「`total` 为事件总数（SHALL 含 malformed 事件）」⇒ 实现与规范逐字一致；要改属**规范语义变更**而非缺陷修复。
- **处置**：维持现状；spec 加澄清「`bearing`/`total` 只读作版本分布，不读作结构质量」（`249e760`）。

## LR-3 · G-4（`schema: undefined`/`NaN` 读面失真）→ 判假需求，不排期

- **依据**：`newEvent` 恒写整数（`store/events.js:154`）；`readBatch` 走 `JSON.parse`（`store.js:192`）；真实批抽样 3 个 ⇒ 事件 `"schema"` 只有 `1`；`projectReplay` **0 消费方**。`undefined`/`NaN` 在 JSON 链路上不可产生。
- **处置**：spec 新增 Requirement「版本判据只覆盖 JSON 可表达值」（`249e760`）。

## LR-4 · I-6 / G-3 / G-6 / F-06 → 全判假需求，只备查

| 编号 | 一句话实质 | 判定依据 |
|---|---|---|
| I-6 | gap-list 已由 `acceptance-coverage.js:112` 的 `GAP_LIST_SECTIONS` 机械消费（`:209-211`、`gapViewOf` `:347`），内部契约带牙 | 「对外登记」无消费方 |
| G-3 | B-16 的 28 行是 `-i` 口径（敏感 23） | 只存在于已收口批的 `plan/spec.md`，无 live 消费者 |
| G-6 | 两门 `missing` 文案不同形（`edge:up->dn` vs `handoff:up->(dn)`） | 同上，措辞级、无消费者 |
| F-06 | `discipline.md` +9 行致 ≥95 外部行锚漂移 | `lib/`/`presets/` 对其实测 0 处行锚；`test/` 仅 1 处**注释**锚且开工前已失效 |

**处置**：进 gap-list 备查，不进排期，不得被下游当既有缺口引用（N11）。

## LR-5 · I-5（判据自审面 / Goodhart）→ 不采纳

- **需求源核实**：Qualixar OS 论文 §7.2 四信号（跨模型熵 / 校准差 / 分数膨胀 / 多样性坍塌）↔ `src/quality/goodhart-detector.ts`（298 行，risk 四档，medium 换 judge / high 弃该轮重跑）。
- **前提不成立**：四信号作用于**连续评分 + 多 judge 可比**；蟛蜞交付判定是**布尔门**（8 硬门 + 1 软 preflight），无 judge、无分数。
- **用户裁决**：「现有管线使用 sdflow 审计，和 goodhart 的跨模型审计不同类，无法照搬」。
- **处置**：不立项；蟛蜞既有「反假绿」纪律（对照组、变异对照、删探针复跑、`GATE_SETTLE_EMPTY_OUTPUT`、`GATE_ACCEPTANCE_UNCOVERED`）视为等价物，仅登记于此。

## LR-6 · A-1（断言可核形态）→ 扩表 ＋ 仓内可重跑对象优先

- **现状核实**：`handoff-assert-guard.js:125` 词表 5 值（`node|npm|Select-String|grep|git`），`FILE_LINE_RE`（`:150`）已开放式放行 ⇒ 白名单只落在命令支；三次独立误伤（研究类 lane 用 `curl`/`web_fetch`）。
- **口径澄清（重要）**：仓内「放弃白名单改黑名单」的既有裁决**不覆盖本判据** —— `l3-tool-ban.json` 是**工具限制**黑名单（2026-09-14 裁决）、`#6 路径白名单` 被重定性为「契约一致性校验」；而可核性不是工具权限，是「证据能否被别人重跑」。
- **用户裁决**：「先扩表，拟定把交接物定位在可在仓内重跑对象，其他形式只做兜底」；「本轮不加（读数可判真假约束），只改判定形态」。
- **处置**：批 `assertion-verifiability-forms` —— 词表 5→8（新增 `curl`/`gh`/`web_fetch`）＋ 取向声明（仓内可重跑对象优先、外部命令兜底）＋ 测试 V-6/V-7（含 `echo`/纯文本反例）。**不改否定式**（design D1）。

## LR-7 · I-3（plan 层 intent＋scope）→ 先过 spec-review，再定实施

- **依据**：提案 216 行已在 `openspec/changes/intent-scope-declaration/proposal.md`，未过 `sdflow-spec-review`；实施要动 plan 契约与 IMM 例外集。
- **处置**：先让提案过一轮 spec-review（判据/代价/回滚是否齐备），再决定是否实施。
- **执行结果（2026-12-12 补记）**：已跑 `sdflow-spec-review`（`SDFLOW_HOST=unknown` ⇒ 主 session 单镜降级；`anchor_lint` ⇒ `CLEAN`），报告落 `openspec/changes/intent-scope-declaration/spec-review-report.md`。**结论 = 方向成立、判据未成型 ⇒ 不放行实装**：30 条 findings（高 10 / 中 11 / 低 6 / 域镜 FAIL 3 未标档）、4 条 UNVERIFIABLE（缺 design）、4 条待拍板。详见 LR-8。

## LR-8 · I-3 设计审结论 → 先补 artifacts 再过设计门，不实装

- **内容**：`intent-scope-declaration` 处于 **1/4 artifacts**（`openspec status` ⇒ `[x] proposal` / `[ ] design` / `[-] specs` / `[-] tasks`；`openspec validate --strict` ⇒ `ERROR Change must have at least one delta`）。设计审在该结构下完成，镜面按单件收窄（`BASE-12/19/25/29/31` 判 `UNVERIFIABLE（缺 design）`，不冒充通过）。
- **六条高严重度 findings（判据边界未写死，proposal 层迭代压不住）**：
  - `A-2` 路径相交判据三处未定义（段边界 / 无 `**` 尾缀条目的目录语义 / 单星）⇒ 判据不可复算，实装批写不出期望读数。锚 `proposal.md:86`。
  - `A-1` `softDeps` 缺省形态未写。仓内数组字段约定是缺省 `null`（`lib/wave-plan.js:1421/1424/1425`），若按 `[]` 写则存量批重归一化 `same(undefined, [])` = `"null" !== "[]"` ⇒ `IMM-3` 静默打回（`lib/state/store.js:343`）。提案 §5 只论证了 `intent`/`scope`。
  - `B-2` 门实际覆盖率 ≈ 声明率且未披露：字段首版不强制（`proposal.md:78`）⇒ 两条 lane 都未声明时门永不拒。
  - `B-3` `softDeps` 无派发面读端：`taskpack_for` 的 `fields` 是固定键白名单（`lib/tools/query-tools.js:340-355`）⇒ 「派发顺序提示」无承载体。
  - `GR-1`＋`GR-4` 门的可达性双点改动未列：新门体必须同时改 `lib/state/gates.js:423` 导出面与 `buildWavePlan` 任务投影（`lib/wave-plan.js:1418` 起逐键白名单，漏改则字段被静默丢弃），两点都不在 `impacted_files.modified[]`。
  - `GR-2` 登记落点不存在：提案写「在 `discipline.md` 的码表登记」，实测该文件**无码表**（`GATE_HANDOFF_MISSING` 8 处全在散文行 `:287/:340/:393/:445/:523/:541/:590/:600`）。
- **已通过面（不裁）**：**32 处锚点位置逐处读源、全部命中且逐字相符**（含 `gates/handoff.js:81`、`store.js:337/343/351/353/359-365/359-372`、`MECHANICAL_RULES.md:13/32/90/105`、上游 `<v1>` 8 处）；`BASE-09/10/18` 过；`BASE-30` N/A（首次创建）。
- **处置**：不实装。下一动作顺序 = ① 答 Q-1/Q-4（判据口径）→ ② 补 `design.md` ＋ `specs/` delta ＋ `tasks.md` → ③ 复审（第二轮设计门）→ ④ 才决定是否开实装批。Q-2/Q-3 随 ②一起定。
- **可复跑读数**：`python <RULES>/tools/anchor_lint.py --report …/spec-review-report.md --layer spec-review …` ⇒ `{"result":"CLEAN"}`；`findings_ref_check.py` ⇒ `{"result":"ok"}` 23 条（14 pass / 9 uncheckable / 0 fail）；`hr_tg_intersect.py` ⇒ `none`。

## LR-9 · I-3 四条裁决 → 范围收窄为「纯声明面」，artifacts 已补齐 4/4

- **内容**：设计审给出 4 条待拍板（`spec-review-report.md` §6.2 Q-1..Q-4），用户 2026-12-12 逐条裁决：
  1. **Q-1「两种都不选：不新增门、只落声明字段」** —— 否决 A（新码 `GATE_SCOPE_OVERLAP`）与 B（扩 `GATE_PLAN_CONTRACT`）。
     依据是计划期实测出的两项代价：登记落点「`discipline.md` 码表」不存在（LR-8 `GR-2`）、门可达性需同时改 `gates.js:423` 与任务投影（`GR-1`/`GR-4`）；
     且字段不强制时门覆盖率 ≈ 声明率（`B-2`）。
  2. **Q-4「档 2」** —— 无扩展名条目自动补 `/**`、段边界敏感、不支持单星。
  3. **Q-2「砍掉 `softDeps`」** —— 只留 `intent`/`scope`；但 `A-1` 的 IMM-3 恒写 `null` 机理被保留并升级为硬约束（`design.md` D3）。
  4. **Q-3「先补 design/specs/tasks 再复审」**。
- **处置（已执行）**：`proposal.md` 重写（删门与 `softDeps`，补需求优先级 P0/P1/P2、开放问题、假设含失效影响、逐条可证伪的 Non-Goals）；
  新建 `design.md`（D1 三镜＋主次判定的 ADR、D2 档 2 四档归一化、D3 恒写 `null`、D4 读端两改一不改、D5 不新建模块，含组件图、v_old/v_new 表、失败模式表、30 条 findings 逐条对账）；
  新建 `specs/plan-intent-scope/spec.md`（4 条 Requirement / 11 个 Scenario）；新建 `tasks.md`（19 条，逐条标 R-1..R-4）。
- **读数**：`openspec status` ⇒ `4/4 artifacts complete`；`openspec validate --strict` ⇒ `is valid`；
  `grep -rn "reused_and_boundary"` ⇒ 0；`git status --porcelain -- packages/dsh-punky-swarm/lib packages/dsh-punky-swarm/test` ⇒ 空（本轮不实装代码）。
- **未闭环**：`P-1`（缺一手失败场景读数）与 `B-5`（`test/` 被 `.gitignore:89` 忽略）仍挂账，落 `design.md` 的 OPEN-1/OPEN-2。
- **下一步**：第二轮设计门（Q-3 第 ③ 步）—— 对 4/4 后的四件套重跑 `sdflow-spec-review`，通过后才谈实装批。
## LR-10 · 冷复审结果 → 12 条新洞全落；**我方 GR-2 判错并勘误**

- **方法**（`assign_check` 判 B 档）：派单个 subagent（fresh context、不带会话种子）做对抗式复核，目标设为「设法推翻 §8.3 的闭环宣称」，非确认。
- **冷复审读数**：闭环率实测 **15/11/4**（原宣称 19/9/2）；新洞 **12 条**（high 1 / mid 5 / low 6）。
- **我方勘误（重要）**：`GR-2`（原判「`discipline.md` **无码表**」，高严重度）**不成立** —— 实测
  `presets/punky-preset/references/discipline.md:1167` = `## 附录 A 门禁码表（码 → 触发条件 → 处置锚点）`，
  `:1215` 是表内 `GATE_HANDOFF_MISSING` 行。**错因**：我的命令 `grep -n "...\|码表\|..." | head -10` 被前十行命中占满，
  `:1167` 从未进入输出 —— 截断造成的假阴性，被我写成「不存在」。§6.1 的 D-a1 已撤销。
- **由此找到真正依据**：`discipline.md:1182` 的 **C-6 拒码面红线**「不新造 `GATE_*` 拒码，唯一例外 `GATE_BATCH_TERMINAL`」
  ＋ `:1171` 归口纪律。A 方案（新码）本来就撞这条既有红线，「不建门」的依据比原写更强。
- **处置（全落，无一条驳回）**：`design.md` v2 三处重写 —— D1 改引 C-6、D3 把 IMM-3 论证从 `reads` 层改回 `scope` 层
  （`store.js:359` 只比顶层键、`:361` 整值比较 ⇒ `reads` 从不单独比）、D4 由「两读端」扩为「三改动点」
  （`dispatch-taskpack.js` 的渲染入参 ＋ 正文段 ＋ `fields`）；**新增 D6**（告警码 `WARN_INTENT_SCOPE_DROPPED` 必须进
  `WARN_SILENT_CODES`，否则按 `wave-plan-tools.js:154` 兜底落成错标签 `gate.role_invalid` 事件）。
  `specs` 拆 R-4/R-5、增 R-6（开发者面文档同步，消掉 tasks 幽灵任务），并把「`reads` 写 `[]` 破 IMM-3」这条**不可复算**的
  Scenario 换成「`scope` 整体降级」。`tasks` 删幽灵、补缺失、订正错标，验收扩到 14 条。
- **读数**：`openspec validate --strict` ⇒ `is valid`（过程中因 R-1/R-2 正文 >500 字符触发 `--strict` 告警，已拆分/搬入 Scenario 修掉）；
  `openspec status` ⇒ `4/4`；`anchor_lint` ⇒ `CLEAN`；`reuse[d]_and_boundary` ⇒ 0（并修掉报告里自引用污染）。
- **未闭环**：`GR-2` 属「原 finding 被证伪」，不计入闭环率分子（避免把「提错了」算成「改对了」）；
  `P-1`、`B-5` 仍挂账；`NR-9` 的 `lib/v1.0` 型目录边界登记 OPEN-4。
- **下一步**：v2 的 12 处修改仍是本人所写 ⇒ 独立性回到零，与 LR-10 的初衷相同，**建议再跑一轮冷复审**（同样单个 subagent），通过后才谈实装批。
## LR-11 · I-3 第二轮设计门（sdflow-spec-review 对 v2）→ 9 条 findings，修完即放行实装

- **对象**：v2 四件套（`c97ecc3` 之后）。第一轮报告改名 `spec-review-report.r1.md` 保留，第二轮写 `spec-review-report.md`（不覆盖留痕）。
- **方法**：`SDFLOW_HOST=unknown` ⇒ 主 session 单镜降级；`anchor_lint` ⇒ `CLEAN`；`findings_ref_check` ⇒ `{"result":"ok"}` 10 条（6 pass / 4 uncheckable / 0 fail）；`hr_tg_intersect` ⇒ `none`。
- **9 条 findings（高 2 / 中 3 / 低 4）**，两条高：
  - `R2-3`：`warnings` 由 `buildWavePlan` **只 return**（`lib/wave-plan.js:1500`），`lib/state/store/*.js` 零 `warnings` 键 ⇒ 不落盘；而 D6 又把新码放进 `WARN_SILENT_CODES`（不发事件）⇒ 「作者能看到丢条」只存活于那一次工具返回体。承诺大于载体。
  - `R2-7`：第一轮报告计数自相矛盾 —— `spec-review-report.r1.md:357`/`:286` 写「已闭环 19」，自列却只 17 个 ID，且 `GR-1`/`S-6` 被同时计入「消解 11」⇒ 双侧重复计数；按 `30 − 11 − 2` 应为 **17**。
- **中三条**：`R2-1`（`tasks` 4.12 判据无牙 —— `grep -c 'intent\|scope' wave-plan-tools.js` 改动前已是 1，来自 `:85` 的 `scope:"full"`）；`R2-2`（新增 `## 意图与写域` 段未声明 `injectBudget` surface，同文件其余七段都有）；`R2-6`（`specs` R-6 的「不动码表」判据用行号，自撞本 change 反复援引的「禁按行号引用」）。
- **低四条**：`R2-4`（扩展名 >8 位如 `a.typescript` 落档②被当目录）、`R2-5`（档① 两条件须 AND，仅正则会把 `.github` 判成文件）、`R2-8`（Success Metrics 的「声明率」无载体）、`R2-9`（`design.md:121` 用「`:278` 附近」非可核锚）。
- **处置**：`D-b1..D-b4` 判**必须修**（记账自洽 / 承诺收窄 / 判据有牙 / 去行号）；`D-b5` 五条随同一轮清掉。两条需用户拍板：`Q-R2-1`（`R2-3` 收窄承诺 vs 补最小持久载体 vs 加事件类型，推荐收窄）、`Q-R2-2`（`tasks.md` 补不补 `Blocked-by`，推荐补）。
- **不建议第三轮设计门**：9 条里 7 条是「补一句/改一句」，再跑一轮边际收益低于成本；建议改为「修完 → 冷上下文轻量复核（只核这 9 条 ＋ 有无新引入矛盾）→ 进实装批」。
## LR-12 · 待办需求真实性核实（N11 两问）→ 9 条 findings 真 7 / 假 2；4 条 OPEN 保留 1 / 关闭 2 / 转出 1

- **方法**：两问逐条核 —— ① 编号可解析（落到 `文件:行` 或可跑命令）；② 后果可复现（命令 ＋ 期望读数 ＋ 对照组）。核实不到即判假需求。
- **假需求 2 条（我方误判，撤销）**：
  - `R2-5`（档① 未显式写 AND）—— 实测 `specs/plan-intent-scope/spec.md` 档① 原文为「…**且**该点不在 basename 首位，**且**不含 `*`」，两处「且」齐备。原文与我的断言不符。
  - `R2-8`（声明率无载体）—— `batch_status` 单批**直接透传** `wavePlan[*].tasks[*]`（`lib/tools/query-tools.js:216`）⇒ 声明率**人读即可数**；原文说的是「实测」而非「机检」，我把它读成了「必须有脚本」。
- **真需求 7 条**（`R2-1` `R2-2` `R2-3` `R2-4` `R2-6` `R2-7` `R2-9`），其中两条**须订正表述**：
  - `R2-2`：surface 名在任务包侧**本就无消费方**（`dispatch-taskpack.js:366` 只取 `.text`；`handoff-tools.js:37-48` 消费的是交接断言面）⇒ 真正后果是「新段未过 per-item 预算、可挤占 `cmd`/`context` 的 total 配额」，不是「审计分不清哪段被砍」。
  - `R2-4`：原举例 `a.typescript` 在本仓**不存在**（`git ls-files` 扩展名统计里长度 >8 的只有 `.gitignore`）；真实例是 **dotfile** —— `.gitignore` 按档② 会落成 `.gitignore/**`，声明永不命中任何文件。且它与 `OPEN-4` 是同一规则的两面：`.github`（目录）与 `.gitignore`（文件）**在名字层面不可区分**，调阈值解决不了，须改判据（报告 §9.3 推荐「尾斜杠显式」）。
- **OPEN 处置**：`OPEN-1`（缺一手失败场景）保留——`grep 写域冲突|overlap` 在 ledgers/changes 排除本 change 后 **0 命中**，仓内确无一手事故，属「不可用补证据关闭」的缺口，非待办；`OPEN-2`（含 `B-5`，`test/`/`scripts/dev/` 不入库）**关闭**——既有发布面政策且有用户裁决；`OPEN-3`（audit 层读 `scope` 约定）**转出**——`layers/audit.md` 对 `scope` 0 命中，属 audit 纪律面；`OPEN-4`（`lib/v1.0` 型目录）**关闭为观察性假需求**——仓内带点目录只有 `.github`/`.punky` 且点均在首位。
- **代码索引已刷新（供参考）**：`code-review-graph` ⇒ `built_at_sha` = `head_sha` = `4345812`、`head_matches_build: true`、207 文件 / 1,958 节点 / 13,595 边；`codegraph` ⇒ `codegraph sync` 首次 `Added 3 / Modified 4`（141 节点），复跑 `Already up to date`（幂等），246 文件 / 2,988 节点 / 8,800 边。
- **未闭环**：`Q-R2-1`（`R2-3` 修法）、`Q-R2-2`（补不补 `Blocked-by`）仍待用户裁决；7 条真需求待一轮修订。
## LR-13 · I-3 五条裁决 → 开实装批；7 条真需求全修，2 条假需求撤销；OPEN-3 并入

- **裁决（2026-12-12）**：① 开实装批；② 全修 7 条；③ `R2-3` 走「收窄承诺」；④ 不补 `Blocked-by`（用户原话「上游 DAG 可以表达任务时序的话，下游 subtask 不需要」）；⑤ OPEN-3 并入 I-3 实装批。
- **增量读数（先取证）**：`git diff --name-only 088babe~1..d62066b` ⇒ 7 个文件全在 `openspec/**`，对 `packages/dsh-punky-swarm/(lib|presets|skills)` **0 命中** ⇒ 修这 7 条对**当前已发布插件**的功能增量＝**0**（且 `openspec/` 不入 npm 包）；价值全在「下一批实装能不能一次做对」。三条有实装后后果：`R2-4`（`.gitignore` 类声明静默永不命中）、`R2-2`（超长 `scope` 挤占 `cmd`/`context` 的 total 配额）、`R2-1`/`R2-6`（决定能不能验出问题）。
- **`Blocked-by` 裁决的机制核实**：用户口径成立且可核 —— `openspec/config.yaml` 与 `openspec/schemas/` 对 `blocked_by|depends_on|dag` **零命中**（tasks.md 是 checklist 无 DAG）；DAG 在 `wave_plan`（`lib/tools/wave-plan-tools.js:44` 原文「把任务按 DAG 依赖分层为 waves」）。⇒ `tasks.md` 改加 **§0 时序声明**，写明两条硬前置（`§2.1 → §2.2/2.3/2.4`、`§1.4 → §4.4/4.5`）由实装批的 `wave_plan.deps` 承载。
- **修订落点**：`specs` 7 Requirement / 22 Scenario（新增 **R-7** audit 消费约定；R-2 改「尾斜杠显式」判据、R-3 增 `taskpack.intentScope` 预算、R-5 增可见性边界、R-6 去行号）；`design.md` **D7 新增**、D2/D4/D6 改写、OPEN-4 改写 ＋ **OPEN-5 新增**、影响面加 `layers/audit.md`；`tasks.md` 19→22 条验收 ＋ §0 时序声明；`spec-review-report.r1.md` 的「已闭环 19」改 **17** 并补算式与 §9.5 勘误段；第二轮报告补 §10 裁决回填。
- **读数**：`openspec validate --strict` ⇒ `is valid`；`anchor_lint` ⇒ `{"result":"CLEAN"}`；`grep -c '^### D' design.md` ⇒ 7（无重复段）。
- **下一步**：建实装批（`wave_plan`），把 §0 两条硬前置写成 `deps`；判据源＝本 change 的 `specs/`（R-1..R-7）。
## LR-14 · 实装批收口两处 Leader 修正（改措辞 vs 改解析器；同步冻结期望）

- **背景**：`intent-scope-impl-20261212` 五条 lane 全 merged（`p1-plan` / `e1-core` / `e2-readends` / `e3-tools` / `e4-docs`），收口时实测出两条**本批自己造成**的红，且都不是 lane 报的（e2 交出 `Q-C`、e1 交出 `F-4`，均为其"全链红"归因项）。
- **`Q-C`（真红，实测复现）**：`lib/tools/wave-plan-tools.js` 描述串原文含两处**字面** `/**`（`a/b/**` 与 `不补 /**`）。`test/lane-session-bind.test.js:143-155` 的 `codeViewOf` 是**非字符串感知**的朴素去注释器，遇 `/*` 即进入块注释态、直到下一个 `*/` ⇒ 实测吞掉 **11,630 B**（`src 13,665 → codeView 2,035`），`thirdArgCallCount(wave-plan-tools.js)` 由 **1 降 0**，`wiredFilesOf` 少一件 ⇒ 该用例 `expected` 含 `wave-plan-tools.js` / `actual` 不含，实测 **FAIL**。这不是"用例漏报口径"而是**真红**（e2 的 F-1 定性为「用例漏报」不够准：漏报的是未来回归，当下已是硬红）。
- **裁决 1（改措辞，不改解析器）**：取**批内修** —— 把描述串改为「`a/b/` 前缀 ＋ 双星号通配，覆盖该目录下全部路径且段边界敏感」。
  - **为什么不改 `codeViewOf`**：本批纪律「批运行中不改判据源」。`codeViewOf` 是跨全部工具文件的**共享判据工具**，中途改它会让 audit 拿到的读数与本批前四条 lane 的自检读数**不同源**，审计面失去可比性。
  - **代价（如实登记）**：该解析器的"字符串内含 `/*` 即误吞"缺陷**仍在**，本仓后续任何描述串再写字面 `/**` 会重犯 ⇒ 单独挂 followup，见下。
  - **读数**：字面 `/**` 残留 **0**；吞掉字节 11,630 → **2,746**；`threeArg` 恢复 **1**；`node --test test/lane-session-bind.test.js` ⇒ **15/15 pass**；`node scripts/dev/e3-tools-s1.mjs` ⇒ **11/11 pass**（C3 锚 `:50` 仍含「尾斜杠」，行 2,322 字符）；`node --check` ⇒ OK。
  - **不违反 spec**：R-6 的 Scenario 只要求 `:50` 同行含 `intent?` 与 `scope?`，未要求字面 glob 形态。
- **`F-4` / `LG-1`（真红，机制已设计为双漂移）**：e4-docs 依 R-7 给 `layers/audit.md` 新增「写域核对」7 行后，`test/layer-guidance-injection.test.js` 的 `EXPECTED_LAYER_BODY.audit` 未同步 ⇒ LG-1 实测 **1 fail**（`actual` 前 13 行与冻结期望不等）。
- **裁决 2（同步冻结期望）**：把该节 7 行（标题 ＋ 5 条 bullet ＋ 空行）补进 `EXPECTED_LAYER_BODY.audit`，**不是放宽断言** —— 该用例 `:160-162` 那条「语料文件正文与冻结期望逐字相等」原样保留，`:63` 注释也明写"改语料须同步改这里（**有意保留为显式升级点**）"。
  - **读数**：`node --test test/layer-guidance-injection.test.js` ⇒ **6/6 pass**。
- **全链读数（提交前 / 提交后两列）**：
  - 提交前 `npm test` ⇒ `RED`，`failNames` = `newRed` = 唯一 1 条 `AC-pack3-9b`（断言 `git status --porcelain lib/` = 0 行；成因是本批 4 件 `lib/**` 未提交的**传导红**）；其余 5 段 `exit=0`（tests-git 0 / memory-caliber 0 / selftest 0 / provider-caps 0）。
  - 提交 `c9fab94` 后单跑 `node --test test/accept-pack3-spec-contract.test.js` ⇒ **2/2 pass**（传导红自愈，与 e2 的归因一致）。
- **提交**：`c9fab94`（7 件：`lib/wave-plan.js` +143 / `lib/engine/dispatch-taskpack.js` +55 / `lib/tools/query-tools.js` +6 / `lib/tools/wave-plan-tools.js` +7−2 / `discipline.md` +16 / `layers/audit.md` +7 / `README.md` +1）。4 条既有 video-team 脏件（3 改 1 删）**未混提**。
- **已登记 followup（不在本批修）**：`codeViewOf` 应改为**字符串感知**（跳过 `'…'` / `"…"` / 模板串与正则字面量），否则"文件内出现 `/*` 序列"这一合法形态会持续误伤共享判据工具。本次取措辞回避是**代价交换**，不是缺陷已消。
- **下一步**：派 `a1-audit` 做 22 个 Scenario 的逐条对抗验收（`scope.writes` 自举缺口预期记 `UNKNOWN`：本批 5 条 lane 建批时均未声明该字段，它正是本批要实装的东西）。
## LR-15 · 实装批验收：audit 首判 reject → 补 4.18 执行对象 → 复判 approve（blocking 0）

- **现象**：`a1-audit` 首轮 `verdict=reject`，19 条验收项 18 PASS，唯一 blocking **B-1 = 4.18 无执行对象**：`node --test test/plan-intent-scope.test.js` ⇒ `Could not find`、`exit 1`；`test/*.test.js`（283 件）对 `normalizeIntentScope` / `scopeMatchesPath` / `WARN_INTENT_SCOPE_DROPPED` / `意图与写域` **零命中**。
- **同源的更严重项 F-1（audit 一并判出）**：删掉 `lib/wave-plan.js` 的 `intent:`/`scope:` 投影两键、或删 `dispatch-taskpack.js` 的渲染段、或抹掉 `wave-plan-tools.js` 静默集第三项，**整链仍全绿** ⇒ 本 change 要消灭的正是「静默失效」，链上却无牙。
- **处置（Leader 补文件，非改判据）**：新建 `packages/dsh-punky-swarm/test/plan-intent-scope.test.js`（`.gitignore:89` 覆盖、**不入库**，与 4.18/4.19 同口径「只承诺本机可复跑」，`tasks.md:87` 原文已如此声明）。9 用例逐条绑 R 编号：`normalize` / `null-shape` / `scope-matches-path` / `sig+IMM` / `taskpack` / `budget` / `warn` / `no-gate` / `docs`。反例对照组＝人工把盘上 `scope` 写成 `[]` ⇒ 必须抛 `IMM-3 … scope`。
- **变异对照（判据有没有牙，两方各造一套、逐条还原）**：
  | 变异 | 造者 | 落点 | 结果 |
  |---|---|---|---|
  | M-A 删投影两键 | Leader | `lib/wave-plan.js` | pass 6 / fail 3 |
  | M-B `perItem`→`total` | Leader | `dispatch-taskpack.js` | fail 1（budget） |
  | M-C 段边界换 `startsWith` | Leader | `scopeMatchesPath` | fail 1 |
  | M-D 抹静默集第三项 | Leader | `wave-plan-tools.js:42` | fail 1 |
  | M-0 副本基线 | audit | 未变异 | pass 9 / fail 0（证明红来自变异而非副本环境） |
  | M-E 档② 规则改坏 | audit | `lib/wave-plan.js` | fail 3 |
  | M-F `reads` 缺省改 `[]` | audit | `lib/wave-plan.js` | fail 1 |
  | M-G 删 README 指针行 | audit | 副本 README | fail 1 |
  | M-I 整段删渲染 | audit | `dispatch-taskpack.js` | fail 2 |
  | **M-H 注入门禁子模块** | audit | `lib/state/gates/presence.js` | **首测仍绿 ⇒ F-7**；加固后 **fail 1** |
  ⇒ 复判 `approve`、`blocking 0`；F-1 关闭（链按 `test/*.test.js` 运行期枚举，`scripts/dev/test-chain.mjs:157,249-257` ⇒ 并发相 271→**272** 件）。
- **audit 反向命中我的产物三条，全部采纳修复**：
  - `F-7`：`intent-scope-no-gate` 只读 `lib/state/gates.js`，漏 18 件 `lib/state/gates/**.js` ⇒ 改为**目录逐文件扫**（`readdirSync` + 前置断言 `length > 1`，防退化成只扫出口）。
  - `F-8`：期望抛错正则 `/IMM-3|immutable/` 会连 `IMM-2` 一起接受 ⇒ 收窄为 `/IMM-3[\s\S]*scope/`。
  - `F-9`：`discipline.md` 断言用裸 `scope`，而基线 `302f7f3` 已有 **6** 次 ⇒ 半句恒真。改用基线为 **0** 的判别性 token：`intent`（0→有）＋ `scope.writes`（0→1）。
- **产物与实现的留痕差异（不掩盖）**：`audit/gap-list.md` 引用 `test/plan-intent-scope.test.js:195-199` 的正则形态为 `/IMM-3|immutable/`，该处已被我按 F-8 收窄；**行号不变**，语义更强（严格只接受 IMM-3）。
- **收口读数**：`node --test test/plan-intent-scope.test.js` ⇒ `tests 9 / pass 9 / fail 0`；`npm test` ⇒ `结论：GREEN（exit=0）`、`newRed: []`、`degraded: []`、并发相 **272 件 ＋ 串行相 12 件**、6 段全 `exit=0`。
- **F-10（不冒充稳定绿）**：audit 连跑三轮 `npm test` 得 GREEN / **RED** / GREEN；轮② 红在 `evidence-guard` 段且**不可归因**（失败件 `forward-todo-lock.test.js` 单跑 `6 pass / 0 fail`，`scripts/evidence-guard.mjs` 单跑 GREEN 284 件）⇒ 判为并发争用型 flake，不据此判本批回归，也不说成全链稳定绿。上述最终读数为通道干净时的一次全绿。
- **剩余 followup（不在本批修，留待下批）**：`F-2` 连续斜杠产出永不命中模式（`a/b//` ⇒ `a/b//**`）、`F-3` `design.md:198` 与档① 自相矛盾、`F-4` 中段 `**` 无归属（实装取档④ 丢弃）、`F-5` R-7 越界判定不可实例化（全批 `scope` 全 `null`，自举缺口）、`F-6` 探针落点披露、`F-10` `evidence-guard` 间歇红。
- **批状态**：`batch_phase complete`；6 条 lane 全 `merged`；`settled: true`。
## LR-16 · 六条 followup 的 N11 核实结论 ＋ 用户五项裁决 ＋ 落地（F-2/F-3/F-4）

- **核实方法**：每条按 N11 两问 —— ① 编号可解析（落到 `文件:行` 或可跑命令）；② 后果可复现（命令 ＋ 期望读数 ＋ 对照组）。核实不到即判假需求，不进排期。
- **核实结论（7 条）**：
  | 编号 | 实测读数 | 判定 |
  |---|---|---|
  | F-2 | `["a/b//"] ⇒ ["a/b//**"]`；`scopeMatchesPath('a/b//**','a/b/c.js')` ⇒ **false**，对 `'a/b//x'` ⇒ true；不进档④ ⇒ **不告警** | **真需求（低危）**：与 dotfile 同一「静默永不命中」失败类 |
  | F-3 | 实装 `["a/b","a/b"] ⇒ ["a/b"]`；`design.md:198` 表写 `["a/b/**"]`；档① 在 `design.md:79` 明写「不以 `/` 结尾 ⇒ 精确文件」 | **真需求（纯文档）** |
  | F-4 | `["a/**/b"] ⇒ null`、`["a/b/**/x"] ⇒ null`；spec 档④ 字面只覆盖「含单星 `*`（**非** `**`）」，档① 要求「不含 `*`」⇒ 中段 `**` **四档均未覆盖** | **真需求（判据源缺口）**：实装安全但无授权 |
  | F-5 | 批文件对 `"scope"` 命中 **0**；全批 6 任务 `scope` 全 `null` | 真缺口，但按裁决 **挂观察**（见下） |
  | F-6 | 守卫矩阵实测：`node /tmp/x.mjs` ⇒ **HIT**、`node C:/…/Temp/x.mjs` ⇒ **HIT**、`node scripts/dev/x.mjs` ⇒ pass、**`node -e "…"` ⇒ pass（洞 B 豁免）** | **假需求**：有现成逃逸口，短探针可内联执行，无需落盘 |
  | F-10 | 3 轮 1 红；失败件 `forward-todo-lock.test.js` 单跑 6 pass / 0 fail，`evidence-guard` 单跑 GREEN 284 件；与 `intent`/`scope` 无关 | **观察性**：后果不可稳定复现（N11 第二问不成立） |
  | CV | `test/lane-session-bind.test.js:143-155` 仍朴素；但触发条件（描述串含字面 `/**`）已被 LR-14 改措辞消除 ⇒ 零现症 | **观察性** |
- **用户五项裁决（2026-12-12）**：`Q-F2=A`（归一化折叠连续斜杠）｜`Q-F3=A`（直接改 `design.md` 那一行）｜`Q-F4=A`（档④ 明写「含 `**` 但不以 `/**` 结尾 ⇒ 丢弃」）｜**`Q-F5=C`（挂观察，等自然出现声明再做，不主动造演练）**｜`Q-F10CV=A`（F-10 与 CV 均不进下批，只挂账）。
- **落地（提交 `fc44da6`）**：
  - `lib/wave-plan.js` ＋10−3：`normalizeScopeEntry` 在逃逸判定前做 `replace(/\/{2,}/g,'/')` 折叠。位置刻意在逃逸判定**之前** —— `//abs` ⇒ `/abs` 仍按绝对路径丢弃（对照组已实测）。
  - `spec.md` ＋16−2：档② 补「判定前先做连续斜杠折叠」、档④ 补「含 `**` 但不以 `/**` 结尾（`a/**/b`、`a/b/**/x`）」；新增两个 Scenario（连续斜杠折叠 / 中段尾段混用 `**` 归④）。
  - `design.md` ＋3−3：四档表 ②④ 同步；`["a/b","a/b"]` 行改 `⇒ ["a/b"]` 并注明「无尾斜杠 ⇒ 档① 精确文件」。
  - `discipline.md` ＋1−1：§0aa 归一化行同步（含折叠与中段 `**`）。
- **读数**：`node --test test/plan-intent-scope.test.js` ⇒ **10 pass / 0 fail**（新增 `intent-scope-folding`，覆盖折叠后**真能命中** `a/b/c.js`、逃逸不被折叠放行、中段/尾段 `**` 归④、`x/**` 幂等）；**变异对照**：删掉折叠行 ⇒ 该用例转红；`openspec validate --strict` ⇒ `valid`、`status` ⇒ **4/4**；`npm test`（提交后）⇒ `GREEN (exit=0)`、`newRed: []`、并发相 **272** ＋ 串行相 12 件、6 段全 `exit=0`。
- **提交前的一列红（照实登记）**：提交前跑全链 ⇒ `RED`，唯一 `newRed` = `AC-pack3-9b`（断言 `git status --porcelain lib/` = 0 行）；成因是 `lib/wave-plan.js` 未提交的**传导红**，提交后单跑 `2/2 pass`、全链 GREEN。
- **挂账（不进下批排期）**：`F-5`（R-7 阳性演练，等自然出现声明）｜`F-10`（`evidence-guard` 间歇红，不可稳定复现）｜`CV`（`codeViewOf` 字符串感知，零现症）。`F-6` 判假需求关闭。

---

## LR-17 · sdflow 代码审（四镜扇出）＋ 两轮 grilling → 0.6.6 发布并向 main 归档

- **审计面**：`sdflow-code-review` 对本 change 实现面（`302f7f3..752e582`，10 文件 +329/−7）。四镜扇出：`s1-scope`（scope-drift ＋ 41 条五态）、`m1-base`（CR-01..12 ＋ CR-LLM-01/02）、`m2-adv-runtime`（归一化/持久化爆点）、`m3-adv-contract`（三读端/契约一致性），终裁由 Leader 亲做。`SDFLOW_HOST=unknown` ⇒ 跨模型第二意见与 HR-TG 领域 cross-model **缺席**（如实登记，未冒充已跑）；`trivial_shape` ⇒ `NOT_EXEMPT`；历史镜条件未命中按处置表降采样跳过；`metrics.enabled=false` ⇒ 不落 `lens-metric` / `ref-check` 锚行。
- **结论**：`verdict=approve`、`blocking=0`；`creep=0`；五态 **DONE 38 / CHANGED 2 / PARTIAL 1 / NOT DONE 0**。
- **19 条裁决**：采纳 **14**（其中 12 条纯文档/描述串，唯 C-3 ＋ C-19 动代码）｜需定策 **1**（C-16）｜defer **1**（C-5）｜裁掉 **2**（C-7 / C-13）｜既有 **1**（C-14）。
- **用户两次质疑 → 三处改判（本轮最重要的自我纠错）**：
  - `C-7`（`scope:{writes:"a/b/"}` 静默降级）⇒ **假需求**：`spec.md:14` 把 `writes` 定义为 `string[]`，传字符串是**调用方违约**；spec 从未承诺容器级告警，实现按 R-1「`writes` 缺失 ⇒ `scope` 整体 `null`」处理**正确**。用户原话质疑「有没有可能是『a/b/』这种写法不合规、是 AI 幻觉造出来的」，核实结论：**是**。
  - `C-13`（`scopeMatchesPath` 零消费者 ⇒「对外多一个导出名、与 MC-8 相反」）⇒ **裁掉**：`package.json#exports` 是白名单（`.` / `./client` / `./provider-dsh` / `./panel` / `./guard` / `./package.json`），`lib/index.js` 零 `wave-plan` re-export ⇒ 该 export 仅包内可见；`proposal.md:105` 的 `MC-8` 讲的是「跨模块依赖须被 callee `exported` 允许」，其原文结论「不产生新跨模块边」仍成立，不是禁导出条款。
  - `C-14`（预算截断先丢「意图」行）⇒ 改判 **既有**：`spec.md:121` 明令该段走 `applyInjectionBudget({surface:'taskpack.intentScope', kind:'perItem'})`，实现照做即合规；`git diff --stat 302f7f3..HEAD -- lib/comms/inject-budget.js` ⇒ 空。
- **需求溯源（回应「是否引入与需求不符的幻觉实现」）**：13 个实现落点逐个追到 `tasks.md` 工序号（`normalizeScopeEntry`→1.3、`normalizeScopeList`→1.2、`normalizeIntentScope`→1.1、`scopeMatchesPath`→1.4、`renderIntentScopeText`→2.3、两键映射→2.2、`fields`→2.4、静默集→3.2、`warnings.push`→3.1、描述串→3.3、`discipline` §0aa→3.5、`audit.md`→3.6、README→3.4），**无凭空实现**；41 条 **NOT DONE 0**，**无漏实现**。两条 CHANGED 均有授权依据：1.1 多返 `total` 是 `tasks.md:46`（3.1）告警载荷所需；1.3 档④ 扩中段 `**` 是 `spec.md:62` ＋ `Q-F4=A`。
- **两轮 grilling 裁决**：`Q-1` 先修 C-3/C-19/C-6 再推｜`Q-2` git 推 ＋ npm 发版（**发现线上已是 0.6.5 ⇒ 改发 0.6.6**）｜`Q-3` 用户质疑 C-7 真实性（见上）｜`Q-4` 要求核实幻觉实施内容（见上）｜`Q-5` 推送后归档｜`Q-6` defer 项只记报告｜`Q-A` 发 **0.6.6**｜`Q-B` **先处理其他 change 再合并发布**｜`Q-C` **先隔离验证再推**。
- **落地（三次提交）**：
  - `370bf2c`（本地开发分支）：C-3 ＋ C-19 —— `renderIntentScopeText` 渲染前**单行化**（换行折叠）＋ `intent` 300 字符上限（存储保留原文、渲染层截断，闭合 proposal 的开放问题 Q-B）；C-6 —— 返回体标签 `role warnings` → `warnings`。
  - `ef7dcf4`（origin/main）：0.6.6 发布提交，**41 文件 +3689/−11**，含三个已收尾 change（intent-scope / assertion-verifiability / event-schema）。
  - `f4d2ac3`（origin/main）：归档 `2026-12-12-intent-scope-declaration`，7 条 requirement 落 `openspec/specs/plan-intent-scope/spec.md`（`validate --strict` ⇒ valid）。
- **隔离验证（推送前）**：从 `origin/main`（0.6.5）建临时 worktree，**只**应用 intent-scope 那 7 个包内文件 ⇒ `node --test test/plan-intent-scope.test.js` ⇒ **10 pass / 0 fail**，证明该 change 自洽于 main 基线、不依赖本地分支的其他改动。
- **发布面冒烟四项全过**：① 禁入前缀命中 **0**（`test/` `docs/` `scripts/` `plan/` `reports/` `baselines/` `openspec/`）② 运行时资产齐备（`lib/` `presets/` `skills/` `cordis.patch.yml` `puncat.jpg` `LICENSE` `README.md`，323 文件 / 1.27 MB）③ 干净目录真装 ⇒ `added 1 package in 12s` ④ 三入口 `.` / `./panel` / `./guard` 的 `name` / `inject` / `apply` **全部齐备**。
- **发布读数**：`npm publish` ⇒ `+ dsh-punky-swarm@0.6.6`、shasum `08dc99b05323283e310d54620c6af3d538361ba1`；`npm view dsh-punky-swarm@0.6.6 dist.shasum` ⇒ **同一值**（前两次各隔 40 s 仍 404，属传播延时、非权限问题）；`dist-tags.latest` ⇒ **0.6.6**。
- **挂账**：`C-5`（丢条告警缺 lane 归因）｜`C-16`（4.5/4.6/4.9/4.10/4.12 无常驻断言，是否升 blocking 待裁）｜`issues_v2.py` 未装 ⇒ defer 项只记报告「待人工补录」，**不得**读作「已入池」｜**五态判定不可重复**（三个独立 worker 对同一输入判出 40/1/0、39/0/2、38/2/1 三种分布，采信本批 38/2/1）。
- **治理面如实登记**：sdflow 批在本轮共**重建 4 次**（前三次分别因 exec 缺 `consume` / plan 产物无生产者 / `standalone` 与 plan 产物共存被拒）；`…12c` 的 s1 worker 在批被 abort 后仍跑完并落产物（27435 B），其结论未采信；m2 的 `gate:` 行原为相对路径，在会话 cwd 下必 `GATE_EXIT_NONZERO`，`cd … &&` 被只读守卫黑名单拦，最终改**绝对路径**；m2 的 6 支探针已归档到批次产物根 `probes/` 并从 `scripts/dev/` 删除（N12）。
