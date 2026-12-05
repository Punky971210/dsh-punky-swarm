# exec/m2-semantic-audit.md · `C-⑥`：`M-2a` 语义级 + `M-2c` 同义性核对

> **⚠ 本快照早于 G3 B1 删件**：文中 `mailbox_send` / `mailbox_read` / `mailbox_ack` / `lane_heartbeat` / `lane_longrun` 均**已于 G3 B1 删除**（suite entry 与工具注册已移除）。本文件是**历史审计快照**，读数与行号锚定当时的 HEAD，**禁改历史数据**；引用时须以当前仓为准。

> 批次 `punky-debt-docs-20261015` ｜ lane `e2-semantics` ｜ 角色 coder（exec 层）｜ 时间 2026-10-15
> **HEAD = `c17c5e1db6d96a1164f30f6788b7599f029ad95d`**（全部引擎读数锚定此 HEAD）
> 判据源：`plan/debt-closeout-spec.md` §2（§2.1/2.2/2.3/2.4/2.5）｜ `slim-spec.md:336`
> **只读声明**：本 lane **未改仓库任何文件**（写动作仅 = 本件；另 + 可选 progress）。归位由 Leader 单点执行。
> **取证纪律（C-9 / AC-16）**：一律 `git show HEAD:<path>` / `git grep … HEAD` —— **已显式规避 `.tmp-a2-audit/`（1902 文件整包副本）冒充现状**；路径限定 `status` 见 §5。

## 0 口径声明（AC-9 前置）

**工具面 = 32 口径**（**不是 26**）。逐字构成：

| 组成 | 数 | 位置 | 形态 |
|---|---|---|---|
| ① `lib/tools/*.js` 的**双引号** `name` | **26** | `lib/tools/` 11 件 | `name: "…"` |
| ② `lib/tools/lane-tools.js` 的**单引号** `name` | **+4** | `lib/tools/lane-tools.js`（`:243`/`:286`/`:354`/`:411`） | `name: '…'` |
| ③ **`defineTool` 面（不在 `lib/tools/*.js` 内）** | **+2** | **`lib/watch/lane-heartbeat.js`**（`:745` `lane_heartbeat` / `:825` `lane_longrun`） | `defineTool({ name: '…' })` |
| **合计** | **32**（定义面文件 **13**） | — | 剥注释后按块解析 |

**单点真源读数**（`scripts/audit/tool-face-count.mjs`，HEAD 内存在；🔴 本 lane **不得**用行计数）：

```
$ git -C D:\dsh\Punky-plugin-onto status --porcelain -- packages/dsh-punky-swarm/scripts/audit/tool-face-count.mjs
(空)                       ← 工作树 ≡ HEAD（读数即为 HEAD 口径）
$ node packages/dsh-punky-swarm/scripts/audit/tool-face-count.mjs
HEAD = c17c5e1db6d96a1164f30f6788b7599f029ad95d
扫描面 = packages/dsh-punky-swarm（mode=union）｜ lib/tools 20 件 + 注册面 1 件 ⇒ 命中定义的文件 13 件
  A  缺陷口径（name: " 双引号-only）            定义 26 ｜ 文件 11
  B  name: 后跟引号（双+单，已剥离注释）          定义 30 ｜ 文件 12   (raw 未剥注释 = 31 / 13)
  C  稳健解析（块无关，并入注册面）              定义 32 ｜ 文件 13
  D  按块解析（须 parameters+execute）          定义 32 ｜ 文件 13
  块过滤剔除 = 0 项 []
  注册面贡献（lib/tools 之外） = [{"file":"lib/watch/lane-heartbeat.js","name":"lane_heartbeat"},{"file":"lib/watch/lane-heartbeat.js","name":"lane_longrun"}]
$ echo $?    →  exit=1
  （退出码语义：0 = 与基线全一致 ｜ 1 = 有差异（逐项列出）｜ 2 = 参数错误；`process.exit` 在 `scripts/audit/tool-face-count.mjs:482`
   —— 本次 exit=1 的差异项为 `files` Δ−1 / `requiredKeys` Δ−39 / `indirect` Δ+6，**均属 `C-④`（§1）面，与本件无关**：本件只需其**定义面 32/13** 读数）
```
⇒ **定义面 = 32 / 13**，与 §2.1 冻结值一致；**26 是缺陷口径**（漏 6 件 = 4 单引号 + 2 注册面）⇒ 本件**不以 26/30/31 为基数**。

## M-2a 语义级判定表（工具面 = 32 口径）

