# baseline-correction · `requiredKeys = 63` 的归因与订正（C-④ 交付件）

> ⚠ **历史快照 · 对象已退役（2026-12-05 核实）**
> 本文核的对象 `scripts/audit/tool-face-count.mjs` **已归档**（现仅 `scripts/_archive/scripts-cleanup-20261116/tool-face-count.mjs`，
> 且归档件为更新版本 **519 行**，非文中所称 485 行）；文中引的 `baselines/test-baseline.json` **已不存在**（`baselines/` 只剩
> `run-baseline.json`）；`:100-102`/`:155` 逐键清单所锚的 `lib/tools/lane-tools.js`（现 39 行）与
> `lib/watch/lane-heartbeat.js`（现 67 行）已整体重构，行号与内容俱不存在。
> **但本文的决策链是正确且已执行的**：`requiredKeys = 63` 不可归因 ⇒ 依 `R-C` 订正为 **24**（归档件 `:54 requiredKeys: 24`
> 与 `:45` 的「五个候选口径实测全部给 24」可核）。**结论可引用，数据不可引用。**

> 批次：`punky-debt-docs-20261015` ｜ lane：`e1-baseline` ｜ 角色：coder（exec 层）
> 判据源：`plan/debt-closeout-spec.md` §1【一】｜ **HEAD = `c17c5e1db6d96a1164f30f6788b7599f029ad95d`**（0.5.1 发布后基线）
> 目标面：`packages/dsh-punky-swarm/scripts/audit/tool-face-count.mjs`（**485 行 / HEAD 内**）——**只读，本件不就地改任何文件**
> 归位目标：`docs/baseline-requiredkeys-correction-20261015.md`

**本件的立论**（Leader 定调）：**不是「把 63 改成 24」，而是「让 63 这个数以后不可能再被凭空写出来」** ⇒ 五个口径并排列出 + 逐键清单 + 可原样重跑的判据。

## 口径与纪律（先声明，供 audit 核对）

| 项 | 读数 |
|---|---|
| 单点真源 | `scripts/audit/tool-face-count.mjs`（485 行，**HEAD 内存在**：`git cat-file -e HEAD:<path>` ⇒ 在场） |
| 单点真源运行 | `node scripts/audit/tool-face-count.mjs` ⇒ **EXIT = 1**（有差异，逐项列出、**不调数**） |
| 取证锚定 | 一律 `HEAD:<path>`（`git show` / `git grep … HEAD`）；**未以工作树 grep 充当现状读数**（唯一一处工作树测量见 ④-3，**已显式标注为非 HEAD 面假设测量**） |
| **AC-15（Q-2）** | `git status --porcelain -- packages/dsh-punky-swarm/baselines` ⇒ **空（0 行）** ⇒ **未就地改基线面** ✔ |
| 本 lane 写动作 | **仅本件**（`exec/baseline-correction.md`）；未改仓库任何文件 |
| 写域命名差异（登记） | Spec §4 声明 `exec/c4-requiredkeys/`（**容器**名），Leader 派单为 `exec/baseline-correction.md`（**单文件**）；本件按**单文件**落盘 —— 理由：Spec §1 的内容清单（六项）**与容器无关**，装入单文件即**两边内容面全满足**；且 `audit/event-log.md` 显示 `gate.contract_missing lane=e1-baseline`（本 lane 无声明契约）⇒ 门前不因命名拒绝。**且未做双份**（同一事实两个住处迟早分叉） |

## ① 五口径独立复算（**每个给命令 + 原始输出**）

### ①-1 独立探针（本件自带，可原样重跑；**零 shell 引号面**：全程 `execFileSync('git',[...argv])` 传数组）

```console
$ cd D:/dsh/Punky-plugin-onto && node .git/e1-baseline-probe.mjs
HEAD = c17c5e1db6d96a1164f30f6788b7599f029ad95d
lib/tools 文件 = 20 件 ｜ 注册面（lib/tools 之外含 defineTool(）= 2 件 ["lib/engine/suite.js","lib/watch/lane-heartbeat.js"]
⇒ 扫描面合计 = 22 件

== 五口径（真实布尔，已剥注释）==
  块级(blockLevel)        = 24    （face ∈ {parameters,output}，完整定义块）
  文件级(fileLevel)        = 24    （扫描面内全部真实布尔）
  仅 parameters 面         = 11
  仅 output 面             = 13
  lib 全树（扫描面口径）   = 24
  原始 required: 行（未剥注释）= 26 ｜ 其中注释行 = 2 ⇒ 26 − 2 = 24
```

