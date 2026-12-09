# Wave 3 与「引擎硬伤」核实 · 方案评估（2026-12-06）

> **用途**：把两项待排期事项的**原文定义**与**现状适配性**一次核清，供排期裁决使用。
> **取证渠道**（三层并用）：① 项目文档 —— 冻结计划的权威原文 `punky-iter-arch-20261123/exec/iteration/plan.md`（568 行）；
> ② 代码 —— `packages/dsh-punky-swarm/lib/**` 现场读码；③ 记忆/知识库 —— OpenViking 事件记忆 + WeKnora 两库检索。
> **纪律**：每条结论带可复跑读数；**未核实不排期**（`openspec/ledgers/README.md` §二）。
> **性质**：只核实与评估，**零代码改动、零批次**。

---

## 一、结论摘要（一屏）

| 判断 | 一句话实质 | 锚点 |
| --- | --- | --- |
| **冻结计划 9 项：8 项曾落地 / 2 项未开工** | `DR-1` / `B-1` / `B-2` / `B-3` / `B-J1` / `B-J5` 在位；`B-J3` **曾落地（558 行、进了 `npm test` 第 6 段）后被有意退役**；**未开工：`B-4` / `B-J6`** | 见 §二.1 |
| **退役留下的死引用（已清理）** | `skills/punky-teams/SKILL.md:65` 曾写「改完自检：`node scripts/check-skill-frontmatter.mjs`」（该脚本 2026-12-04 有意退役，而该 SKILL.md **入库、随包分发**）⇒ **2026-12-06 已删该半条指令**，只留真实存在的 `test/engine-dispatch.test.js` | `grep -rn 'check-skill-frontmatter' packages/dsh-punky-swarm/skills/` ⇒ **0 命中**；`git log -1 65099d0` ⇒ "npm test 段表 6→5（去 check-skill-frontmatter）"；取证见 `tech-debt §20.3` |
| **Wave 3 的两条里，`B-4` 可原样做，`B-J6` 的对象已消失** | `B-J6` 要守的两处落点都在**离仓面**：`scripts/baseline-snapshot.mjs`（gitignored；原在 `scripts/scripts/`，2026-12-07 已上提一层，见 `iteration-plan §八`）、要写的 `baselines/test-baseline.json` **不在盘**（`baselines/` 只剩 `run-baseline.json`）⇒「写该文件前过守卫」没有对象 | `ls baselines` ⇒ 仅 `run-baseline.json`；`resolveNamedRootIn` 在 `batch-paths.js` **0 命中** |
| **「引擎硬伤」4 条里只有 2 条成立** | `ENG-3` **撤回**（实测无反例：r2 批三个 exec lane 声明 4/4/5 项、覆盖 4/4/5 项、`missing=[]`）；`ENG-1` **成立且比原述更严重**（`onFail` 的 `report` 档存在但**配置面不可达**）；`ENG-2` 降级为流程教训；`ENG-4` 成立 | 见 §三 |
| **能力位数与计划不符** | 计划写 `CAPABILITY_REGISTRY` 10 → 11；实为 **9 条** ⇒ `probe` 落地是 **9 → 10** | `node` 扫 `lib/assembly/schema.js` 的 `key: '…', path:` ⇒ 9 条 |

---

## 二、Wave 3 的具体内容（权威原文 + 现状核对）

### 2.1 九项三波全景与落地状态

> 原文：`punky-iter-arch-20261123/exec/iteration/plan.md` §B.1（9 行总表）+ §三波次（L412-456）。
> 分波依据是**风险面**而非工程量：Wave 1 只动声明/文本面 → Wave 2 动门禁面 → Wave 3 动观测面与新落点。