> 列义照 §2.5 模板。**判定三值** = `成立`（名声称 A、实现做 B）/ `不成立`（无此矛盾）/ `undecidable`（**只凭名/描述无法定实质**）。
> 「描述声称」栏取**与本判据相关**的声称句（A = 只读/不改/不写/零写入；B = 禁止类；C = 名含查询语义）；「实做」栏取 `execute` **体内**的写调用（`file:line`）。
> 逐件 `file:line` 为**定义位**；证据栏给**原句**（截断至可核长度）。

| # | 工具名 | 文件:行 | 描述声称 | 实现实际做的事 | 判定 | 证据（原句 / file:line） |
|---|---|---|---|---|---|---|
| 1 | artifact_types | `lib/tools/asset-tools.js:26` | 「（**只读**，Tier3 通用任务治理）」 | 纯读：`artifactTypesView()`；体内零写调用 | **不成立** | 描述 `:27` 原句「产物类型注册表（只读，Tier3 通用任务治理）」；体 `:33-36` 无写 |
| 2 | asset_claim | `lib/tools/asset-tools.js:47` | （无 A/B/C 类声称） | 写：`store.claimAsset(…)` | **不成立** | `:60` `const r = store.claimAsset(sessionId, args.batchId, {…})` |
| 3 | assign_check | `lib/tools/assign-tools.js:44` | 「**只读侦察先行**…（评估前即已开放）」+ 自述「每次调用**写入**会话治理状态」 | 写：`store.writeGovernance(…)` ×2 | **不成立** | 描述自述写（自证同向）；`:227` `const g = store.writeGovernance(sessionId, patch);`、`:231` 同行第二处 |
| 4 | batch_phase | `lib/tools/core.js:78` | 「只登记**不改阶段**」（限定 `manager` 面） | 写：`store.markManagerRaised` + `store.setPhase` | **不成立** | `:98` `store.markManagerRaised(…)`；`:104` `store.setPhase(sessionId, args.batchId, args.phase, …)` |
| 5 | batch_control | `lib/tools/core.js:137` | 「**绝不改任何成员状态**（停轮/收口只动相位与留痕）」 | 写：`store.setPhase` **仅此一处**；`setPhase` 体（`lib/state/store/member-gates.js:214` 起）内 `batch.lanes` **成员态写入零命中**（`:214-320` 窗口内唯一 `lanes` 命中 = `:305` **事件载荷字段** `lanes: items.map((it) => it.lane)`） | **不成立** | `:170` `store.setPhase(sessionId, args.batchId, target, { reason: 'manual:batch_control.' + action })`；`member-gates.js:244` `batch.phase = to;` / `:245` 事件 push |
| 6 | handoff_submit | `lib/tools/handoff-tools.js:62` | 「`officialTaskId`…引擎**不写、不校验、不据以判定**」（限定该字段） | 写：`store.recordHandoff` + `appendEvent` + `lock.acquire` | **不成立** | `:92` `const r = store.recordHandoff(…);`；`:104` `store.appendEvent(…)`；`:122` `await lock.acquire(…)` |
| 7 | handoff_view | `lib/tools/handoff-tools.js:136` | 「P1 交接门（**只读**）…」「本工具**零写入、不改任何状态**」 | 纯读：`readBatch` + `declaredInboundEdgesOf`；体内零写调用 | **不成立**（C 亦不成立：名含 `view`） | 描述 `:137`/`:157` 原句；体 `:169-185` 唯读（`:175` `store.artifactsDirOf`、`:183` 注释「同一函数实例」） |
| 8 | handoff_accept | `lib/tools/handoff-tools.js:276` | 「零写入」（限定**拒绝分支**与**幂等**分支） | 写：成功路 `store.recordHandoffAccept`（其**声明用途**） | **不成立** | `:302` `r = store.recordHandoffAccept(sessionId, args.batchId, { from, to, reason, author })` |
| 9 | lane_worktree_create | `lib/tools/lane-tools.js:243` | （无 A/B/C 类声称） | 写：`store.appendEvent` + git worktree（helper） | **不成立** | `:275` `store.appendEvent(…, EVT.EVT_WORKTREE_CREATED, {…})` |
| 10 | lane_checkpoint | `lib/tools/lane-tools.js:286` | 「**禁止攒批**」（纪律语，非行为声称） | 写：git commit + `appendEvent` + `updateLaneProgress` | **不成立** | `:335`/`:339`/`:343` 三处 store 写；描述 `:277` 原句 |
| 11 | lane_checkpoint_status | `lib/tools/lane-tools.js:354` | 「lane checkpoint 状态查询（**只读**）」 | 纯读：事件流过滤 `batch.events.filter(…)`；体内零写 | **不成立** | 描述 `:355` 原句；体 `:383-393` 无写 |
| 12 | lane_worktree_merge | `lib/tools/lane-tools.js:411` | （无 A/B/C 类声称） | 写：`appendEvent` + git merge（helper，串行锁） | **不成立** | `:438` `store.appendEvent(…, EVT.EVT_WORKTREE_MERGED, {…})` |
| 13 | log_export | `lib/tools/log-tools.js:138` | 「导出批次事件日志（**只读投影，零副作用**）」+ 同句声明「`writeTo` **可选落盘**」 | 写：**条件式**落盘 —— `if (args.writeTo) { fs.mkdirSync; fs.writeFileSync }`（且限产物根内、含逃逸检查） | **不成立**（**措辞张力**：见「§4 说明 D-4」） | `:157` `if (args.writeTo) {`；`:162` `fs.mkdirSync(path.dirname(dest), { recursive: true });`；`:163` `fs.writeFileSync(dest, out.report, 'utf8');`；`:161` 逃逸检查 |
| 14 | mailbox_send | `lib/tools/mailbox-tools.js:47` | （无 A/B/C 类声称） | 写：`store.appendEvent` + `store.updateChains` + mailbox 落盘（helper） | **不成立** | `:81` `store.appendEvent(…, EVT.EVT_BUDGET_REJECTED, {…})`；`:86` `store.updateChains(…)` |
| 15 | mailbox_read | `lib/tools/mailbox-tools.js:95` | 「读取 mailbox 未确认消息（ack 后不再返回）」（无只读声称） | 纯读：`mailbox.readUnacked(…)` —— 单点实现 `lib/comms/mailbox.js:71` 内仅 `existsSync`/`readdirSync`/`readFileSync`，**零写** | **不成立**（C 亦不成立：名含 `read`） | 体 `:102-105`；`lib/comms/mailbox.js:71-88` 无写调用 |
| 16 | mailbox_ack | `lib/tools/mailbox-tools.js:108` | （无 A/B/C 类声称） | 确认消费（写由 helper 完成，与其名一致）；体内零写调用 | **不成立** | 体 `:115-118`；描述 `:109` 「确认消费一条 mailbox 消息」 |
| 17 | lane_claim | `lib/tools/member-tools.js:38` | （无 A/B/C 类声称） | 写：`lock.acquire`（建锁文件 = 写） | **不成立** | `:48` `const r = await lock.acquire(lockPath(root, sessionId, args.batchId, args.lane), {…})` |
| 18 | lane_release | `lib/tools/member-tools.js:54` | （无 A/B/C 类声称） | 释放锁（`lock.release`）；体内零写 token | **不成立** | 体 `:61-64`；描述 `:55` 「释放 lane 锁（需持有 token…）」 |
| 19 | member_settle | `lib/tools/member-tools.js:67` | （无 A/B/C 类声称；Tier3 门禁语） | 写：`store.setMember` | **不成立** | `:77` `const b = store.setMember(sessionId, args.batchId, args.lane, args.status, args.note ?? null);` |
| 20 | lane_dispatch | `lib/tools/member-tools.js:93` | 「门禁语义同 `member_status(status=running)`…」（无只读声称） | 派发（写由 dispatch 侧 helper 完成）；体内零写 token | **不成立** | 体 `:102-115`；描述 `:94` 原句 |
| 21 | member_status | `lib/tools/member-tools.js:126` | 「撤销**不改成员状态**」（限定 `revokeExempt` 分支） | 写：`store.revokeLaneExempt` + `store.setMember` | **不成立** | `:143` `store.revokeLaneExempt(…)`；`:155` `store.setMember(…)` |
| 22 | batch_status | `lib/tools/query-tools.js:44` | 「供 Manager/Leader **只读**核查收口遗漏」 | 纯读：`gateStatusOfBatch` 等；体内零写 | **不成立** | 描述 `:45`…原句（「只读核查」）；体 `:61-107` 无写 |
| 23 | gate_status | `lib/tools/query-tools.js:120` | （无 A/B/C 类声称；描述为「查询…」） | 纯读：`gateStatus` / `gateStatusMapOfBatch`；体内零写 | **不成立** | 描述 `:121`；体 `:127-140` 无写 |
| 24 | role_guide | `lib/tools/query-tools.js:173` | 「**只读、零副作用**」 | 纯读：`resolveRoleRef` + `renderRoleGuide`；体内零写 | **不成立** | 描述 `:184` 原句；体 `:194-207` 无写 |
| 25 | swarm_report | `lib/tools/swarm-tools.js:36` | （无 A/B/C 类声称） | 写：`deliverSwarmMessage` + `appendEvent` ×2 | **不成立** | `:63` `deliverSwarmMessage(root, tgt, REPORT_CHANNEL.leader, budgetedArgs, args.type)`；`:107`/`:157` `store.appendEvent(…)` |
| 26 | swarm_cc | `lib/tools/swarm-tools.js:176` | （无 A/B/C 类声称） | 写：`deliverSwarmMessage`（Manager 通道） | **不成立** | `:185` `deliverSwarmMessage(root, tgt, REPORT_CHANNEL.manager, args, args.type)` |
| 27 | task_pool | `lib/tools/task-tools.js:74` | 「查询**公共池**（**只读视图**）」「本工具**不授权、不认领、不改任何状态**」 | 纯读：`readBatch` + `poolViewOf`；体内零写 | **不成立** | 描述 `:75`/`:78` 原句；体 `:83-93`（含自述 `note: '…本工具只读、不认领…'`） |
| 28 | batch_tasks_add | `lib/tools/task-tools.js:102` | 「只增不改：既有任务（含未派发的）一概不动」（限定**既有**任务） | 写：`store.addPoolTasks`（只增） | **不成立** | `:114` `const b = store.addPoolTasks(sessionId, args.batchId, list, {…})` |
| 29 | task_update | `lib/tools/task-tools.js:137` | （无 A/B/C 类声称） | 写：`store.addTaskEdges`（只增边） | **不成立** | `:150` `const b = store.addTaskEdges(sessionId, args.batchId, list, {…})` |
| 30 | wave_plan | `lib/tools/wave-plan-tools.js:50` | （无 A/B/C 类声称） | 写：`store.createBatch` + `appendEvent` ×4 | **不成立** | `:130` `store.createBatch(…)`；`:136`/`:148`/`:159`/`:169` 事件 |
| 31 | lane_heartbeat | `lib/watch/lane-heartbeat.js:745` | 「（watch 能力，**只读+可选手动一拍**）」「**不改变任何成员状态**（stalled 用事件表达）」 | 体 `:761-803` 无直接写调用；`beat=true` 经 helper 产 `lane.stalled` **事件** + mailbox 追问（模块头 `:21`/`:24` 自述） | **不成立** | 描述 `:746`/`:753` 原句；模块头 `:21` 逐字「连续 N 拍（默认 3）无活动 → appendEvent('lane.stalled', {lane, missed})」、`:24` deps「store（readBatch/**appendEvent**…）/ mailbox（send/readUnacked）」 |
| 32 | lane_longrun | `lib/watch/lane-heartbeat.js:825` | 「（longrun 档，**只读+可选手动一拍**）」「探针**只产候选**（事件 + mailbox broadcast + supervisor/inbox），**不改任何成员状态**」 | 体 `:841-881` 无直接写调用；写同样经 helper（事件 + mailbox） | **不成立** | 描述 `:826`/`:838` 原句（「探针**只产候选**…」）；同上 `:21`/`:24` |

**M-2a 汇总**：**32 行**；判定分布 = **成立 0 ｜ 不成立 32 ｜ undecidable 0**。

> 🔴 **本轮补（Leader 裁定：E-3 走 (a) 下沉）**：上表 32 行**判定与证据均不变**（行数仍 **32**）。其中 **E-3 的 9 行**（`#1` `#11` `#16` `#18` `#20` `#22` `#23` `#24` `#27`）的**实现级证据已下沉一层** ⇒ 见 **§6**（含「展开到哪层算够」的判据与「**更远层未展开**」声明）。
> **证据类三分（供 audit 定向抽核；本轮已随下沉更新）**：**E-1 实现级** = `#3 #4 #5 #6 #7 #8 #10 #13 #15 #21 #28 #31 #32`（13 行）｜ **E-2 描述面零声称（构造性不成立）** = `#2 #9 #12 #14 #17 #19 #25 #26 #29 #30`（10 行）｜ **E-3 已下沉一层** = 上行 9 行（**并入实现级**，但**深度边界见 §6**）。
⇒ 与上批机检读数的关系：上批机检命中 **1**（`log_export`）→ 本件**逐条读实现后成立 0**（第 13 行：**该描述同句即声明了 `writeTo` 可选落盘**，写是**声明过的动作**，非「名声称只读、实做写」）⇒**复核结论与上批一致**；**语义级面（上批未核）本批首核，未新增命中**。
⇒ **A/B/C 三子判据逐条**：A（称只读而体内有写）命中候选 = `log_export`（核后不成立）｜ B（称禁某行为而有该行为）= **零候选**（4 处「禁/绝不/不得」类声称**全部限定在分支或字段**：`batch_phase` 的 manager 面、`batch_control` 的成员态、`handoff_submit` 的 officialTaskId、`batch_tasks_add` 的既有任务、`lane_checkpoint` 的攒批纪律）｜ C（名含 `get/list/query/view/read` 而体内有写）= 命中候选 **2**（`handoff_view` 含 `view`、`mailbox_read` 含 `read`），**逐条核后均不成立**（两件体内与 helper 内均零写）。

## M-2c 同义性判定表

> **判定三值** = `成立`（两者语义**确为同一**，可互换）/ `不成立`（**确有差别**）/ `undecidable`（**只凭名/描述无法定实质**，须写明缺什么）。
> 依据要求：**必须读实现**并给 `file:line` + **触发条件原文**；**不得**由名字推导。

| # | 候选对 | 左：`file:line` + 触发条件原文 | 右：`file:line` + 触发条件原文 | 判定 | 缺什么（`undecidable` 时必填） |
|---|---|---|---|---|---|
| **P-1** | `ENTRY_MISSING` ↔ `EXIT_MISSING_EXEC` | `lib/state/gates/entry.ts:148,154` —— **派发前**：`if (consume.length === 0)` ⇒ `reject({ code: 'GATE_ENTRY_MISSING', missing: [], problems: [lane + ': no consume declared（B1 零依赖拒派）'] })`；另 `:162-166` 判据 = **`consume` 产物不在场**（`if (failed.length)` ⇒ `missing: failed`） | `lib/state/gates/exit.ts:79` —— **结算（merged）前**：`const code = picked === 'GATE_ARTIFACT_MISSING' ? 'GATE_EXIT_MISSING_' + t.layer.toUpperCase() : picked;` ⇒ 判据 = **`produce ∪ outputs` 不在场**，且码**按层族后缀**生成（`_EXEC` / `_AUDIT` 两值） | **不成立** | — |
| **P-2** | `TOKEN_UNKNOWN` ↔ `VOCAB_INVALID` | `lib/state/gates/command.ts:196`（入口门同族 `lib/state/gates/entry.js:91`）—— **拒态**：`return { ok: false, code: 'GATE_TOKEN_UNKNOWN', lane, declared: false, … }`；触发 = 产物声明了**未登记的 reason token**（前置 `:90` `if (!vocabC3.ok)`） | `lib/state/gates.ts:123` —— **非拒态**：`kind: 'vocabulary-unavailable', code: 'GATE_VOCAB_INVALID'`（**escapes 载荷**）；`lib/state/gates/entry.js:234` 注释逐字「词表不可用 ⇒ `escapes[{kind:'vocabulary-unavailable'}]` + `vocabCode:'GATE_VOCAB_INVALID'`（**告警级，不拒批**）」；触发 = 词表自身 schema 校验不过（fail-open） | **不成立** | — |
| **P-3** | `CHANNEL_UNRESOLVED` ↔ `CHANNEL_INVALID` | `lib/wave-plan.ts:278` —— 触发 = **枚举非法**：`throw new Error('GATE_CHANNEL_INVALID: channel must be one of dispatch\|team\|mixed (got: ' + String(channel) + ')');` | `lib/wave-plan.ts:288`/`:291`/`:294` —— 触发 = **枚举合法但与 lane `roster` 分布自相矛盾**：`:288` `'GATE_CHANNEL_UNRESOLVED: channel "team" requires every lane to declare a non-empty roster (lanes missing roster: …)'`｜`:291` `'…"dispatch" forbids roster declarations (lanes with roster: …)'`｜`:294` `'…"mixed" requires at least one lane to declare a non-empty roster'` | **不成立** | — |
| **P-4** | `HANDOFF_IDENTITY_UNKNOWN` ↔ `HANDOFF_UNAUTHORIZED` | `lib/state/store/handoff.js:117` —— 触发 = **身份不可解析**（fail-closed）：`{ code: HANDOFF_IDENTITY_UNKNOWN, callerRole: 'unresolved', write: false }`；常量注释 `:39` 逐字「身份不可解析（fail-closed）」 | `lib/state/store/handoff.js:123` —— 触发 = **身份可解析但对该 lane 出边无写权**：`{ code: HANDOFF_UNAUTHORIZED, callerRole: auth.role, write: false }`；常量注释 `:38` 逐字「身份可解析但不持该边写权」；判据注释 `:110` 「可解析但 `from` 不属本人 lane ⇒ `GATE_HANDOFF_UNAUTHORIZED`（回显 `allowedFrom`）」 | **不成立** | — |

**M-2c 汇总**：**4 组全部 `不成立`**（**逐对读实现**，两侧触发条件原文均在表内）⇒ **无「同义异名」对**：4 组的差别分别落在**门/时机**（P-1）、**拒态 vs 告警级**（P-2）、**枚举面 vs 一致性面**（P-3）、**身份面 vs 授权面**（P-4）。

## 族清单（只列不计同义）

> 口径：**族 = 词根聚类**（由 `GateErrorCode` union 全量**逐字**聚类得出）；**族 ≠ 候选对** —— 本节**只列成员，不作同义判定**。
> 取值：`lib/types/contracts.d.ts:465` 的 union 字面量（**union 成员数 = 37**）。

| 族 | 成员数 | 成员（逐字） | 词序是否一致 |
|---|---|---|---|
| MISSING | **8** | `GATE_ENTRY_MISSING` · `GATE_HANDOFF_MISSING` · `GATE_AUDIT_INPUT_MISSING` · `GATE_AUDIT_CRITERIA_MISSING` · `GATE_EXIT_MISSING_EXEC` · `GATE_EXIT_MISSING_AUDIT` · `GATE_TARGET_MISSING` · `GATE_SETTLE_NOTE_MISSING` | **否** —— `MISSING` 有**末位**（`ENTRY_MISSING`）与**中间位**（`EXIT_MISSING_EXEC`/`EXIT_MISSING_AUDIT`）两序 |
| INVALID | **4** | `GATE_VOCAB_INVALID` · `GATE_EXEMPT_INVALID` · `GATE_ROSTER_INVALID` · `GATE_CHANNEL_INVALID` | 一致（均末位） |
| UNKNOWN | **3** | `GATE_TOKEN_UNKNOWN` · `GATE_EXEMPT_TYPE_UNKNOWN` · `GATE_HANDOFF_IDENTITY_UNKNOWN` | 一致（均末位） |
| PENDING | **3** | `GATE_NEEDHUMAN_PENDING` · `GATE_EXIT_PENDING_AUDIT` · `GATE_COMPLETE_EXEC_PENDING` | **否** —— `PENDING` 有**末位**（`NEEDHUMAN_PENDING`/`COMPLETE_EXEC_PENDING`）与**中间位**（`EXIT_PENDING_AUDIT`）两序 |
| UNRESOLVED | **1** | `GATE_CHANNEL_UNRESOLVED` | — |
| REQUIRED | **1** | `GATE_EXEMPT_REVOKE_REQUIRED` | — |
| **族内合计** | **20 / 37** | （余 17 成员不属以上词根族） | — |

## §4 `undecidable` 纪律（逐字，AC-12）

> **「只凭名猜实质 ⇒ `undecidable`，不得 `confirmed`。」**（`slim-spec.md:336`）

**读实现的证据要求（本件声明）**：
1. 判 `成立` **必须**给**两处实现的触发条件原文** + 语义等价论证 —— **必须是读实现**，**不得**由名字推导；
2. 判 `不成立` **必须**给**差别的原文**（触发条件不同 / 载荷不同 / 处置不同 / 门与时机不同）—— 本件 4 组的差别原文见 `M-2c` 表两栏；
3. 判 `undecidable` **必须**写明**缺什么** —— 本件 32+4 格**未出现** `undecidable`（**每格均有实现侧证据**），故本要求在本件中**无适用行**；一旦后续批次引入「无共享调用点」或「触发条件分散在本批未取模块」的情形，按本条填「缺什么」。

### `M-2a` 里的**措辞张力**登记（**非** `M-2a` 命中，仅登记）

| 编号 | 对象 | 张力 | 级别 | 处置 |
|---|---|---|---|---|
| **D-4** | `log_export`（`:138`） | 同句内「**只读投影，零副作用**」与「`writeTo` **可选落盘**」并存 —— 严格读时「零副作用」宜限定**读取投影本身**，不覆盖**声明过的可选落盘** | **低**（措辞） | **不改**（本件只读）；建议后续批在描述里把「零副作用」限定为「**投影面零副作用**」 |

## §5 方法、复跑命令与自证

### 5.1 S1/S2 提取器（**本 lane 的读数来源**；完整源码，可直接复跑）

```js
// 写入 %TEMP%/e2-semantics-probe.mjs（scratch，非交付件）后：node %TEMP%/e2-semantics-probe.mjs
// 作用：HEAD 锚定取 32 个工具的 {name, file, line, 描述声称句, execute 体内写痕迹}
import { execFileSync } from 'node:child_process';
const REPO = 'D:\\dsh\\Punky-plugin-onto';
const PKG = 'packages/dsh-punky-swarm';
const git = (a) => execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const show = (p) => git(['show', 'HEAD:' + PKG + '/' + p]);
const files = git(['ls-tree', '-r', '--name-only', 'HEAD', '--', PKG + '/lib/tools']).split('\n')
  .filter((f) => f.endsWith('.js')).map((f) => f.replace(PKG + '/', '')).concat(['lib/watch/lane-heartbeat.js']);
const WRITE = /writeFileSync|appendFileSync|mkdirSync|rmSync|unlinkSync|rmdirSync|copyFileSync|renameSync|atomicWrite|lock\.acquire|laneProgressWrite|writeGovernance|deliverSwarmMessage|runCommand|execFileSync|spawnSync|\bspawn\(|store\.(set|create|append|claim|add|record|mark|revoke|update|recycle)/;
const CLAIM = /只读|不改|不写|零写入|禁|不得|不执行|只报|零副作用|无副作用/;
// ⚠ 注释剥离**必须**用状态机（见 §5.2 的实测教训），不得用 `/\/\*[\s\S]*?\*\//g` 朴素正则
/* …（完整实现见本 lane 运行记录；剥离器 = 长度保持 + 字符串感知状态机，对齐单点真源口径）… */
```

```
$ node %TEMP%/e2-semantics-probe.mjs | grep -E "^文件扫描"
文件扫描 21 件 ⇒ 定义 32 个
```

### 5.2 ⚠ 首版提取器的**假少 2** 与订正（如实登记）

首版注释剥离用朴素正则 `/\/\*[\s\S]*?\*\//g` ⇒ 因**嵌套 `/*`**（说明文字内出现 `/*`）**错配**，**静默抹掉 `lib/tools/query-tools.js` 的两条定义行**（`:44` `batch_status` / `:120` `gate_status`）⇒ 提取器的定义数为 **30**（**假少 2**）。
**订正**：改为**长度保持 + 字符串感知的状态机**剥离器（对齐单点真源 `scripts/audit/tool-face-count.mjs` 的口径）⇒ 复跑得 **32**（与单点真源 `C/D = 32/13` 一致）。
**⇒ 教训（本件留痕）**：**提取器的剥离口径必须与单点真源同源** —— 否则「数出来的工具面」会低于真值，而**表面上看不出错**（脚本正常退出、输出合理）。这正是 §2.1 强制「取值必须用单点真源」的实测理由。

