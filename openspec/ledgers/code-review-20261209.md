# 代码改动质量审计 · `code-review-20261209b`（2026-12-09）

> 本文件是**审计裁决台账**（durable）。批产物里的 `audit/code-review-report.md`（242 行，三镜合并原文）
> 落在 session artifacts，会被清理；本文件承载**结论与修法**，逐条带 `file:line`，脱离批产物可独立读懂。

## 一、审计对象与口径

| 项 | 值 | 读数 |
| --- | --- | --- |
| 仓库 / 分支 | `D:/dsh/Punky-multi-agent-engine` · `slim/publish-surface-20261207` | `git rev-parse --abbrev-ref HEAD` |
| diff base → 终点 | `6c2731d` → `1d7b5e9` | `git merge-base origin/main HEAD` ⇒ `6c2731dc…` |
| 区间 | 26 个提交 | `git log --oneline 6c2731d..HEAD` ⇒ 26 行 |
| 代码面范围 | `lib/` · `presets/` · `skills/punky-teams/` · `cordis.patch.yml` | `git diff --stat` ⇒ **43 文件 / +1189 −1060** |
| 规则源 | sdflow `code-review-base.md` CR-01..CR-12 ＋ `domains/backend.md`（TG-01/05/09/26/28） | `code-review-base.md:10-21` |
| 镜 roster | 领域镜 `e1-domain`（5）· 对抗镜 A `e2-adv-a`（2）· 对抗镜 B `e3-adv-b`（7）· 合并镜 `a1-audit` | 三份 findings JSON |
| 历史镜 | **条件未命中跳过**（LR-1）：既有代码件最大改动 121 行（`dispatch-taskpack.js`）；文档件 332 行（`discipline.md`），文档面由 e3 第⑤项覆盖 | `git diff --numstat --diff-filter=M` |
| outside-voice | **未执行**（本机无 voice runner 解析）——如实登记缺失，不假装跑过 | — |
| 机械引用核 | `pass=14 / fail=0 / uncheckable=0`，`out_of_scope=0`，`line_out_of_range=0` | `grep -nF` 逐条命中声明行 |

## 二、Leader 裁决（14 条：全部采纳，0 裁掉）

**定档原则**：能造成「静默错判 / 门形同空转 / 书面口径与实现相反」的记 Important；只影响可读性、文案取向、罕见命名撞路径的记 Minor。