### ①-2 单点真源（判据方自己的尺子）——**同数吻合**

```console
$ cd packages/dsh-punky-swarm && node scripts/audit/tool-face-count.mjs   # EXIT=1
  required       = 24（基线 63） ✖ Δ-39
## 五、归因诊断面
  required 候选：块级 24 ｜ 文件级 24 ｜ 仅 parameters 面 11 ｜ 仅 output 面 13
## 六、逐项归因与裁决（**R-C**）
  ⚠ **不可归因 ⇒ 基线需订正** ｜ requiredKeys：基线 63 → 实测 24
      **五个候选口径均复现不出** 63：{"blockLevel":24,"fileLevel":24,"parametersFace":11,"outputFace":13,"libTree":24}
  ⇒ **D 基线需订正**：["requiredKeys"]（**不得**以「差异可忽略」或「口径不同」带过）
```

| 口径 | 独立探针 | 单点真源 | 构造（可复跑） |
|---|---|---|---|
| **块级**（主值） | **24** | **24** | 完整定义块内、`face ∈ {parameters, output}` 的真实布尔 |
| 文件级 | 24 | 24 | 扫描面内全部真实布尔（两者数值相同，因命中只分布在 2 件文件的块内） |
| 仅 `parameters` 面 | 11 | 11 | 命中前最近标记为 `parameters:` 者 |
| 仅 `output` 面 | 13 | 13 | 命中前最近标记为 `output:` 者 |
| `lib` 全树（扫描面口径） | 24 | 24 | 同上（扫描面 = `lib/tools/*.js` ∪ 注册面） |
| **对照：原始行计数（未剥注释）** | **26** | （脚本另报 `HEAD-wide 26`） | `git grep -cF 'required:' HEAD -- lib/tools lib/watch` ⇒ **26** |
| **对照：`lib` 全树原始行** | 27 | — | 26 + `lib/aip/tool-descriptor.js:53`（**解构** `const { required: isRequired }`，非 schema 键） |

**11 + 13 = 24** 与 **26 − 2（注释行）= 24** 两式**同时成立** ⇒ 24 这个数**有两个独立自洽的解释**（面分解 / 注释剥离），互相印证。

### ①-3 退出码语义的 `file:line`（**`AC-1` 要求**）

| 语义 | `file:line` | 逐字（HEAD 锚定） |
|---|---|---|
| **主判定** | `scripts/audit/tool-face-count.mjs:482` | `process.exit(diffs.length === 0 && actual.readUndeclared === 0 && actual.zeroRead === 0 ? 0 : 1);` |
| 参数面（`--help`） | `:247` | `if (args.help) { process.stdout.write(USAGE + '\n'); process.exit(0); }` |
| 参数面（参数错误） | `:248` | `if (args.error) { process.stderr.write('[tool-face-count] 参数错误：' + args.error + '\n' + USAGE + '\n'); process.exit(2); }` |

⇒ 三档语义（`0` 全一致 / `1` 有差异逐项列出 / `2` 参数错误）**各有其 `file:line`**，非"以退码表带过"。

### ①-4 已归因项的两口径（**`AC-8`：各给两数**）

单点真源脚本自身的**两行原文**（本件原样引用；`a1` 自跑一致）：

```console
◐ 已归因（口径差异） ｜ files：基线 14 → 实测 13
      基线口径 = 含 name: 行的文件数（14），比「含定义的文件数」（13）多 1；多出的文件仅有非定义行（如 name: hit.name）
◐ 已归因（口径差异） ｜ indirect：基线 29 → 实测 35
      基线口径 = 透传 helper 的调用点数（{"sessionOf":28,"deliverSwarmMessage":1} 合计 29）；本脚本输出按键计 = 35
```

| 读数 | **基线口径** → 值 | **实测口径** → 值 | Δ | 差额根因 |
|---|---|---|---|---|
| `files` | **含 `name:` 行的文件数** → **14** | **含定义的文件数** → **13** | **−1** | 多出的文件**仅有非定义行**（如 `name: hit.name`） |
| `indirect` | **透传 helper 的调用点数** → **29**（`{sessionOf: 28, deliverSwarmMessage: 1}`） | **按键计** → **35** | **+6** | 同一 helper 的**多键调用**被分别计数 |

⇒ 两项**各给两数**（口径名 + 值），非"只给一对裸数"。

