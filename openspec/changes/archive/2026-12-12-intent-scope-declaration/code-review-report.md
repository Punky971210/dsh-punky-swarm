# 代码评审报告 · intent-scope-declaration 变更面

> 方法：`sdflow-code-review`（阶段三代码评审编排器）。本文件是本轮唯一报告载体。
> **本轮为「主 session 代跑」降级形态**，原因与边界见 §0.0；所有降级点均已显式标注，未伪装成多镜扇出。

---

## §0 对象与前置

| 项 | 取值 | 取证 |
|---|---|---|
| change_dir | `openspec/changes/intent-scope-declaration/` | 目录内仅 `proposal.md`（21,474 B / 216 行），**无 tasks.md / design.md / specs/** |
| DIFF_BASE | `627d2f4` | 无 `origin/<base>` 可比基线（本仓无远端 base 约定）⇒ 以「本批改动前 HEAD」为基，如实声明非 `git merge-base origin/base` 形态 |
| reviewed_sha | `44fdfc6` | 自动修复后的 HEAD（修复 diff 见 §4） |
| 改动面 | 7 文件 **+440 / −2** | `git diff --stat 627d2f4..HEAD`（评审起始时口径；修复后为 +447/−3） |
| 规则根 | `…/sdflow-skills/sdflow-init/assets/workflow` | `bash ~/.sdflow/hack/resolve-workflow.sh --root <repo>` ⇒ rc=0 |
| 宿主档位 | `SDFLOW_HOST=unknown` | `bash ~/.sdflow/hack/resolve-models.sh` 原文：`⚠ 宿主判不出（CLAUDECODE 与 CODEX_THREAD_ID 均未设置）——HOST=unknown，MUST NOT 猜测` |
| 无逻辑面豁免 | **NOT_EXEMPT** | `python tools/trivial_shape.py --base 627d2f4 --root <repo>` ⇒ `{"verdict":"NOT_EXEMPT","reason":"new-codepath:openspec/changes/intent-scope-declaration/proposal.md"}`，且 `logic-line` 命中 `provider-dsh/agent.js`、`event-types.js`、`store/events.js` |

## §0.0 降级与诚实边界（必读）

1. **单镜降级（host=unknown）**：按 skill 第零步 5「`SDFLOW_HOST="unknown"` → 不 fan-out」，本轮未派任何子代理，Step1 与 Step2 全部由**主 session** 完成 ⇒ 存在**自查偏置**，与「独立冷视角」不等价。**不得**把本报告读作多镜独立评审。
2. **意图源不完整**：change 目录只有 `proposal.md`，缺 `tasks.md`（完成度五态无逐 task 对象）与 `design.md`。按 skill Step1 降级分支，完成度轴改为以「本批 `plan/spec.md`（上游批 `ext-survey-fix-20261211b`）＋ proposal 的 What Changes」为替代意图源，并在 §1 显式说明替代关系。
3. **通则承载不适用**：无派发 ⇒ 未建 `{change_dir}/.outside-voice/` run 目录、未渲染前缀文件。附一条待办：实测 `git check-ignore -q "openspec/changes/intent-scope-declaration/.outside-voice"` ⇒ **未忽略**（rc≠0），将来若真 fan-out 须先补 `**/.outside-voice/` 到 `.gitignore`，否则按协议应 fail-loud 停跑。
4. **度量锚未落**：change 目录无 `config.yaml` ⇒ `metrics.enabled` 缺省 `false` ⇒ 按 skill 不落 `lens-metric` 与 `ref-check` 锚行（两者同受该开关门控）。机械引用核**已实跑**，结果以散文记录于 §3，不作为门禁锚。
5. **未跑 outside-voice 跨模型第二意见**：host=unknown 时 `SDFLOW_VOICE_RUNNER` 为空，无可用跨模型通道。

## §0.5 镜面 roster（实际执行，去掉未跑项）

| 镜 | 是否执行 | 执行位 | 说明 |
|---|---|---|---|
| Step1 自持 scope 审计 | ✅ | 主 session | 降级亲做（§0.0-1） |
| 领域镜（base `CR-01..CR-12` + `domains/backend.md` + `domains/llm.md`） | ✅ | 主 session | TG 判定：TG-01（后端服务/状态面）、**TG-15**（新增 codepath：`replay-projection.js`、provider 盖章段）、**TG-17**（信任边界：成员→Leader 注入消息）、TG-27 存疑（消费 agent 产出，但本改动只盖章不落内容 ⇒ 保守计入，按 `CR-LLM-01/02` 过一遍） |
| 对抗镜 ×2（并发竞态 / 错误路径未覆盖） | ✅ | 主 session | 角度分列于 §2.2 |
| 历史镜 | ⏭ 跳过 | — | 条件未命中：`git diff --diff-filter=R -M --name-only 627d2f4..HEAD` 空（无 rename）；`--diff-filter=M --numstat` 中既有文件最大改动为 `provider-dsh/agent.js` 22 行 < 200 ⇒ 按处置表降采样跳过 |

---

## §0.6 机读锚（本轮实际执行面的自述）

<!-- sdflow:fanout-capability v1 host="unknown" subagents="unavailable" mirrors="—" -->
<!-- sdflow:step1-broad-review v1 mode="main-session" -->
<!-- sdflow:hr-tg v1 hit="TG-17,TG-27" declared="TG-01,TG-15,TG-17,TG-27" evidence="TG-17 信任边界：成员回报经 provider 边界注入 Leader 会话；TG-27 消费 agent 产出：注入消息带 agent 自报内容面（本改动只盖章不落内容，保守计入）" -->
<!-- sdflow:outside-voice v1 site="code-voice" host="unknown" runner="none" reason_code="host-unknown" findings="0" truncated="false" -->
<!-- sdflow:outside-voice v1 site="hr-tg" host="unknown" runner="none" reason_code="host-unknown" findings="0" truncated="false" -->
<!-- sdflow:declared-sites v1 declared="code-voice,hr-tg" -->

**锚自述边界**：`host=unknown` ⇒ 两个 outside-voice 站点（`code-voice` / `hr-tg`）**均为未执行**（`runner="none"` / `reason_code="host-unknown"` / `findings="0"`），不是「跑了没找到问题」。`declared-sites` 的期望集由公式 `{code-voice} ∪ {hr-tg if HR-TG∩≠∅}` 算出（HR-TG∩ = `TG-17,TG-27` 非空 ⇒ 含 hr-tg）。

---

## §1 第一步 · 自持 scope 审计

### 1.1 scope-drift（轴一：改动 ↔ 意图源）

| 改动件 | 行数 | 是否在 proposal `What Changes` 覆盖内 | 判定 |
|---|---|---|---|
| `openspec/changes/intent-scope-declaration/proposal.md` | +216 | 是（本体） | 在域 |
| `lib/state/event-types.js` | +11 | **否**（proposal 只写 I-3 提案，未声明事件 schema 版本化） | **SCOPE-CREEP** |
| `lib/state/store/events.js` | +6/−1 | **否**（同上） | **SCOPE-CREEP** |
| `lib/engine/replay-projection.js` | +184 | **否**（同上） | **SCOPE-CREEP** |
| `lib/provider-dsh/agent.js`（注入点） | +22/−2 | **否**（proposal 未提 `SWARM_WAKE_SOURCE_KIND`） | **SCOPE-CREEP** |
| `presets/punky-preset/references/discipline.md` | +9 | **否**（proposal 未提 I-1 设计声明） | **SCOPE-CREEP** |
| `README.md` | +1 | 部分（指针） | 在域边缘 |

**一句话实质**：本轮 5 件实质改动（I-1 / I-2 / 注入点）**没有对应的 change 包**，`intent-scope-declaration` 只是 I-3 的提案载体；任何后续 `sdflow-done verify` 都无法把「改动 ↔ 意图」对账上。这是本轮最高优先级的治理缺口（见 F-05）。

### 1.2 完成度（五态，替代意图源 = `plan/spec.md` AC-E1/E2/E3）

| task（替代口径） | 状态 | 证据 |
|---|---|---|
| E1 落盘调研正本 | DONE | `docs/external-survey-20261211.md` 155 行，`9 门`=0 / `8 硬门`=4 |
| E2-I2 事件 schema 版本 + 只读投影 | DONE | `event-types.js:231`、`store/events.js:154`、`replay-projection.js:96`；单件测试 10 pass |
| E3-I1 完成判据设计声明 | DONE | `discipline.md:95` 新节，`git diff --numstat` ⇒ `9 0` |
| E3-I3 intent/scope 提案 | DONE（提案形态） | `proposal.md` 216 行，含 Why/What Changes/Success Metrics/Non-Goals/Compliance |
| 注入点盖章 `SWARM_WAKE_SOURCE_KIND` | CHANGED | 不在任何 task 里；由并行会话在制、经 Leader 裁决并入（commit `3249766`） |
| 行锚同步（`discipline.md` +9 行致外部行锚漂移） | NOT DONE | 见 F-06 |

---

## §2 第二步 · 各镜发现

### 2.1 领域镜（base + backend + llm）

逐条过 `CR-01..CR-12` 与 `CR-LLM-01/02`，**未发现** CR-01（错误处理未包装）、CR-05（共享状态无锁）、CR-07（敏感信息入日志）、CR-10（注入）类问题。逐面结论：

| 规则 | 结论 |
|---|---|
| CR-01 错误处理 | `projectReplay` 对畸形入参**有意不抛**（文档写明），但调用方无法区分「空批 / 传错类型」——并入 F-02 的同类诉求 |
| CR-02 四路径 | happy/nil/零长/上游失败四路径中，`null`/非对象/无 `events` 三路已覆盖（`eventsOf`/`declaredLanesOf` 兜底）；**上游失败路径在纯函数面不存在**（零 IO），成立 |
| CR-03 nil/类型安全 | `replay-projection.js` 全量 `typeof`/`Array.isArray` 守卫，合格；**`provider-dsh/agent.js:353` 对 `message.source` 无类型守卫** ⇒ F-01（已修） |
| CR-04 资源清理 | 无资源获取，N/A |
| CR-05 并发 | `projectReplay` 纯函数、无模块级可变状态；`newEvent` 仅追加字段 ⇒ 无新增共享态，成立 |
| CR-08 常量 | `VERDICT_VALUES` / `ANOMALY_KINDS` / `EVENT_SCHEMA_VERSION` 均具名常量；`INITIAL_LANE_STATE` 取 `MEMBER_STATES[0]` 不写第二套字面量 ⇒ 成立（**这是本批最好的一处**：避免了「同义表第二真源」） |
| CR-09 测试质量 | 新测试 10 例覆盖旧批/空批/异常面/只读深比较；但 `test/**` 被 `.gitignore:83` 忽略 ⇒ 测试不入库、CI 只跑本机盘面（既有政策，见 §5 既有问题） |
| CR-11 枚举完备 | `ev.schema` 非整数时**静默落回「旧批」分支**（F-02）；混合批无 anomaly（F-03）；`source` 三态被压成二态（F-04） |
| CR-12 测试被削弱 | e2 为容纳 `schema` 公共头改了 7 条既有精确事件形状断言（6 文件）。**前一轮 audit 已逐处读源确认**：整对象 `deepEqual` / 键序数组 / 载荷键集兜底筛后深等 / `handoff-single-source` 的 `WHITELIST` 本体未动（`schema` 进的是排除侧）⇒ 判「随动非放宽」，**不重复计红**，但保留一条盲区：`test/**` 不可 git diff，「改前形态」永久 UNKNOWN |
| CR-LLM-01 输出信任边界 | 注入点只给消息盖 `source.kind`，**不把成员产出内容落库/转发**；未引入 URL 外呼或持久化路径 ⇒ 不命中 |
| CR-LLM-02 prompt 一致性 | 本改动无 prompt/工具声明 ⇒ N/A |

### 2.2 对抗镜（两角度，「证明运行期会爆」）

**角度 A · 并发/重入**：`notifyLeader` 每次调用都新建 `stamped` 对象（不原地改 `message`），多成员并发唤醒时无共享可变态 ⇒ **未能证伪**（refuted）。`projectReplay` 对同一 batch 反复调用无副作用（测试用 `structuredClone` 快照 + `deepEqual` 锁死）⇒ 未能证伪。

**角度 B · 错误路径未覆盖**：宿主的 `followup(message)` 若对 `message.source` 做**引用比较**或 schema 校验（例如把 `source.kind` 当白名单键），新增键会改变行为面——实测 `~/.dsh/profiles/next/cordis.patch.yml:423-425` 已登记 `plugin:punky-swarm`，白名单已覆盖 ⇒ **未爆**。但若换一台未登记的机器部署，该值会落进「未知来源」路径（F-07 记录为部署前提，非代码缺陷）。

---

## §3 第三步 · 机械引用核（实跑，非门禁锚）

命令：`python <RULES>/tools/findings_ref_check.py --input <findings.json> --root <repo>`
回执：`{"result":"ok","results":[F-01 pass, F-02 pass, F-03 pass, F-04 pass, F-05 uncheckable(evidence-pack), F-06 uncheckable(evidence-pack)]}`
⇒ 4 条代码级 finding 的 `file:line` + 引文**三查全过**；2 条证据包类（无单行锚）按设计直进裁决。

---

## §4 裁决与修复台账

| ID | finding（一句话实质） | 严重度 | 裁决 | 证据/理由 |
|---|---|---|---|---|
| **F-01** | `provider-dsh/agent.js:353` 对跨边界的 `message.source` 无条件对象展开，字符串会被展开成字符索引键（`{...'ab'}` ⇒ `{0:'a',1:'b'}`） | Minor | **采纳·已自动修** | `[impl-review-fix]`；改成先判「平凡对象」再展开（7 行）。修复后 `node --test test/worker-notify-wake.test.js test/roster-port-hostname.test.js` ⇒ **26 pass / 0 fail**。commit `44fdfc6` |
| **F-02** | `replay-projection.js:118` 只认 `Number.isInteger(ev.schema)`；未来若版本写成字符串/浮点，会被静默归入「旧批」，把「版本不识别」误报成「老数据」 | Minor | **defer → todo** | 修法要动 `ANOMALY_KINDS` 闭集（新增 `schema-invalid`），属契约变更，不宜在修复轮夹带 |
| **F-03** | `replay-projection.js:151` 混合批（部分事件有 `schema`、部分没有）不产生任何 anomaly，`schemaVersion` 只取最大值 ⇒ 读者分不清「整批 v1」与「半批 v0+v1」 | Minor | **defer → todo** | 同上，需扩闭集或增 per-lane 覆盖计数 |
| **F-04** | `replay-projection.js:170` 当 `state` 回落到 `INITIAL_LANE_STATE` 时，`source` 被标成 `'declared'`——实际来源是常量初值而非批声明，读数会误导审计 | Minor | **defer → todo** | 修法要改文件头声明的 `source` 闭集（`events`/`declared` → 加 `initial`）并同步测试，属契约面 |
| **F-05** | 5 件实质改动（I-1/I-2/注入点）**无 change 包覆盖**，`intent-scope-declaration` 只承载 I-3 提案 ⇒ 后续 verify 无法把改动对账到意图 | **Important** | **采纳 → 需另开 change** | `git diff --stat` 7 文件 vs proposal What Changes 覆盖面；这是 SDD 治理缺口，非代码缺陷 |
| **F-06** | `discipline.md` 在 `:95` 插入 9 行后，≥95 的外部行锚整体漂移 +9（`openspec/ledgers/**` 实测 14 处按行引用） | Minor | **采纳 → followup（不改）** | 反证：`runbook.md` 与 `lib/**` 全部按节号引用（实测 0 处行锚）；仓内既有约定「禁按行号引用，行号会随追加而漂」⇒ 记录不订正 |
| **F-07** | 注入点依赖宿主 profile 的 `compaction-weave-gate.engine.extraReferenceSourceKinds` 登记 `plugin:punky-swarm` | —（部署前提） | **既有·已满足** | 实测 `~/.dsh/profiles/next/cordis.patch.yml:423-425` **已登记**。附带更正：Leader 上一轮「profile 侧待同步」的判断**不成立**，当时未查配置就下了结论 |

### 4.1 已裁掉（裁决裁掉，非机械裁掉）

| 位置 | 理由 |
|---|---|
| `replay-projection.js` 用 `Object.hasOwn` | 该 API 需 Node 16.9+，本仓 `package.json` 引擎要求与既有代码已大量使用现代语法 ⇒ 不构成兼容风险 |
| `EVENT_SCHEMA_VERSION` 与 `scripts/dev/test-chain.mjs` 的 `READOUT.schemaVersion` 同名 | 文件头已有「命名避碰」注释明确二者语义无关，且分处不同读面 ⇒ 已显式抑制 |
| `newEvent` 追加 `schema` 使事件对象形状变化 | 全仓 `events.push(` 47 处全部经 `newEvent`（字面量直推 0 处）⇒ 不存在绕过路径 |

### 4.2 复审（限定修复 diff）

按 skill「自动修复后的复审边界」，对 `44fdfc6` 的修复 diff 单轮复审：改动仅新增 `baseSource` 三行判定并把原展开表达式换成 `...baseSource`；**未触碰** `SWARM_WAKE_SOURCE_KIND` 常量、未改 `followed` 调用约定、未改返回体。判定 **干净（无 Critical/Important）**，提前结束，未进入第 2 轮。

---

## §5 既有问题（不修，不阻塞）

1. `test/**` 被 `<repo>/.gitignore:83` 忽略：新增测试与 7 条断言改动**永不入库**，CI 只跑本机盘面 ⇒ 「测试面」在版本控制上不可审计（既有政策，非本 change 引入）。
2. `test/gate-criteria-parity-r33.test.js:34` 注释锚 `discipline.md:228` 在基线 `627d2f4` 就已指向错误行（原句在 `:219`）⇒ 既有失准，本 change 未加重。

---

## §6 结论

- **代码面**：本 change 的实现质量高于该仓近期均值——`projectReplay` 是纯函数、闭集齐声明、常量单点、状态闭集复用 `lib/schema.js` 而不另立真值表；注入点改动有正反测试（`worker-notify-wake.test.js:149` 断言盖章值、`roster-port-hostname.test.js:198` 断言透传形状）。
- **可放行**：修复后 26 个相关测试全绿；机械引用核 6 条全过（4 pass / 2 evidence-pack）。
- **不放行项**：**F-05 治理缺口**——I-1/I-2/注入点三块改动没有 change 包覆盖。建议下一动作是**补一个 change 包**（或把这三块并入本 change 的 What Changes 并补 tasks/design），否则 `sdflow-done verify` 无对账面。
- **残差**：F-02/F-03/F-04 三条 Minor 已 defer（需动 `ANOMALY_KINDS` / `source` 闭集，属契约面变更，建议合并为下一个 change 一起做）。

---

## §7 残差处置回填（2026-12-12，后续批次闭环）

> 本段为**后续批次回填**，不改动 §1–§6 的原始判定（它们是对当时工作面的结论）。

| ID | 原裁决 | 现状 | 载体 |
|---|---|---|---|
| **F-01** | 采纳·已自动修 | **已闭环** | `44fdfc6`（provider 边界只对平凡对象 `source` 展开） |
| **F-05** | 采纳 → 需另开 change | **已闭环** | `c0f0ac5` 追溯补建 `openspec/changes/event-schema-and-completion-doctrine/`（proposal + design + tasks + 3 份 spec，`openspec validate --strict` ⇒ valid，4/4 artifacts complete；SP-01…SP-12 逐条锚到实现） |
| **F-02** | defer → todo | **已闭环** | `350ef6b`：非整数或 `< 1` 的 `schema` ⇒ 逐条 `schema-invalid`（带 `index` + 原值），不再伪装成旧批 |
| **F-03** | defer → todo | **已闭环** | `350ef6b`：混合批 ⇒ 至多一条聚合 `mixed-schema{bearing,total,schemaVersion}`，与 `legacy-schema` 互斥 |
| **F-04** | defer → todo | **已闭环** | `350ef6b`：`source` 二值 → **三值** `events|declared|initial`，兜底初值不再误标 `declared` |
| **F-06** | 采纳 → followup（不改） | **仍挂账** | `discipline.md` +9 行使 ≥95 外部行锚漂移 +9；仓内约定「禁按行号引用」，`runbook.md`/`lib/**` 实测 0 处行锚 |
| **D-1** | `.outside-voice` 未忽略 | **已闭环** | `350ef6b`：`.gitignore:50` 补 `**/.outside-voice/`（带尾斜杠 `git check-ignore -v` ⇒ 命中） |

**闭环后的验证读数**：`node --test test/replay-projection.test.js` ⇒ `tests 16 / pass 16 / fail 0`；`ANOMALY_KINDS` 六值序 `malformed-event,unknown-lane,illegal-transition,legacy-schema,schema-invalid,mixed-schema`；`openspec validate event-schema-and-completion-doctrine --strict` ⇒ valid。

**新增口径（由后续审计 G-5 提出并已落 spec）**：`anomalies.length` SHALL NOT 被读作缺陷事件数 —— 逐条异常带 `index`、批级聚合槽无 `index` 带 `count`/`bearing`+`total`。


