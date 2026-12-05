# 蟛蜞插件质量治理方案（2026-11-16）

> **订正于 2026-11-16 · HEAD `f47e843` · v0.6.2**（本文原快照为 `08d23fb` / v0.6.1）。
> 本轮订正三处：① §执行状态末段的读数；② §「三个新问题」由「未修」改「已修 + 落地 sha」；③ 加口径声明。
> **§一 侦查结果保持原样**——它是 `08d23fb` 时点的历史快照，改它就毁了「改前」基线；当前读数见 §执行状态与 `scripts/README.md` §四。
> 口径：`node scripts/asset-ratio.mjs` 为唯一真源（`lib/panel/` 计入生产面；行数按 `\n` 计数）。

## 执行状态（已完成）

用户裁决：**Q-1 = B**（T2 一并归档，归档面 8 → 12）· **Q-2 = A**（lib/aip 加冻结头）· **Q-3 = 批1 → 批3 → 批2**。

| 批 | 提交 | 内容 | 验收 |
|---|---|---|---|
| 批 1 | `e0a1168` | 归档 12 个零入口脚本（-2356 行）+ `scripts/README.md` 台账（26 条） | npm test 2512/2504 pass/0 fail |
| 批 3 | `80fb29d` | `scripts/asset-ratio.mjs`（非阻断读数） | 三连跑逐字一致，独立复算相等 |
| 批 2 | `287325a` | `docs/frozen-surfaces.md` + 19 文件冻结短头 | 19 份 node --check 通过，复跑 skip 回 4 |
| 收口 | `a8fab1a` | 台账 §4 读数同步最终态 | 台账 26 = 在役 26，CONSISTENT |
| **批 4** | `819c91b` | **fragility 门化**（Q-A=A1 / Q-B=B1 / Q-C=C1） | `--check` exit 0、`--selftest` 13/13、npm test 全绿 |
| **批 5** | `f49315a` | **`fragility:check` 接 CI 独立 step**（用户裁决 B） | 本地模拟同一命令 exit 0 |

**批 4 效果**：blocking **80 → 0**；`stale-missing` 命中 **17 → 0**；selftest 正样本 **12/13 → 13/13**；registry **19 → 76** 条（每条带 note）。
**批 5 落点**：`.github/workflows/ci.yml` 的 `Check comment debt (fragility --check)`，位于 `Run tests` 之前。不挂 `npm test`（本地不为注释债多等），与 `arch-check` 不进 CI 的处理**有意不同**——后者因架构未定型，前者查注释时效性、不随架构定型而失效。

**读数变化**（**订正于 2026-11-16 · `f47e843`**，**历史值**）：`scripts/` 37 文件 11140 行 → **26 文件 8908 行**；判据/生产 **2.443 → 2.348**；生产占比 29.0% → **29.9%**。
（原记「26 文件 8873 行 / 2.372 / 29.7%」，差异来源：本批之后 `fragility.mjs` 又改了两轮，1544 → **1567** 行，`+24`；`asset-ratio.mjs` 86 → 111 行，`+11`。）
口径声明：规模读数唯一真源 = `node scripts/asset-ratio.mjs`（生产面只算 `lib/**/*.js`；行数按 `\n` 计数 **+ 末尾无换行时 +1**；排除 `node_modules`/`.git`/`_archive`/`out`；`lib/panel/` 计入生产面）。

> **读数时效（2026-11-29 批 `punky-fix-ag-20261129` 加）**：本文件是 **2026-11-16 时点**的整改计划，上文所有规模读数锚 `@f47e843`。
> **现值 @`e5beb63`**：`scripts` **31 文件 / 13130 行**；`lib` **210 / 40899**；`test` **306 / 74963**；判据合计 **337 / 88093**；判据/生产 = **2.154**；生产占比 **31.7%**。
> 唯一真源 = `docs/criteria-ledger.md` §四 / `scripts/README.md` §四（同值）。**本文件的数字不随现值更新**——它是历史整改记录，请按锚取用。

### 与原方案的两处偏离