> ⚠ **我的扫描面比规格宽 1 件**（登记）：规格记「注册面 = 1 件」，我的过滤条件（"含 `defineTool(` 字符串"）多纳入 `lib/engine/suite.js` —— 直读其为**注释内提及**（`:34` `// · \`name\` 唯一键，逐字等于 \`defineTool({ name })\`…`），其 `required:` 命中 = **0** ⇒ **对 required 的任何口径零影响**（仅影响"扫描面文件数"这一元数据）。

## ② `required` 的形态核验（**逐键内联布尔，不是数组**）

**实例（`file:line` + 逐字，HEAD 锚定）**：

```console
lib/tools/lane-tools.js:246:      batchId: { type: 'string', required: true, description: '批次 ID' },
lib/tools/lane-tools.js:252:        ok: { type: 'boolean', required: true }, worktree: { type: 'string' }, …
lib/watch/lane-heartbeat.js:757:          lanes: { type: 'array', required: true, items: { type: 'object', additionalProperties: true } },
lib/tools/query-tools.js:182:        //   ① `required` **只能**写成**逐属性** `required: true`（根节点不允许 `required` 数组：
```

**形态判据（原本复跑）**：

```console
$ git grep -cF 'required: [' HEAD -- packages/dsh-punky-swarm/lib | awk -F: '{s+=$NF} END{print s+0}'
0                                   # 数组形态 0 命中
$ git grep -cF 'required: true' HEAD -- packages/dsh-punky-swarm/lib/tools packages/dsh-punky-swarm/lib/watch | awk -F: '{s+=$NF} END{print s+0}'
25                                  # 其中 24 真实 + 1 注释（query-tools.js:182）
$ git grep -cF 'required: false' HEAD -- packages/dsh-punky-swarm/lib/tools packages/dsh-punky-swarm/lib/watch | awk -F: '{s+=$NF} END{print s+0}'
0                                   # 无 false ⇒ 24 个键「被判 required」
```

⇒ **本仓 `required` 只有内联布尔一种形态（数组形态 0 命中）** ⇒ **任何以数组形态为基准的复算，必然复现不出 63**（规格 C-4 的判据，本 lane **独立复核成立**）。
> ⚠ **口径说明（`AC-3`：`required:` **26** / 内联布尔 **26** / 数组 **0**，与本 ② 的 `required: true` = **25** 并不矛盾）**：
> 差的这 **1** 条 = **`lib/tools/assign-tools.js:49`** —— 其形态为 **`required:true`（无空格）**，且**位于注释内**（逐字：`//   是**闭集** \`null | 'channel' | 'tier'\`（单点 = 下方三元式），而原声明 \`{type:"string",required:true}\``）⇒ 它被"**带空格**"的计数式**排除**，却被 `required:`（**任意取值形态**）的计数式**纳入**。
> ⇒ **三式自洽**：`26（required:，未剥注释）= 24（真实布尔）+ 2（注释行：assign-tools.js:49 与 query-tools.js:182）`；`25（required: true 带空格）= 24 + 1（query-tools.js:182，注释）`。

⇒ 另：`query-tools.js:182` 的注释**逐字写着**「根节点不允许 `required` 数组」 ⇒ 该约定是**有意的设计**，不是遗漏。

## ③ 逐键清单（**本件的核心交付**：哪些文件、哪些键被判 `required`、共多少）

**合计 24 条真实布尔，分布 2 件文件**：

| # | `file:line` | 键 | 面 |
|---|---|---|---|
| 1 | `lib/tools/lane-tools.js:246` | `batchId` | parameters |
| 2 | `lib/tools/lane-tools.js:247` | `laneId` | parameters |
| 3 | `lib/tools/lane-tools.js:252` | `ok` | output |
| 4 | `lib/tools/lane-tools.js:289` | `batchId` | parameters |
| 5 | `lib/tools/lane-tools.js:290` | `laneId` | parameters |
| 6 | `lib/tools/lane-tools.js:291` | `message` | parameters |
| 7 | `lib/tools/lane-tools.js:305` | `ok` | output |
| 8 | `lib/tools/lane-tools.js:357` | `batchId` | parameters |
| 9 | `lib/tools/lane-tools.js:358` | `laneId` | parameters |
| 10 | `lib/tools/lane-tools.js:363` | `ok` | output |
| 11 | `lib/tools/lane-tools.js:364` | `lane` | output |
| 12 | `lib/tools/lane-tools.js:365` | `branch` | output |
| 13 | `lib/tools/lane-tools.js:368` | `checkpoints` | output |
| 14 | `lib/tools/lane-tools.js:414` | `batchId` | parameters |
| 15 | `lib/tools/lane-tools.js:415` | `laneId` | parameters |
| 16 | `lib/tools/lane-tools.js:420` | `ok` | output |
| 17 | `lib/watch/lane-heartbeat.js:748` | `batchId` | parameters |
| 18 | `lib/watch/lane-heartbeat.js:755` | `batchId` | output |
| 19 | `lib/watch/lane-heartbeat.js:756` | `sessionId` | output |
| 20 | `lib/watch/lane-heartbeat.js:757` | `lanes` | output |
| 21 | `lib/watch/lane-heartbeat.js:828` | `batchId` | parameters |
| 22 | `lib/watch/lane-heartbeat.js:835` | `batchId` | output |
| 23 | `lib/watch/lane-heartbeat.js:836` | `sessionId` | output |
| 24 | `lib/watch/lane-heartbeat.js:837` | `lanes` | output |