| 波 | 条目 | 原文内容（一句话） | 落地 | 现场判据 |
| --- | --- | --- | --- | --- |
| 1 | `DR-1` | 记忆载体口径漂移修正（`dsh-mneme` → OpenViking） | **已落地** | `discipline.md:103` 现文「`dsh-mneme` **已退役**、`Mnemopi` 仅作旧环境降级路径」 |
| 1 | `B-J1` | 宿主 provider 能力位「必实现 / 可选」两栏契约表 | **已落地** | `lib/assembly/provider-caps.js` 在位 |
| 1 | `B-J3` | `SKILL.md` frontmatter 机检 + 显式拒装 | **曾落地，后有意退役** | 曾实装 558 行并进 `npm test` 第 6 段；2026-12-04 提交 `65099d0`（"npm test 段表 6→5（去 check-skill-frontmatter）"）摘出，`scripts/scripts/README.md:144` 记「删 … `scripts/check-skill-frontmatter.mjs`（558 行）」。**残留死引用已于 2026-12-06 清理**（删 `skills/punky-teams/SKILL.md` 那半条指令；用户定性：非运行时文件一律不进测试 ⇒ 删脚本属有意为之） |
| 2 | `B-1` | 交接断言「禁内嵌正文 + 写入侧限长」 | **已落地** | `lib/tools/handoff-assert-guard.js` 在位（且历经 `R-2`/`R-3`/`R-7` 三轮加固） |
| 2 | `B-2` | 审/被审**席位跨层互斥** | **已落地** | `GATE_ROLE_INSTANCE_COLLISION` + `WARN_SEAT_LAYER_COLLISION` 于 `lib/wave-plan.js`、`lib/tools/wave-plan-tools.js` |
| 2 | `B-3` | 空产物 = fail + 相位表完备性配置期断言 | **已落地** | `GATE_SETTLE_EMPTY_OUTPUT` 于 `lib/state/gates/settle-output.js` |
| 2 | `B-J5` | 验收项 ↔ 断言覆盖反查 | **已落地** | `lib/state/gates/acceptance-coverage.js` 在位 |
| 3 | `B-4` | 探针面三态 + 反假绿 | **未开工** | `lib/verify/probe.js` 不存在；`lib/verify/` 现仅 `binding/evidence/mount/selector` 四件 |
| 3 | `B-J6` | 自有资产落点守卫残留（`baselines/**` + 纪律 0w） | **未开工** | `resolveNamedRootIn` 在 `lib/state/batch-paths.js` **0 命中** |

**⇒ 关键更正**：台账（`tech-debt §八`、`iteration-plan §五`）只记了「Wave 3 未做」，**没有登记 `B-J3` 也未做**。`B-J3` 在 Wave 1，属「唯一可以立刻开工的波」，却被静默跳过。

### 2.2 `B-4` 探针面三态 + 反假绿（原文要点）

| 面 | 原文要求 |
| --- | --- |
| 新建 | `lib/verify/probe.js`（120–160 行），落既有 `lib/verify/` 族 |
| 落盘 | `artifacts/<batch>/probe/probe.json`，写前过 `lib/state/batch-paths.js:54 resolveWriteTargetIn`（**复用既有守卫，不新造判据**） |
| 能力位 | `CAPABILITY_REGISTRY` 追加 `{ key:'probe', default:{ enabled:false, intervalMs:600000, targets:['host-tool','acps'] }, consumers:['verify/probe.js'] }` |
| 三态 | `ok / degraded / indeterminate`，**禁 `operational` 兜底**；空输出 / 超时 / 解析失败 / 被调工具不存在 ⇒ **一律 `indeterminate`** |
| 反假绿 | 反面样本是 ACE 两处缺陷（`probes.ts:501`「任意非空即成功」、`:103-107`「未知值折回 operational」）；负控 = 人为把 `indeterminate` 改成 `ok` ⇒ 单测必红 |
| 与门禁 | **不新增任何 `GATE_` 码**。探针是观测面；进结算门会与纪律 #16「三读数缺一不判卡死」冲突。只允许作**第三读数**，禁替代 `batch_status` / `log_export` / 产物根 mtime 任一 |
| 降级 | 探的是**会话往返**不是模型 ⇒ 字段必须叫 `sessionRoundTripMs`，**禁写 `modelLatencyMs`** |
| 回滚 | `default.enabled:false` 即零行为回滚（不删代码也生效） |