1. **批 2 从「19 份完整冻结头」改为「单点真源 + 4 行短头」**。理由：19 份副本 = 19 个维护点，每次裁定变化改 19 处——那正是本仓「判据太多而无人维护」的病根。单点真源改一处生效，且与仓内既有惯例（`scripts/lib/source-face.mjs` 的"面单点"）一致。
2. **台账状态定义修正**：「有 npm script 入口」≠「自动化」。真自动化 = 每次提交必跑。按此定义全仓只有 `evidence-guard` 一个（挂 `npm test` 钩子），`fragility` / `neighbor-scan` / `host-smoke` 降为「有入口·需手动」——因为它们改坏了**没人会知道**。

### 本次施工暴露的三个新问题（**已于 2026-11-16 全部修复**，订正）

> 原表标「未修，待裁」——那在写就时属实，但**随后三步都已落地**，文档未跟上。本轮按事实改标。

| 项 | 性质 | 处置（已落地） |
|---|---|---|
| `npm run fragility:selftest` 在 HEAD 上即为红 | **预存在**，对照组（`08d23fb` 干净 worktree）复现同样读数与 exit=1 | ✅ **已修** `819c91b`：SP-5 样本换成真实有效引用、8 处行号引用改符号名引用 ⇒ 现 `--selftest` **正 13/13 · 负 5/5 · 干扰 7/7**，exit 0。原状记录保留于 `scripts/README.md` §5.1 |
| 8 处陈旧行号引用全指向 `lib/engine/dispatch.js`（该文件现为 80 行 barrel，实现已拆到 6 个模块） | **预存在**，成因同上 | ✅ **已修** `819c91b`：按推荐改成**不带行号的符号名引用**（其中 2 处目标代码已消失 → 改历史陈述，1 处本就是历史陈述 → 不动） |
| 我把冻结真源初稿写进了 `docs/`，而该目录被 `.gitignore:50` 整体忽略 | **我的疏忽**，提交前发现 | ✅ **已修** `287325a`：按既有例外机制加白名单（`.gitignore` 单文件反取回），冻结真源已入库 |

---

> 目标项目：`D:\dsh\Punky-multi-agent-engine`（包 `packages/dsh-punky-swarm`），HEAD `08d23fb`，分支 `refactor/quality-20261108`，v0.6.1。
> 本文是**施工方案**，不是方向规划。方向见 `punky-maintenance-plan-20261116.md`。
> 侦查方式：只读。行数一律按**唯一口径**统计（`\n` 计数 + 末尾无换行时 +1；等价手工 `(Get-Content -Encoding UTF8 <f>).Count`，见 `docs/criteria-ledger.md` §4.4）；**禁用** `text.split('\n').length`（恒 = 唯一口径 + 1）与 `Get-Content <f> | Measure-Object -Line`（= 非空行）。

---

## 一、侦查结果

### 1.1 资产结构（精确计数）

| 面 | 文件 | 行数 | 相对 lib |
|---|---|---|---|
| `lib/`（生产） | 194 | 35404 | 1.000 |
| `test/`（判据） | 300 | 75341 | 2.128 |
| `scripts/` 在役 | 37 | 11140 | 0.315 |
| `scripts/_archive/` | 10 | 2055 | 0.058 |
| **判据合计（test + scripts 在役）** | **337** | **86481** | **2.443** |
| 生产占全仓代码 | — | — | **29.0%** |

`scripts/` 在役 37 个拆解：

| 子树 | 文件 | 行数 |
|---|---|---|
| `scripts/` 根 | 18 | 5461 |
| `scripts/audit/` | 13 | 4033 |
| `scripts/smoke/`（**已删 2026-12-05**） | 6 → **0** | 1646 → **已删**（**口径差**：本批删前实测 **1753** 行；1646 为本表旧读数 @`e5beb63` 时点 —— 按 `criteria-ledger` C-2 第 4 条不回溯修正历史读数，只标口径） |

`lib/` 主要模块（行数降序，全量口径）：

| 模块 | 文件 | 行数 | 备注 |
|---|---|---|---|
| `state` | 52 | 7683 | 核心 |
| `panel` | 20 | 5457 | 19 段 + bundle 在 lib 根 |
| `tools` | 22 | 3458 | |
| `engine` | 16 | 2317 | |
| **`watch`** | **14** | **1874** | **已裁弃用，仍占 5.3%** |
| `auditlog` | 8 | 1418 | |
| `guard` | 10 | 1267 | |
| `governance` | 10 | 1171 | |
| `comms` | 6 | 618 | 含 mailbox 弃用面 |
| `aip` | 2 | 186 | 待定（ACPs 重规划） |

