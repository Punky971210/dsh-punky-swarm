# 架构政策真源 `.punky/arch.yml` 的入库与人读快照（2026-12-08 · 用户裁决「乙」）

> **性质**：本文件是 `.punky/arch.yml` 的**配套台账**，不是第二份真源。
> 白名单与域定义的唯一真源仍是 `.punky/arch.yml`（现已入库）；本文件只记「为什么入库、删了什么、快照在哪」。
> **触发**：用户询问「`.punky/arch.yml` 的作用是什么，是不是此前批次因缺乏上下文创建的」。

---

## 一、性质核实结论（先说它不是什么）

`.punky/arch.yml` **不是架构图**，也不承担「看清现状耦合」：

| 成分 | 内容 | 可被代码索引替代？ |
| --- | --- | --- |
| **政策层** | `rules.allowed` 白名单（当前实测 **76 对**）+ `domains` 域字典（**18 个域**） | **不能**——索引只能报「这条依赖存在」，不能报「这条依赖允许」 |
| **事实层** | `scripts/arch-check.mjs` 的 202 行 import 扫描器（`lib/**` → 归域 → 跨域边） | 能，但**不建议**：门禁若依赖索引，会继承「索引陈旧 ⇒ 假绿」的风险 |
| **注入层** | `lib/engine/dispatch-taskpack.js:84` → `lib/engine/arch-context.js:80-114`，把「本 lane 域 + 允许依赖」渲染进任务包 | 半能（域归属可，政策不可） |

要看现状耦合 / 社区 / 桥 / 影响面，**用代码索引**（codegraph `explore`/`node`、code-review-graph 的 architecture overview / detect_changes），它们比本仓这 202 行扫描器健全得多。

**溯源（不是「缺乏上下文」的产物）**：

| 证据 | 读数 |
| --- | --- |
| 起源提交 | `1af3f26`（2026-10-17）一次性三件套：`.punky/arch.yml` 156 行 + `lib/engine/arch-context.js` 133 行 + `scripts/arch-check.mjs` 268 行 + `lib/engine/dispatch.js` 钩子 23 行 |
| 代码索引更早 | `b77edec`（2026-09-28）「chore(ignore): 纳管本地代码索引产物（`.codegraph/` / `.code-review-graph/`）」⇒ 建它时索引已在用，**早它三周** |
| 一条硬读数 | `punky-fullrepo-audit-20261205/exec/e7-history.md:311`：`1af3f26` 一次引入的 5 个导出（`A-22/A-24/A-29/A-59/A-62`）**外部 import 为零**，只被同源 `.ts/.d.ts` 副本命中 |

⇒ 它是**有意的第三件**（政策 + 门禁），当年事实层选了自建扫描器而非复用索引，属取舍不是无知。

## 二、为什么必须入库（本次裁决的唯一硬理由）

`arch.yml` 自述「口径 = 棘轮：只许收紧不许放宽」。但**这是纪律，不是机制**：

- `scripts/arch-check.mjs` 只比对「跨域边是否在 `allowed` 内」（`:165`），**全文没有任何地方比对白名单自身是否变大**；
- `allowedPairs` 只出现在 `:180`/`:188` 的**报表**里 ⇒ 加一条白名单就绿，且逐次运行**不留「比上次多了几条」的读数**。

⇒ **唯一的拦阻面就是 `git diff`**。而它此前被 `.gitignore` 的目录级 `/ .punky/` 整体排除（`git ls-files .punky` ⇒ 0）⇒ 加白名单**无人可见、无法评审、换机即失忆**。这与文件自身「新增白名单条目必须在提交信息里给出理由，本文件改动应由人/Leader 审核」的维护纪律直接矛盾。

**裁决（用户 2026-12-08，乙方案）**：把 `.punky/**` 作为第二处入库例外（第一处是 `openspec/**`，2026-12-07）。

**边界**：两者都不进 `package.json#files`、不进 tarball ⇒ 发布面不变（`npm pack` 仍只含运行时资产）。

## 三、本次改了什么（三件，逐件可核）

| # | 改动 | 理由 | 判据 |
| --- | --- | --- | --- |
| 1 | 删目录级忽略行 `/.punky/`，并在注释块里把例外范围由「仅 `openspec/**`」改为两处并写明理由 | 目录级排除后 `!` 回填对内部条目无效（`openspec` 已在 2026-12-07 踩过同一条），只能删行 | `git check-ignore -v .punky/arch.yml` ⇒ 不再命中任何规则 |
| 2 | 删 `rules.debt`（14 对历史双向对）与 `exceptions: []` 两段 | 二者**零读者**：`arch-check.mjs:89` 明写不解析 `rules.debt`；`exceptions` 在 `arch-check` 与 `arch-context` 中均无消费者 | `node -e` 解析后 `has debt: false` / `has exceptions: false` |
| 3 | 文件头纠偏：删「已进 `ci.yml` 独立 step」的假陈述、补现状运行面、区分「生成时点读数」与「现测读数」 | `ci.yml` 当前只有 `npm ci` 与 `Publish-surface smoke` 两步，**没有 arch-check**；头部读数停留在 2026-11-16 | 见 §五判据 |