**现状适配性：可原样做，三处需微调**。① 能力位实为 **9 条**不是 10；② `lib/state/batch-paths.js:54` 的行号需重锚（该文件已变动）；③ 验收门里「`node --test test/*.test.js` 全绿」这条**已不可执行**（`test/` 离仓、`npm test` 入口悬空）⇒ 须改成单件 `node --test` 逐件读数。

### 2.3 `B-J6` 自有资产落点守卫（原文要点 + **对象消失**）

| 面 | 原文要求 | 现状 |
| --- | --- | --- |
| 新建函数 | `lib/state/batch-paths.js:67` 后追加 `resolveNamedRootIn(root, kind, abs)`，`kind ∈ {'artifacts','baselines','progress'}`；复用 `isInsideRootResolved`（`presence.js:71`），**禁复制第二份判据** | 函数不存在（0 命中）——可做 |
| 接入点① | `scripts/baseline-snapshot.mjs` 写 `baselines/test-baseline.json` 之前过该函数 | 脚本在 `scripts/baseline-snapshot.mjs`（**离仓面**；2026-12-07 上提一层前在 `scripts/scripts/`）；`baselines/test-baseline.json` **不在盘** ⇒ **要守的写入动作不存在** |
| 接入点② | 加 `--allow-real-home` opt-in（纪律 0w 的机械面） | 全仓 `allow-real-home` **0 命中** ⇒ 纪律仍只有文本无机械面（这一半**仍成立**） |
| 验收门④ | `node scripts/baseline-snapshot.mjs` 不带 `--allow-real-home` ⇒ 期望 **exit 2 拒跑** | 路径已就位（2026-12-07 上提一层后 `scripts/baseline-snapshot.mjs` 存在），但**目标对象仍不存在** ⇒ 该门仍**不可构造**（守卫没有可拦的写入动作） |
| 未知项 | `U-3`：哪些 `scripts/*.mjs` 的默认落点会解析到真实主目录 —— 计划自承**未枚举** | 仍未枚举 |

**⇒ 评估**：`B-J6` 的**一半（0w opt-in 机制）可做且仍成立**，另一半（`baselines/**` 守卫）**对象已随仓库收窄消失**。若照原文施工，会产出一个「守着不存在的写入动作」的死判据——正是 §十九.2 那类「测量对、结论错」的反面。

### 2.4 Wave 3 的四处「现状冲突」（施工前必先处理）

| # | 冲突 | 影响 |
| --- | --- | --- |
| 1 | `CAPABILITY_REGISTRY` 实为 **9 条**，计划写「10 → 11」 | `probe` 落地应写 **9 → 10**；照抄计划会写错基线数字 |
| 2 | Wave 3 验收门含 `node --test test/*.test.js` 全绿 | `test/` 已离仓、`npm test` 直接 `MODULE_NOT_FOUND` ⇒ 该门**不可执行**，须改单件读数 |
| 3 | `B-J6` 的两个接入点都在 gitignore 面（`scripts/`、`baselines/`） | 守卫与被守对象**都不入库** ⇒ 无法被 CI 或版本 diff 验证 |
| 4 | `B-4` 落盘到 `artifacts/<batch>/probe/probe.json` | **与本仓「探针禁进仓」纪律天然兼容**（artifacts 在 `~/.dsh/**`，不在仓内）——这条**不冲突**，是唯一不需要改的门 |

---

## 三、「引擎硬伤」核实（4 条 → 2 成立 / 1 降级 / 1 撤回）

### 3.1 `ENG-1` auto-settle 失败即停整批 —— **成立，且比原述更严重**

