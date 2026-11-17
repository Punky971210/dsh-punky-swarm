# 测试合规与瘦身判定（按三份规范 · 2026-11-16）

> 判据来源（三份，均取自 live 技能库 `~/.agents/skills/software-team/`，**实读非转述**）：
> - `references/engineering/verification.md` — **V-1..V-7**
> - `references/roles/tester.md` — 「每条判据先给出**什么构造能让它变红**」（变异可达性）
> - `references/constitution.md` 第 V 章 — 「Spec Acceptance Criteria 必须可测试」
>
> 锚定代码状态：**commit `f47e843`**，分支 `refactor/quality-20261108`，包版本 0.6.2，工作树干净。
> **历史通过记录不作本次证据**（V-6）——本文所有读数均于本次会话内实跑取得。

---

## 一、合规逐条（V-1..V-7）

### 汇总四态

| 通过 | 失败 | 跳过 | 未验证 |
|---|---|---|---|
| **3** | **4** | **0** | **0** |

> 7 条中 3 条通过（V-2 / V-6 / V-7）、4 条失败（V-1 / V-3 / V-4 / V-5）。
> 每条失败的形态与代价见下。**没有「全绿」这个结论**——4/7 不合规。

### V-1 能机器判的规则必须落成检查 — ❌ 失败

| 判据 | 实测证据 | 结论 |
|---|---|---|
| 有多少条「写进文档的硬规则」已落成可执行命令 | 已落成：`npm test`（2510 用例）、`fragility --check`、`gen-root-pkg --check`、`tsc`（`npm run check`） | 部分 |
| 未落成的 | ① `presets/punky-preset/references/discipline.md` 里的纪律细则，**只有少数几条有工具面强制**（如 `assign_check` / `wave_plan` / `member_settle`），**绝大多数是行为约定，无机器判定**<br>② **弃用面冻结禁令**（`lib/watch/**` · mailbox 3 件 · `lib/aip/**` 共 19 文件头注写「禁加功能、禁扩测试」）**没有任何机器检查**——`lib/watch/` 里新增一个函数不会红<br>③ 命名规范（禁 `handle*`/`on*`/`do*` 等无语义词）无 lint 规则 | 缺口 |

**代价**：冻结禁令靠 19 份注释，而注释不阻断。这正是本仓「判据存在但没人读」的下一个形态。

### V-2 检查范围必须逐项说明 — ✅ 通过

| 检查 | 覆盖面是否逐项列 | 退出状态 | 失败是否真阻断 |
|---|---|---|---|
| `npm test` | 是（`node --test` 逐文件输出 + `evidence-guard` 的 A/B 集合逐项点名） | exit 0/1 | 是（CI `Run tests` 失败即止） |
| `fragility --check` | 是（四族逐族给站点数：F-path 90 / F-line 164 / F-list 48 / F-count 5） | exit 0/1 | 是（CI 独立 step） |
| `gen-root-pkg --check` | 是（漂移时打印前 20 行差异） | exit 0/1 | 是 |

**唯一不足**：`fragility` 的**默认报告面**（非 `--check`）输出 212 条未登记 P2/P3 而不给处置建议——但那是报告不是检查，不计入本条。

### V-3 入口一致性 — ❌ 失败

四个入口逐一「有 / 无」：

| 检查 | 本地手跑 | CI | `npm test` 钩子 | 发布入口 |
|---|---|---|---|---|
| `node --test test/*.test.js` | **有**（`npm test`） | **有** | — | 无 |
| `evidence-guard` | **有**（`npm test` 尾部） | **有**（经 `npm test`） | **有** | 无 |
| `fragility --check` | **有**（`npm run fragility:check`，但**不自动**） | **有** | 无（有意：用户裁决不挂 `npm test`） | 无 |
| `gen-root-pkg --check` | **无** | **有** | 无 | 无 |
| `tsc`（`npm run check`） | **有** | **无** | 无 | 无 |
| `arch-check` | **有**（手动） | **无**（用户裁决不进 CI） | 无 | 无 |
| `smoke:host` | **有**（手动） | **无** | 无 | 无 |
| `quantity:scan` | **有**（手动） | **无** | 无 | 无 |

**可绕过面（V-3 点名要求）**：