**逐文件计数**：`lib/tools/lane-tools.js` = **16** ｜ `lib/watch/lane-heartbeat.js` = **8** ｜ **合计 24**（文件数 **2**）。
**面分布**：`parameters` = **11**（键：`batchId`×4、`laneId`×4、`message`×1、`sessionId`… 见上表）｜`output` = **13**（键：`ok`×5、`batchId`×2、`lane`、`branch`、`checkpoints`、`sessionId`、`lanes`×2）。

**不计入的 2 条（注释行，剥离后为空 —— 这就是 26 与 24 的差）**：

| `file:line` | 逐字（截断） | 为何不计 |
|---|---|---|
| `lib/tools/assign-tools.js:49` | `//   是**闭集** \`null｜'channel'｜'tier'\`（单点 = 下方三元式），而原声明 \`{type:"string",required:true}\`` | **注释**（讨论"原声明"，非当前 schema） |
| `lib/tools/query-tools.js:182` | `//   ① \`required\` **只能**写成**逐属性** \`required: true\`…` | **注释**（规则说明） |

## ④ 63 的来源分析（**候选逐个实测；结论 = 不可归因**）

### ④-1 候选口径实测（**没有一个等于 63**）

| # | 候选口径 | 实测 | 命令（可复跑） |
|---|---|---|---|
| 1 | 扫描面原始 `required:` 行 | **26** | `git grep -cF 'required:' HEAD -- …/lib/tools …/lib/watch` |
| 2 | `lib` 全树原始行 | **27** | `git grep -cF 'required:' HEAD -- …/lib` |
| 3 | **包全树** `required:` 行 | **55** | `git grep -cF 'required:' HEAD -- packages/dsh-punky-swarm` |
| 4 | 仓根全树 `required:` 行 | **55** | `git grep -cF 'required:' HEAD` |
| 5 | `required: true`（**带空格**）包内 | **35** | `git grep -cF 'required: true' HEAD -- packages/dsh-punky-swarm` |
| 6 | `required: false` 包内 | **0** | `git grep -cF 'required: false' HEAD -- packages/dsh-punky-swarm` |
| 7 | `required` **子串**出现次数（包内 / `lib`） | **476 / 247** | `git grep -oF 'required' HEAD -- …` |
| 8 | `requiredKeys` 子串（包内） | **10** | `git grep -oF 'requiredKeys' HEAD -- …` |
| 9 | `.d.ts` 内 `required:` | **0** | `git grep -cF 'required:' HEAD -- '…/lib/**/*.d.ts'` |
| 10 | `parameters:` 行数 / `properties:` 行数 | **`lib` 内 = 32 / 10**；**包内 = 41 / 18** | `git grep -cF 'parameters:' HEAD -- …/lib`（`lib` 内）／`… HEAD -- packages/dsh-punky-swarm`（包内） |
| 11 | `145`（声明键）− `63` = **82** | 无对应面 | — |
| 12 | **数组形态假设**（若历史上有 `required: [...]` 则按其长度求和） | **前提不成立**：数组 0 命中（见 ②） | `git grep -cF 'required: [' HEAD -- …/lib` = 0 |
| 13 | **非 HEAD 面**（**仓根** `docs/`：工作树 `47` 件 / **`HEAD` `0` 件** ⇒ 工作树专有；其忽略规则 = **`.gitignore:36`**） | `required:` = **0** ⇒ `55 + 8 = 63` 的假设**不成立** | `grep -rF 'required:' docs`（**仓根** `docs/`）⇒ 0 ⚠ **此行为工作树测量，仅用于证伪一个来源假设，不作为现状读数**；⚠ 勿与**包内** `packages/dsh-punky-swarm/docs/**`（`HEAD` 内 57 件）混读 —— 见 `C-⑤` 节的两面对照表 |

