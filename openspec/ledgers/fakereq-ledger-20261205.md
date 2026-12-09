<!-- 本文件是批 punky-fakereq-ledger-20261205b 的交付台账，由批次产物根 exec/ledger.md 拷入。
     入库理由：docs/ 被 .gitignore 忽略而交付件必须可被跨批 diff 复核。
     验收链：audit lane A-ledger 首轮裁定 reject（4 blocking）→ Leader 按四条逐项修复并自核 →
     用户 2026-12-05 裁决「接受自核修后的版本」（human:用户:2026-12-05:接受自核修后版本）。
     原始裁定：artifacts/punky-fakereq-ledger-20261205b/audit/{accept.md,gap-list.md}。

     ⚠ 2026-12-06 回写（本文件首次脱离「原样拷入」形态，改动逐条列明，不重写历史行）：
       · 成因：本轮只读侦察发现本台账全库 `grep a3b6551` = **0 命中**，即该批「5 条账面残余订正」
         （`a3b6551`）从未回写到任何台账 —— 台账把自己正在编目的缺陷类（「修了不记账」）又犯了一次。
       · 本次只改**状态类**内容（汇总行 1 处、`e1-F12` 处置列、`e9-F04` 处置列），
         **不改**任何「现状代码锚 / 证据读数」列（那需要逐条重跑，属另一件事）。
       · 新落点：`openspec/ledgers/`（原 `packages/dsh-punky-swarm/reports/`，为 gitignore 面）。
         判据与纪律见 `openspec/ledgers/README.md` §二「失效判据」。 -->

# 脏需求台账（首轮 · 26 议题）· 批 `punky-fakereq-ledger-20261205b`

> 口径承旁路会话 `proposal.md` 阶段 3：每行 `来源 ｜ 现状（文件:行）｜ 是否还成立 ｜ 处置 ｜ 证据`。
> **目标是判死，不是补齐规格**；无锚点行不计入。基线 HEAD `1a4409a`（分支 `refactor/quality-20261108`）。
> 行集键 = finding ID（26 个），与 `plan/spec.md` 表 A 逐行对应，**无缺行、无增行**。

## 汇总

| 值域 | 条数 | 说明 |
|---|---|---|
| `是否还成立` = 已失效 | **16** | 其中 14 条由**本批之前**的提交订正（`c50c62c`/`55e18ea`/`16ee9f1`/`7a59561`/`f181a70` 等）、2 条由更早批次处置 |
| `是否还成立` = 成立 | **7** | 仍待处置的真实缺陷 1 条（`e1-F12`）、已订正的真缺陷 5 条（`e1-F09`/`e4-F05`/`e4b-F05`/`e4b-F06`/`e1-F17`）、观察 1 条（`e9-F05`） |
| `是否还成立` = 判定错误 | **3** | `e4-F09`、`e3-F10`、`e3-F11`（把日志面/协议面当代码面要求消费者） |
| **处置** = 删除 | **1** | `e1-F12`（本批新核出的真缺陷；**已于 `a3b6551` 执行删除** —— 2026-12-06 回写） |
| **处置** = 合并 | **2** | `e6-F04` 并入 `e1-F04`；`e2-F03` 并入 `e9-F06`（双镜同源） |
| **处置** = 保留 | **23** | 其中 12 条为「已订正、保留记录」、3 条为「判定错误、不改代码」、5 条为「已失效无对象」、1 条观察、2 条为残留引用 followup |

**判死率说明（禁读成验收门槛）**：本批 `删除`+`合并` = **3/26 ≈ 12%**。这个数字远低于提案所述「判死大部分」，原因是**底账不是新鲜脏需求**——上一轮审核批（`punky-fullrepo-audit-20261205`）定性的 26 议题中已有 18 条被更早的提交实际处置过（本批只做核实与记账，不重复实现）。后续批次若要提高判死率，对象应是**新出现**的声称，而不是追认历史。

## 台账（26 行）