单文件：`lib/client.js` 2660（panel 段产出 bundle，锁在 T-S1）· `lib/index.js` 1664 · `lib/wave-plan.js` 1423 · `lib/panel/gov-config.js` 763。

### 1.2 scripts 面：37 个在役脚本，零生命周期登记

按外部入口（`package.json` scripts / CI / test 依赖）分类：

| 类别 | 数量 | 脚本 |
|---|---|---|
| 有 npm script 或 CI 入口 | **3**（原 4；2026-12-05 移出 `smoke/host-smoke`） | `evidence-guard`（挂 `npm test`）· `fragility` · `neighbor-scan` |
| 仅 test 依赖（无 npm script） | 13 | `baseline-snapshot`(-core) · `check-spec-accounting` · `check-vocab-counts` · `readings-consistency` · `replay-verify` · `selfcheck-install` · `smoke-install` · `assemble-panel` · `audit/dup-similarity` · `audit/fixtures` · `lib/source-face` · `tool-face-diff` |
| **零外部入口（无 CI、无 npm script、无 test 依赖）** | **15** | 见 §1.3 |

**关键缺口：没有任何一份文档说明「哪个脚本是活的、多久跑一次、谁负责、何时退役」。** 脚本头的自述质量参差——`tool-face-count.mjs` 写清了口径与锚定方式，`id-anchor-count.mjs` 自称「模板」，`prune-c1.mjs` / `strip-dead-tests.mjs` 自述「一次性工具」，而 `probe-ctx.mjs`、`tool-face-audit.mjs` 只有 GPL 头。

### 1.3 归档候选 T1（8 个 / 938 行，零风险）

判定标准：**零外部入口 +（自述一次性 或 产出文档已不存在）**。

| 脚本 | 行数 | 证据 |
|---|---|---|
| `scripts/audit/gen-register.mjs` | 252 | 输出目标 `docs/frozen-register-2026-09-21.md` **MISSING**，另引 `c1-wiring-audit-2026-09-22.md` / `rebuild-blueprint-2026-09-21.md` / `gate-assertion-blueprint-2026-09-21.md` 全 **MISSING**；自述「**无** `--check` / `--dry-run`，执行即写盘 ⇒ 缺省 = 就地覆写正档」⇒ 跑它等于往 `docs/` 撒垃圾 |
| `scripts/audit/reachability.mjs` | 236 | 引 `docs/reachability-audit-2026-09-21.md` + `docs/gate-code-classification-2026-09-22.md`，均 **MISSING** |
| `scripts/audit/dead-code2.mjs` | 104 | 死管线根：输出 `scripts/audit/out/dead-code-classified.json`（`.gitignore:25` 忽略，仅本地） |
| `scripts/audit/classify.mjs` | 64 | 同管线：消费 `dead-code-classified.json`，产 `unwired-summary.json` |
| `scripts/audit/plan-lists.mjs` | 51 | 同管线：消费 `unwired-summary.json`；**零引用** |
| `scripts/audit/prune-c1.mjs` | 71 | 自述「**一次性工具**，N2/C1 激进档」；硬编码 `PRUNE` 删除清单（`parseLabel` 等 19 项） |
| `scripts/audit/strip-dead-tests.mjs` | 73 | 自述「**一次性工具**」；硬编码 `SYMBOLS` 清单（同一批 19 项） |
| `scripts/lib/probe-ctx.mjs` | 87 | 自述服务的对象是 `scripts/probe-sweep-defer.mjs` ⇒ 已于 `20728bd`（2026-11-15）归档 |

**零测试依赖已核实**：8 个脚本无一出现在 test 对 `scripts/` 的引用集中 ⇒ 归档**不需要改动任何测试**。

### 1.4 归档候选 T2（4 个 / 1418 行，待裁决）