| 项 | 读数 |
| --- | --- |
| 停批点 | `lib/engine/auto-settle.js:112` `store.setPhase(sessionId, batchId, 'paused', { reason: 'auto-settle:…' })` |
| 档位定义 | `lib/engine/auto-settle.js:51` `AUTO_SETTLE_ON_FAIL = Object.freeze({ pause: DEFAULT_ON_FAIL, report: 'report' })` ⇒ **`report` 档存在** |
| 但配置不可达 | `lib/index.js:937-944` 调 `installAutoSettle(ctx, { store, dispatchIndex, root, liveConfig, enabled, logger })` —— **不传 `onFail`**；全仓 `onFail` 只出现在 `auto-settle.js` 与本函数内部（无配置键映射）⇒ 实际恒为 `pause` |
| 影响面 | `setPhase` 是**批次级**（不是 lane 级）⇒ 一条 lane 的 settle note 少一行 `acceptance-cover:`，整批停轮、其余 lane 一并被挡 |
| 跨批发生 | 本会话 **2 次**（`punky-spec-index-r2` 1 次 + 被 abort 的前序批 1 次） |

**⇒ 定性更新**：不是「设计如此、只是不好用」，而是**已有逃生档位是死的**（`report` 存在但无配置入口）。这比原述的「硬 pause」更值得修，且修法明确（把 `onFail` 接进 `schema.js` 配置面，或给 `acceptance-cover` 类失败单独降到 report）。

### 3.2 `ENG-3` checkpoint 不带 subtaskId 仍能过结算门 —— **撤回（判定错误）**

| 核对面 | 读数 |
| --- | --- |
| 门实现 | `lib/state/gates/checkpoints.js:126-131`：达标判据 = **唯一**「`declared ⊆ coveredSubtasksOf().ids`」；`:127` 明写「『序贯覆盖』放行分支已删除（H3=A）」 |
| 门适用范围 | `:118-121` 仅 `layer==='exec'` + `subtasks` 方言 + 非 smoke + `declared.length>0` —— plan/audit lane 结构性不适用 |
| 现场反例检验（r2 批） | `e1-index` declared **4** / covered **4** / `missing=[]`；`e2-skeleton` **4/4**；`e3-contracts` **5/5** ⇒ **三 lane 全部逐项覆盖** |
| 那 2 条「无 subtask」的 checkpoint 在哪 | `p-carry`（plan 层）与 `a-audit`（audit 层）⇒ **本来就不受该门约束** |
| 13 条 `subtask-hint` 是什么 | `lane-worktree-tools.js:111 emitSubtaskCoverageHint` 的**软提示**（事件 `lane.checkpoint.subtask-hint`，`event-types.js:93`），随工作进度报 `remaining`；**不是绕过证据** |

**⇒ 结论**：门是硬的，本批也没被绕过。原登记把「软提示里的 `remaining` 非空」误读成「覆盖不全却仍 merged」。**撤回，不排期**。这是第 6 类失效：**把过程态告警读成终态结论**。

### 3.3 `ENG-2` 副作用先于留痕 —— **降级为流程教训（非代码缺陷）**

- 现象真实（本会话据陈旧基线误报 2 次：`e1` 零进度、`contracts/` 0 件）。
- 但它是**成员行为**问题，不是判定链缺陷：引擎无法强制「先 checkpoint 再写盘」——写盘是成员的工具调用，`lane_checkpoint` 是另一次显式调用。
- 代码侧唯一可做的是**降低依赖单点**：派发时把「前序中断残留须先复核」写进任务包（已在 `dispatch-taskpack.js` 有类似段），或让续跑方一律以 `lane_checkpoint_status` 为断点真源。
- **⇒ 不列硬伤，列纪律**：并入 `openspec/ledgers/README.md` §二第 4 条「台账不得自证」的同族规则。

### 3.4 `ENG-4` 派发提示词不落事件面 —— **成立（可观测性缺口）**

| 项 | 读数 |
| --- | --- |
| 写点 | `lib/engine/dispatch-core.js:312-314`：`{ lane, workerSessionId, ownerSessionId?, ...budgetKey }` —— **无 prompt** |
| 读点 | `lib/state/dispatch-events.js:40`（该事件「唯一读取点」） |
| 后果 | 「成员到底收到了什么」事后不可查；本轮 `GAP-7` 争议只能靠外部会话记录（OpenViking）反查才结案 |
| 同源先例 | 同文件 `:305-311` 已就「`name` 落不落字段」给过成本论证（「加字段 = 事件 schema 扩面 + 存量批读面分叉」）⇒ 本项须按同一成本口径评估 |