| 来源 | 现状（代码锚） | 是否还成立 | 处置 | 证据（命令 ⇒ 读数；对照 ⇒ 读数） |
|---|---|---|---|---|
| `e1-F02`（`<AUDIT>/audit/code-review-report.md:353`） | `lib/state/gates/complete.js:93`（重写后接线路径）、`:95`（行号订正注记）、`lib/state/gates/status.js:102` | **已失效** | 保留（已订正 `c50c62c`） | `grep -rn 'store\.js:690' lib/` ⇒ rc=1 零命中；对照 `grep -rn 'store\.js:322'` ⇒ `complete.js:93/94/95` 三行命中；`wc -l lib/state/store.js` ⇒ 469（原锚 :690 结构上不可能） |
| `e1-F03`（同报告 `:353`） | `lib/state/gates.js:135`（现行文）、`:137`（引述原句的订正块） | **已失效** | 保留（已订正 `55e18ea`） | `sed -n '135p' lib/state/gates.js \| grep -c '全拒'` ⇒ 1；`sed -n '134,136p' \| grep -c '零校验面'` ⇒ 0，而 `:137` ⇒ 1（引述形态）；`node --test test/vocabulary.test.js` ⇒ 32 pass / 0 fail |
| `e1-F04`（同报告 `:353`） | `lib/state/gates/acceptance-coverage.js:449`、`lib/state/gates/owns.js:53`、`lib/state/gates/settle-output.js:93`（三处「已退役」注记） | **已失效** | 保留（原脚本已归档） | `ls scripts/check-vocab-counts.mjs` ⇒ No such file；`ls scripts/_archive/punky-slim-retire-20261201/check-vocab-counts.mjs` ⇒ 在场；`docs/criteria-ledger.md:101` 亦标「已归档」 |
| `e6-F04`（同报告 `:353`，与 #3 双镜同源） | `lib/state/gates/owns.js:53`（同 #3 三处注记之一，实测为如实「已退役」声明，非幽灵校验面） | **已失效** | **合并**（并入 #3 `e1-F04`） | 同上；另 `grep -rn 'check-vocab-counts' lib/` ⇒ **6 行**（逐行为「已退役」注记，无一处当机检；订正前台账误记为「3 处」），无一处当机检 |
| `e1-F07`（同报告 `:353`） | `lib/state/gates/status.js:105-107`（撤除注记，原文点名 `e1-F07`/`e1-F08`） | **已失效** | 保留（已订正 `16ee9f1`） | `git log -1 --format=%b 16ee9f1` ⇒ 首节逐条点名两 ID；`grep -rn 'emptyNoted' lib/` ⇒ 仅 `lib/state/gates/plan-contract.js:170` 的真实写点 |
| `e1-F08`（同报告 `:353`） | `lib/state/gates/status.js:105-107`（撤除注记原文点名 `e1-F07`/`e1-F08` 两 ID） | **已失效** | 保留（已订正 `16ee9f1`） | `grep -rn 'auditContract' lib/ test/` ⇒ 投影面零读点（余者在订正记录内） |
| `e1-F09`（同报告 `:353`） | `lib/state/vocabulary.json:12` / `:18`（订正后为 26 / 21）、`lib/state/vocabulary.js:144` 前校验边界注记 | **成立** | 保留（已订正 `7a59561`） | `node -e "console.log(require('./lib/state/vocabulary.json').sources.map(s=>s.line))"` ⇒ `[26, 21]`；`grep -n 'function checkEntryGate' lib/state/gates/entry.js` ⇒ `:26`；`grep -n 'EMPTY_REASON_RE = ' lib/state/gates/presence.js` ⇒ `:21` |
| `e1-F12`（同报告 `:353`） | `lib/state/store.js:448` | **成立** | **删除**（撤「三条缺一不可」声称，按实有两条改写；**已于 `a3b6551` 执行** —— 2026-12-06 回写：`lib/state/store.js:448-450` 现为三条纪律 ①②③ 齐备、无行尾悬空 `／`） | `sed -n '448p' lib/state/store.js \| grep -o '／' \| wc -l` ⇒ 2；`\| grep -c '／$'` ⇒ 1（行尾悬空）；对照 `sed -n '94p' lib/state/gates/complete.js \| grep -c '／$'` ⇒ 0；成因 `git log -p -S '三条缺一不可'` ⇒ `785d06f` 删头行 |
| `e1-F17`（同报告 `:353`） | `lib/state/vocabulary.js:32`（6 类值域）、`:118`（`knownOf` 定义）、`:136`（唯一调用传 `'reason'`）、`:178`（只校 kind 取值合法性） | **成立** | 保留（边界已于 `55e18ea` 在 `:28-31` 如实披露「值域 ≠ 判定面」） | `grep -rn "knownOf('" lib/` ⇒ 恰 1 命中 `vocabulary.js:136`；对照 `grep -rn 'knownOf' lib/ \| wc -l` ⇒ 4（定义 + 调用 + 另两处） |
| `e2-F03`（同报告 `:353`；归属 `e2-tools`） | `reports/tool-face-audit-criteria.md:7`（删除注记）＋ `docs/quality-remediation-plan-20261116.md:128`（删除线 + 说明）；被审文件本体 `docs/tool-face-ledger.md` **不在盘**、从未入 git | **已失效** | **合并**（并入 #11 `e9-F06`，双镜同源） | `ls docs/tool-face-ledger.md` ⇒ No such file；`git rev-list --all --objects \| grep 'docs/tool-face-ledger'` ⇒ 0 行；对照同式过滤 `test/tool-face-ledger` ⇒ 7 行（grep 有牙） |
| `e9-F06`（同报告 `:353`） | 同 #10；**残留活引用** `docs/quality-remediation-plan-20261116.md:328`、`:333` | **已失效** | 保留（无对象）；2 处现在时引用 → **followup** | `grep -n 'tool-face-ledger' docs/quality-remediation-plan-20261116.md` ⇒ `:128` 已带删除注记（过去时），而 `:328`／`:333` 仍写「活文档，106 行」「会指向不存在的脚本」 |
| `e2-F09`（同报告 `:353`） | `lib/assembly/schema.js:66` | **已失效** | 保留（已订正，批 A） | 该行现文：「`lib/assembly/audit-blind-review.js` 提供」，该文件**全仓不存在**（仅 `reports/archive/contract-exemptions.md` 提及） |
| `e4-F05`（同报告 `:353`） | `cordis.patch.yml:92`、`lib/verify/evidence.js:84-85`（唯一写盘点） | **成立** | 保留（已订正 `7a59561`） | `grep -rn 'blobs' lib/ \| wc -l` ⇒ 0；`grep -rn 'createHash' lib/verify/*.js \| wc -l` ⇒ **2**（`lib/verify/selector.js:20`/`:36`，属选择器**指纹**，与 blob 内容寻址无关；订正前误记为 0）；对照 `test/verify-mount.test.js:80` ⇒ 断言「不产 blob 目录（内容寻址层已退役）」 |
| `e4-F09`（同报告 `:353`） | `lib/verify/evidence.js:19`（自述「进程内不提供读端」）、`lib/index.js:262`（职责边界声明） | **判定错误** | 保留（不改代码） | `sed -n '17,21p' lib/verify/evidence.js` ⇒ 含「**落盘文件即对外契约：进程内不提供读端**」；日志面消费者在仓库外 |
| `e4b-F03`（同报告 `:353`） | `lib/wave-plan.js:130`（定义）、`:138`（现行注记） | **已失效** | 保留（已订正） | 该注记现文：「`isCPlusBatch`（exec≥3）**当前无任何读端**（2026-12-05 核实，审核批 `e4b-F03`）」 |
| `e4b-F05`（同报告 `:353`） | `lib/artifact-types.js:38`（注释）、`lib/tools/asset-tools.js:21`（真 import）、`:34`（真调用） | **成立** | 保留（已订正 `7a59561`） | `grep -rn 'artifactTypesView' lib/` ⇒ 三处如上；`grep -n 'artifactTypesView' lib/tools/core.js \| wc -l` ⇒ 0（原注释所指文件零命中） |
| `e4b-F06`（同报告 `:353`） | `lib/schema.js:216` 附近（撤声称段） | **成立** | 保留（已订正 `7a59561`） | `grep -rn 'ConfigCapabilitiesInput' lib/ test/ docs/ \| wc -l` ⇒ **2**，且两行**均为订正注记自身**（`lib/schema.js:217-218`，`7a59561` 写入）⇒ 无生产代码承载；订正前误记为 0 |
| `e9-F01`（同报告 `:353`） | `presets/punky-preset/references/discipline.md:618`（现行文）、`lib/index.js:975`／`:978`（只读候选实现锚） | **已失效** | 保留（已订正 `d3aa1ff`） | `git grep -n '入边齐' -- packages/dsh-punky-swarm/presets` ⇒ 0 行；全仓 `git grep -n '入边齐即派'` ⇒ **2 行，均为台账内的历史引述**（本条自身 + `openspec/ledgers/tech-debt-ledger-20261021.md` 的 `e9-F01` 行；**禁按行号引用**，行号会随追加而漂）；对照 `git grep -c 'autoSettle' -- …/lib` ⇒ 5 文件（grep 有牙） |
| `e9-F02`（同报告 `:353`） | `presets/punky-preset/references/discipline.md:90`／`:509`／`:535`／`:1208`（四处均写「锁已于 `8b49a06` 删除 ⇒ 现**无自动化承载，需人工核**」） | **已失效** | 保留（已降级为如实声明） | `ls test/retired-codes-lock.test.js` ⇒ No such file；该文件存在形态可取证：`git show 688aa51~1:packages/dsh-punky-swarm/test/retired-codes-lock.test.js` ⇒ exit 0（**115 行**；订正前误记为 107） |
| `e9-F03`（同报告 `:353`） | `presets/punky-preset/references/discipline.md:1127`（口径订正块） | **已失效** | 保留（已订正） | 该行现文：「本节原称「`scripts/sync-guidance.mjs:126-152` 是**现存实现**」——该路径**已不在盘**」；`ls scripts/sync-guidance.mjs` ⇒ No such file |
| `e3-F08`（同报告 `:354`） | `lib/panel/main.js`（`readonlyGet` + `GovernanceAssemblyCard`）、`lib/panel/gov-config.js`、`lib/panel/panel-model.js:388` | **已失效** | 保留（`f181a70` 批 C 闭合） | `grep -rln 'governance/assembly' lib/panel/ lib/client.js` ⇒ 非零（含上述三件）；改前**消费面**（排除产出面 `api.js`）零命中：`git grep -c 'governance/assembly' f181a70~1 -- lib/client.js lib/panel/main.js lib/panel/gov-config.js lib/panel/panel-model.js` ⇒ rc=1（订正前写成「该命令零命中」——该宽命令含产出面 `api.js:320/:332`，**永不为零**，属误述） |
| `e3-F09`（同报告 `:354`） | `lib/panel/main.js:40`（`readonlyGet`）、`lib/panel/gov-config.js:829`（`GovernanceSection`）、`lib/panel/panel-model.js:419`（`catalogViewOf`） | **已失效** | 保留（`f181a70`） | `grep -rln '/tools\|/agents' lib/panel/*.js lib/client.js` ⇒ 非零；同一命令在 `f181a70~1` 树上**非零**（产出面 `api.js:218/:224`），故按消费面口径复跑：`git grep -c '/tools\|/agents' f181a70~1 -- lib/client.js lib/panel/main.js lib/panel/gov-config.js lib/panel/panel-model.js` ⇒ rc=1 |
| `e3-F10`（同报告 `:354`） | `lib/panel/api.js:155`（`aipSession` 产出点）、`lib/comms/aip-format.js:97`（`toAipSession`） | **判定错误** | 保留（不改代码） | `sed -n '154,156p' lib/panel/api.js` ⇒ 注释原文「装配注入 `aipFormat` 时附 ACPs Session 投影（纯函数，不改存储；**缺省不附 → 既有响应不变**）」 |
| `e3-F11`（同报告 `:354`） | `README.md:52`（仓根，并列功能清单） | **判定错误** | 保留（不改代码） | `sed -n '52p' <REPO>/README.md` ⇒ 一份**并列**清单（「…本地审计日志（默认开、不外发）**·** 只读监控面板。」）——「只读监控面板」是另一项功能，非 auditlog 声称 |
| `e9-F05`（同报告 `:354`） | `lib/core-ports.js:149`（`listCorePorts` 定义；`:152` 为空行 —— 原锚 152 系抄自审核批 `e9-F05` 的过期行号，`d136897` 删 `registerCorePorts` 后下移 3 行） | **成立** | 保留（观察，无动作） | `grep -rn 'listCorePorts' lib/ \| wc -l` ⇒ 1；同命令 `test/` ⇒ 11；删则键集合判据失去取件面，保留零运行时成本 |
| `e9-F04`（同报告 `:355`） | `<REPO>/.gitignore:43`（残留不成立理由所在）；被审面 `packages/dsh-punky-swarm/docs/` 13 件全部跟踪 | **已失效** | 保留；`.gitignore:43` 的「随 npm 包分发」理由仍不成立 → **followup**（**2026-12-06 回写**：该行已由 `a3b6551` 触碰订正；但仓库于 2026-12-07 收窄后 `.gitignore:43` 现为 `.code-review-graph/` ⇒ **原行号锚已失效，本条不可复跑**，判据须改按「内容搜索」而非行号） | `git ls-files docs \| wc -l` ⇒ 13；`find docs -type f \| wc -l` ⇒ 13；`git ls-files --others --exclude-standard docs \| wc -l` ⇒ 0（审计期同对照为 13 vs 22、差 9） |