| # | id | 裁决 | 定档 | 一句话实质 | 最小修法（一处） |
| --- | --- | --- | --- | --- | --- |
| 1 | `AA-1` | **采纳** | Important | 结算门 `lib/state/gates/handoff.js:32` 的 `anySatisfied` 命中即 `break`（`:51-65`）⇒ 多条出边的 lane **只交一条即可结算**，"A 已落盘、B 永缺"成为可结算稳定态 | 结算门改「全部出边都 submitted 才放行」，无出边则跳过 |
| 2 | `ADVB-2` | **采纳（并入 AA-1）** | Minor | 同根文案侧：`dispatch-taskpack.js:337` 印「清单每一条各交一次、漏交被 `GATE_HANDOFF_MISSING` 拒」，与 AA-1 的门语义逐字相反 | 随 AA-1 改门后文案自然成立；若保留门语义须反过来改文案 |
| 3 | `AA-2` | **采纳** | Important | 任务包把 `next` 印成出边来源（`dispatch-taskpack.js:335`），但建批归一化 `lib/wave-plan.js:1393-1466` 逐字段枚举**不落 `next`**（`grep -n next lib/wave-plan.js` ⇒ 0）⇒ 声明面写了、落盘面没有，全程零报错零告警 | 二选一：归一化保留 `next` 并在 handoff 播种期当出边；或从 N4 文本与渲染里删掉这一来源 |
| 4 | `ADVB-6` | **采纳（与 AA-2 真重复）** | Minor | 同 `file:line` 同 `quote` 的重复条目，保留 id 便于检索 | 随 AA-2 一并修，不单独开工 |
| 5 | `ADVB-1` | **采纳** | Important | `lib/engine/guidance.js:181` 团队语料读失败被空 `catch` 吞（`teamRaw = null`）⇒ `appended:[] warns:0`，团队红线在**零信号**下不进任务包；对照基线缺失分支 `:145` 会 `warnSafely` ⇒ 同一降级面两套口径 | 区分 `ENOENT`（常态、静默）与其它错误（走 `warnSafely`） |
| 6 | `DOM-1` | **采纳（等用户裁修法）** | Important | `lib/comms/mailbox.js:26` 新增 `comms → state` 静态依赖，白名单未收录 ⇒ `arch-check` `EXIT=1`（`arch/edge: comms -> state`） | 甲：`.punky/arch.yml` 增列该域对并写理由；乙：把 `assertLaneId`/`laneSlug` 提到 `lib/` 顶层共享件。**上次 grilling 该问被跳过 ⇒ 未授权，本轮不动** |
| 7 | `DOM-2` | **采纳（条件触发）** | Important | 两段式 lane 名与产物前缀撞同一路径：`isLaneId('exec/spec.md')` ⇒ **true**（实测），产物目录用原始 lane 拼接 ⇒ 目录 vs 文件互斥 | 产物目录改用 `laneSlug(lane)`，与目录名/分支名/锁名同源 |
| 8 | `DOM-3` | **采纳** | Minor | `lib/state/constants.js:75` 注释称 lane 语法「只比 SAFE_ID 宽在 `/`」，实装另窄掉段首末 `-`/`_`（`SAFE_ID.test('impl-')` ⇒ true / `isLaneId('impl-')` ⇒ false），且建批期零校验 ⇒ 建批过、`lane_claim` 才失败 | 改注释 + 建批时调一次 `assertLaneId` |
| 9 | `ADVB-5` | **采纳（与 DOM-3 同族）** | Minor | `isLaneId('lane.lock')` ⇒ true，但 `laneBranch` 得 `punky/lane.lock`，`git check-ref-format --branch` ⇒ **exit 128** ⇒ 该 lane 的 worktree 必创建失败 | `LANE_SEG` 收紧禁 `.lock` 段尾，或建批期做一次 ref-format 预检 |
| 10 | `ADVB-7` | **采纳** | Minor | `dispatch-core.js:241` 的 `store.downstreamLanesOf` 调用落在 `setMember('running')`(:214)＋句柄(:215) 之后、`try`(:257) 之前 ⇒ `wavePlan` 非数组时 `TypeError` 不被 `:340` 接住，lane 卡 running 且句柄已发 | 把该调用移入 `try`，或先归一化 `wavePlan` |
| 11 | `ADVB-4` | **采纳** | Minor | `outEdges` 传 `null` / 字符串 `'a2,a3'` 都渲染「（无）—— 本 lane 无出边」（实测三种输入 ⇒ `[]`/`[]`/`['a2']`）⇒ 缺字段与真无出边在产物上不可区分 | 非数组 `outEdges` 记一条 warn，或渲染显式「出边未知」 |
| 12 | `ADVB-3` | **采纳** | Minor | `entry.js:81` 的【怎么做】要求**被拒方**自己 `handoff_submit({from:"<本 lane>", to:"<下游>"})`，而该门判的是**入边**（上游没交）⇒ 照做补不上自己的入边，还可能撞「该边结构上不存在」 | 文案改为「等上游补交，或 `swarm_report` 报 Leader」 |
| 13 | `DOM-4` | **采纳** | Minor | 本批删 `role_guide` 后常驻名单实测 6 件（`batch_status/handoff_view/task_pool/taskpack_for/handoff_submit/handoff_accept`），`lib/panel/mcp/data-plane-server.js:110` 仍写「7 件」 | 改该行；范围外同源陈旧计数 `lib/provider-dsh/index.js:50`、`lib/index.js:1458,1462` 一并订正 |
| 14 | `DOM-5` | **采纳** | Minor | 新增 `guidance.channel.selected` / `guidance.degraded` 在 `lib/panel/panel-model.js:150-188` 的 37 条 `EVENT_VIEW_RULES` 里无规则（`grep -rn guidance lib/panel/` ⇒ 0）⇒ 落兜底 `other`，唯一的降级信号不可查 | 增一条 `guidance.` 规则，`degraded` 归告警类 |