**建议形态（未实施）**：落 `promptSha256` + `promptBytes`（**不落正文**），争议时用外部记录重算 sha 对齐；判据 = 同批两次派发两 sha 不同即证明通道未复用旧包。

---

## 四、方案评估（代价 / 可逆 / 风险 / 判据）

| 项 | 现状适配 | 代价 | 可逆性 | 主要风险 | 验收判据（可重跑） |
| --- | --- | --- | --- | --- | --- |
| **`ENG-1` 接 `onFail` 配置面** | **高**：档位已存在，只差接线 | 小（`schema.js` 加一键 + `index.js` 传参 + 测试） | **高**（缺省仍 `pause`，行为不变） | 若把默认改成 `report`，会让真实门失败被静默 ⇒ 必须**只加开关不改默认** | 构造一条 lane 缺 `acceptance-cover` ⇒ 默认档 `phase=paused`；`onFail:report` 档 ⇒ `phase=running` 且落 `auto.settle.paused` 事件，两读数对照 |
| **`B-J3` 退役死引用清理** | **已于 2026-12-06 结案**（用户定性：脚本删除属有意为之 ⇒ 处置为删指令而非重建脚本） | ~~极小（1 行）~~ 已改 | 极高 | 已消除 | `grep -rn 'check-skill-frontmatter' packages/dsh-punky-swarm/skills/` ⇒ **0 命中**（改前 1 命中于 `punky-teams/SKILL.md:65`）；保留的 `node --test test/engine-dispatch.test.js` **实跑 40 pass / 0 fail**。取证见 `tech-debt §20.3` |
| **`B-4` 探针三态** | **高**：能力位、`verify/` 族、`artifacts/` 落点全在 | 中（120–160 行 + 3 条三态单测 + 1 条负控） | **极高**（`enabled:false` 即零行为回滚） | ① 能力位数字写错（实 9 条非 10）；② 「会话往返」被误写成「模型延迟」；③ 探针若接门禁即违纪律 #16 | ① 缺省 `enabled:false` ⇒ 跑完整批 `artifacts/<batch>/probe/` **零文件**；② 空输出 / 超时 / 工具不存在 ⇒ 三例均 `indeterminate`；③ 负控：把 `indeterminate` 改 `ok` ⇒ 单测必红 |
| **`B-J6`（0w opt-in 半边）** | **中**：机制成立，对象（`baselines/test-baseline.json`）已消失 | 小（一个 opt-in 分支 + 一个路径守卫函数） | 高（删调用即回滚） | 照原文施工会造死判据；且 `scripts/` 不入库 ⇒ 无法被 CI 验证 | 任一脚本默认落点解析到真实主目录且无 `--allow-real-home` ⇒ `exit 2`；带该开关 ⇒ `exit 0`（须先补出被守的写入动作，否则判据空转） |
| **`ENG-4` prompt 指纹** | **高**：单点写面 | 小（2 字段 + 1 条对照） | 高（删字段即回滚） | 事件 schema 扩面 ⇒ 存量批读面须容忍缺字段 | 同一批两次派发 ⇒ 两 `promptSha256` 不同；同一次重放 ⇒ 相同 |

---

## 五、建议排序（附理由）