## 未核 / 未派登记

**未核项 = 0 条。**（本节显式成立，不是省略：26 议题全部有行、有锚、有证据。）

但有 **8 条**在本批**没有 worker lane 承接**，其结论**由 Leader 自核背书** —— 这是「谁背书」的显式声明，不是把它们写成「无 lane 即无结论」：

| 议题 | 背书人 | 自核读数（命令 ⇒ 读数） |
|---|---|---|
| `e1-F04` | Leader | `ls scripts/check-vocab-counts.mjs` ⇒ No such file；`grep -rn 'check-vocab-counts' lib/ \| wc -l` ⇒ **6 行**全为「已退役」注记 |
| `e6-F04` | Leader | 同 `e1-F04`（双镜同源，合并入该行） |
| `e2-F09` | Leader | `sed -n '66p' lib/assembly/schema.js` ⇒ 现文「该文件**全仓不存在**」 |
| `e4b-F03` | Leader | `sed -n '138p' lib/wave-plan.js` ⇒ 现文「`isCPlusBatch`（exec≥3）**当前无任何读端**（审核批 `e4b-F03`）」 |
| `e9-F02` | Leader | `ls test/retired-codes-lock.test.js` ⇒ No such file；`grep -c retired-codes-lock presets/punky-preset/references/discipline.md` ⇒ **4 行**均写「已于 `8b49a06` 删除 ⇒ 现**无自动化承载，需人工核**」 |
| `e9-F03` | Leader | `sed -n '1127p' presets/punky-preset/references/discipline.md` ⇒ 含「口径订正（2026-12-05 核实，审核批 `e9-F03`）」 |
| `e9-F06` | `e2-doc` lane | 见该 lane 产物 `exec/e2-doc.md`（15 命中逐类分类） |
| `e2-F03` | `e2-doc` lane | 同上（双镜同源，合并入该行） |