**计数**：Critical 0 ｜ Important **6**（AA-1、AA-2、ADVB-1、DOM-1、DOM-2 ＋ ADVB-2 随 AA-1 定档）｜ Minor 8。
**未裁掉的**：0 —— 逐条复核后无应裁项；`ADVB-6` 是唯一真重复，仍保 id。

## 三、方法学：一条必须记住的假绿陷阱

`packages/dsh-punky-swarm/scripts/arch-check.mjs:296-297` 用 `process.argv[1].endsWith('arch-check.mjs')` 决定是否执行 `main()`。
⇒ 以 `node -e "import('file:///…/arch-check.mjs')"` 调用时模块被加载、`main()` **未执行**，回 `ARCH_OK` / `EXIT=0` —— **假绿**；补 `argv[1]` 后才得真实 `EXIT=1`。
判据：门禁脚本的证据必须来自「被执行」而不是「被 import」。

## 四、判据（可重跑，`cwd` = 仓根）

| 判据 | 命令 ⇒ 期望读数 |
| --- | --- |
| 架构棘轮仍红（DOM-1 在） | `cd packages/dsh-punky-swarm && node scripts/arch-check.mjs` ⇒ 末行含 `arch/edge: comms -> state`、`EXIT=1` |
| 结算门「任一条」仍在（AA-1） | `sed -n '51,65p' packages/dsh-punky-swarm/lib/state/gates/handoff.js` ⇒ `if (vr.ok) { anySatisfied = true; break; }` |
| `next` 仍无生产者（AA-2） | `grep -rn "next" packages/dsh-punky-swarm/lib/wave-plan.js` ⇒ 退出 1（0 命中） |
| 团队语料静默（ADVB-1） | `sed -n '178,183p' packages/dsh-punky-swarm/lib/engine/guidance.js` ⇒ `catch { teamRaw = null; }` 无 warn |
| 两段式 lane 仍过判据（DOM-2） | `node -e "import('./packages/dsh-punky-swarm/lib/state/constants.js').then(m=>console.log(m.isLaneId('exec/spec.md')))"` ⇒ `true` |
| `outEdges` 缺字段仍印无出边（ADVB-4） | 同 `taskpackInputOf({outEdges:'a2,a3',…})` ⇒ `outEdges: []` |
| 回归网仍绿（改动前基线） | `cd packages/dsh-punky-swarm && npm test` ⇒ 6 段 exit=0、`tests` 270 件 + `tests-git` 12 件、`failNames=[]` |

## 五、建议的修复批次切法（未开工，等排期）

| 批 | 内容 | 为什么这样切 |
| --- | --- | --- |
| **F1 交接口径批** | `AA-1`＋`ADVB-2`＋`AA-2`＋`ADVB-6`＋`ADVB-3`＋`ADVB-4` | 同一族（出边/交接），改门 ＋ 改文案 ＋ 改归一化必须同批，否则文案与门再次相反 |
| **F2 指引静默批** | `ADVB-1`＋`DOM-5` | 都在 guidance 可观测面，一个小批闭环 |
| **F3 lane 判据批** | `DOM-2`＋`DOM-3`＋`ADVB-5`＋`ADVB-7` | 都围绕 lane id/路径与派发初始化顺序，需连跑 `lane_claim`/worktree 用例 |
| **F4 文案与计数批** | `DOM-4` | 纯文档/注释，可随手做 |
| **待用户裁** | `DOM-1` | 甲（白名单增列）/ 乙（helper 提 `lib/` 顶层）二选一，属架构政策 |