| 脚本 | 行数 | 状态 |
|---|---|---|
| `scripts/audit/gates.mjs` | 372 | 有 `--check` 漂移比对 + `--strict-drift` 设计（自述「默认不阻断，退出码恒 0」），**从未接线** |
| `scripts/audit/strength.mjs` | 196 | 是 `gates.mjs --selftest` 的实现，断言强度四分（title/exact/weak/other） |
| `scripts/audit/tool-face-count.mjs` | 520 | 自述「只读、可原样重跑」的尺子；~~`docs/tool-face-ledger.md`（106 行，**存在**）引用它~~ —— ⚠ **该文档已于 2026-12-05 按用户裁决删除**（自称「唯一事实源」但四口径 39/31 与实测 37/29 不符、既不进 git 也不随包分发），故本行「引用关系」现已无对象 |
| `scripts/audit/fixtures.mjs` | 330 | 引用 `docs/fixture-audit-2026-09-21.md` **MISSING**；被 `test/fixture-team-ledger.test.js:114` 提及（mention，非 import） |

T2 与 T1 的差别：**T2 有明确的设计意图（常设尺子），缺的是「接线决定」，不是价值。** 归档它们等于承认「这些尺子我们不会再用了」。

### 1.5 判据的判据（二阶判据）规模

- test 273 个文件中，**31 个（11.4%）提及 `scripts/`**
  - 13 个真 import/spawn（4474 行）
  - 18 个仅字面提及（3859 行）
- 合计 **8333 行 = test 总行的 11.1%**，被测量对象是工具链而非功能

典型二阶判据：`test-evidence-guard.test.js`（697 行，测 evidence-guard）· `test-baseline.test.js`（611 行，测测试基线）· `readings-consistency.test.js`（208）· `replay-verify.test.js`（301）· `baseline-snapshot-cli.test.js`（240）· `judging-toolcount.test.js`（242）。

### 1.6 弃用面真实耦合

| 面 | 文件 | 行数 | 生产引用方 | 测试引用方 |
|---|---|---|---|---|
| `lib/watch/**` | 14 | 1874 | **1**（`lib/index.js`） | 12 |
| mailbox 3 文件 | 3 | 230 | **21 个 lib 模块** | ~24 |
| `lib/aip/**` | 2 | 186 | 2（`lib/index.js`、`lib/tools/register.js`） | 4 |

mailbox 3 文件 = `lib/comms/mailbox.js`(177) + `lib/comms/mailbox-paths.js`(14) + `lib/mailbox-paths.js`(39)。
`lib/comms/` 其余 4 个文件（`aip-format` 100 / `inject-budget` 107 / `topic-runtime` 50 / `topic` 87）**是活代码，不在弃用面**。

**heartbeat 渗透点（不在 `lib/watch/` 内，加不了冻结头，只能靠目录头注列清单）**：
`lib/client.js` · `lib/index.js` · `lib/mailbox-paths.js` · `lib/schema.js` · `lib/assembly/schema.js` · `lib/panel/api.js` · `lib/panel/main.js` · `lib/panel/stream.js` · `lib/state/batch-feed.js`

⇒ **删 `lib/watch/` 目录不等于删 heartbeat**。这是冻结标注必须写清的第一件事。

### 1.7 CRG 索引可用性裁决

**可作依据（纯结构，不依赖名称解析）**：

| 读数 | 值 | 用途 |
|---|---|---|
| 资产计数（文件/行/节点/边） | 见 §1.1 | 比例尺 |
| 目录内聚度 `cohesion` | 0.032 – 0.42 | 低值 = 散装垃圾桶目录（`helpers-ctx` 0.0353、`exec-bounded` 0.0323、`bridge-lane` 0.0503、`assembly-team` 0.0519） |
| `test-lane` 社区占比 | 4746 / 7157 = **66.3%** | 判据资产主导的图论证据 |

**不可作依据（依赖 `CALLS` 解析，而分辨率仅 31.6% = 17664 / 55931）**：

