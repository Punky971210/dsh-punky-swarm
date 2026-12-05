# 工具面止损判据（G0 · 五要素成文）

> ⚠ **2026-12-05 订正（重要，先读这一条再读正文）**：本文写于 2026-10-29，其**四个组成面已三去其一、判据四去其三**。
> 经独立核实（`git ls-files docs` / `ls scripts/` / `node -e` 计数）：
> ① **配套执行器 `scripts/tool-face-audit.mjs` 已归档**（现仅 `scripts/_archive/scripts-cleanup-20261116b/tool-face-audit.mjs`，
>    且其 `import './tool-face-diff.mjs'` 已成断链 ⇒ **归档件不可运行**）；在役替代 = `scripts/tool-face-diff.mjs`。
> ② **S4（`docs/tool-face-ledger.md` 的 `归属` 列）已失效** —— 该文档**已于 2026-12-05 按用户裁决删除**，
>    且**从未进过 git**（无历史可恢复）⇒ 依赖它的 **H-1 与 H-2③ 一并失去输入**。
> ③ **H-3 已从「常驻告警」退化为「恒不告警」** —— 它靠 `lib/engine/suite.js` docstring 的自述数，而该 docstring
>    **已不存在**（`docstringCount = null`），原判 `37 ≠ 39` 的比法也随之失效。
> ④ 现役真值（可复跑）：`node -e` 数 `entry('…'` ⇒ **S1 = 37**；`node scripts/tool-face-diff.mjs --json` ⇒
>    `runtimeAll 37 / frozenAll 29 / blueprintSec4 31`、`D1/D2/D3 全 true`、`exit 0`。
> **保留本文的唯一理由**：H-2 里「**必须用具名基线而非裸集合相等**，否则今日即恒红 = 假红」这条设计判据，
> 正是在役 `scripts/tool-face-diff.mjs` 的 `SUITE_ONLY_BASELINE`（8 名）的**书面依据**；删了本文，后来者只会看到
> 一段没来由的硬编码名单。下文凡涉 S4 / H-1 / H-3 / 配套执行器 / 四口径数字的段落**一律按失效读**。

> 载体：`D:/dsh/Punky-multi-agent-engine/packages/dsh-punky-swarm` ｜ 批 `punky-g0-clear-2026-10-29` ｜ 取数日 2026-10-29
> 由来：蓝图 §5 的 G0 行原写「任一工具『既自建又适配』→ 重划」，但**「既自建又适配」没有登记位**（R-G0-03）⇒ 判据不可观测。
> 本文把它落成**五段式**：每一段只有一个唯一答案，且都能被一条命令复核。
> 配套执行器：~~`scripts/tool-face-audit.mjs`~~（**已归档，不可运行**；在役替代 = `scripts/tool-face-diff.mjs`）。

---

## ① 谁扫

```
node scripts/tool-face-audit.mjs            # 人读
node scripts/tool-face-audit.mjs --json     # 机读（同结构 JSON 到 stdout）
```

- **单点只读脚本**（`scripts/` 面，ESM，零第三方依赖，不调 git、不改仓库文件；唯一写盘 = `reports/tool-face-audit.json`）。
- 挂在蓝图 §5「每次提交前必跑」清单里，位于 `npm run check` **之后**。

## ② 扫什么（四集合，全部为**身份集合**）

| 集 | 含义 | 取法 |
|---|---|---|
| **S1** | 源码全集 | `lib/engine/suite.js` 的 `entry('name'` 行 |
| **S2** | 缺省注册集 | 临时 root 建 store → `createTools`（**不传 config** = 缺省面）→ `tools.map(t => t.name)` |
| **S3** | 蓝图 §4 三面表（数据面/控制面/删除）内反引号小写名集，**按 `DELETED_5` 投影** | 蓝图 §4 区间（非 §4.1 护栏面） |
| **S4** | ~~`docs/tool-face-ledger.md` §2 的 **`归属` 列**~~ ⚠ **已失效（2026-12-05）**：该文档已按用户裁决删除且从未入 git ⇒ 本面无输入 | ~~表头定位列序，逐行读~~ **无对象** |

> S3 与 S2 之间存在**两项具名口径差异**（是定义差异，不是漂移，见下 H-2 说明）：
> `log_export`（只在蓝图面：§4 归控制面，但缺省不注册）／`lane_checkpoint_status`（只在注册面：§4 以「`lane_checkpoint`（合并 status）」散文并述）。

## ③ 什么算命中