### 5.3 复跑命令（原样可跑）

```
cd D:\dsh\Punky-plugin-onto
git rev-parse HEAD                     # 期望 c17c5e1db6d96a1164f30f6788b7599f029ad95d
node packages/dsh-punky-swarm/scripts/audit/tool-face-count.mjs     # 定义面 32/13；exit=1（差异项属 C-④ 面）
node %TEMP%\e2-semantics-probe.mjs     # 32 件逐件 {名称/文件:行/声称/写痕迹}
git grep -nF '双层保证' HEAD -- packages/dsh-punky-swarm/lib     # （非本件面，示例：HEAD 锚定取值的形态）
```

### 5.4 零写入自证（C-1）

```
$ git -C D:\dsh\Punky-plugin-onto status --porcelain -- packages/dsh-punky-swarm/lib packages/dsh-punky-swarm/baselines packages/dsh-punky-swarm/scripts
(空输出)          ← lib/ baselines/ scripts/ 均无未提交改动 ⇒ 本 lane 对仓库与 baselines 零写入（Q-2 遵守）
```

### 5.5 未核面（显式登记）

| # | 未核面 | 缺什么 |
|---|---|---|
| **U-1** | `M-2a` 的**间接写面深度边界**（「体面/helper 层零写」**≠**「全链路零写」） | **本轮已下沉一层**：E-3 的 9 行现给「该体**直接调用**的 helper + 该层写调用」证据（见 §6）；**更远层仍未展开**（如 `dispatchLaneCore` 内部的 spawn/索引写、`status.ts` 内部的契约校验调用等）⇒ **本件不得被读作「已证全链路无写」**。E-1 / E-2 的边界照旧（E-2 = 「描述无该声称」的**构造性**结论，非「我没证据」）。 |
| **U-2** | `M-2c` 的**动态可互换性**（两码是否在同一路径可互相替换） | 本件只读**静态实现**；未构造运行期夹具实测「换用另一码后调用方是否可辨」 ⇒ 4 组的 `不成立` 依据 = **触发条件/载荷/处置差异原文**（静态可核），**不含**运行期等价性实验 |