**为什么这 8 条不需要追加 lane**（N11 判据）：编号可解析（载体已在表中）＋ 后果可复现（上表每条都给命令与读数）⇒ 不构成「假需求」，只是**覆盖渠道**差异；追加 lane 的收益低于成本。

## 残余登记（不是缺陷，是新需求候选）

| 编号 | 级别 | 内容 | 锚点 |
|---|---|---|---|
| `FR-1` | followup（低） | `e1-F12` 的「三条缺一不可」注释残缺，本批只登记不修（spec §四 禁改 `lib/**`） | `lib/state/store.js:448` |
| `FR-2` | followup（低） | `quality-remediation-plan-20261116.md` 两处把已删文档当活文档（现在时），属**新**问题不是原 finding | `docs/quality-remediation-plan-20261116.md:328`／`:333` |
| `FR-3` | followup（低） | `.gitignore:43` 的理由文字「随 npm 包分发」与实际（`npm pack` 不含 docs/reports）不符 | `.gitignore:43` |
| `FR-4` | **新需求候选** | auditlog 无仓内查看面；若要做「面板可读审计日志」须单独立项 | 承 `punky-fakereq-verify-d-20261205/plan/verify.md` §三 `e3-F11` |
| `FR-5` | followup（中） | **术语撞词（非事实矛盾）**：`discipline.md:377` 的「引擎自动派发」指「引擎**执行**自派」（`lane_dispatch` → `rt.start`），`:618` 的「无自动派发路径」指「无自动**决策**路径」（`autoDispatch` 零命中）；两处**各自为真**，但同一个「自动」字面撞车，易被读成互相矛盾。处置建议：改一处措辞（如 `:377` 改「引擎执行自派」），非删声称 | `presets/punky-preset/references/discipline.md:377`、`:417`、`:618`；两行均在 `:373` 表头「dispatch 方向 \| agent-team 方向」的**本方向列**（`:372` 为空行，原记 `:372` 系差一行） |
| `FR-6` | followup（低） | **分发面注释引用未分发路径**：`package.json` 的 `files` 不含 `reports`／`docs`（`npm pack --dry-run` ⇒ entryCount 342、`docs/*` 0、`reports/*` 0），而分发面代码注释指向 `reports/mcp-data-plane.md` ⇒ npm 消费者看到悬空路径（仅注释层，无功能影响） | `lib/panel/mcp/data-plane-server.js:38`、`package.json:19` |

