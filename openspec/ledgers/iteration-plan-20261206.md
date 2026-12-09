# 迭代规划 · 2026-12-06 21:30（承接批 `punky-spec-index-r2-20261206` 收口）

> **用途**：把「下一批做什么、不做什么、为什么」一次写清，后续任一批无需回看会话。
> **基线**：分支 `slim/publish-surface-20261207` @ `544c063`（`origin/main` = `6c2731d`）；包版本 `0.6.4`；工作树干净。
> **取证纪律**：本文每条读数均为**本轮现场复跑**；凡未复测而引自台账的，逐条标 `[台账读数·未复测]`。
> **本文性质**：只规划与登记，**不改任何代码、不建批**。待裁决项见 §四。

---

## 一、结论摘要（一屏）

| 判断 | 一句话实质 | 锚点 |
| --- | --- | --- |
| **污染是真的，且比上次报的更严重** | `tech-debt-ledger §8.2` 的 R-1/R-2/R-3/R-4/R-6/R-9 **六条已全部修完**（提交 `2ab303b`），但该表「处置」列仍写「修」、§8.3 仍写「解冻时最短路径：修 R-1..R-6 + R-9」 ⇒ 谁照该节排工都会**重做一遍** | `lib/state/owns-coverage.js:148`、`lib/tools/handoff-assert-guard.js:215`、`lib/state/gates/acceptance-coverage.js:57` |
| **假需求有三种形态，不止「已修未回写」** | ①已修未回写（6+3 条）；②**锚点失效**（`docs/…20261116.md` 仓内不存在，实际在 `docs/docs/`；`.gitignore:43` 语义已换成 `.code-review-graph/`）；③**判据命令失效**（`meta.counts` 已改成占位 0） | 见 §二.1 |
| **生产面有一个未上线修复** | D-1（lane id 含 `/` 被拒）6 件 `lib/` `+118 −16` 只在本地分支；`origin/main` 的 `constants.js` **无 `SAFE_LANE_ID`**；npm `latest` = `0.6.4` ⇒ 线上包**仍带该缺陷** | `git show origin/main:…/lib/state/constants.js` |
| **没有回归网，这次是可核事实而非感觉** | `npm test` ⇒ `Error: Cannot find module '…\scripts\dev\test-chain.mjs'`（真路径在 `scripts/scripts/dev/`，多一层）；CI 只有 `npm ci` + `Publish-surface smoke` 两步 —— **2026-12-07 已修，见 §八** | `.github/workflows/ci.yml:38/46` |
| **本批 7 条 followup 里 2 条已自愈、4 条是本轮新工作、1 条须你裁** | GAP-1（codegraph 落后）已修；GAP-2（INDEX 补行）已裁决落地；GAP-3 随 `openspec/` 入库自愈待重建；GAP-6/GAP-7 待处；GAP-4 已在 `e2` settle note 追认 | `codegraph status` ⇒ `[OK] Index is up to date` |

---

## 二、已核实事实（本轮现场读数）

### 2.1 污染面：待办台账自身的失效条目