| 读数 | 反证 |
|---|---|
| `untested_hotspots` | `setMember`（degree 72）被判「未测热点」，但索引自身 `tests_for` 能查出 **9 个测试节点**指向它；`grep` 显示 **69 个测试文件**提及它 |
| `isolated_nodes` 50 条 | 绝大多数是测试文件里的 `info`/`warn`/`error`/`debug`/`e`/`test@L167`（mock logger 与匿名回调） |
| `hub` / `bridge` 排序 | `GovernanceConfigSection` 179+161、`ClusterWorkbench` 106+100、`BatchList` 64+64、`BatchDetail` 65+60 —— panel 段与 `lib/client.js` bundle **双份计数** |
| `thin_communities` 的 `size=0` | 同一社区 `get_community` 报 78、`knowledge_gaps` 报 0（内部口径不一致） |
| **已删目录的节点** | `lib/acps` 见下方探针：磁盘无、git 零跟踪，图仍报 78 节点，**全量重建也不清** |

#### 探针 ·CRG 幽灵节点（可重跑，带对照组）

```powershell
cd D:\dsh\Punky-multi-agent-engine
Test-Path 'packages\dsh-punky-swarm\lib\acps'                        # 期望 False
git ls-files -- 'packages/dsh-punky-swarm/lib/acps/*'                # 期望 空
git log --oneline --diff-filter=D -- '.../lib/acps/*'                # 411b99a (2026-11-14)
git merge-base --is-ancestor 411b99a 922b9e0; echo $LASTEXITCODE     # 期望 0 ⇒ 建图时该目录已不存在
```

CRG 侧读数（`mcp__code-review-graph__get_community_tool`）：

| 目标 | 磁盘 | CRG 读数 | 判定 |
|---|---|---|---|
| `acps-der` | **0 文件** | size **78**，`"Directory-based community: lib/acps"` | **幽灵** |
| `heartbeat-lane`（对照组） | **14 文件** | size **82**，`"...: lib/watch"` | 对得上 |

全量重建（`full_rebuild:true`）后 `stale_files_removed: 0`，`acps-der` 仍为 78 ⇒ **CRG 不清理已删文件**。
另：增量更新（base=922b9e0）后 Files 535，全量重建后 Files **545** ⇒ **增量更新还漏索引了 10 个文件**，双向都不准。

**裁决**：CRG 只作「比例尺 + 内聚度」使用；任何「哪个符号未测 / 哪条是热点」的结论**必须用 grep + 人工核**，不得直接引用。

### 1.8 已确认无误伤的两处（侦查纠错）

1. `scripts/audit/out/*.json`（`dead-code-classified.json` 161 KB / `unwired-summary.json` 55 KB）**不在 git 里**——`.gitignore:25` 已含 `**/scripts/audit/out/`。原先「10k 行生成态数据进了仓库」的判断**错误**，撤回。
2. `lib/index.js` 里对 `scripts/_archive/.../probe-boot-cost.mjs` 的引用是**注释里的历史证据**，不是代码依赖 ⇒ 归档该脚本无须改 `lib/`。

---

## 二、方案

### 批 1 · scripts 生命周期台账 + T1 归档（C 线）

**产物**
1. 新建 `packages/dsh-punky-swarm/scripts/README.md`：37 个在役脚本逐个登记
   - 字段：路径 / 行数 / 定位（一句话）/ 触发时机（CI / npm script / 手动 / 不跑）/ 生命周期（常设 / 一次性 / 模板）/ 退役条件 / 证据链接
2. 8 个 T1 脚本移入 `scripts/_archive/scripts-cleanup-20261116/`，附 `README.md`（沿用 `scripts-cleanup-20261115/README.md` 的表格格式：文件 / 归档理由 / 证据）
3. `scripts/_archive/README.md` 索引追加第二批

**验收**
- `npm test` 全绿（T1 零测试依赖，已核实）
- `node --check` 通过全部移动后文件
- 归档后 `grep -r "gen-register\|reachability\|dead-code2\|classify\|plan-lists\|prune-c1\|strip-dead-tests\|probe-ctx"` 在 `lib/`、`test/` 零命中（注释除外）
- 新增 README 覆盖 37 个在役脚本，无遗漏（脚本数 == README 表行数）

**风险**：低。T1 无一被 test import/spawn；产出文档已消失说明使命完成。

### 批 2 · 弃用面冻结标注（B 线）

**产物**：给 17 个文件加统一冻结头块

| 范围 | 文件数 | 行数 |
|---|---|---|
| `lib/watch/**` | 14 | 1874 |
| mailbox 3 文件 | 3 | 230 |