**语义零变更的证明**：改前/改后 `arch-check` 读数逐项相同 —— `mode=ratchet files=204 specifiers=758 crossEdges=296 allowedPairs=76`；`--self-test` 6/6 GREEN。

## 四、历史双向对快照（2026-11-16 人工快照，**仅供人读**）

> 迁出处：原 `.punky/arch.yml` 的 `rules.debt:` 段（已删，理由见 §三第 2 条）。
> **本表不做判据、不进任务包、不参与 `judge()`**。与实测已有偏差，**要读数就现算**，别引本表。

**已知偏差（原表自述，照实保留）**：实测双向对多于本表 —— 表内**缺** `bridge↔provider-dsh`、`engine↔tools`、`engine↔provider-dsh`、`(lib-root)↔hot`；表内**多** `state↔watch`（该方向已清零）。

| 域对 | 双向计数 | 备注 |
| --- | --- | --- |
| `state` ↔ `watch` | `watch -> state` 11 | watch 强依赖 state；`state -> watch` 已清零（W4 拆环） |
| `(lib-root)` ↔ `state` | `(lib-root) -> state` 11、`state -> (lib-root)` 21 | 包级根文件与 state 互相缠绕，拆解需先定「根文件应只做再导出」的边界 |
| `(lib-root)` ↔ `tools` | 4 / 10 | — |
| `(lib-root)` ↔ `comms` | 4 / 1 | — |
| `(lib-root)` ↔ `assembly` | 3 / 1 | — |
| `(lib-root)` ↔ `engine` | 3 / 2 | — |
| `(lib-root)` ↔ `bridge` | 2 / 1 | — |
| `(lib-root)` ↔ `watch` | 1 / 7 | — |
| `(lib-root)` ↔ `verify` | 1 / 1 | — |
| `bridge` ↔ `engine` | 1 / 1 | 2026-12-04 按 `N-2` 拆过传递三角（`bridge -> engine` 由 3 条降 2 条），双向对本身未删 |
| `bridge` ↔ `tools` | 1 / 1 | — |
| `governance` ↔ `state` | 3 / 1 | — |
| `hot` ↔ `state` | 1 / 2 | — |
| `tools` ↔ `watch` | 2 / 1 | — |

## 五、变更纪律（本文件入库后生效）

1. **新增 `rules.allowed` 条目**：提交信息必须写「为什么要这条边 + 为什么不能改依赖方向」，且改动须能在 `git show` 里看到白名单的增删行。
2. **删条目**：先跑 `node scripts/arch-check.mjs`，确认没有边落空（落空会把原本合法的依赖变成红）。
3. **禁复写已删段名**：`rules.debt` 与 `exceptions` 已删，不得以任何形式重新引入（它们没有读者，写进去只会被误读成「有门在管」）。
4. **不把本文件当架构图用**：要看耦合现状请用代码索引（见 §一）。

## 六、判据（可重跑，`cwd` = 仓根）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| 已入库 | `git ls-files .punky` | 至少含 `.punky/arch.yml` |
| 不再被忽略 | `git check-ignore -v .punky/arch.yml` | **无输出**（不命中任何忽略规则） |
| 白名单读数稳定 | `cd packages/dsh-punky-swarm && node scripts/arch-check.mjs` | 头行含 `allowedPairs=76`；本仓当前仍会红在 `comms -> state`（另案待裁，见 `iteration-plan §八.4`） |
| 自检 | `cd packages/dsh-punky-swarm && node scripts/arch-check.mjs --self-test` | `6/6 GREEN` |
| 死段已删 | `cd packages/dsh-punky-swarm && node -e "const y=require('yaml'),fs=require('fs');const d=y.parse(fs.readFileSync('../../.punky/arch.yml','utf8'));console.log(!!d.rules.debt, ('exceptions' in d))"` | `false false` |
| 域字典规模 | 同上，打印 `Object.keys(d.domains).length` | **18** |

## 七、未决（不在本次范围）

`comms -> state`（`lib/comms/mailbox.js:26` → `lib/state/constants.js`）仍是被判违规的边，`arch-check` 因此 **exit=1**。两案待用户裁：**甲**＝在 `rules.allowed` 增列该域对（现已有 diff 可审，但仍属「宣布合法」）；**乙**＝把 `assertLaneId`/`laneSlug` 提到 `lib/` 顶层共享件（`comms -> (lib-root)` 在既有白名单内，白名单不变）。