1. **`tsc` 不在 CI** —— ⚠ **本条已于 2026-11-16 订正**：原判「唯一机器判定、零误报的检查没接线」是**错的**。落地前验证发现 `tsconfig.json` 是 `checkJs:false` + `strict:false` + `include` 仅 15 个文件 ⇒ **它不检查 .js 的类型**，只做语法解析；且本机未装 `typescript`，本地跑 `npm run check` 直接 exit 1（`'tsc' 不是内部或外部命令`）。**已加的 CI step 提交前撤销**。它不是可绕过面，它是个**假门**——比缺门更危险，因为它假装在检查。
2. **`gen-root-pkg --check` 本地不跑** —— 改完包内 `package.json` 直接 push，CI 才红。
3. **`fragility --check` 本地不跑** —— 改注释引用后本地全绿、CI 才红（用户知情裁决，代价是「本地绿 ≠ CI 绿」）。
4. **`arch-check` 三入口皆无** —— 架构越界当前**完全无自动拦截**。
5. **发布入口为空** —— `npm publish` 前置没有跑任何检查。

### V-4 检查类型不可互相替代 — ❌ 失败

本条要求「不同检查的覆盖率必须分列，不得合并成『全部通过』」。实测：**本仓的报告面合并了**。

证据：`scripts/README.md` §一 的状态枚举把 `自动化` / `test 依赖` / `库模块` 混在同一张表里；`npm test` 的汇总行 `tests 2510 · pass 2502 · fail 0` 同时包含**行为断言**（主体）、**源码文本断言**（51 文件读 `lib/` 源码当数据）、**数量断言**（F-list/F-count 站点）、**文档检查**（comfyui-glue 防漂移）四类，报告上只是一个数。

**代价**：`pass 2502` 读起来像「2502 条行为都被验证了」，实际其中相当一部分断言的是**源码文本**（E2 族），不证明行为。

### V-5 交付四态（通过/失败/跳过/未验证）+ 禁无计数表述 — ❌ 失败

| 项 | 实测 |
|---|---|
| 通过/失败/跳过 三态 | **有**：`tests 2510 / pass 2502 / fail 0 / skipped 4 / todo 4`（`evidence-guard` 另做 sum-check 复算） |
| **「未验证」态** | **无**。全仓报告面没有「未验证」这一态 ⇒ 凡是没跑的检查，在报告里**无处安放**，只能靠人记得 |
| 无计数表述 | 词面扫描 `test/` 命中 24 处「全绿」类字样，**逐条看过：23 处是断言消息**（如 `'全绿不停轮'`，语义是「检查全过时不产生停轮事件」，属正当用法）；**1 处需注意**：`fragility --selftest` 的收尾行 `结论：全绿（…）`——它前面已给 `正 13/13 · 负 5/5 · 干扰 7/7`，属**有计数在前**，措辞边界但不构成违规 |

**结论**：V-5 的失败点不在措辞，在**缺少第四态**。

### V-6 结论必须锚定代码状态 — ✅ 通过

- `fragility` 首行打印 `fragility @ f47e843 (root=...)`；
- `evidence-guard` 输出 `tests=2510 pass=2502 fail=0 skipped=4 todo=4` 并可复算（S1/S2 自校验）；
- 本文件锚定 `f47e843`；
- CI 用 `fetch-depth: 0` 保住历史对象，使「RED 基线」类判据（`git show <固定 sha>:<path>`）可在历史提交上取证——**这是 V-6「历史通过记录不作本次证据」的正面实现**：它反过来用历史提交证明「缺陷当时真实存在」。

### V-7 证据形态（命令原文 + 原始输出，不转述不美化）— ✅ 通过

本仓的证据纪律实测到位：`scripts/README.md` §5.1 保留了**修复前的原状读数**（含 `exit=1` 与逐族 FAIL 行）而不是只写「已修复」；`fragility` 的修法候选 A/B/C 三条并列而未预先选定。

**不足（不计失败）**：`docs/` 下若干历史审计报告被 `.gitignore` 整体忽略，导致「原始输出」在仓内不可达——已由 `frozen-surfaces.md` / 本文件的白名单例外逐条补救，但仍未系统化。

---

## 二、瘦身候选（只出清单，不施工）

### 2.1 判据面规模（实测）

| 族 | 规模 |
|---|---|
| 源码文本断言（读 `lib/` 源码当数据） | **51** 个测试文件 · **99** 行疑似断言（fragility F-path 命中 90 站点 / 已登记 80） |
| 数量断言 | F-list 48 站点（登记 4）· F-count 5 站点（全登记） |
| 含对照组 / 变异可达性构造 | **60 / 273** 文件 = **22.0%**（词面判定，非逐条核实） |