**冻结头块内容**（五段固定）
1. 弃用裁定：来源批 + 日期 + 原文引述
2. 现状：仍在 `lib/index.js` 装配链路上 / 仍被 N 个模块引用（列出计数）
3. 禁令：禁加功能、禁扩测试、禁修非阻断缺陷；仅允许阻断级修复
4. 删除前置：① 新监控架构设计就绪 ② mailbox 替代方案落地 ③ 21 个引用模块迁移完成
5. **渗透点清单**：删目录不等于删能力（列出 §1.6 的 9 个文件）

`lib/watch/` 头注额外标注：**heartbeat 渗透点在 `lib/` 内共 14 个文件，其中 9 个不在本目录**。

**验收**
- 纯注释改动：`git diff --stat` 显示仅增行
- `npm test` 全绿、`node --check` 全部通过
- 17 个文件头块文本逐字一致（除文件路径一行）

**风险**：极低（零行为变化）。

### 批 3 · 判据资产读数（A 线）

**产物**：新建 `scripts/asset-ratio.mjs`（约 70 行）
- 统计 `lib/` / `test/` / `scripts/` 三树行数（排除 `node_modules`、`_archive`）
- 输出：三树行数 + `test/lib` + `scripts/lib` + `判据/生产` + 生产占比
- 支持 `--json`（机读）
- **不接线、不阻断、不设阈值、不写文件**

**验收**
- 连跑三次输出逐字一致（无随机、无时间戳）
- 用手工 `node -e` 独立复算，四项比值差异 < 0.001
- 结果与本文 §1.1 表格一致（容差 ±1%，因 `_archive` 口径）

**风险**：极低（新增只读脚本）。唯一风险是「又加了一个判据」——所以它**不阻断、不设阈值**，只作读数。

### 明确不做（本轮记录在案）

| 项 | 理由 |
|---|---|
| 删 `lib/watch/**` | 依赖未解：mailbox 21 个引用模块 + 新监控架构未设计 |
| 删 `lib/aip/**` | 用户已裁「搁置，等 ACPs 重规划」 |
| 拆 `lib/client.js` | 是 19 个 panel 段的产出 bundle，`panel-render.test.js` 的 T-S1 断言段↔bundle 逐字节一致 |
| `arch-check` 进 CI | 用户已裁「结构未定型，不适合进 CI」 |
| 修 CRG 幽灵索引 | 全量重建已试，清不掉；非本仓可控 |
| 设判据比例阈值 | 先积累趋势读数，再决定是否设门 |

---

## 三、执行顺序

```
批 1（scripts 台账 + T1 归档）  ← 独立，无前置
批 2（弃用面冻结标注）          ← 独立，与批 1 可并行
批 3（资产比例读数）            ← 独立，与批 1/2 可并行
```

三批互不依赖，但**批 1 与批 3 都动 `scripts/`**，同物理资源域 ⇒ 串行执行（避免同域写冲突）。建议顺序 **批 1 → 批 3 → 批 2**：批 2 是纯注释、最安全，放最后。

每批独立提交，独立验收，独立回滚。

---

## 四、回滚

| 批 | 回滚方式 |
|---|---|
| 批 1 | `git revert <sha>`；文件在 `_archive/` 内，移回 `scripts/` 即恢复 |
| 批 2 | `git revert <sha>`（纯注释，无行为影响） |
| 批 3 | `git revert <sha>`（新增单文件） |

无不可逆动作。无 `_archive` 删除（沿用既有「先移归档再删」的两段式）。

---

## 五、附：侦查方法与两个纠错

### 5.1 探针纪律
本方案所有「零引用」「已消失」结论均来自可重跑命令（`node` 脚本见 `tmp/recon-*.mjs`），非目测。

### 5.2 一处推翻自己
§1.8 第 1 条：先前判断「两个大 JSON 进了仓库」经 `.gitignore:25` 核对后**推翻**。

### 5.3 测量工具本身的缺陷
~~**PowerShell `(Get-Content f).Count` 在本机少算行数**：`lib/index.js` 得 1283，`read` 工具得 1664（少 380 行）。凡本仓历史统计若用 PowerShell 数行，读数可能系统性偏低。**行数统计一律用 `node`。**~~