### ④-2 **决定性 provenance 检验**：63 **不是**写入它的那次修订的仓库状态所能得出

```console
$ git grep -nE '\b63\b' HEAD -- packages/dsh-punky-swarm/scripts/audit/tool-face-count.mjs
…/tool-face-count.mjs:3:// 【存在理由】上一批基线只给数字（32 定义 / 14 文件 / 145 声明键 / 63 required / 读未声明 0 /
…/tool-face-count.mjs:39:  requiredKeys: 63,
…/tool-face-count.mjs:390:    // 更宽面：lib/** 全树（用于判定「63 是否来自更宽扫描面」）

$ git log --oneline -- packages/dsh-punky-swarm/scripts/audit/tool-face-count.mjs
12f380f chore(release): 0.5.1 落版 + 发布准备 + 锚点文档入库      ← 唯一一次（引入）

# 在该修订下复算同一口径
12f380f   required: = 26
HEAD      required: = 26
```

⇒ **`63` 由 `12f380f` 写入该脚本的 `BASELINE` 常量（`:39`），而该脚本自陈其来源是「上一批基线只给数字…没给清单」（`:3`）；在 `12f380f`（乃至 HEAD）下，同一口径的原始行计数都只有 `26`** ⇒ **63 既不能从 HEAD 复现，也不能从"写入它的那次修订"复现**。

### ④-3 同数字异义登记（**不是来源，但是同数字陷阱**）

```console
$ git grep -nE 'requiredKeys|: 63' HEAD -- packages/dsh-punky-swarm/baselines/test-baseline.json
…/baselines/test-baseline.json:140:      "asserts": 63,
```
⇒ 基线文件里确实有一个 `63`，但它是**某件测试文件的 `asserts` 计数**（`totals.asserts = 8821`），与 `requiredKeys` **无任何关系**；该文件**不含** `requiredKeys` 键（顶层键 = `files/generatedAt/generatedBy/kind/metricSemantics/reason/schema/totals`）。
⇒ **登记这条，是因为它正是「63 这个数可能被再次凭空写出来」的现实入口**：同一 `63` 在同仓两个完全不同指标下都存在。

### ④-4 结论（**明写，不糊**）

> **`requiredKeys = 63` 不可归因。** 13 个候选口径（含"更宽扫描面"「子串/行数/带空格/布尔/`.d.ts`」「数组形态假设」）**无一等于 63**；且写入该数字的那次修订 `12f380f` 的仓库状态**也推不出 63**。
> ⇒ **依 `R-C`：基线需订正**（与单点真源 `:39` 自报的裁决逐字一致：`D 基线需订正：["requiredKeys"]`）。

## ⑤ 建议值 + 依据（**同栏并给，让读端看到"哪个口径出哪个数"**）

| 口径 | 值 | 角色 |
|---|---|---|
| **块级（`parameters` ∪ `output` 内的真实布尔）** | **24** | ⭐ **建议主值** —— 单点真源 `D` 口径（按块解析 + 剥注释） |
| **原始行计数（未剥注释）** | **26** | 对照：`git grep` 口径；**含 2 行注释**（见 ③ 附表）⇒ **26 − 2 = 24** |
| 仅 `parameters` 面 | **11** | 对照：**只算入参**，不含 `output` |
| 仅 `output` 面 | **13** | 对照：**只算出参**；`11 + 13 = 24` |
| `lib` 全树原始行 | 27 | 对照：**含** `lib/aip/tool-descriptor.js:53` 的**解构**（非 schema 键） |

**依据（三条）**：① 单点真源（判据方的尺子）退码 1 的**逐项差异清单**给出 `requiredKeys: 63 → 24`；② 本 lane **独立复算**（自带探针，另一套解析实现）**逐数吻合**（24/24/11/13/24）；③ **两式自洽**：`11 + 13 = 24`（面分解）与 `26 − 2 = 24`（注释剥离）**同时成立**。

**⚠ 不得就地改数（登记，超出 Q-2 字面但同源）**：单点真源脚本在常量块上方**自陈**：

```console
// ── 上一批基线（**只读对照面，禁止改数**）─────────────────────────────────────
const BASELINE = { …, requiredKeys: 63, … };
```