## 六、留档与冻结（用户 2026-12-09 裁决：遗留项留档，缺口不严重暂时不动）

**决定**：本节 14 条 findings 与下表全部遗留项 **本轮一律不修**、不改图、不建批；只留档到台账。
**判定依据（可复核，不是主观）**：`npm test` 六段 exit=0（`tests` 270 件 + `tests-git` 12 件、`failNames=[]`）⇒ 无一条破坏回归网；
14 条里没有 Critical，6 条 Important 全部是「口径不一致 / 静默信号缺失 / lane 命名边界」，
不阻断派发与结算的正常路径 —— 即：**当前能用，但用得不精确**。

### 6.1 重开条件（未来任一条成立即把对应项从冻结面取出）

| 项 | 重开触发条件（具体、可判） | 取出后归入 |
| --- | --- | --- |
| `AA-1` / `ADVB-2` | 出现一次「多出边 lane 只交一条就结算、下游因缺交接被入口门拒」的实例 | F1 |
| `AA-2` / `ADVB-6` | 有批次在任务里真的声明 `next`（当前生产面 0 例） | F1 |
| `ADVB-1` | 某团队语料 `skills/<team>/references/layers/*.md` 因权限/目录形态读失败且无人发现 | F2 |
| `DOM-5` | 需要按面板分类查 `guidance.degraded` 的降级信号时 | F2 |
| `DOM-2` / `DOM-3` / `ADVB-5` / `ADVB-7` | 有 lane id 命名为两段式（`layer/name`）或含 `.lock`/段首末 `-`/`_`，或 `wavePlan` 出现非数组形态 | F3 |
| `DOM-4` | 下次动 `data-plane-server.js` / `provider-dsh/index.js` / `lib/index.js` 时随手订正 | F4 |
| `DOM-1` | 用户就甲/乙给出裁决；或 `arch-check` 被重新纳入 CI 门（红了就挡发布） | 架构政策 |

### 6.2 遗留项总指针（单一真源在各自台账，本节只做索引、不复制正文）

| 遗留项 | 存放位置 | 现状 |
| --- | --- | --- |
| 上述 14 条 findings ＋ F1–F4 切法 | **本文件** §二/§五/§六 | 冻结待排期 |
| `AC-8e` 真运行面（需宿主重载后重派一次核 `guidance.*`） | `openspec/ledgers/tech-debt-ledger-20261021.md` §21.5-1 | 阻塞在宿主重载 |
| `baselines/run-baseline.json` 轨二旧键重冻 | 同上 §21.5-2 | Leader 写域，未做 |
| `collectGuidance` 死绑定（`lib/engine/guidance.js:225` 定义、全仓 0 调用） | 同上 §21.5-3 | 二选一未定 |
| 判据强度两处（`type` 键恒真 / `AC-9b` 自比对） | 同上 §21.5-4 | 未做 |
| `LC-1` `lane_claim` 不校验批次即建锁 | 同上 §20.1（甲/乙两案待裁） | 未裁 |
| `ENG-1` `onFail` 的 `report` 档不可达（`lib/engine/auto-settle.js:51` 已定义、`lib/index.js` 从不传参） | 同上 `iteration-plan` §八 | 未裁 |
| Wave 3 `B-4` / `B-J6` | `openspec/ledgers/wave3-eng-eval-20261206.md` | 冻结（`B-J6` 建议归档不做） |
| `D-1` 未上线（`origin/main` 无 `SAFE_LANE_ID`、npm `latest` 仍 `0.6.4`、本地 27 提交未推） | 本文件对应批台账 ＋ `tech-debt` §21.6 | 待发布裁决 |

### 6.3 冻结期的口径要求（防止留档变失忆）

- **不得**把本节 14 条当「已修」引用；台账里只有「采纳 + 冻结」两态，没有第三态。
- 引用任一条时须带 `file:line`（本文件已给），禁止只写 id。
- 一旦触发 §6.1 任一条件，先在本节把该条标「已取出 → 批名」，再开工；未标即开工视为绕过留档。