| # | 台账原文 | 现状读数 | 形态 |
| --- | --- | --- | --- |
| 1 | `tech-debt §8.2` R-1「修：索引只收 `layer==='exec'`」 | `lib/state/owns-coverage.js:148` **已有** `if (t.layer !== 'exec') continue;` ⇒ 已修 | 已修未回写 |
| 2 | 同表 R-2「修：`enabled===false ⇒ skipped`」 | `lib/tools/handoff-assert-guard.js:215-218` 注释逐字写「修前本函数只读两个字节阈值、不读 `enabled`」⇒ 已修 | 已修未回写 |
| 3 | 同表 R-3「事件改独立类型，不打 `EVT_HUMAN_DECISION`」 | `lib/state/gates/acceptance-coverage.js:57` 写 `EVT_ACCEPTANCE_WAIVER`（**不是** `EVT_HUMAN_DECISION`）⇒ 已修 | 已修未回写 |
| 4 | 同表 R-4 / R-6 / R-9 | `lib/tools/owns-tools.js:164`【R-4】属主门不按模式分叉、`:171`【R-9】清除前键在场读数、`lib/state/store/member.js:91`【R-6】文案与门面一致 ⇒ 三条均已修 | 已修未回写 |
| 5 | `§8.3`「解冻时最短路径：修 `R-1..R-6` + `R-9`」 | 上五行合证：该路径**已经走完**（`2ab303b` = "fix(state): 收口 R-1..R-9 七条 finding"） | 路径句未回写 |
| 6 | `§17.3` FR-1 / FR-5 / FR-6「均未修」 | `lib/state/store.js:448-450` 三条纪律 ①②③ 齐备；`discipline.md:377/:417` 已统一为「引擎执行自派」；`data-plane-server.js:38` 已加「不随 npm 分发」警告 ⇒ 三条已修 | 已修未回写 |
| 7 | `§17.3` FR-2 锚 `docs/quality-remediation-plan-20261116.md:328/:333` | 该路径**不存在**；实体在 `docs/docs/quality-remediation-plan-20261116.md` ⇒ 锚点失效，条目不可核 | 锚点失效 |
| 8 | `§17.3` FR-3 锚 `.gitignore:43`「随 npm 包分发」 | `.gitignore:43` 现为 `.code-review-graph/` ⇒ 行号语义已变，条目不可核 | 锚点失效 |
| 9 | `reports/fakereq-ledger-20261205.md` 全库（现落点 `openspec/ledgers/`） | **发现时读数**：`Select-String 'a3b6551' reports/*.md` ⇒ 仅 `backlog-20261205.md:11`、`:14` 两命中；**该台账自身 0 命中** ⇒ 从未回写「已订正」。（本条记录的是 2026-12-06 **发现时的状态**；修复后现读数见 §六 6.1 第 3 行） | 未回写（**已修**） |
| 10 | `§8.2` R-5 判据 `vocabulary.json` 的 `gates.length` vs `meta.counts.gateCodes` | 该文件结构已换：顶层键 `$schema/meta/sources/entries`，无 `gates`；`meta.counts = {gateCodes:0, reasonTokens:0}`；`vocabulary.js:219` 明写「只校 ≥0 整数，刻意不做真值比对」⇒ **原判据命令已不可执行**，且规模读数无取件面 | 判据失效 |

### 2.2 真缺口面（未修，且本轮可复跑）

| # | 项 | 读数 / 锚点 | 代价 |
| --- | --- | --- | --- |
| 1 | ~~**无回归网**~~ **已修（2026-12-07，见 §八）** | 根因 = `scripts/dev/test-chain.mjs:141-142` 按「本文件位于 `<包根>/scripts/dev/`」上溯两级，而文件实际多一层 ⇒ `PKG_ROOT` 落到 `<包根>/scripts` ⇒ 扫描面 0 件、自报 `UNMEASURED (exit=2)`（**它自己没判绿，这个 fail-closed 是对的**）。上提一层后 `npm test` 真跑 **269 并发 + 12 串行 = 281 个测试文件** | 已转为可验证门 |
| 2 | ~~**4 条悬空 npm scripts**~~ **已修（2026-12-07，见 §八）** | `test`/`fragility`/`fragility:check`/`fragility:selftest` 四条入口全部就位（`scripts/dev/…`、`scripts/audit/…` 现在真实存在）；根派生 `package.json` 同步重生成 | 已转为可验证门 |
| 3 | **D-1 未上线** | `origin/main` 的 `constants.js` 无 `SAFE_LANE_ID`；npm `latest` = `0.6.4` | lane id 含 `/` 的批次在线上包仍必拒 |
| 4 | **ENG-1 auto-settle × subtasks 硬 pause** | 本会话 2 次跨批发生（`punky-spec-index-r2` + 被 abort 的前序批）：缺 `acceptance-cover:` 行即整批 `paused`，须 `batch_control resume` 才能继续 | 每批多一次人工干预，且中断点掩盖进度 |
| 5 | **ENG-3 门禁不对称** | 缺 `acceptance-cover` 会硬 pause 整批；而 `lane_checkpoint` 不带 `subtaskId` **仍能过结算门**（本批 13 条 hint、4 lane merged） | 「checkpoint 强制面」名义存在、实际可绕过 |
| 6 | **ENG-2 副作用先于留痕** | 中断前已写盘、却零 checkpoint ⇒ 续跑方读到陈旧基线（本会话我据此误报 2 次：`e1` 零进度、`contracts/` 0 件） | 治理方基线失真，误报本身进报告 |
| 7 | **GAP-6 生成器剥 `@type`** | `= /** @type {any} */ ({})` → `= ({})`；`@L` 锚仍准，但骨架声明的「逐字签名」不成立 | 读者按锚回源会看到差一行 |
| 8 | **GAP-7「必核七条」缺第 6 条** | 我发出的编号序列 `1→2→3→4→5→7`；audit 记 `L-6 = UNMEASURED` | 一条验收判据不可核（尚未查明是通道截断还是我漏写） |
| 9 | **门阶段未接** | `ship_gate.py` 只验过「会拒」，**放行方向从未验**；仓内无任何强制点 | 规范仍是建议，非制度 |
| 10 | **PB-1 / PB-2** `[台账读数·未复测]` | PB-1 回报路径 ~414 ms/次；PB-2 431 批 / 33.7 MB | 用户 2026-12-05 已裁「暂不优化」，本轮只维持登记 |