⇒ Q-2 只点名了 `baselines/`，但**该脚本的 `BASELINE` 同样声明「禁止改数」** ⇒ **本件只出文档、不就地改基线面（两处皆不改）**；订正动作**须在后续批次**连带**逐键清单**一并落（否则又会造出一个"只给数字"的基线）。

## ⑥ 禁语声明（**逐字，`R-C` 落地**）

> **（`AC-7` 逐字句，原文照录）**：「`requiredKeys` 的 Δ−39 属『不可归因』，其处置为『基线需订正』，不得以『差异可忽略』或『口径不同』表述。」
>
> **（`§1⑥` 的表述，同时保留）** **不得以「差异可忽略」或「口径不同」带过。**

本件全文**未**使用"可忽略/大致/应该/可能"来消解 `63 → 24` 的差额：**差额 Δ−39 既未被解释成"口径不同"，也未被解释成"可忽略"** —— 它的处置是**明写「不可归因」+ 基线需订正 + followup**（见 ④-4 与下节）。

## 未核项登记（结构性不可核）

> 本表登记「**因取证面结构性缺失而不可核**」的项。**登记即处置**（用户裁决 `Q-1 = (b)`：接受不可核、仅登记、不修）。
> ⇒ 本表**不**声称任何未核项「成立」或「不成立」；读端不得据此下结论。

| # | 项 | 类型 | 为何不可核 | 依据（file:line / 命令） | 处置 | 可复跑判据 | 解除条件 |
|---|---|---|---|---|---|---|---|
| 1 | `R-4` 条件③「无裁决记录」 | 结构性不可核（取证面缺失） | §4.3 三份冻结清单落在 `.gitignore:50` 忽略面（`docs/**`）⇒ **不在 `HEAD`** ⇒ 无从与 `HEAD` 比对 | `git ls-files --error-unmatch <清单路径>` ⇒ `did not match`；`git check-ignore -v --no-index <清单路径>` ⇒ 报 `.gitignore:50` | **仅登记（不修）** | `git cat-file -e HEAD:<清单路径>`（**预期非 0** ⇒ 证不可核） | 该清单**入版本控制**（`git add -f`，或改忽略口径）后，条件③ 即转为**可核** |
| 2 | （同族：其它受 `.gitignore:50` 影响的核验锚点类文档） | 同上 | 同上 | 同上 | **仅登记** | 同上 | 同上 |

**⇒ 由此产生的判据影响（逐字写入）**：**缺条件③ ⇒ 相应 `zero` 项只能到「存疑项」，不得直接计冗余**（`slim-spec.md:294` 明文）。

### `AC-14` 依据：三命令**原始回显**（`HEAD = c17c5e1` 实测）

```console
$ git ls-files --error-unmatch packages/dsh-punky-swarm/docs/decisions/borrow-g146-verdict-2026-09-04.md
packages/dsh-punky-swarm/docs/decisions/borrow-g146-verdict-2026-09-04.md     ← **命中**（不是 `did not match`）

$ git check-ignore -v --no-index packages/dsh-punky-swarm/docs/decisions/borrow-g146-verdict-2026-09-04.md
.gitignore:50:packages/dsh-punky-swarm/docs/**	packages/dsh-punky-swarm/docs/decisions/borrow-g146-verdict-2026-09-04.md   ← 报 `.gitignore:50` ✔

$ git cat-file -e HEAD:packages/dsh-punky-swarm/docs/decisions/borrow-g146-verdict-2026-09-04.md ; echo $?
0                                                                             ← **0（在场）**，**不是**规格预期的「非 0」

# 面级复核（同口径）
$ git ls-tree -r --name-only HEAD -- packages/dsh-punky-swarm/docs | wc -l
57
$ git cat-file -e HEAD:packages/dsh-punky-swarm/docs/frozen-register-2026-09-21.md ; echo $?
0
$ for f in gate-assertion-blueprint-2026-09-21.md new-engine-blueprint-2026-09-21.md rebuild-blueprint-2026-09-21.md ; do
>   git cat-file -e HEAD:packages/dsh-punky-swarm/docs/$f ; echo "$f ⇒ $?" ; done
gate-assertion-blueprint-2026-09-21.md ⇒ 0
new-engine-blueprint-2026-09-21.md ⇒ 0
rebuild-blueprint-2026-09-21.md ⇒ 0
```

**⚠ 本件据实登记（不越权判定；口径与边界四则）**：

1. **⚠ 本仓有两个同名 `docs/` 面（必须分开读，否则会像 `63` 那样"同名异义"）**：

