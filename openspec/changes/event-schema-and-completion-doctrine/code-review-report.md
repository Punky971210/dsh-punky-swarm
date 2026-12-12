# 代码评审报告 · event-schema-and-completion-doctrine（第二轮）

> 方法：`sdflow-code-review`（阶段三）。本文件是本轮唯一报告载体。
> **本轮仍为主 session 代跑降级形态**（`SDFLOW_HOST=unknown`），边界见 §0.0，未伪装多镜扇出。

---

## §0 对象与前置

| 项 | 取值 | 取证 |
|---|---|---|
| change_dir | `openspec/changes/event-schema-and-completion-doctrine/` | 四件套齐（`openspec status` ⇒ 4/4 artifacts complete），意图源**完整**（上一轮缺 tasks/design，本轮已补） |
| DIFF_BASE | `346035a` | 上一轮评审报告所在提交；本轮审的是其后三笔：`c0f0ac5` / `350ef6b` / `382de47` |
| reviewed_sha | `382de47` | 本轮 HEAD |
| 改动面 | 10 文件 **+468 / −12** | `git diff --stat 346035a..HEAD`；其中实质代码仅 `lib/engine/replay-projection.js`（+58/−12）与 `.gitignore`（+6） |
| 规则根 | `…/sdflow-skills/sdflow-init/assets/workflow` | `resolve-workflow.sh` rc=0 |
| 宿主档位 | `SDFLOW_HOST=unknown` | resolver 原文：`⚠ 宿主判不出（CLAUDECODE 与 CODEX_THREAD_ID 均未设置）——HOST=unknown，MUST NOT 猜测` |
| 无逻辑面豁免 | **NOT_EXEMPT** | `trivial_shape --base 346035a` ⇒ `{"verdict":"NOT_EXEMPT","reason":"unsupported-lang:.gitignore"}`，且 `logic-line` 命中 `replay-projection.js` |

## §0.0 降级与诚实边界

1. **单镜降级**：`host=unknown` ⇒ 按 skill 第零步 5「不 fan-out」，Step1/Step2 全由主 session 亲做，**存在自查偏置**，不等价于独立冷视角。
2. **无 outside-voice 跨模型第二意见**：`SDFLOW_VOICE_RUNNER` 为空（unknown 路径）。
3. **度量锚未落**：change 目录无 `config.yaml` ⇒ `metrics.enabled` 缺省 `false` ⇒ 不落 `lens-metric` / `ref-check` 锚；机械引用核已实跑，结果记散文（§3）。
4. **历史镜跳过**：`git diff --diff-filter=R -M --name-only 346035a..HEAD` 空（无 rename）；`--diff-filter=M --numstat` 中既有文件最大改动为 `replay-projection.js` 70 行 < 200 ⇒ 按处置表降采样跳过。

## §0.5 镜面 roster 与机读锚

| 镜 | 执行 | 说明 |
|---|---|---|
| Step1 自持 scope 审计 | ✅ 主 session | 降级亲做 |
| 领域镜（base `CR-01..12` + `domains/backend.md` + `domains/llm.md`） | ✅ 主 session | TG 判定 `TG-01`（状态面/后端）、`TG-15`（新增 codepath 判定分支）；`TG-27` 不命中（无 LLM 产出消费） |
| 对抗镜 ×2（并发 / 错误路径） | ✅ 主 session | 见 §2.2 |
| 历史镜 | ⏭ 跳过 | 条件未命中 |

<!-- sdflow:fanout-capability v1 host="unknown" subagents="unavailable" mirrors="—" -->
<!-- sdflow:step1-broad-review v1 mode="main-session" -->
<!-- sdflow:hr-tg v1 hit="none" declared="TG-01,TG-15" -->
<!-- sdflow:outside-voice v1 site="code-voice" host="unknown" runner="none" reason_code="host-unknown" findings="0" truncated="false" -->
<!-- sdflow:declared-sites v1 declared="code-voice" -->

**锚自述**：`code-voice` 站点为**未执行**（`runner="none"` / `reason_code="host-unknown"`），不是「跑了没找到问题」。

---

## §1 第一步 · 自持 scope 审计

### 1.1 scope-drift（改动 ↔ proposal What Changes）

| 改动件 | 行数 | 对应 SP | 判定 |
|---|---|---|---|
| `lib/engine/replay-projection.js` | +58/−12 | SP-03…SP-07（投影契约与闭集） | 在域 |
| `.gitignore` | +6 | 未在 SP 表内，但属 `tasks.md §5.5` 显式登记项 | 在域（tasks 已登记） |
| `openspec/changes/event-schema-and-completion-doctrine/**` | +341 | 本体（proposal/design/tasks/3 份 spec） | 在域 |
| `openspec/changes/intent-scope-declaration/code-review-report.md` | +21 | **跨 change**（回填上一轮残差处置） | **边界项**：写的是另一个 change 的报告，但内容正是本 change 的闭环回填，属可解释的跨 change 记账 |
| 未改 `proposal.md` | — | — | 按 `tasks.md §5` 显式排除（决策留痕在 `design.md §D7`） |