---

## 三、待办分档（T-1…T-5）

> 排期原则：**先清污染，再动代码**。理由：§2.1 十行合证——台账污染会让任何「按台账排工」的批次直接做错对象；不先修台账，T-3 的条目本身就可能来自失效台账。

### T-1 台账自治（零代码 · 零风险 · 建议本轮唯一必做）

| 子项 | 动作 | 判据（可复跑） |
| --- | --- | --- |
| T-1.1 | `§8.2` 六行「处置」列改为「已由 `2ab303b` 闭合」；`§8.3` 路径句改为「已于 2026-11-28 走完」 | 六行各带 `文件:行` 现状读数（见 §2.1 第 1-4 行） |
| T-1.2 | `§17.3` FR-1/5/6 标「已修（`a3b6551`）」；FR-2/FR-3 标「锚点失效 + 失效原因」；FR-4 标「已裁不做」 | 每条带复跑命令与期望读数 |
| T-1.3 | `fakereq-ledger-20261205.md` 回写 `a3b6551` 与逐条现状 | 该文件 `a3b6551` 命中数 **0 → ≥1**（现 0） |
| T-1.4 | `§8.2` R-5 判据改写为现行结构（`meta.counts` 是声明值、非真值），或标「判据作废 + 作废原因」 | 写明「禁按旧命令复跑」 |
| T-1.5 | 建**失效判据**：台账每条待办必须带「复跑命令 + 期望读数」；无读数一律标 `UNVERIFIED` 且不进排期 | 本文 §2.1 十行即该判据的首个应用案例 |

### T-2 索引 / 契约面收尾（低风险，1 小时内）

| 子项 | 动作 | 判据 |
| --- | --- | --- |
| T-2.1 | 重建一次 CRG（`openspec/` 已入库 ⇒ GAP-3 自愈） | 重建后 `built_at_sha` = 当前 HEAD；`openspec/tools/gen-speclang-skeleton.mjs` 可被收 |
| T-2.2 | GAP-6 策略裁决（保留剥离 + 头注声明 / 区分类型断言） | 二选一后写进骨架头注 |
| T-2.3 | GAP-7 自核：读 `lane_dispatch` 派发记录，确认第 6 条是**通道截断**还是**我漏写** | 给出派发侧原文或明确「我漏写」 |
| T-2.4 | GAP-5 口径：任务包对「中断残留」一律先复核数量再交办 | 写进纪律索引 |

### T-3 引擎批处理硬伤（改 `lib/` · **无回归网，须先答 Q-3**）

| 子项 | 动作 | 风险 |
| --- | --- | --- |
| T-3.1 | ENG-1：缺 `acceptance-cover` 由「硬 pause 整批」改为「结算门拒绝 + review 警告」，或改为派发期模板注入 | 放松门禁 vs 前置补齐，须裁（Q-5） |
| T-3.2 | ENG-3：`lane_checkpoint` 在声明了 `subtasks` 的 exec lane 上必须带 `subtaskId` | 与现有 4 lane 已 merged 的历史批冲突面须先算 |
| T-3.3 | ENG-2：副作用前先落一条 `progress` 事件（或 checkpoint 空提交） | 每步多一次写，须评估事件量 |

### T-4 发布面（需裁 Q-4）

| 子项 | 动作 |
| --- | --- |
| T-4.1 | `544c063` 推 `origin/main`（快进）+ 版本三处同形 → 发 `0.6.5` |
| T-4.2 | ~~4 条悬空 npm scripts~~ **已于 2026-12-07 按「上提一层」落地（§八）**：不改指向也不删，而是把目录修回 `package.json` 早就假设的布局 |

### T-5 结构性大件（本轮不排，需单独立项）

| 子项 | 为什么本轮不排 |
| --- | --- |
| T-5.1 回归网落点 | 先答 Q-3；落点定了才谈「补网」 |
| T-5.2 门阶段（`ship_gate.py` 接强制点） | 须先有网（提案自己的顺序：网→门→账→定点），顺序倒置即反模式 #1 |
| T-5.3 PB-1 / PB-2 | 用户 2026-12-05 已裁「暂不优化」；PB-1 的正确设计已在 `backlog-20261205.md:39` 留档 |