### 2.2 判别规则（用户 2026-11-16 裁决 Q1，唯一规则）

> **能写出等价行为断言 ⇒ 属实现绑定，可清或改行为断言；写不出 ⇒ 属架构约束，保留。**

### 2.3 建议清理候选（每条给出等价行为断言可否写出）

| # | 位置 | 判据类型 | 清理理由 | 等价行为断言可写？ |
|---|---|---|---|---|
| S1 | `test/api-evt.test.js:31` | 源码文本 | `apiSrc.includes('EVT.EVT_MEMBER_SETTLED')` —— 断言 api.js 源码里有这个标识符 | **可写**：调 api 触发 settled，断言事件名 `=== 'member.settled'`。⇒ 实现绑定，候选 |
| S2 | `test/api-evt.test.js:33` | 源码文本 | `apiSrc.includes("from '../state/event-types.js'")` —— 断言 import 路径字符串 | **可写**（同 S1，观察事件名而非 import 写法）。⇒ 候选。**注**：若这条的真实意图是「常量必须单点定义」，那它属 E6 架构约束，需与 S3 合并判断 |
| S3 | `test/api-evt.test.js:36` | 源码文本 | `evtSrc.includes("export const EVT_MEMBER_SETTLED = 'member.settled';")` —— 断言常量定义的**写法** | **半可写**：可断言「导出的常量值 === 'member.settled'」（值断言，不是文本断言）。⇒ 建议**改写**为值断言而非删除 |
| S4 | `test/command-exec.test.js:411` | 源码文本 | `必须从 shell-text.js 取分词辅助与词表` —— 断言 import 来源 | **可写**：给含引号的命令串，断言分词结果。⇒ 若它同时承载「分层约束」（exec 不许自带词表），则该约束**写不出行为断言** ⇒ 保留并明写为架构约束 |
| S5 | `test/contract-liveness.test.js:105` | 源码文本 | `src.includes(token)`（自述「grep -q 语义」） | **可写**（它测的是「契约在实现里活着」，可用行为探针替代）。⇒ 候选，但需逐 token 评估，不能批量删 |
| S6 | `test/f3-rev-cas.test.js:334` | 源码文本 + 数量 | `(archiveSrc.match(/writeBatchJson\(/g) ?? []).length >= 2` —— 对源码数调用次数 | **可写**：构造两次并发写，断言两次都走了 CAS 路径（行为可观察）。⇒ 候选，且属「数量断言 + 源码文本」双重形态 |

### 2.4 明确**不**清理（写不出等价行为断言 ⇒ 架构约束）

| # | 位置 | 为什么不删 |
|---|---|---|
| K1 | `test/client-sync.test.js:67` — `!src.includes('\r')` | 断言的是**文件格式契约**（禁 CR 行尾、逐字节契约）。可观察面不存在「行为」——删了就没有任何东西阻止 Windows 编辑器写进 CR |
| K2 | `test/panel-render.test.js` T-S1 — 段↔bundle 逐字节 | `lib/client.js` 是 19 个 panel 段的**生成物**，逐字节相等就是它的正确性定义 |
| K3 | `test/f3-*.test.js` 的 RED 基线断言（`git show <sha>` 后 `includes`） | 断言对象是**历史提交**，不是现役实现。删了就无法证明「该缺陷当时真实存在」——那是 V-6 的核心证据 |
| K4 | `test/f3-rev-cas.test.js:358/:385` — `src.includes(CAS_COMPARE)` / `CAS_WRITEBACK` | 变异锚点：锚点漂移时必须失败。它守的是**判据自身的有效性**，不是实现 |
| K5 | `test/accept-pack2-vocabulary.test.js:226-229` | 断言的是**扫描面口径**（须扫 `code:`/`throw new Error(`，须排除 `*.d.ts`/`node_modules`）——这是判据的判据，无行为等价物 |
| K6 | `test/api-evt.test.js:28` · `test/preflight-report.test.js:316`（2 处裸字面量） | **用户 2026-11-16 已裁「维持不动」**，本轮不复议 |

### 2.5 结论与**处置结果**（2026-11-16 首轮 · 2026-11-17 补完）

**建议清理 6 条 → 最终处置：**