| 序 | 项 | 理由 |
| --- | --- | --- |
| 1 | **`ENG-1` 接 `onFail`** | 唯一「已有档位是死的」型缺陷；改动最小、可逆最高；直接消掉每批一次人工 `resume` 的摩擦。**且不动默认值** ⇒ 零行为变更 |
| 2 | **`B-4` 探针三态** | Wave 3 里**唯一适配现状**的一条；顺带把「探针即证据」纪律机械化。注意三处微调（能力位 9→10、行号重锚、验收门改单件读数） |
| 3 | **`ENG-4` prompt 指纹** | 小改动、高回报：直接堵住「GAP-7 这类争议只能靠外部记录反查」的机制 |
| 4 | **`B-J3` 退役死引用清理** | **已结案（2026-12-06）**：只删 `skills/punky-teams/SKILL.md` 那条叫成员跑不存在脚本的指令，不重建脚本。用户定性「非运行时文件一律不进测试 ⇒ 删脚本属有意为之」 |
| 5 | **`B-J6`（仅 0w 半边）** | 建议**只做 opt-in 机制并重定义对象**（改成「任何脚本写真实主目录前必须 opt-in」的通用守卫），不照原文守不存在的 `baselines/test-baseline.json` |
| — | **`ENG-3`** | **不排期（撤回）** |
| — | **`ENG-2`** | **不排期（转纪律）** |

---

## 六、本次核实的勘误登记（3 条）

| # | 原登记 | 核实结论 | 性质 |
| --- | --- | --- | --- |
| 1 | 「Wave 3 未开工，Wave 1/2 已完成」；本次初核又误判「`B-J3` 也未落地」 | 两次都偏：`B-J3` **曾落地（558 行 + 进 `npm test`）后被有意退役**（`65099d0`），不是「从未做」；真正未开工的只有 `B-4` / `B-J6` | 双向误判（第 7 类：**只看「现在有没有」，没查「曾经有没有、为何没了」**） |
| 2 | `ENG-3`「checkpoint 不带 `subtaskId` 仍能过结算门」 | 门是硬的；r2 批三 exec lane 覆盖 4/4/5 全齐；2 条无 subtask 的 checkpoint 属 plan/audit 层 | 判定错误（第 6 类：**把过程态告警读成终态结论**） |
| 3 | `ENG-1`「硬 pause 整批」 | 成立，但根因更准：`onFail` 的 `report` 档**存在但配置面不可达** | 定性升级（不是「设计如此」，是「逃生门没接线」） |

---

## 七、本节判据（可重跑，`cwd` = 仓根）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| 9 项落地分布 | `for f in lib/tools/handoff-assert-guard.js lib/state/gates/acceptance-coverage.js lib/assembly/provider-caps.js lib/verify/probe.js; do test -f "packages/dsh-punky-swarm/$f" && echo "$f EXISTS" \|\| echo "$f MISSING"; done` | 前三 EXISTS；`lib/verify/probe.js` **MISSING** |
| `B-J3` 的真实状态 | `git log --oneline -1 65099d0`；`grep -n 'check-skill-frontmatter' packages/dsh-punky-swarm/scripts/scripts/README.md` | 提交存在（"npm test 段表 6→5"）；README `:144` 记「删 … 558 行」⇒ **曾落地后退役** |
| 退役死引用（**已结案 2026-12-06**） | `grep -rn 'check-skill-frontmatter' packages/dsh-punky-swarm/skills/` | **0 命中**（改前 1 命中于 `punky-teams/SKILL.md:65`，已删该半条指令）；同行保留的 `node --test test/engine-dispatch.test.js` 实跑 **40 pass / 0 fail** ⇒ 未造出新的死指令 |
| `B-J6` 未落地 | `grep -c 'resolveNamedRootIn' packages/dsh-punky-swarm/lib/state/batch-paths.js` | **0** |
| 能力位条数 | `node -e "const s=require('fs').readFileSync('packages/dsh-punky-swarm/lib/assembly/schema.js','utf8');console.log((s.match(/key: '[A-Za-z]+', path:/g)\|\|[]).length)"` | **9**（不是计划写的 10） |
| `ENG-1` 档位存在 | `grep -n 'AUTO_SETTLE_ON_FAIL = ' packages/dsh-punky-swarm/lib/engine/auto-settle.js` | `{ pause: DEFAULT_ON_FAIL, report: 'report' }` |
| `ENG-1` 未接线 | `grep -n 'onFail' packages/dsh-punky-swarm/lib/index.js` | **2 命中，均为注释 / 日志文案**（`:60`、`:946`），**无一处作为参数传入 `installAutoSettle`** |
| `ENG-3` 撤回 | 读 `lib/state/gates/checkpoints.js:126-131` + r2 批 `missing=[]` 三行 | 判据 = 显式覆盖；三 lane 全覆盖 |
| `ENG-4` 载荷 | `sed -n '312,314p' packages/dsh-punky-swarm/lib/engine/dispatch-core.js` | `{ lane, workerSessionId, ownerSessionId?, ...budgetKey }` —— 无 prompt |