---

## 四、待裁决（Q-1…Q-5，按决策依赖排序）

> **裁决结果（用户 2026-12-06 已裁，本节收口）**
>
> | 编号 | 裁决 | 落地状态 |
> | --- | --- | --- |
> | `Q-1` | **A** —— 本轮只做 T-1 + T-2 | 已执行，见 §六 |
> | `Q-2` | **B** —— 活台账迁 `openspec/ledgers/`，`reports/` 转历史归档 | 已执行：6 文件迁入（含本文件）+ `INDEX.md` 补 `### openspec/ledgers/` 一节 |
> | `Q-3` | **A** —— 回归网留本地、不进任何仓 | 已登记；T-3 若开工按此口径，**明确接受「CI 零覆盖、换机即丢」的代价** |
> | `Q-4` | **C** —— `544c063` 不推、`0.6.5` 不发 | 已登记为**有意延期**；`origin/main` 仍 `6c2731d`，npm `latest` 仍 `0.6.4`，D-1 继续离线 |
> | `Q-5` | **不裁，之后重新规划** | ENG-1 不进本轮、不进排期，仅保留 §2.2 第 4 行登记 |

> 以下为裁决前的原始选项，**保留供追溯**（不再需要回答）。

> 每条的完整背景见 §2/§3 对应行；此处只给「选项 + 代价 + 推荐 + 不裁后果」。

### Q-1 本轮批次组合与顺序

- **背景**：`§一` 与 `§二` 已把「污染面」与「真缺口面」分开。两者不可同批：T-1 只改 `reports/*.md`（零代码），T-3 改 `lib/`（无网）。
- **选项**：
  - **A（推荐）**：本轮只做 T-1 + T-2。代价：本会话不作为于生产缺陷；收益：台账可信，后续排期不再打空。
  - **B**：T-1 + T-4（含发布）。代价：一次真实发布动作、不可逆面（npm 版本一旦发布不可撤回）；收益：D-1 上线。
  - **C**：只做 T-3。代价：在未清污染、无回归网的条件下改 `lib/`；风险 = 又一批「单件绿当全量绿」。
- **影响面/可逆性**：A 完全可逆（纯文档）；B 的 npm 发布**不可逆**（只能再发新版覆盖）；C 可逆（git revert），但会新增无网改动。
- **不裁后果**：无默认，阻塞等待——不裁则本轮不出批。

### Q-2 台账载体：继续留 `reports/`（不入库）还是迁进 `openspec/`（已入库）

- **背景**：`reports/` 被 `.gitignore` 忽略 ⇒ 台账**无版本保护、无评审、无 diff**。这正是 §2.1 十条失效条目能长期存活的机制性原因（`git log` 里查不到它们何时失效）。
- **选项**：
  - **A**：继续留 `reports/`，靠 T-1.5 的「失效判据」自律。代价：机制未变，下次照样漂。
  - **B（推荐）**：台账迁 `openspec/ledgers/`，`reports/` 留作一次性历史归档。代价：须改 `openspec/INDEX.md` 目录约定（该节自述「改它须用户裁决」，故须你点头）；发布面不受影响（`openspec/` 不入 tarball，只入库）。
  - **C**：只把「台账快照」按批落 `openspec/changes/<批>/`，`reports/` 保持活台账。代价：两处并存，须约定谁是真源。
- **影响面/可逆性**：B 改 `.gitignore` 例外面（现仅 `openspec/**`）+ INDEX 一节；可逆（移回即可）。
- **不裁后果**：不影响本轮 T-1 执行（T-1 先就地修 `reports/`），只决定 T-1 的**落点**；无默认，按 A 暂存。

### Q-3 回归网落点（T-3 的前置）

- **背景**：`npm test` 直接 `MODULE_NOT_FOUND`，CI 只有发布形态门。而你 2026-12-07 已裁「仓库 == npm 发布面」，测试**不得入库**——两者直接冲突，这个冲突此前没有被显式裁决过。
- **选项**：
  - **A**：网留本地、不进任何仓。代价：换机即丢、CI 永远零覆盖；收益：零结构变更。
  - **B（推荐）**：另开私有仓放 `test/`+`scripts/`，本仓维持发布面。代价：跨仓维护、需 workspace 链接或 `NODE_PATH`；收益：CI 可真跑、与发布面裁决不冲突。
  - **C**：破例把 `test/` 收回本仓（推翻 2026-12-07 裁决）。代价：**推翻你自己上周的裁决**；收益：最省事。