## §6 E-3 下沉层证据（本轮补；**9 行**）

> **裁定依据（Leader）**：E-3 的不成立依据是「**描述面逐字读过**」+「**体面零写调用**」—— 两项**都不是「凭名猜实质」** ⇒ **不触发 `slim-spec.md:336`**；缺的是**深度**，不是**资格**。
> **下沉判据（「展开到哪层算够」；本件冻结口径）**：**展开到「该 `execute` 体直接调用的 helper」一层 + 该层 helper 内的写调用为止**；**更远层（helper 内的 helper、spawn 出去的子进程、被调模块的间接写）一律未展开**，并**逐行声明**（见末列）。
> **判定不变**：下沉**不改变**任何一行的三值判定（9 行仍为 `不成立`）；下沉**只提高证据深度**，**不得**读作「已证全链路无写」。

| 行# | 工具 | 体**直接调用**的 helper | helper 定义 `file:line` | **helper 内写调用**（证据） | 下沉后判定 | 展开深度声明（**到哪层为止**） |
|---|---|---|---|---|---|---|
| **#1** | `artifact_types` | `artifactTypesView()` | `lib/artifact-types.js:44` | **0 命中** | **不成立** | 体 → helper 一层；helper 内无更远调用链展开 |
| **#11** | `lane_checkpoint_status` | **无 helper**（体全 inline：`batch.events.filter(...)`/`.map(...)`；唯一外部 = `store.readBatch` = 读） | — | — | **不成立** | **体面即实现面**（无 helper 可下沉） |
| **#16** | `mailbox_ack` | `mailbox.ack(...)` | `lib/comms/mailbox.js:93` | **3**：`:96` `fs.mkdirSync(ackDir(dir), {recursive:true})`｜`:97` `fs.writeFileSync(...ackId+'.acked', …)`｜`:103` `if (fs.existsSync(msgFile)) fs.unlinkSync(msgFile)` | **不成立** | 体 → helper 一层；**helper 内 `boxDir`/`ackDir` 等更远调用未展开** |
| **#18** | `lane_release` | `lock.release(...)` | `lib/lock.js:49` | **1**：`:55` `fs.unlinkSync(lockPath)`（token 不匹配 ⇒ `:54` 早退，不删） | **不成立** | 体 → helper 一层（helper 即叶） |
| **#20** | `lane_dispatch` | `dispatchLaneCore({...})` | `lib/engine/dispatch.js:817` | **1**（窗口内）：`:839` `const b = store.setMember(sessionId, batchId, lane, 'running', null, exempt, ownerOfExec(exec))` | **不成立** | 体 → helper 一层；**`dispatchLaneCore` 内部的自派/spawn/索引写未展开**（该函数体远超 45 行窗） |
| **#22** | `batch_status` | `laneStateOf(b,l)` / `isDanglingLane(b,l)`（+ 本地闭包 `derivedOf`/`smokeOf`） | `lib/watch/lane-heartbeat.js:307` / `:311` | **0** / **0** | **不成立** | 体 → 两个 helper 一层；体自述 `:63`「D6 批次级派生视图（**零写入面纯投影**）」、`:76`「此处只读投影，**零写入**」 |
| **#23** | `gate_status` | `store.gateStatus(...)` | `lib/state/gates/status.ts:109`（同源产物 `status.js:105`） | **整模块零命中**：`lib/state/gates/status.js` 全文对写 token（`writeFileSync`/`appendEvent`/`atomicWrite`/`setMember`/`commitBatch`/`lock.`）**零命中** | **不成立** | 体 → helper 一层；**`status.ts` 内部再调的契约校验函数未展开** |
| **#24** | `role_guide` | `resolveRoleRef(role,{team})` / `renderRoleGuide(roleData)` | `lib/engine/dispatch.js:400` / `:492` | **0** / **0** | **不成立** | 体 → 两 helper 一层；helper 内更远调用未展开 |
| **#27** | `task_pool` | `poolViewOf(b)` | `lib/tools/task-tools.js:29` | **0 命中** | **不成立** | 体 → helper 一层；helper 即叶 |

**§6 三点小结（供 audit 抽核定向）**：
1. **9 行中 5 行的 helper 层确有写**（`#16` `#18` `#20`）**或零写**（`#1` `#22` `#23` `#24` `#27`）；**两类都支持 `不成立`** —— 有写者：写与**声称同向**（如 `#16` 描述即「**确认消费**一条 mailbox 消息」、`#18` 描述即「**释放** lane 锁」、`#20` 描述自述「门禁语义同 `member_status(status=running)`」）；零写者：声称（只读类）与实现同向。
2. **`#11` 无 helper 可下沉** ⇒ 该行**体面即实现面**（不是"没下沉"，是"无层可下"）。
3. **深度边界统一**：全部 9 行**只展开一层**；**更远层未展开**这一事实**逐行写在末列**，并**同步保留在 §5.5 的 U-1**（**U-1 未删、未弱化**）。