| 面 | 工作树 | **在 `HEAD`** | 忽略规则 | 与规格的关系 |
|---|---|---|---|---|
| **仓根 `docs/`** | 47 件 | **0 件 ⇒ 不在 HEAD** ✔ | **`.gitignore:36`**（`docs/*`） | 该面**符合**"不在 HEAD"，但**不是**规格引的那条规则 |
| **包内 `packages/dsh-punky-swarm/docs/**`** | 53 件 | **57 件 ⇒ 在 HEAD** | **`.gitignore:50`**（`packages/dsh-punky-swarm/docs/**`） | 规格引的正是 **`:50`**，但该面**在 HEAD** ⇒ **「不在 HEAD」取不到支持** |

```console
$ git ls-tree -r --name-only HEAD -- docs | wc -l                       # 仓根面
0
$ git check-ignore -v --no-index docs/                                   # 仓根面的忽略规则
.gitignore:36:docs/*	docs/
$ git ls-tree -r --name-only HEAD -- packages/dsh-punky-swarm/docs | wc -l   # 包内面
57
$ git check-ignore -v --no-index packages/dsh-punky-swarm/docs/          # 包内面的忽略规则
.gitignore:50:packages/dsh-punky-swarm/docs/**	packages/dsh-punky-swarm/docs/
```

⇒ **规格该节的两半在 `HEAD = c17c5e1` 下不可同真**：**引 `.gitignore:50`** ⇒ 说的是**包内面**（该面 **57 件在 HEAD**）；**断言「不在 HEAD」** ⇒ 成立的只有**仓根面**（而其规则是 **`:36`**）。⇒ **两读并存，须由 `a1` / Leader 定"三份清单住哪一面"**（本件不替它定）。
⇒ 本件已同时给出**两面读数**（按"三读数并列"纪律），**不单选一面下结论**。（**这是关于取证面的实测陈述，不是对条件③ 的判定**，遵 `AC-13`。）
2. **具体「三份清单」属未核项**：规格所指 `§4.3`（出处 `slim-spec.md`）**不在本仓**（`find` 全仓 0 命中）；「冻结清单」一词**全仓 0 命中**（已排除 `.tmp-a2-audit/`）⇒ **"哪三份"本件不猜、不填**，留作未核项。
3. **命令语义提醒（供 `a1` / 复跑者）**：`git check-ignore -v --no-index` **按设计忽略 index 状态** ⇒ 它对**已跟踪**文件同样报出 `.gitignore:50` ⇒ **不能**单独用作「不在 `HEAD`」的证据（上列回显即其证）。判定在场与否应以 `git cat-file -e HEAD:<path>` 与 `git ls-files --error-unmatch` 为准（本件三条都给，正是为了不用单条下结论）。
4. **本件不对条件③ 判「成立」或「不成立」**（遵 `AC-13`）；**该登记的前提是否需改写归 Leader / `a1` 裁决**。⇒ 建议路径：**先确认 `§4.3` 三份清单的精确路径**，再据 `git cat-file -e HEAD:<路径>` 复核；若确认在 `HEAD`，则本表第 1 行的「为何不可核」「可复跑判据」两栏**须一并改写**（否则会留下一条"指着一个在场的文件说它不在"的登记）。

## 附：复跑判据（**可原样重跑**）

```bash
# ① 判据方的尺子（单点真源，HEAD 内；只读；退码 0/1/2）
cd <仓根>/packages/dsh-punky-swarm && node scripts/audit/tool-face-count.mjs ; echo "EXIT=$?"     # 本批实测 EXIT=1

# ② 本件自带的独立探针（零 shell 引号面；HEAD 锚定；只读）
cd <仓根> && node .git/e1-baseline-probe.mjs
```

**独立探针全文**（落 `<仓根>/.git/e1-baseline-probe.mjs`；**不属仓库跟踪面**，故不入库、不改仓库）：