| 编号 | 判据 | 语义 |
|---|---|---|
| **H-1** | S4（ledger `归属` 列）存在 `归属 = both` 的行 | G0 止损原文「既自建又适配」的**字面直译**；`both` 是它的**唯一登记位** |
| **H-2** | 集合漂移三项任一成立：① `S1 ∖ S2 ≠ SUITE_ONLY_BASELINE`（8 名基线集）② `S2 ∖ S1 ≠ ∅` ③ 蓝图面 vs 注册面的两向差集**超出具名基线** `{blueprintOnly:[log_export], registryOnly:[lane_checkpoint_status]}` | 漂移判据；**逐名打印** |
| **H-3** | `lib/engine/suite.js:54` docstring 自述数 ≠ `\|S1\|`（当前 `37 ≠ 39`） | **常驻告警样本**：证明判据本身没退化成恒绿 |

**为什么 H-2 ③ 用具名基线而不是裸集合相等**：裸比较**今日即恒红**（差的正是上述 2 名，属口径定义差异而非漂移）⇒ G1 将永不启动 = 假红，与「H-3 若设为阻断即首亮假红」同型（风险 W-2）。做法与 H-2 ① 的 `SUITE_ONLY_BASELINE` 同设计：**允许已知口径差异，任何超出它的新增漂移照样阻断**；原始两向差集每次全量打印进 stdout 与 `reports/tool-face-audit.json` 的 `faceDiff` 字段，不被隐藏。

**判据主体是身份集合**（哪些名字、往哪个方向多/少），不是总数；`39/34/31/26` 只是 `口径展示位`，**禁作判据**。

## ④ 落哪

- **机读**：`reports/tool-face-audit.json` ——
  `{ generatedAt, criteria[], s1[], s2[], s3[], s4both[], faceDiff{blueprintOnly[],registryOnly[],baseline}, 口径展示位{current,afterDelete,default,defaultAfterDelete}, checks{D1,D2,D3}, hits[{criterion,names[]}], warn[{criterion,names[]}], exit }`
- **stdout**：一段摘要（四集合规模、口径展示位、D1/D2/D3、`HIT` / `WARN` 行、落盘路径、RESULT）。
- **进程退出码**：见 ⑤。
- **不写批次事件**（G0 无批次上下文）；除 `reports/tool-face-audit.json` 外不写任何文件。

## ⑤ 熔断

| 命中 | 处置 | 理由 |
|---|---|---|
| **H-1 或 H-2** | **exit 1 ⇒ G1 不启动**（= 止损原文「重划」的字面执行） | 这是真漂移/真回退，必须先重划再开工 |
| **H-3** | **只告警、exit 0 —— 不阻断、不熔断** | docstring 自述漂移是**已知且有意保留**的样本（本批禁改 `lib/**`；修掉它 H-3 就永不触发，判据失去自检力） |

`exit 0 ⟺ 无 H-1 且无 H-2`（H-3 不影响退出码）。

---

## 附注 A：`runId` 口径纠正（R-G0-04，**只登记不实施**）

蓝图 §2.2 现写「每次 mutation 强制 `runId` → 升级为**绑定校验**」。**实测为「新建」而非「升级」**：三个 mutation 文件（`lib/tools/task-tools.js` / `swarm-tools.js` / `handoff-tools.js`）的 `runId` 命中读数 = **0 / 0 / 0** ⇒ 现状是 `0 → 1` 的**新建 `runId` 入参** ＋ 绑定校验，不是对既有参数升级。

- 本批**只登记本口径**，**不改**蓝图 §2.2 该行（避免与同段 B-5 的 `lane_checkpoint` 合并注记混淆）。
- 实施另批；若 `a1-audit` 认为必须同批改，走 `gap-list`，不得在本批顺势改。

## 附注 B：与权威账的分工

- ~~**计数与逐名归属**的唯一事实源 = `docs/tool-face-ledger.md`（四口径 39 / 34 / 31 / 26，附 37 / 30 **禁作判据**）。~~
  ⚠ **该条已失效（2026-12-05）**：`docs/tool-face-ledger.md` **已按用户裁决删除**，且它从来没进过 git（无历史可恢复）。
  更要紧的是它**当时给的四口径 39 / 31 与实测不符**（实测 `S1 = 37`、`TOOL_NAMES = 29`）——原文那句「37 / 30 禁作判据」
  最终禁的正是真值。**现役真源 = 代码本身**：`lib/engine/suite.js` 的 `entry('…'` 行（S1）、`lib/tools/register.js` 的
  `createTools` 缺省面（S2）、`scripts/tool-face-diff.mjs --json` 的 `display` 块（`runtimeAll 37 / frozenAll 29 /
  blueprintSec4 31`）。**本文不再指向任何外部台账**。
- 本文只管**止损判据怎么跑、命中算什么、命中后怎么办**；判据取值以 `scripts/tool-face-diff.mjs` 实得集合为准。