- **影响面/可逆性**：B 新增一个外部依赖面（第二仓）；C 改发布面纪律本身，影响最大且**登记为「发布债」**。
- **不裁后果**：T-3 一律不得开工（无网改 `lib/` = 我认为不可接受的风险）；无默认，阻塞 T-3。

### Q-4 发布动作：`544c063` 推不推、`0.6.5` 发不发

- **背景**：`544c063` 含 6 件 `lib/` `+118 −16`（D-1）+ 116 件 openspec；`origin/main` = `6c2731d`；npm `latest` = `0.6.4`。当前状态 = **生产修复做好了但没上线**。
- **选项**：
  - **A（推荐）**：**分两步**——先只推 `origin/main`（不动版本、不发布），把 D-1 落到主分支；发布另批做，且发布前必须走发布面四判据冒烟。
  - **B**：推 + 同批发 `0.6.5`。代价：发布不可逆；须先验 `0.6.4` 之后是否有未入包的运行时资产变更。
  - **C**：都不动，继续在本地分支攒。代价：D-1 长期不上线，且本地与远端持续分叉。
- **影响面/可逆性**：A 可逆（`git reset` 远端需 force，但主分支快进本身低风险）；B 的 npm 发布不可逆。
- **不裁后果**：D-1 缺陷持续存在于所有 npm 消费者；无时窗，可延后。

### Q-5 ENG-1 处置方向（选 C 则本轮不生效，仅记口径）

- **背景**：缺 `acceptance-cover:` 行 ⇒ 整批 `paused`，须人工 `batch_control resume`。本会话 2 次跨批发生。
- **选项**：
  - **A（推荐）**：**派发期前置**——`lane_dispatch` 任务包骨架里直接给 `acceptance-cover:` 模板行，让成员照填。代价：改派发骨架（1 处）；收益：从「事后拦」变「事前给」。
  - **B**：降级为「结算门拒绝 + review 警告」，不 pause 整批。代价：放松门禁，可能出现「被拒但无人看」的滞留 lane。
  - **C**：维持现状，靠纪律（我在任务包里手写模板行）。
- **影响面/可逆性**：A/B 均改 `lib/`（须先答 Q-3）；C 零改动、零保证。
- **不裁后果**：每批多一次人工 resume；无默认，按 C 暂存。

---

## 五、本轮明确不排（附理由，禁再当缺口复报）

| 项 | 理由 |
| --- | --- |
| Wave 3（`B-4` 探针三态 / `B-J6` `baselines/**` 守卫） | 用户 2026-11-25 冻结令未解除；且其前置 `R-1..R-9` 现已闭合，解冻条件**已满足**，只差一句解冻裁决 |
| `QSEC-1/2/3`、`PW-F01/02/03`、`FR-4`、`FV-NEW-1` | 已裁「不做 / 判死关闭」，逐条理由与锚点见 `backlog-20261205.md:17-27`、`tech-debt §16.3` |
| `specs/as-built/` 三空壳 cap（`gate-adjudication` 等） | GAP-2 已裁「并存」，空壳是生成面预期产物，不是缺口 |
| 全仓 SpecLang 手写契约 | 反模式 #2，已裁「骨架自动生成 + 定点手写」 |

---

## 六、执行结果（本轮 T-1 + T-2，**无批次**，Leader 直做）

> 依据 `Q-1 = A`。全程零 `lib/` 改动、零行为变更；探针全在会话产物根与 `%TEMP%`，未进仓。

### 6.1 T-1 台账自治 —— 逐项结果

| 子项 | 结果 | 可核锚点 |
| --- | --- | --- |
| T-1.1 `§8.2` 六行已闭合 | **完成**：表头插入订正块（10 行逐条现状读数），原「处置」列**保留不删** | `tech-debt-ledger-20261021.md` §8.2 顶部「⚠ 读表前必看」块 |
| T-1.2 `§17.3` 六条去向 | **完成**：5 条已修（`FR-2`/`FR-3` 附「锚点已不可复跑」）+ 1 条已裁不做；同时订正 `§15.3`（PW-F01..F04 全闭环） | 同上 §17.3「状态订正」块、§15.3 同型块 |
| T-1.3 `fakereq-ledger` 回写 | **完成**：文件头加「2026-12-06 回写」声明（逐条列明改了哪 3 处）、汇总行 `处置=删除`、`e1-F12` 处置列、`e9-F04` 处置列 | `fakereq-ledger-20261205.md` 头注释 + `a3b6551` 现 **≥3 文件命中**（原全库 2 命中且仅 `backlog`） |
| T-1.4 `R-5` 判据作废 | **完成**：标「判据作废（口径变更，非缺陷）」并给出结构变更事实 | `tech-debt` §8.2 订正块 `R-5` 行 |
| T-1.5 失效判据 | **完成**：`openspec/ledgers/README.md` §二四条硬规则（两列强制 / 禁只记行号 / 修完当批回写 / 台账不得自证） | 该文件 §二 |
| 附带（同类病） | `§17.4` 三条判据的路径还写着 `reports/…`（迁址后会变成死命令）⇒ **同批改写**，并把「归档副本一致」判据降级为「差异须可逐条解释」 | 同上 §17.4 顶部「路径订正」块 |