| 项 | 处置 | 产物 / 理由 |
|---|---|---|
| S3 `api-evt:36` | ✅ **已改为值断言** | 改为 `import * as EVT` 后断言 `EVT.EVT_MEMBER_SETTLED === 'member.settled'`（断言**值**而非**写法**） |
| S2 `api-evt:33`（import 路径字面量） | ✅ **已删除** | 值断言已固定「常量从哪来」；路径字符串断言拆文件即假红，属重复 |
| **S1 `api-evt:31`** | ✅ **已改写为行为断言**（2026-11-17 补完） | 落在 `test/api-batch-keys.test.js` **P-4**：用既有 handler 夹具驱动 `/api/dsh-punky-swarm/batch`，断言**可观察响应键** `upgrades[lane]`，并带三重对照 —— **2 次必 false**（阈值真起作用）/ **`from≠review` 必 false**（真的按 from/to 过滤，不是数条数）/ **lane 当前态不符必 false**（另一半条件真起作用）。原源码引用断言已删 |
| **S6 `f3-rev-cas:334`** | ✅ **已删除**（2026-11-17 补完） | 前一轮判「暂不删」的理由是「第二个写点未行为覆盖」——**该判断被推翻**：`test/archive.test.js` A4 已覆盖两个写点（造 `artifacts dir missing` 逼出 `recordFailure` 失败写并断言 `archive.failed` 落盘；补齐产物重试走成功写并断言 `archive.done`）。且同处「`atomicWrite(` 直写**恰 1 处**」这条已足以拦住「某处改回直写」⇒ S6 与既有断言重复 |
| **S5 `contract-liveness:105`** | ✅ **已评估并删除**（2026-11-17 补完） | 逐 token 评估 = 三者均已被行为用例覆盖：`canonicalSha256`（I-05 直接调用并断言四种性质）/ `supersedesContractId`（`registerContract({supersedesContractId})` 三处链式用例，含缺失即拒）/ `completionAuthority`（`completionAuthorityOf` 取值与未知契约 ⇒ null）。连带删除失去消费者的 `CONTRACT_SRC` 常量 |
| S4 `command-exec:411` | ⏸ 不动 | 可能兼着分层约束，写不出行为断言 |

**明确保留 5 类（K1..K5）+ 2 处已裁不动（K6）**：不变。

> **这一节改写过一次，原因写在下面**：首轮我写的是「2 落实 / 2 保留并说明 / 2 只评估」。其中 **S1 和 S6 的「保留」理由后来被证明站不住** —— S1 并非缺夹具（`api-batch-keys.test.js` 早就有 handler 夹具，我没查），S6 的「第二个写点未覆盖」也没核实（`archive.test.js` A4 早就覆盖了）。
>
> **两次都是「凭印象判可达性」，没有真的去找证据。** 这与台账 Q3（断言的是不是事实）要治的是同一种病，只是这次犯在「判断能不能改写」这一步上。

### 2.6 没有发现的东西（同样要如实写）

本轮按规范条款重判，**没有发现**以下形态，故不列候选：

- **恒真断言（tautology）**：`baseline` 的 `tautologies` 指标实测为 0（`command-exec.test.js:477` 另有单文件 = 0 断言）。
- **「测试件检验文档内容」**：除 `comfyui-glue` 的显式防漂移设计外，0 例。本仓的文档检查都是防漂移用途，属正当。
- **脆性数值断言**（浮点 / 时间戳硬编码）：上一轮抽样 12 例已判 0 违规，本轮未发现新增。

> 这三项「0 命中」是**带判据的 0**，不是「没查」。判据：tautology 由 `baseline` 指标机器判定；文档检查逐条看了断言左侧的读取目标；脆性数值按「是否依赖机器速度/时刻」逐条判。

---

## 三、本轮的判定边界（避免过度声称）

1. 源码文本断言 **99 行**是正则粗筛（`assert.ok/match` + 源码变量 + `includes/indexOf/match` 同行），**未逐行核实**。真实数量可能低 10~20%（部分行是注释里的说明文字）。→ 处置时须逐条读。
2. 变异可达性 **60/273** 是**词面判定**（搜 `对照组|变异可达|可红形态|RED-\d|变红|阴性对照`），不是逐文件确认构造有效。**它是上限估计**，真实值只会更低。
3. 本轮**未**改动任何测试或源码；`git status` 在施工前为空。

---

## 四、复算命令

```bash
cd packages/dsh-punky-swarm

npm test                                    # 2510 / 2502 / 0 / 4
node scripts/audit/fragility.mjs --check    # exit 0
node scripts/audit/fragility.mjs --selftest # 正 13/13 · 负 5/5 · 干扰 7/7
node scripts/asset-ratio.mjs                # 判据/生产 2.348 · 生产占比 29.9%
```