---

## 八、Wave 3 对现状的**功能增量**核实（2026-12-07 · 用户指示「弄清此前准备做的内容对项目现状有哪些功能增量」）

> 原文权威面：`~/.dsh/punky-preset/sessions/session-15895904-…/artifacts/punky-iter-arch-20261123/exec/iteration/plan.md`
> —— `B-4` 定义 `:268-285`、`B-J6` 定义 `:347-363`、Wave 3 波次与验收门 `:434-441`、降级清单 `:458-464`。
> 本章只回答一件事：**如果今天开工，项目实际多出什么能力**（不是复述计划）。

### 8.1 `B-4` 探针面三态 —— **有真增量，但增量在「可观测性」不在「当场能力」**

| 原文要求 | 现状读数 | 增量判定 |
| --- | --- | --- |
| 新建 `lib/verify/probe.js`（120–160 行） | **MISSING**；`lib/verify/` 现有四件 `binding/evidence/mount/selector` | **新增面** |
| 能力位 `probe`（缺省 `enabled:false`） | `CAPABILITY_REGISTRY` 实为 **9 条**（`aip/discovery/verify/watch/worktree/injectBudget/trajectory/logs/auditlog`），**无 `probe`** ⇒ 落地是 **9 → 10**（计划写的 10→11 错） | **新增面** |
| 产物 `artifacts/<batch>/probe/probe.json` | 历史产物根下**没有任何 `probe.json`**（扫到的三个同名 `probe/` 目录都是 **lane 目录**，内含 `progress/`，非探针产物） | **新增面**（纪律 N12 的临时探针一直散在 `%TEMP%` 与人读件里，从未落过机器可读快照） |
| 三态 `ok/degraded/indeterminate`，**禁 `operational` 兜底**；空输出 / 超时 / 工具不存在 ⇒ 一律 `indeterminate`，各配单测 | 该语义**只存在于文档与经验**，代码里无任何实现 | **新增面**（这是本条的真正价值：把「非空即成功」这条假绿模式钉死在代码里） |
| 字段必须叫 `sessionRoundTripMs`，**禁** `modelLatencyMs` | 全仓无此字段；**无任何「测宿主会话往返时延」的原语** | **新增面** |
| 不进门禁，只作长跑/卡死的附加读数 | 引擎**已有** `lib/watch/heartbeat/**`（`probeTick` / `stalledScan` / `longrunScan` / `judgeLongrun`），做的是**运行期 lane 静默与长跑判定**并播报；该域标「已弃用·冻结中」（裁定 2026-11-15），但代码在跑、`watch` 能力位在册 | **不是增量**：卡死/长跑判定已有实现，`B-4` 明确不替代、不进门禁 |

**⇒ `B-4` 的真增量收敛成三条**：① 环境健康快照**进批次产物**（可事后审计，今天完全没有）；② 三态 fail-closed 语义**落地为代码 + 3 条单测 + 1 条负控**；③ 多一个「宿主会话往返」测面（`heartbeat` 测的是「lane 有没有动静」，不是「宿主往返多快」）。
**⇒ 代价与收益不对称的地方，须如实说**：这三条都是**事后可观测性**，对当前「单人 + 小批次 + 无 CI」的现状**不产生当场能力**；换来的是一批一个可选产物（默认关）。原估 3–4 人日。

### 8.2 `B-J6` 落点守卫 —— **无对象，照原文施工等于造死判据**