### 6.2 T-2 契约收尾 —— 逐项结果

| 子项 | 结果 | 读数 |
| --- | --- | --- |
| T-2.1 CRG 重建（GAP-3 自愈） | **完成** | `built_at_sha = 544c063…` = `head_sha`，`head_matches_build: true`；增量重解析 **31 files**，含 `openspec/tools/gen-speclang-skeleton.mjs`（原先因未跟踪被漏收） |
| T-2.3 GAP-7 自核 | **完成，结论与我原先的怀疑相反** | 派发原文（`session_history` 检索 `必核七条`）**七条齐全、编号连续 1–7**，第 6 条「禁把单件读成回归」逐字在场 ⇒ 判 **audit 侧记录偏差**，GAP-7 **撤回**，不补判据 |
| T-2.4 GAP-5 口径 | **完成**：并入 `README.md` §二第 4 条「台账不得自证——以现场复跑为准」 | 同上 |
| T-2.2 GAP-6 生成器策略 | **已完成（2026-12-06 第二轮，用户 `Q-2 = B`）** | 生成器改「按注释类型分流」：`PRINTER.removeComments=false` + 引号感知的 `stripNarrative()` 只保留 `/** @type … */`；结果 `drift=0`、`guard/spec.yaml` 的 `@type` 命中 **0 → 4**、叙述型注释仍 0 命中、21/21 骨架与 3/3 契约 `0 failures`。详见 `tech-debt` §十九.1 |

### 6.3 本轮新增的引擎观察（`ENG-4`，只登记不修）

`member.dispatch` 事件**只落 `workerSessionId` / `ownerSessionId`，不落派发提示词**（`batchStatus.events` 实测键集），
worker 侧会话目录亦不在 `~/.dsh/punky-preset/sessions/` 下持久化 ⇒ **「成员到底收到了什么」事后在引擎事件面不可查**，
本次只能靠会话记录（OpenViking）反查才结案。这正是 GAP-7 这类争议会反复出现的机制原因。

### 6.4 本轮判据（可重跑，`cwd` = 仓根）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| 台账已入版本控制 | `git ls-files openspec/ledgers` | 输出须**逐个列出**当时在场的台账文件名（列表判据，不写条数——条数会随新建台账变化，写死即假红）。2026-12-08 现值为：`README.md`、`arch-whitelist-20261208.md`、`backlog-20261205.md`、`fakereq-ledger-20261205.md`、`iteration-plan-20261206.md`、`kb-alignment-20261206.md`、`laneid-slash-defect-20261129.md`、`tech-debt-ledger-20261021.md`、`wave3-eng-eval-20261206.md` |
| `reports/` 已不再跟踪 | `git ls-files packages/dsh-punky-swarm/reports \| wc -l` | **0** |
| 发布面未变 | `node -e "console.log(require('./packages/dsh-punky-swarm/package.json').files)"` | 输出**不含** `openspec` |
| 已修件已回写 | `Select-String -Path openspec/ledgers/*.md -Pattern 'a3b6551'` | ≥ 3 文件命中 |
| 零代码改动 | `git diff --stat HEAD -- packages/dsh-punky-swarm/lib` | **0 行** |

---

## 七、第二轮裁决与执行（2026-12-06 · 契约面收尾）

> **裁决**：`Q-1 = B`（契约面收尾：GAP-6 策略落地 + R-7 关系式）｜`Q-2 = B`（生成器区分叙述型 / 类型断言型注释，保留 `@type`）｜
> `Q-3 = **疑似假需求，按调用链核实**`｜`Q-4 = C`（继续本地攒，不推不发）｜`Q-5 = A`（Wave 3 不解冻）。