> **本段已作废（2026-11-29 批 `punky-fix-ag-20261129` · AG-07 证伪；原文保留以便回溯）**：
> ① `(Get-Content -Encoding UTF8 f).Count` 与唯一口径（`\n` 计数 + 末尾无换行时 +1）在 **11/11 文件上逐值相同**，**不是「少算」而是等价**；
> ② `1283` / `1664` 这两个数在**任何口径、任何历史提交**下都不存在（`@e5beb63` 的 `lib/index.js` = 1652 raw / 1614 非空 / 1653 `split.len`）；
> ③ 「少 380 行」无从复现 ⇒ 属**伪机制断言**，不得再作为「历史统计系统性偏低」的解释。
> **正确的口径纪律**：行数 = `\n` 计数 +（末尾无换行时 +1）；**禁用** `text.split('\n').length`（恒 +1）与 `Get-Content f | Measure-Object -Line`（= 非空行）。
> 复算真源：`node scripts/asset-ratio.mjs --json`。

---

## 六、待裁决

### Q-1 · T2 四个脚本（1418 行）怎么处置

**背景**：`scripts/audit/` 下 4 个脚本有明确设计意图（`gates.mjs` 的 `--check` 漂移比对、`strength.mjs` 的断言强度四分、`tool-face-count.mjs` 的只读尺子、`fixtures.mjs` 的夹具台账），但**从未接线**：不在 CI、不在 npm script、无 test 依赖。其中 `tool-face-count.mjs` 原被 `docs/tool-face-ledger.md`（106 行）引用 —— ⚠ **该文档已于 2026-12-05 按用户裁决删除**（自称唯一事实源但四口径与实测不符、既不进 git 也不随包分发）⇒ 下述选项的「引用关系」均已无对象。

| 选项 | 做什么 | 代价 | 风险 |
|---|---|---|---|
| **A（推荐）** | 保留，在 `scripts/README.md` 登记为「常设·未接线」，标注使用时机 | 继续占 1418 行维护面（但已无测试保护，实际维护成本接近 0） | 低。缺的是「接线决定」，随时可接 |
| B | 全部归档 | 失去 4 把已建成的尺子 | 中。`fixtures.mjs` 被 `fixture-team-ledger.test.js` 提及；~~`tool-face-ledger.md` 会指向不存在的脚本~~（该文档已删，此项风险已消失） |
| C | 归档 `fixtures.mjs`（引用文档已消失），保留另 3 个 | 减 330 行 | 低 |

**推荐 A**。理由：T2 与 T1 的本质差别是「有设计 vs 使命完成」。一次性工具该走，常设尺子该留——但留的条件是**登记清楚它什么时候用**，否则明天又变成「存在但没人读」。若选 A，`scripts/README.md` 必须给它们写明确触发时机，写不出来就说明该走（改选 B）。

**影响面**：仅 `scripts/audit/`；可逆（归档可移回）。**不裁决的后果**：批 1 的 README 登记表对这 4 个留空，下一轮还得再判一次。

### Q-2 · `lib/aip/**` 是否与 watch 同等待遇加冻结头

**背景**：`lib/aip/` 2 文件 186 行，被 `lib/index.js` + `lib/tools/register.js` 引用、4 个测试覆盖。用户此前裁定「先搁置，等 ACPs 重规划再议」。加冻结头**不改变行为**，只是登记状态。

| 选项 | 做什么 | 风险 |
|---|---|---|
| **A（推荐）** | 加冻结头，与 watch 同等待遇（弃用裁定待定 / 禁加功能 / 删除前置 = ACPs 重规划完成） | 极低 |
| B | 不动，维持「搁置」原状 | 零 |

**推荐 A**。理由：不标状态的「搁置」在实践中等于「忘了」。**可逆**（纯注释）。**不裁决的后果**：无阻塞，aip 继续处于无人认领状态。

### Q-3 · 方案整体是否按此推进

三批能否按「批 1 → 批 3 → 批 2」顺序执行；批 2 是否接受 17 个文件的冻结头块（含 9 个渗透点文件的清单写法）。

**无默认值，阻塞等待**。用户确认后即刻开始批 1。