**FR-5 的核实经过（防把 worker 上报直接当结论）**：`e2-doc` 上报为「字面冲突」；Leader 复读 `:373` 表头后确认两行属**本方向列**、且 `:377` 与 `:618` 各说一件事 ⇒ 降级为**术语撞词**，不写成事实矛盾。

## 复跑判据

| 判据 | 命令（`cwd` = `<PKG>` = `packages/dsh-punky-swarm`） | 期望读数 |
|---|---|---|
| 行数与首列 ID 集 | `grep -cE '^\| `?(e[0-9]+b?-F[0-9]+)`? \|' 台账` ⇒ **26**；首列 ID 集与 `plan/spec.md` 表 A 交叉核 | 集合相等、`missing []` / `extra []`（台账**首列即 ID，无 `#` 行号列** ⇒ 满足 spec「五列」口径） |
| 每行五列齐备 | 按**未转义**管道符切列（证据列内含 `\|` 转义；`awk -F|'`会误切，**禁用该法**） | 每行恰 5 列，列名与表头逐字一致 |
| 现状列全为 `文件:行` | `awk -F'|'` 取第 4 列后 `grep -c ':[0-9]``（**不按扩展名限缩**：`.gitignore:43` 也是合法锚） | 26 行全命中 |
| 本批零代码改动 | `git diff --stat HEAD` | 空；`git status --porcelain -uall` ⇒ 3 行基线（两条外来 roles `.md` + 未跟踪的 `openspec/changes/engineering-hardening-20261205/`；台账落在批次产物根，不入仓） |
| 无数量断言当判据 | `grep -nE @必须判死 *≥ *[0-9]+ *条@ 台账`（把 @ 换成单引号） | **0 命中**；本文件不在正文写该模式的实例（否则成永久自匹配），对照组须用仓外临时串构造 |

## 版本与改写声明（承 audit `A-ledger` 的 followup）

| 项 | 读数 |
|---|---|
| 本文件在验收窗口内被改写 | **是**。首版 14,672 B（audit 首读）→ 15,410 B（2026-12-05 23:27:33，补 5 处锚点 + 改正两条判据）→ 本版（按 audit 四条 blocking 再改）。改写**不静默**：本节 + 下方核销表 + audit 报告三处互证 |
| audit 首轮裁定的适用性 | 首轮裁定钉在中间版 `sha256[:16]=9af49525989d30a5`，**对当前版失效**，须按新版重审 |
| `P-2` 留痕 | `git stash list` ⇒ **3 条存量**（2026-10-20 起，非本批产生）——据实记读数，不写「空」 |
| `P-4` 对照组留痕 | `git ls-files --others --exclude-standard \| grep -i probe` ⇒ **0**；对照 `git ls-files --others --exclude-standard \| grep -c roles/` ⇒ **2**（两条外来 roles `.md`，证明该 grep 对未跟踪件有牙） |
| 仓内零改动 | `git -C <REPO> rev-parse HEAD` ⇒ `1a4409a`；`git -C <REPO> diff --stat HEAD` ⇒ 空；`git status --porcelain -uall` ⇒ 3 行基线 |

## exec lane 口径建议的核销表（禁静默吞掉）

| 来源 | 建议 | 核销 |
|---|---|---|
| `e1-state` | `e1-F02`/`e1-F03` 别写成「本批待核未处置」，按表 B1 惯例记「保留（已订正）」 | **已采纳**（两行处置列均为「保留（已订正 …）」） |
| `e1-state` | 审计称 `test/vocabulary.test.js` 165 pass，实测 32 pass | **已采纳**：台账 #2 证据列写实测值，未照抄审计读数 |
| `e1-state` | 审计称「位置纪律 2 命中 @L448/L174」，实测仅 `store.js:448` | **已采纳**：台账 #8 只引 `:448` |
| `e2-doc` | 「删后零命中」不可给（实 15 命中） | **已采纳**（#11 写非零残留） |
| `e2-doc` | `discipline.md:377/:417` 与 `:618` 字面冲突 | **部分采纳**：降级为术语撞词（见 `FR-5` 与其核实经过） |
| `e2-doc` | `npm files` 无 docs/reports 而代码引用 `reports/` | **已采纳**（`FR-6`） |
| `e2-doc` | `.gitignore:43` 理由仍不成立 | **已采纳**（`FR-3`） |
| `p-spec` | 「已处置 9 条」实为 10、禁止项 4 实为 5、漏 `e1-F07`/`e1-F08` | **已采纳**（汇总按 12 条已处置重算） |
| `p-spec` | F1 的 17 是条目数非 ID 数（展开后 26 ID） | **已采纳**（行集键 = ID，26 行） |