| 项 | 结果 |
| --- | --- |
| `GAP-6` | **已落地并验收**：生成器按注释类型分流，`@type` 保留（0 → 4 处）、叙述型注释仍剥净（0 命中）、`drift=0` 幂等、21/21 骨架 + 3/3 契约 `0 failures`。改动面 **2 文件**（生成器 + `guard/spec.yaml`） |
| `R-7` | **核实为假需求，未改一行**：调用链 `handoff-tools.js:111` 只读 `verdict.ok`、`:120-122` 的 `code` 由固定优先序决定 ⇒ `BLOCK_SHARE` 不改放行/拒、不改码，只多一条诊断。且「永不决定性」仅为**默认值属性**（`perItemBytes=8192` 时它是决定性的，已实测），而原提案的关系式 `perBlockBytes/3 >= perItemBytes` 会**永久禁掉**那种配置 —— 与「让它生效」相反。详见 `tech-debt` §十九.2 |
| `Q-4 = C` | `origin/main` 仍 `6c2731d`、npm 仍 `0.6.4`；D-1 继续离线（**第 3 轮**），本地已攒 5 个提交 |
| `Q-5 = A` | Wave 3 维持冻结；`B-4` / `B-J6` 继续挂着（`B-J6` 前提 `baselines/**` 已离仓，解冻时须先重定义） |

**新增的方法论分类（第 5 类失效）**：`R-7` 属「**判据成立、但处置提案方向相反**」。前四类是「已修未回写 / 锚点失效 / 判据失效 / 判据锚 `HEAD:<路径>`」。
第 5 类的危险形态是「测量是对的，结论是错的」——只核测量会判「成立待处置」，照提案施工反而关掉一个可用配置面。

**本批判据（可重跑，`cwd` = 仓根）**

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| 生成器幂等 | `node openspec/tools/gen-speclang-skeleton.mjs --check` | `drift=0` 且 `idempotent: 0 diff` |
| `@type` 已保留 | `grep -c '@type' openspec/specs/as-built/guard/spec.yaml` | **4**（改前 0） |
| 叙述型注释已剥 | `grep -rh "^\s*- '.*'" openspec/specs/as-built/ \| grep -c '// '` | **0** |
| 骨架不回归 | 21 件逐个 `ruby <validator> <spec>` | 全 `0 failures` |
| 改动面最小 | `git show --stat --oneline HEAD` | 生成器 + `guard/spec.yaml` + 台账，`lib/` **0** |

---

## 八、`scripts/` 布局修复 + 回归网复活（2026-12-07 · **无批次**，Leader 直做）

> 用户指示：「立即：把 `scripts/scripts/**` 上提一层到 `scripts/**`。推进，如有必要同步测试内容。」
> 依据：§2.2 第 1/2 行两条真缺口同源，一个目录错位打坏了整条判据工具链。

### 8.1 做了什么

- `packages/dsh-punky-swarm/scripts/scripts/**` ⇒ 上提一层到 `scripts/**`（58 个文件）。
- **冲突处置（有据）**：`scripts/audit` 与 `scripts/scripts/audit` 各有一份 `fragility-registry.json.bak-criteria-trim`，实测 **sha256 相同**（`7192e284…`）⇒ 合并保留一份；两个空 `out/` 目录随之合并。合并后 `scripts/` 共 **58 文件**，`scripts/scripts` 目录已删除。
- **发布面零影响**：`scripts/` 未被 git 跟踪（`git ls-files packages/dsh-punky-swarm/scripts` ⇒ **0**）且被 `.gitignore` 忽略 ⇒ 纯本机整理。
- 未改任何 `lib/`、未改任何仓库跟踪的代码。

### 8.2 复活读数（改前 → 改后）

| 面 | 改前 | 改后 |
| --- | --- | --- |
| `npm test`（包级） | `MODULE_NOT_FOUND`（`scripts/dev/test-chain.mjs`） | **真跑：269 并发 + 12 串行 = 281 个测试文件** |
| `test-chain` 扫描面 | 0 件 ⇒ 自报 `UNMEASURED (exit=2)` | 281 件 |
| `arch-check` | 必须 `--root .`（否则报 `lib 目录不存在：…\scripts\lib`） | **免参数直接跑**：`mode=ratchet files=204 specifiers=758 crossEdges=296 allowedPairs=76` |
| `asset-ratio` | `production: {files:0, lines:0}`（整表失效） | `production 203 件 / 41,926 行`、`tests 306 / 77,907`、`judgement 329 / 88,791`、生产占比 **32.1%** |
| `fragility` 三条入口 | 路径不存在 | 就位 |

**根因一句话**：`scripts/dev/test-chain.mjs:141-142` 自述「本文件位于 `<包根>/scripts/dev/` ⇒ 上溯两级」，而文件实际在 `<包根>/scripts/scripts/dev/` ⇒ `PKG_ROOT` 落到 `<包根>/scripts`，于是 `test/` 一个都扫不到。`arch-check`（`PKG_ROOT = dirname(script)/..`）与 `asset-ratio`（`new URL('..', import.meta.url)`）是同一个错误的另两个受害者。