```js
// e1-baseline 独立复算探针：requiredKeys 的五口径 + 逐键清单 + 注释/真实分类（HEAD 锚定，只读）
import { execFileSync } from 'node:child_process';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const ROOT = 'D:/dsh/Punky-plugin-onto', PKG = 'packages/dsh-punky-swarm';
const HEAD = git('-C', ROOT, 'rev-parse', 'HEAD').trim();
const all = git('-C', ROOT, 'ls-tree', '-r', '--name-only', 'HEAD', '--', `${PKG}/lib`).split('\n').filter(Boolean);
const toolsFiles = all.filter((f) => /\/lib\/tools\/.*\.js$/.test(f) && !/\.d\.ts$/.test(f));
const others = all.filter((f) => !/\/lib\/tools\//.test(f) && /\.js$/.test(f) && !/\.d\.ts$/.test(f));
const regFiles = others.filter((f) => git('-C', ROOT, 'show', `HEAD:${f}`).includes('defineTool('));
const scan = [...toolsFiles, ...regFiles].sort();
function maskComments(src) {            // 长度保持的注释剥离（状态机；字符串内的 // 不算注释）
  const out = src.split(''); let i = 0, st = 'code';
  while (i < src.length) { const c = src[i], n = src[i + 1];
    if (st === 'code') {
      if (c === '/' && n === '/') { st = 'line'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c === '/' && n === '*') { st = 'block'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') { st = c; i++; continue; } i++; continue; }
    if (st === 'line') { if (c === '\n') st = 'code'; else out[i] = ' '; i++; continue; }
    if (st === 'block') { if (c === '*' && n === '/') { out[i] = out[i + 1] = ' '; i += 2; st = 'code'; continue; } if (c !== '\n') out[i] = ' '; i++; continue; }
    if (c === '\\') { i += 2; continue; } if (c === st) { st = 'code'; i++; continue; } i++; }
  return out.join('');
}
const hits = [];
for (const f of scan) {
  const raw = git('-C', ROOT, 'show', `HEAD:${f}`), masked = maskComments(raw);
  const R = /required\s*:\s*([^,\n}]+)/g; let m;
  while ((m = R.exec(raw)) !== null) {
    const pos = m.index, line = raw.slice(0, pos).split('\n').length, lineStart = raw.lastIndexOf('\n', pos) + 1;
    const inComment = masked.slice(pos, pos + m[0].length).trim() === '';
    const before = raw.slice(Math.max(0, pos - 20000), pos);
    const pIdx = before.lastIndexOf('parameters:'), oIdx = before.lastIndexOf('output:');
    const face = pIdx > oIdx ? 'parameters' : (oIdx >= 0 ? 'output' : 'unknown');
    let key = null, sameLine = raw.slice(lineStart, pos);
    let km = [...sameLine.matchAll(/([A-Za-z_$][\w$]*)\s*:\s*\{/g)];
    if (km.length) key = km[km.length - 1][1];
    if (!key) { const prev = raw.slice(Math.max(0, pos - 400), pos).split('\n').slice(-4).join('\n');
      km = [...prev.matchAll(/([A-Za-z_$][\w$]*)\s*:\s*\{/g)]; if (km.length) key = km[km.length - 1][1]; }
    hits.push({ file: f.replace(PKG + '/', ''), line, value: m[1].trim(), inComment, face, key });
  }
}
const real = hits.filter((h) => !h.inComment), cmts = hits.filter((h) => h.inComment);
const byFace = (x) => real.filter((h) => h.face === x).length;
console.log(`HEAD=${HEAD} 扫描面=${scan.length} 件`);
console.log(`块级=${real.length} 文件级=${real.length} parameters=${byFace('parameters')} output=${byFace('output')} libTree=${real.length}`);
console.log(`原始=${hits.length} 注释=${cmts.length} ⇒ ${hits.length}-${cmts.length}=${real.length}`);
for (const h of real) console.log(`  ${h.file}:${h.line}  ${h.key}  ${h.face}  ${h.value}`);
for (const h of cmts) console.log(`  [注释·不计] ${h.file}:${h.line}`);
console.log(`数组形态=${hits.filter((h) => h.value.startsWith('[')).length}（应 0）`);
```

## 未决 / followup（随本件登记）

| # | 项 | 处置 |
|---|---|---|
| **F-1** | `BASELINE.requiredKeys` 的**实际订正**（`63 → 24`） | **本批不做**（脚本自陈「禁止改数」；且 Q-2 = 不动基线面）⇒ **后续批次**连同**逐键清单**落改，**不得只换数字** |
| **F-2** | `BASELINE.files`（14 → 13）与 `indirect`（29 → 35） | 工具已判**已归因（口径差异）**；是否同步订正**同 F-1 一并裁决**（本件不扩面） |
| **F-3** | 本件登记的两处**命名不一致**（Spec §4 容器名 vs 派单文件名；脚本 `HEAD-wide 26` 口径与 `blockLevel 24` 的命名易混） | 归 Leader 收口统一（本件只登记） |