| 原文要求 | 现状读数 | 增量判定 |
| --- | --- | --- |
| `batch-paths.js:67` 后加 `resolveNamedRootIn(root, kind, abs)`，`kind ∈ {artifacts, baselines, progress}` | `resolveNamedRootIn` **0 命中**；该文件现有函数只有 artifacts 单面三件（`isArtifactInRoot` / `resolveWriteTargetIn` / `resolveArtifactIn`） | **新增面（但无消费者）** |
| `baseline-snapshot.mjs` 写 `baselines/test-baseline.json` 前过守卫 + `--allow-real-home` | ① `baselines/` 现**仅** `run-baseline.json`；② `baselines/test-baseline.json` **已按用户裁决「旧基线全废」（Q-B）删除，且「新基线暂不落地」（Q-C）**——`scripts/scripts/baseline-snapshot-core.mjs:42-44` 逐字记此裁决；③ `:54 BASELINE_REL_PATH='baselines/test-baseline.json'` ⇒ 默认落点在**仓内**，不是真实主目录 | **无对象**：① 被守的写入动作已按裁决撤销；② 验收门 ④「不带 `--allow-real-home` 且默认落点解析到真实主目录 ⇒ exit 2」**天然不可触发**（仓内落点永远解析不到真实 home）⇒ 该判据只能空转 |
| 把纪律 `0w` 从文本升为脚本级 opt-in | **该机械面早已实现并已弃用**：`scripts/scripts/_archive/scripts-cleanup-20261115/sync-guidance.mjs:134-157` 即有 `os.userInfo().homedir` 实测 + `--allow-real-home` + `exit 2` 零写入；`presets/punky-preset/references/discipline.md:1144` 记该脚本 2026-11-15 用户裁「手动维护足够」**弃用** | **不是增量**：模式已存在，只是搬家用不着 |

**⇒ `B-J6` 若解冻，必须先重定义对象**：可保留的只有「未来任何脚本写真实 home 前必须 opt-in」的通用件，而**今天没有消费者** ⇒ 落地即「为实现而实现」。建议**归档不做**，除非将来真的新增写真实 home 的脚本。

### 8.3 本轮连带裁决（用户 2026-12-07）

| 项 | 裁决 | 依据 |
| --- | --- | --- |
| `ENG-4` 派发提示词指纹（`promptSha256` + `promptBytes`） | **不做** | 用户原话：「不做，蟛蜞插件不太需要」。登记保留于 `tech-debt §18.5`，状态改为「留档不做」，禁再当待办复报 |
| Wave 3 解冻 | **未解冻**，本轮只核增量 | `B-4` 有真增量（可观测性）；`B-J6` 无对象 |

### 8.4 本章判据（可重跑，`cwd` = 仓根）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| `B-4` 未落地 | `test -f packages/dsh-punky-swarm/lib/verify/probe.js && echo EXISTS \|\| echo MISSING` | `MISSING` |
| 能力位无 `probe` | `grep -c "key: 'probe'" packages/dsh-punky-swarm/lib/assembly/schema.js` | **0** |
| 探针产物从未落盘 | `ls ~/.dsh/punky-preset/sessions/*/artifacts/*/probe/probe.json 2>/dev/null \| wc -l` | **0**（同名 `probe/` 目录存在但都是 lane 目录，内含 `progress/`） |
| 卡死判定已有实现 | `ls packages/dsh-punky-swarm/lib/watch/heartbeat/ \| head` | 含 `stalled.js` / `longrun.js` / `judge.js` |
| `B-J6` 守卫函数缺失 | `grep -c 'resolveNamedRootIn' packages/dsh-punky-swarm/lib/state/batch-paths.js` | **0** |
| `baselines/test-baseline.json` 已按裁决删除 | `ls packages/dsh-punky-swarm/baselines/` | 仅 `run-baseline.json` |
| 0w 守卫实现只在弃用脚本里 | `grep -rln 'allow-real-home' packages/dsh-punky-swarm/scripts/` | 仅 `_archive/scripts-cleanup-20261115/sync-guidance.mjs` |