### 8.3 首次真跑抓到的三条红与处置（**这就是网的价值**）

| 红 | 性质 | 处置与读数 |
| --- | --- | --- |
| `doc-anchor-form.test.js` F-AC-1 ×4 | **测试未同步**：台账已按 `Q-2=B` 迁 `openspec/ledgers/`，测试仍按 `reports/` 拼路径 ⇒ 四条全部 `台账不存在，F-AC-1 判据没有对象` | 改 `LEDGER_SEGMENTS` 为 `['openspec','ledgers',…]` + 默认根改仓根（`REPO_ROOT`）；复跑 **7/7 pass** |
| `root-pkg-derived-sync.test.js` | 根派生 `package.json` 落后（缺 `scripts` 块） | `node scripts/gen-root-pkg.mjs` 重生成（+6 行 `scripts`）；`--check` ⇒ **OK** |
| `baseline-run-freshness.test.js` B-2 | **基线过期**，非代码退化：`coord.engineVersion` 基线 `0.6.3` vs 实测 `0.6.4` | 按**单一实现点**实测刷新：`engineVersion()`（`lib/aip/tool-descriptor.js`）⇒ `0.6.4`；`registrySha256()`（`scripts/dev/test-chain.mjs`）⇒ 与基线**相同**，未动。复跑 **14/14 pass** |

⇒ `evidence-guard` 段随之转绿（它是这三条红的聚合器，不是独立缺陷）。

### 8.4 仍红（**不属本轮范围，须单独裁**）

`arch-check`：`[error] arch/layer-violation —— comms -> state @ lib/comms/mailbox.js:26 → lib/state/constants.js`，**exit=1**。
成因已定位：`git log -S"state/constants" -- lib/comms/mailbox.js` ⇒ 唯一命中 **`544c063`**（D-1 lane id 放行的收敛手段：删掉 mailbox 自带正则、改消费 `constants.js#assertLaneId`+`laneSlug`）。两案待裁：甲＝`.punky/arch.yml` 的 `rules.allowed` 增列（1 行，但 `.punky/` 未入库）；乙＝把两个 helper 提到 `lib/` 顶层共享件（`comms -> (lib-root)` 在既有白名单内）。

### 8.5 最终读数（全量复跑，本节收口依据）

`npm test` ⇒ **`结论：GREEN（exit=0）`**，六段全 exit 0：

| 段 | exit | 耗时 |
| --- | --- | --- |
| `tests`（并发相 269 件） | 0 | 53.8 s |
| `tests-git`（串行相 12 件） | 0 | 359.7 s |
| `evidence-guard` | 0 | 159.6 s |
| `check-memory-caliber` | 0 | 153 ms |
| `check-memory-caliber@--selftest` | 0 | 305 ms |
| `check-provider-caps` | 0 | 79 ms |

`READOUT`：`failNames: []`、`newRed: []`、`registeredHit: []`、`registryStale: []`、`unattributable: false`、`degraded: []`、`exitCode: 0`。

⚠ **耗时口径如实**：本轮合计 **573.7 s**（≈9.5 min）；同一套件此前一轮为 258 s、扫描面为空那次为 282 s ⇒ **单次波动大**（`tests-git` 串行相的 worktree/git 用例本轮占 359.7 s）。**不要把某一轮的秒数当固定预算**。

### 8.6 本节判据（可重跑，`cwd` = 包根）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| 布局已修 | `test -d scripts/scripts && echo STILL || echo GONE` | `GONE` |
| 入口就位 | `for f in scripts/dev/test-chain.mjs scripts/audit/fragility.mjs scripts/arch-check.mjs scripts/asset-ratio.mjs; do test -f "$f" && echo "OK $f"; done` | 四行全 OK |
| 回归网真跑 | `npm test` | 段表 `tests` 段读数为 **269 并发 + 12 串行**；`failNames=[]`；结论 **GREEN（exit=0）** |
| 架构棘轮免参数 | `node scripts/arch-check.mjs` | 能出 `mode=ratchet …`（不再报 `lib 目录不存在`）；本轮仍红在 `comms -> state` |
| 比例表可算 | `node scripts/asset-ratio.mjs --json` | `production.lines > 0`（改前恒 0） |
| 根派生同源 | `node scripts/gen-root-pkg.mjs --check` | `OK：根 package.json 与真源一致` |