**结论**：无未申报越域；唯一跨 change 写入已在上表显式说明。

### 1.2 完成度（以 change 包 tasks.md 为准）

| task | 状态 | 证据 |
|---|---|---|
| §1.1–1.3 事件版本 | DONE | `event-types.js:231`、`store/events.js:154`（上一轮已交付） |
| §2.1–2.6 只读投影 | DONE | `replay-projection.js:96`；本轮把闭集 4→6、`source` 2→3 |
| §3.1–3.3 完成判据声明 | DONE | `discipline.md:95`、`README.md:169` |
| §4.1–4.4 来源戳 | DONE | `agent.js:34`、`:354-359`（含 F-01 修复） |
| §5.1–5.3 / 5.5 本轮三项残差 ＋ gitignore | **DONE（本轮）** | `350ef6b`；`ANOMALY_KINDS` 六值、`source` 三值、`.gitignore:50` |
| §5.4 行锚漂移 | 保持 `[ ]`（显式排除） | `tasks.md:44` |

---

## §2 第二步 · 各镜发现

### 2.1 领域镜（base + backend）

逐条过 `CR-01..CR-12`，**未发现** CR-01（错误处理未包装）、CR-04（资源）、CR-05（并发）、CR-10（注入）类问题。要点：

| 规则 | 结论 |
|---|---|
| CR-02 四路径 | 新增两支判定（非法 `schema`、混合批）各有明确分支；`Object.hasOwn(ev,'schema')` 先判「键在场」再判值，`undefined`/`NaN` 不因 `Number.isInteger` 静默溜过 ⇒ 比旧实现严格 |
| CR-03 nil 安全 | `rawSchema` 只在 `hasOwn` 为真后取；`isPlainObject` 守卫未变 |
| CR-08 常量 | 新增两值进 `ANOMALY_KINDS`（`Object.freeze`），无散落字面量；`:178` 的 `schemaVersion: 0` 为闭集语义值非魔法数字 |
| CR-11 枚举完备 | 六值闭集与文件头 ③ 声明**逐个对得上**（`malformed/unknown-lane/illegal-transition/legacy-schema/schema-invalid/mixed-schema`）；`source` 三值穷尽互斥（`:198` 三元表达式的三分支与注释一一对应） |
| CR-12 测试被削弱 | 测试由 10 → **16** 例，纯新增，无放宽/跳过 |

### 2.2 对抗镜

**角度 A · 次序与重入**：`schema-invalid` 在 `malformed-event` 的 `continue` 之后、`member.settled` 折叠之前产出 ⇒ 「非法 schema 的 settled 事件仍参与折叠」成立（实测 `lanes[0].state='running'`、`source='events'`）。纯函数面，重入无共享态 ⇒ 未能证伪。

**角度 B · 异常面自相矛盾**：构造三个边界批实测（本轮 Leader 亲跑）：

```
A all-malformed   : [malformed-event×2, legacy-schema{count:2}]
B 1valid+1malform : [malformed-event{index:1}, mixed-schema{bearing:1,total:2}]
C allinvalid      : [schema-invalid{index:0,schema:"1"}, legacy-schema{count:1}]
D 1invalid+1valid : [schema-invalid{index:0}, mixed-schema{bearing:1,total:2}]
```

A 与 B 两例暴露两个**归因失真**（见 §4 F-08 / F-09）：同一根因（事件畸形）被同时报成两种异常，或把畸形事件计入「版本混合」。C/D 两例行为符合 spec 意图。

---

## §3 第三步 · 机械引用核（实跑）

`python <RULES>/tools/findings_ref_check.py --input <findings.json> --root <repo>`
⇒ `{"result":"ok","results":[{"status":"pass","id":"F-08"},{"status":"pass","id":"F-09"},{"status":"pass","id":"F-10"}]}`
三条 `file:line` + 引文三查全过。

---

## §4 裁决台账

| ID | finding（一句话实质） | 严重度 | 裁决 | 理由 |
|---|---|---|---|---|
| **F-08** | `:177` 的 `legacy-schema` 判据只看 `schemaBearing === 0`，**不排除已被判 malformed 的事件** ⇒ 全畸形批会同时得 N 条 `malformed-event` 和一条声称「旧批」的 `legacy-schema{count:N}`，把「解析失败」误标成「老数据」 | Minor | **采纳 → defer** | 修法要动聚合槽的统计口径（只数「结构合法事件」），属契约面；当前无代码消费方（全仓 `anomalies` 消费点 0），影响仅限人工读数 |
| **F-09** | `:183` 的 `mixed-schema` 用 `total = events.length`（含 malformed）⇒ 「1 合法 + 1 畸形」被读成「版本混合」，掩盖真因是畸形 | Minor | **采纳 → defer** | `<design D6/注释>` 已显式声明「malformed 必不携带合法 schema ⇒ 参与混合判定语义正确」；但读面歧义真实存在。建议下一轮把 `total` 改为「结构合法事件数」并单列 `malformed` 计数，与 F-08 同一处改 |
| **F-10** | `.gitignore` 注释的「（见下节）」指针指向 2026-12-07 入库例外段，措辞「入库例外」可再精确 | Info | **裁掉** | 指针真实可达（下节标题即「非运行时内容（2026-12-07 起移出版本控制…）」），属行文 nit，不构成误导 |

### 4.1 已裁掉（裁决裁掉）

| 位置 | 理由 |
|---|---|
| `schema: undefined` ⇒ JSON 读面 `schema` 键消失 | 上一轮已登记为 G-4（`undefined` 不可 JSON 表达），属已知口径而非本轮引入 |
| `legacy-schema` 语义从「无 `schema` 字段」扩到「无**合法** `schema`」 | 文件头 ③ 与 `specs/event-schema/spec.md` 均已同步改写，属有意变更且有声明 |
| `.gitignore` 只覆盖目录形态 | `**/.outside-voice/` 带尾斜杠 = MUSTBEDIR，正是 sdflow run 目录形态；无文件形态需求 |

---

## §5 既有问题（不修、不阻塞）

1. `test/**` 被 `.gitignore:83` 忽略 ⇒ 本轮新增的 6 例测试（`test/replay-projection.test.js` P-11…P-16）**不进版本控制**，CI 只跑本机盘面（既有政策）。
2. `discipline.md` 行锚漂移（F-06）在本轮 diff 之外，仍按「禁按行号引用」只登记。

---

## §6 结论

- **可放行**：闭集收口实现正确、声明与实现同形、测试纯增无削弱；机械引用核 3/3 pass。
- **残差 2 条 Minor（F-08 / F-09）**：同一根因（畸形事件与聚合槽的统计口交叉），建议**下一轮一次改两处**——聚合槽只统计结构合法事件，`mixed-schema` 的 `total` 与 `legacy-schema` 的 `count` 同口径。
- **无 Important / 无 blocking**：上一轮的 F-05（无 change 包）与 F-02/F-03/F-04 三条已由 `c0f0ac5` / `350ef6b` 闭环，本轮 diff 未引入新治理缺口。

---

## §7 需求真实性复核与裁决（2026-12-12，Leader）

> 本段为**复核回填**，不改动 §1–§6 的原始判定。按 N11 对三条残差逐条做「规范 ↔ 现状」两面核实后，结论与 §6 的建议**不完全一致**。

| ID | 规范面 | 现状面 | 真实性判定 | 裁决 |
|---|---|---|---|---|
| **F-08** | change spec 原先**未定义**批级槽对 malformed 事件的口径（`:54-55` 只覆盖 `schema:'1'`；`:76` 只覆盖「全不带」） | 全畸形批 ⇒ `[malformed-event×2, legacy-schema{count:2}]`；`anomalies` 在 `lib/` **零消费方** | **真缺口，但性质是「规范没写清」而非「实现写错」** | **改规范措辞、实现不动**：spec 新增 Requirement「批级聚合槽只回答版本面」，文件头 `:55` 的「（旧批）」改为「（语义 = 本批无可用版本，不是结构完好但属旧格式）」 |
| **F-09** | spec `:65-66` **明写** `total` SHALL 含 malformed 事件 | `bearing:1,total:2`（1 合法 + 1 畸形） | **假需求（作为缺陷）**：实现与规范逐字一致 | **维持现状 ＋ 加一句澄清**：spec 同条 Requirement 已写明「`bearing`/`total` 只读作版本分布，不读作结构质量」 |
| **G-4** | spec 只说「`schema` 记原值、不做类型转换」，未声明取值域 | ① `newEvent` 恒写整数（`store/events.js:154`）；② `readBatch` 走 `JSON.parse`（`store.js:192`）；③ 真实批抽样 3 个 ⇒ 事件 `"schema"` 只有 `1`；④ `projectReplay` **0 消费方** | **假需求**：`undefined`/`NaN` 在 JSON 链路上**不可产生**，仅内存构造可达 | **判假需求、不排期**：spec 新增 Requirement「版本判据只覆盖 JSON 可表达值」，文件头同步一句声明 |

**口径变更记录**：§6 曾建议「聚合槽只统计结构合法事件」——该建议**未采纳**，因为它会把 `total`/`count` 的含义从「版本分布」改成「结构计数」，属规范语义变更而非缺陷修复，且会与 `:66` 的既有明文冲突。

