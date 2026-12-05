# `scripts/` 在役脚本台账

> **本目录只放「现在还在用」的脚本。** 一次性工具的归宿是 `_archive/<批次>/`，不是这里。
> 台账建立于 2026-11-16（用户裁决 Q-1 = B，`scripts/audit/` 12 个零入口脚本归档）。
>
> **建台账的理由**：本目录曾有 37 个脚本，其中 15 个零外部入口、无一份文档说明「哪个是活的、多久跑一次、谁负责、何时退役」。结果是一次性审计工具与常设判据混居，产出文档都消失了脚本还在。**台账的字段里「状态」比「定位」重要**——它回答的是「这件东西还会被跑吗」。

---

## 一、台账（逐件登记 **23 件** / **8,188 行** @`e799098`；@`e5beb63` 时点为 24 件 / 8,418 行）

> **两套口径必须分开说，不可混算**（2026-11-29 批 `punky-fix-ag-20261129` 重算，AG-01/AG-04）：
> ① **本台账口径** = 下表**逐件登记**的脚本：**24 件 / 8,418 行**（行数按 §四 唯一口径逐件复算并求和）。
> ② **`asset-ratio.mjs` 口径** = `scripts/**` 全部 `.js`/`.mjs`（排除 `_archive`/`out`）：**30 件 / 12,900 行**（本批 `punky-criteria-trim-20261201` 归档后实测；@`e5beb63` 时点为 **31 件 / 13,130 行**）。
> 差额 **7 件 / 4,712 行** = 未逐件登记的 3 件 test-chain 段脚本（`check-memory-caliber.mjs` 411 · `check-provider-caps.mjs` 349 · `check-skill-frontmatter.mjs` 558）
> ＋ `dev/` 4 件（`baseline-capture.mjs` 1309 · `baseline-decide.mjs` 627 · `check-clean-import.mjs` 354 · `test-chain.mjs` 1104）。
> ⚠ 上述差额为 **@`e5beb63` 时点的历史分析**，勿与现值混算。批 `punky-criteria-trim-20261201` 归档的 `dev/probe-writegate-assembly.mjs`（139 行）**从未登记在本台账**（§1.1–§1.4、§三 均无该行）⇒ **那一次归档不改件数**；件数由 24 降为 **23** 是**本批**（`punky-audit-fix-20261202`）把 `check-vocab-counts.mjs` 移出 §1.2 才发生的（见 §三 `punky-slim-retire-20261201`）。现行全文件口径见 §四 表（30 件 / 12,900 行）。
> 复算命令：`node scripts/asset-ratio.mjs --json`（口径真源）与
> `Get-ChildItem scripts -Recurse -File | Where-Object { $_.Extension -in '.js','.mjs' -and $_.FullName -notmatch '\\_archive\\|\\out\\' }`（逐件列）。
> 上一版记「26 个 / 8941 行」是**算术累加值与行列表不一致**的旧值（行列表当时只有 24 行），本批已按实测重算并对齐。
> **行数口径**：`\n` 计数 +（末尾无换行时 +1）；`(Get-Content -Encoding UTF8 f).Count` 与其 11/11 文件逐值相同，可作手工复核；
> `split('\n').length` 恒多 1，**不得**作行数（本台账上一版有 20 处恰为 +1 的读数，即该口径残留）。

状态枚举：

| 状态 | 含义 | 改坏了谁会知道 |
|---|---|---|
| `自动化` | 挂在 CI 或 `npm test` 链路上，**每次提交必跑** | CI / `npm test` 红 |
| `有入口·需手动` | `package.json` 有 script，但**没人自动跑** | 不知道，除非有人想起来跑 |
| `test 依赖` | 被 `test/` import 或 spawn | `npm test` 红 |
| `库模块` | 不是入口，被上面几类消费 | 消费者红 |
| `手动·常设` | 不接线，但周期性会用（改架构 / 改 panel 段 / 改规范时） | 不知道 |
| `手动·未接线` | 有设计意图，从未接线，也无明确复跑时机 ⇒ **本目录里此类应逐步清零** | 不知道 |
| `模板` | 不是判据，是「写这类判据时照着改」的起点 | — |

> **这张表的第三列是本台账的重点，不是第二列。** 一个判据的价值取决于「它坏了谁会知道」。
> 全仓真正的 `自动化` 只有 1 个：`evidence-guard.mjs`（挂在 `npm test` 段清单里）；
> **2026-11-27 起**：原 `pretest` 前置保障脚本与其配套的闭包抽取器
> **随 vendor 依赖闭包整链退役**（批 `punky-engine-pure-spec`），详见 §1.5 的退役说明。
> CI（`.github/workflows/ci.yml`）另跑 `gen-root-pkg.mjs --check`，那是根 `package.json` 同步检查，不属于本目录。

### 1.1 自动化与有入口需手动（3 个）

| 脚本 | 行 | 定位 | 触发 | 状态 |
|---|---|---|---|---|
| `evidence-guard.mjs` | 710 | 用例覆盖完整性（目标集 ≡ 完成事件集） | **`npm test` 末尾钩子** | `自动化` |
| `audit/fragility.mjs` | 1716 | 脆点扫描（四族）+ `--selftest` 判别力自证 + `--check` 门（blocking = 未登记的 P1） | `npm run fragility` / `fragility:check` / `fragility:selftest` | `有入口·需手动`（**门已接 CI 独立 step**，本地仍需手跑，见 §5.3） |
| `arch-check.mjs` | 276 | 架构越界门（`.punky/arch.yml` 白名单外新增跨域依赖即拒，棘轮口径） | 手动 | `手动·常设` |

> **2026-12-05 移出一行**：`smoke/host-smoke.mjs`（439 行）原有入口 `npm run smoke:host`，**已按用户裁决「删掉，没有存在必要」随 `scripts/smoke/` 整族删除**（批 `punky-audit-fixes-a-20261205`），故 4 个 → **3 个**。详见 §三 的删除登记行。

> `arch-check.mjs` 例外说明：它是唯一「有完整 fail-closed 设计但**用户裁定不进 CI**」的门——理由是插件结构尚未定型，架构白名单还会大改。改 `lib/` 的跨域依赖后必须手跑一次。

### 1.2 test 依赖（7 个）

| 脚本 | 行 | 定位 | 触发 | 状态 |
|---|---|---|---|---|
| `baseline-snapshot.mjs` | 243 | 测试基线 CLI（`--check` 断言零漂移） | 手动 + test spawn | `test 依赖` |
| `check-spec-accounting.mjs` | 149 | 规格记账门：plan 派下的规格检查在验收里**要么有读数、要么显式记未执行+原因** | `check-spec-accounting.test.js` | `test 依赖` |
| `readings-consistency.mjs` | 665 | runner 与 guard 的用例数恒等式 | 2 个 test | `test 依赖` |
| `replay-verify.mjs` | 228 | 事件重放校验 CLI 薄壳（唯一写盘点，裁决逻辑在纯函数） | `replay-verify.test.js` | `test 依赖` |
| `selfcheck-install.mjs` | 207 | 安装三面**只读**自检 | 2 个 test | `test 依赖` |
| `smoke-install.mjs` | 586 | 安装冒烟 | `install-smoke-contract.test.js` | `test 依赖` |
| `audit/dup-similarity.mjs` | 231 | 测试夹具重复度（同函数名顶层定义两两比函数体） | 2 个 test | `test 依赖` |

### 1.3 库模块（3 个，不是入口，改它们要想清消费者）

> **2026-12-05**：原表 8 行（标题写「7 个」，本就少算 1 行 —— 既有口径漂移，本批按实际行数改成 3）；其中 5 行是 `smoke/` 一族（`smoke/lib/{support,checks-s,checks-x,checks-k}.mjs` + `smoke/isolate.preload.mjs`），**已随 `scripts/smoke/` 整族删除**（用户裁决，批 `punky-audit-fixes-a-20261205`，见 §三）。现存 3 行如下。

| 脚本 | 行 | 定位 | 消费者 | 状态 |
|---|---|---|---|---|
| `baseline-snapshot-core.mjs` | 484 | 测试基线核心（纯函数） | 9 个 test import | `库模块` |
| `lib/source-face.mjs` | 147 | 源件扫描面单点（`lib/**` 哪些算源） | 2 个 test（**原词表计数脚本**的消费者已于 2026-12-01 归档，见 §三 `punky-slim-retire-20261201`） | `库模块` |
| `tool-face-diff.mjs` | 211 | 工具面差异（只读、不写盘、不调 git） | `test/tool-face-ledger.test.js`（`:105` 动态 import + `:125` 子进程探针 ⇒ **真行为消费**）；原静态消费者 `tool-face-audit.mjs` **已归档**（见 §三） | `test 依赖` |

### 1.4 手动工具（4 个）

| 脚本 | 行 | 定位 | 何时跑 | 状态 |
|---|---|---|---|---|
| `asset-ratio.mjs` | 113 | **判据资产 vs 生产资产的非阻断读数**（只报数，不设阈值、不阻断、不落盘） | 想看「这仓有多少代码在检查另外多少代码」时；趋势观察用 | `手动·常设` |
| `assemble-panel.mjs` | 126 | 把 `lib/panel/*.js` 19 段拼装成 `lib/client.js` bundle | **改任何 panel 段之后必须跑**（`panel-render.test.js` 的 T-S1 断言段↔bundle 逐字节一致） | `手动·常设` |
| `speclang-validate.mjs` | 166 | SpecLang 机械校验器的 **node 薄壳**（定位 rb 原件、找 ruby、透传参数与退出码；**薄壳不是第二校验器**） | 校验 SpecLang 规范文件时 | `手动·常设` |
| `id-anchor-count.mjs` | 177 | id 锚定计数**模板**（整行锚定 `^\s*- id: <id>\s*$`，**禁子串匹配**——前缀同族 id 会假阳） | 需要数某 id 在名单里出现几次时，照此改 | `模板` |

### 1.5 宿主依赖闭包（已整链退役 · 2026-11-27）

> **状态：本节原列的 2 个脚本已删除**（批 `punky-engine-pure-spec` · lane `e2-retire`）。
> 退役对象：原 `npm test` 的 `pretest` 前置保障脚本、原闭包判据 + 抽取器（两个 `dev/` 脚本），
> 连同 `vendor/` 闭包目录、`.gitignore` 的闭包条目、`package.json` 的
> `pretest` 与两个依赖抽取 npm 脚本键、以及测试进程侧的解析钩子 —— 整条链一并删除，**零残留**。
> （逐字文件名与提交回滚锚点见批产物 `exec/e2-retire.md`；本台账刻意不复述文件名，
>   以让「零残留」的机读判据在 `scripts/**` 面成立。）
>
> **为什么能删**：本批把引擎的产出面从「宿主 `ToolDefinition`」改为「纯 spec 数据」
> （`lib/tools/spec.js#toolSpec` 恒等函数），宿主绑定搬到注册时点（`provider-dsh/host-bind.js`）。
> 于是「测试进程必须先装好宿主依赖闭包」这个前提消失：`lib/**` 已零宿主静态 import，裸检出即可
> `import`。测装配/热更行为的用户侧用例（依赖 `apply()` 真装配）**整族退役**（用户裁决 2026-11-27：
> 不引入宿主桩），净损与逐族归属见批产物 `exec/e2-retire.md`。
>
> **替代判据（不丢证据）**：
> · 宿主内在场性 / 注册面完整性 / spec 编译性 / 唤醒通路 —— 由**宿主内自检工具** `suite_selfcheck`
>   （`lib/tools/selfcheck.js`）在真宿主进程内给四类读数 + `exitCode` 契约（0 全 pass / 1 有 fail / 2 有未测量）。
> · 「裸检出可装载」—— 仍由 `dev/check-clean-import.mjs` 判（它不依赖任何钩子，前提故意更严）。
> · 测试进程内**不存在**宿主面（vendor 链已删、且不引入宿主桩）⇒ 测试面**不能**充当 AC-4/AC-5 的证据；
>   那两项读数只能在真宿主会话内直调 `suite_selfcheck` 取得。

---

## 二、新增脚本的准入规则（防回流）

本台账是为了防止 2026-11-16 归档的那 12 个重演。新增脚本提交前自查三条：

1. **写不出「何时跑」就不要提交。** 台账表里的「触发 / 何时跑」列写不出来，说明它还没有明确使命——先放进 `_archive/<批次>/`，等真要用再移回来。
2. **一次性工具直接进 `_archive/`，不进 `scripts/`。** 判据：它的产出是一次性的（一份报告、一份清单），跑完就没有下一次。
3. **新增后必须在本台账登记一行。** 未登记的在役脚本 = 下一份技术债。

配套口径：**判据资产比例的非阻断读数**见 `scripts/asset-ratio.mjs`（只报数，不设阈值、不阻断）。

> **发布面口径**：归档目录**不入发布包**，仅存于仓库（`package.json` 的 `files` 含 `!scripts/_archive`，根 `package.json` 由 `scripts/gen-root-pkg.mjs` 再生成同步）⇒ 装包后 `scripts/` 下**没有** `_archive/`；追回旧件走 `git show <sha>~1:<原路径>`。

---

## 三、已归档

| 批次 | 文件 | 行 | 说明 |
|---|---|---|---|
| `scripts-cleanup-20261115` | 10 | 2055 | 冗余同步脚本 + 一次性探针 |
| `scripts-cleanup-20261116` | 12 | 2356 | `scripts/audit/` 零入口审计工具链 + 自述一次性工具 |
| `scripts-cleanup-20261116b` | 2 | 739 | **判据可信度台账清理批**：`neighbor-scan.mjs`（无可复跑时机、与 baseline 棘轮疑似重叠）+ `tool-face-audit.mjs`（自述无复跑时机、零消费方）。依据 `docs/criteria-ledger.md` B2/D5 + 用户 2026-11-16 裁决 |
| `punky-criteria-trim-20261201` | 1 | 139 | `dev/probe-writegate-assembly.mjs`（`AC-WC-14` 装配态探针）**已归档** → `_archive/punky-criteria-trim-20261201/`。理由：**零接线**（八消费面全零命中：无 `npm` script / 无 test 引用 / 无文档入口 / **本台账从未登记过它**）＋ 判据面已由 `test/governance-assembly-mount.test.js` 的 `AC-WC-6/AC-WC-7 disabled 档`（随 `npm test` 自动跑、带唯一变量对照组）承接 ⇒ 保留只增维护面。归档件 README 载明替代判据与复跑命令 |
| `punky-slim-retire-20261201` | 1 | 266 | `check-vocab-counts.mjs`（词表计数两侧**运行期**核算）**已归档** → `_archive/punky-slim-retire-20261201/`。理由：2026-12-01 · P-09：72 条 `kind:'gate'` 词条与 `gateCodeKnown` 读者同批删除 ⇒ **判据对象消失**，留着只会恒红或恒绿 |
| `punky-audit-fixes-a-20261205` | 6 | 1753 | **宿主级冒烟整族 `scripts/smoke/` 已删（未留 `_archive` 副本）**：`host-smoke.mjs`(439) + `isolate.preload.mjs`(114) + `lib/checks-k.mjs`(229) + `lib/checks-s.mjs`(300) + `lib/checks-x.mjs`(270) + `lib/support.mjs`(401)。理由：**用户 2026-12-05 裁决「删掉，没有存在必要」**——该冒烟 13 项长期 PASS 12 / FAIL 1（`H-02` pre-existing 常红，2026-11-15 裁「不动行为，仅留痕」），无 CI、无 test 依赖、无任何消费方 ⇒ 常红且无人修的判据不构成判据。`package.json` 的 `smoke:host` 入口同批移除；连带面（`test/judging-toolcount.test.js` 三处硬依赖、`fragility-registry.json` 两条登记、`fragility.mjs` 两处样本标签、4 份 `docs/` 与本 README）已同步闭合。**取回路径**：`git show ca61bde:packages/dsh-punky-swarm/scripts/smoke/<件>`（`ca61bde` = 删除前 HEAD） |

---

## 四、当前资产比例（读数由 `scripts/asset-ratio.mjs` 产出）

> **读数锚 `@a3b6551`**（2026-12-05 批 `punky-fakereq-ledger-20261205b` 收尾 **Leader 单点重锚**：5 条 FR 订正里只有两件属 `lib/`（`lib/state/store.js` 注释补齐三条位置纪律 +2 行、`lib/panel/mcp/data-plane-server.js` 注明 reports 不随包分发 +1 行），导出面 35 条降级只删 `export ` 前缀 ⇒ **行数不变** ⇒ `lib/` **203 件不变**、41821→**41824**（净 **+3**）；`test/`、`scripts/` 两面零变化；判据合计 **329 件 / 88780 行不变**、比值 **2.123** 与生产占比 **32.0%** 均持平）。
> **上一锚 `@7a59561`**（2026-12-05 批 `punky-fakereq-verify-d-20261205` **Leader 单点重锚**：8 条遗留假需求小项逐条核实后，只订正 4 条真缺陷的注释/配置文本 —— `lib/state/vocabulary.js` 校验边界标注、`lib/artifact-types.js` 与 `lib/schema.js` 注释锚、`lib/state/vocabulary.json` 两条行号（`.json` 不入本表口径）、`cordis.patch.yml` 退役层残句（`.yml` 不入口径）⇒ `lib/` **件数不变 203**、41811→**41821**（净 **+10**，全部是注释行）；`test/`、`scripts/` 两面**零变化**（306 件 / 77907 行、23 件 / 10873 行）；判据合计 **329 件 / 88780 行不变**、比值 **2.123** 与生产占比 **32.0%** 均持平）。
> **上一锚 `@f181a70`**（2026-12-05 批 `punky-panel-wire-c-20261205` **Leader 单点重锚**：面板接线三个只读端点 —— `lib/panel/panel-model.js` 两纯函数（`assemblyViewOf` / `catalogViewOf`）、`lib/panel/main.js` 只读取件单点与装配节、`lib/panel/gov-config.js` 能力目录两小节、`lib/panel/locales.js` zh/en 各 20 键、`lib/client.js` 由 `scripts/assemble-panel.mjs` 重生成（8 段、段清单未变）、新增 `test/panel-catalog-view.test.js` ⇒ `lib/` **件数不变 203**、41221→**41811**（净 **+590**）；`test/` **305→306 件**、77515→**77907**（净 **+392**，全部新增件）；`scripts/` **零变化**（23 件 / 10873 行）；判据合计 328→**329 件**、88388→**88780**、比值 2.144→**2.123**、生产占比 31.8%→**32.0%**）。
> **上一锚 `@b817891`**（2026-12-05 批 `punky-audit-fixes-b-20261205` **Leader 单点重锚**：本轮三个提交的合计净变化 —— `d136897` 删两条经核实真无消费方的符号、`b15d02b` 试水 20 条导出面降级（13 文件，只删 `export ` 修饰符 ⇒ 行数不变）、`b817891` 三组字面量副本收敛（新增零依赖叶子 `lib/panel/panel-id.js`）⇒ `lib/` **202→203 件**、41198→**41221**（净 **+23**）；`test/` **零变化**（305 件 / 77515 行）；`scripts/` 10616→**10873**（净 **+257**，全部来自 `05d21ac` 的 test-chain 内建 `tests` 段拆相 `scripts/dev/test-chain.mjs`）；合计 88131→**88388**、比值 2.139→**2.144**、生产占比 31.9%→**31.8%**）。
> **上一锚 `@16ee9f1`**（2026-12-05 假需求三档拆除：档 1 撤五处幽灵声称、档 2 拆不可达 `repairUnparseableLock` 与 `unwired` 台账四个落空行锚、档 3 撤 `gateStrength.emptyNoted`/`auditContract` 两个恒空零读点字段 ⇒ `lib/` 件数不变、41196→**41198**（净 +2）；`test/` 77513→**77515**（净 +2，仅 `gate-hardening-red.test.js` 消息文案订正）；`scripts/` 零变化；合计 88129→**88131**、比值 **2.139** 与生产占比 **31.9%** 均持平）。
> **上一锚 `@d3aa1ff`**（2026-12-05 批 `punky-audit-fixes-a-20261205` **Leader 单点重锚**：Q-2 合并毒化修复 `lib/` 净 **+52 行**（件数不变）、Q-6 删 `scripts/smoke/` 整族 **−6 件 / −1753 行** ＋ `fragility.mjs` +6、`test/` **+1 件 / 净 +179 行**（新增 `worktree-merge-stale-mergehead.test.js` 191 行；`judging-toolcount.test.js` 净 −14）⇒ `lib/` 202 件不变、41144→**41196**；`test/` 304→**305**、77335→**77513**；`scripts/` 29→**23**、12363→**10616**；合计 333→**328**、89698→**88129**、比值 2.180→**2.139**、生产占比 31.4%→**31.9%**）。
> **上一锚 `@65099d0`**（2026-12-04 **删团队夹具与技能 frontmatter 检查器**：删 `test/fixture-team-ledger.test.js`（221 行）与 `scripts/check-skill-frontmatter.mjs`（558 行，`npm test` 段表 6→5）；同期并行会话 `f8053ac` 的 handoff 硬化带来 `lib/` +2 件 / +601 行与 `test/` 净增 ⇒ `lib/` 200→**202**、40543→**41144**；`test/` 304 件不变、76991→**77335**；`scripts/` 30→**29**、12921→**12363**；合计 334→**333**、89912→**89698**、比值 2.218→**2.180**、生产占比 31.1%→**31.4%**）。
> **上一锚 `@8968c65`**（2026-12-03 **`F-9` 修**：`lib/core-ports.js` 补只读枚举导出 `listCorePorts()`（`lib/` 净 **+19 行**），并按 `criteria-ledger` §1.6.3 第一行口径建立键集合判据 `test/core-ports-enumerate.test.js` 7 用例（`test/` +1 件 / 净 **+97 行**）⇒ `lib/` 200 件不变、40524→**40543** 行；`test/` 303→**304**、76894→**76991** 行；合计 333→**334**、89815→**89912**、比值 2.216→**2.218**、生产占比仍 **31.1%**；`scripts/` 零变化）。
> **上一锚 `@2d73cb3`**（2026-12-03 **ERR-04 修**：`arch-check` 扫描面补齐 side-effect import / CJS `require` / `.cjs` `.mts` `.cts` 三形态（`scripts/` 净 **+9 行**），并新增 `test/arch-check-scan.test.js` 7 用例（`test/` +1 件 / 净 **+123 行**）⇒ `test/` 302→**303**、76771→**76894** 行、合计 332→**333**、89683→**89815**、比值 2.213→**2.216**、生产占比仍 **31.1%**；`lib/` 零变化）。
> **上一锚 `@41adf29`**（2026-12-03 批 `guidance-v2-and-arch-debt-20261203` **收批重锚**：本 change 对三面的净变化 = `lib/` **净 +53 行**（`workerNameOf` 派生 + 宿主 `name` 传参与撞名重试 + 段位置锚）、`test/` **+1 件 / 净 +111 行**（新增 `worker-name.test.js` 105 行 ＋ 零回归基线文案纠偏）、`scripts/` **净 +12 行**（`arch-check` 空扫描面 fail-closed 守卫 9 行 ＋ 锚改段位置）⇒ `test/` 301→**302**、76660→**76771** 行、合计 331→**332**、89560→**89683**、比值 2.213→**2.213**（持平）、生产占比 **31.1%** 不变）。上一锚 `@8b49a06` 的读数见下行。
> **上一锚 `@8b49a06`**（2026-12-03 批 `punky-retire-tests-20261203` **收批重锚**：删两件 absence 锁测试 `retired-locks`（624 行 / 10 例）与 `hygiene-comment-literals`（130 行 / 1 例），另 4 件只改叙述与连带引用 ⇒ `test/` 303→**301**、77452→**76660** 行、合计 333→**331**、比值 2.233→**2.213**、生产占比 30.9%→**31.1%**；`lib/`、`scripts/` 两面**零变化**）。上一锚 `@a210d58` 的读数见下两行。
> **上锚 → 本锚差额（可复算，禁凭记忆）**：`git diff --numstat 5da4fa6 e799098 -- lib test scripts` ⇒ `lib/` **+1 件 / 净 +211 行**（`lib/panel/topic-assembly.js` 新增 **224** ＋ `lib/index.js` 净 **−39** ＋ `lib/panel/{api,index,stream,surface}.js` 净 **+18**（0／+5／+1／+12）＋ `lib/hot/config-watch.js` **+7** ＋ `lib/assembly/schema.js` **+2** ＋ `lib/comms/topic.js`→`lib/panel/topic.js` 与 `lib/comms/topic-runtime.js`→`lib/panel/topic-runtime.js` 两件 rename 净 0）；`test/` **净 +394 行**（20 文件改动、**零新增件**）；`scripts/` 面在役 `.js`/`.mjs` **净 0**（本批只改了本 README 与 `scripts/audit/fragility-registry.json` 这两个 `.md`/`.json`，不入本表口径）。
> **`@e799098` → `@06cbc97` 差额（本批收批重锚，可复算）**：`git diff --numstat e799098 06cbc97 -- lib test scripts` ⇒ `lib/` **净 0**（`+0/−0` —— 本批产品代码零改动，即批级门 G-1）；`test/` **净 +500 行**（`+557/−57`，7 个文件全为判据面：`deps-direction` +204、`assembly-schema` +129/−50、`topic-wiring` +107/−1、`retired-locks` +75、`acceptance-waiver-event` +32/−2、`vocabulary` +7/−3、`accept-pack2-vocabulary` +3/−1；**零新增件**，与 `npm test` 用例 `2545→2558`（+13）逐条归因相符）；`scripts/` 面在役 `.js`/`.mjs` **净 0**（本批只改本 README 这个 `.md`，按下方口径不入本表）。
> 复算：`node scripts/asset-ratio.mjs --json`（口径：排除 `_archive` / `out` / `node_modules`，行数按 `\n` 计数 + 末尾无换行时 +1）。
> ⚠ **该锚值不再随文档改动漂移**：`asset-ratio` 只收 `lib/**/*.js` 与 `test/`、`scripts/` 下的 `.js`/`.mjs`，**`.md` / `.json` 不计入** ⇒ 改 `scripts/README.md`、`docs/**`、`reports/**` 都不会推动本表数字。

| 面 | 文件 | 行数 | 相对 `lib/` |
|---|---|---|---|
| `lib/`（生产，`lib/**/*.js`） | **203** | **41824** | 1.000 |
| `test/`（判据，含 helper） | **306**（与上锚同：`panel-catalog-view.test.js` 是 @`f181a70` 的新增件，本锚零变化） | **77907** | 1.863 |
| `scripts/`（判据工具链，在役） | **23** | **10873** | 0.260 |
| 判据合计 | **329** | **88780** | **2.123** |
| 生产占全仓代码 | — | — | **32.0%** |

> **`@65099d0` → `@d3aa1ff` 差额（Leader 单点重锚，可复算）**：`git diff --numstat ca61bde d3aa1ff -- lib test scripts` ⇒ `lib/` **净 +52 行、件数 0 变**（7 件：`lane-worktree-ops.js` +41/−8（Q-2 合并毒化修复）、6 处注释件 `acceptance-coverage.js` +6/−3、`owns.js` +7/−3、`settle-output.js` +6/−3、`vocabulary.js` +4/−1、`handoff-assert-guard.js` +5/−2、`wave-plan.js` +4/−1）；`test/` **净 +179 行 / +1 件**（`worktree-merge-stale-mergehead.test.js` +191 新增、`judging-toolcount.test.js` +47/−61（`j1-3` 整例随 `scripts/smoke` 删除而移除，用例内留痕「因用户 2026-12-05 裁决而移除，非为绿而绿」）、`capabilities-contract.test.js` +2/−1）；`scripts/` **净 −1747 行 / −6 件**（`smoke/` 整族 −1753 ＋ `audit/fragility.mjs` 两处样本标签补「已删 provenance」注释 +6）。
> **本节 5 行为 Leader 在批 `punky-audit-fixes-a-20261205` 全部 lane 合并后以最终 HEAD 单点复算的锚值**（承下方并行 lane 例外 R-4）：锚点 = `@d3aa1ff`，复算命令 = `node scripts/asset-ratio.mjs --json`（cwd = `packages/dsh-punky-swarm`）。此前的临时读数（`scripts/` 29→23、`lib/` +33 行、`test/` +1 件 / +177 行）已由本锚取代，**勿再引用**。

**准入纪律（2026-12-02 批新增，与上面的锚点同源）**：**改 `lib/**` 或 `test/**`（新增 / 删除 / 移动文件，或使任一面行数变化）后，必须重跑 `node scripts/asset-ratio.mjs --json` 并重锚本表**（更新锚点 commit ＋ 上面 5 行读数）；未重锚即提交，本表立刻过时，并与 `docs/criteria-ledger.md` 的引用形成新的互斥读数（BL-2 的成因就是这个）。
> ⚠ **并行 lane 期的例外（单点重锚，2026-12-02 批 `punky-audit-fix-20261202` R-4）**：同一批内若有多条 lane 并行改 `test/**`，**重锚只做一次** —— 由 **Leader 在全部 lane 合并后**以最终 HEAD 复算并重锚本表。**中途工作树的 `asset-ratio` 读数会暂时高于表值，那不是表错**，lane worker 不得据此各自重锚（多头重锚 = 造回第二份读数源）。核表时请按表锚对应的提交树比对（`git worktree add <tmp> <锚点commit>` 后在该树跑脚本），不要在混合了在途改动的工作树上比。

口径注记：`lib/` 的 41824 行含 **76** 行冻结头（19 个弃用面文件 × **4** 行，@`e799098` 实核见下）——**是注释不是逻辑**。
（上一版记「95 行 = 19 × 5」，实核为每文件 4 行 ⇒ 76 行；命令：对 19 个 `lib/**/*.js` 定位于 `【已弃用面 · 冻结中】` 并数紧随的连续 `//` 行。）

**演化石（各时点值，均保留各自的锚，不可与上表现值混算）**： → **30 / 12900 / 2.233**（2026-12-02 批 `punky-debt-fix-20261202` @`a210d58`：`scripts/` 面仍**一件未动**、`lib/` 净 0，比值再升全部来自 `test/` 新增 `test/helpers/patch-config.mjs` +1 件 / +69 行 —— 仍是**分母不动、分子涨**）。
`scripts/` 37 文件 11140 行 / 判据 **2.443**（归档前） → 26 / 8908 / **2.348**（2026-11-16 首批清理，@`f47e843`）→ 24 / 8171 / **2.328**（B2+D5 归档，@`7e9d494`）→ 31 / 13130 / 2.154（@`e5beb63`）→ 31 / 13146 / 2.149（@`766042a`）→ 31 / 13039 / 2.224（@`5da4fa6`，2026-12-01 三批瘦身 + 技能收敛后重算）→ **30 / 12900 / 2.220**（@ 本批 `punky-criteria-trim-20261201`，归档 `dev/probe-writegate-assembly.mjs` 139 行）→ **30 / 12900 / 2.218**（@`e799098`，2026-12-02 本批 `punky-audit-fix-20261202` 重锚：`scripts/` 面**一件未动**，比值变化全部来自 `lib/` +211 行与 `test/` +394 行 —— **不是 scripts 变了**）→ **30 / 12900 / 2.231**（@`06cbc97`，同批**收批重锚**：`scripts/` 面仍**一件未动**，`lib/` 净 0，比值再升全部来自 `test/` 净 +500 行 —— 仍是**分母不动、分子涨**，且本批是**加判据**不是加测试冗余）。
`lib/` 侧：194 / 35522（@`f47e843`） → 194 / 35500（@`7e9d494`） → 210 / 40899（@`e5beb63`） → 211 / 41140（@`766042a`） → **199 / 40260**（@`5da4fa6`，−12 文件 / −880 行：`archive`/`discovery×3`/`radius`/`denial`/`receipt`/`contract`/`liveness`/`audit-blind-review`/`types/contracts`/`gates/cx` 退役，新增 `gates/artifact-read.js`）→ **200 / 40471**（@`e799098`，+1 件 = 新增 `lib/panel/topic-assembly.js`；+211 行为 `topic.js` / `topic-runtime.js` 迁入 `lib/panel/` 同批的净增）。
> ⚠ **判据比反而升高（2.149 → 2.224）**：本批削的是分母（生产 −880 行），分子只减 107 行（`scripts` −107、`test` 净 **+1,211**，来自 `retired-locks.test.js` 等防回生锁）。**行数瘦身成功不等于判据比改善**——判据精简是独立一批（用户裁 P-05）。

**本表是唯一读数真源**；其它文档引用本仓规模时须与本表一致，口径不得改宽（改宽即等于换了一把尺子）。
⚠ 与「§一 台账 23 件」的差额不是错误：台账只逐件登记有入口/库模块/手动工具的脚本，§四 是 `asset-ratio.mjs` 的全文件口径（30 件），两者**不可混算**。

> **历史归属（`@766042a` 那一批，保留作证据，已不是本表现值的锚）**：该批定稿后复算 `git status --porcelain` 对本批改动集为 0 行（工作树另有一个未跟踪文件
> `reports/laneid-slash-defect-20261129.md`，属**另一会话** `session-05cae8b7` 的批次 `poster-skills-20261129`，非该批产物，故未提交）。
> 该提交已含该批全部代码改动（`lib/guard/assembly-state.js`、`test/governance-assembly-mount.test.js`、两个脚本的护栏注释 +16 行）。
> 其后仅有文档改动，而 `asset-ratio` 不计 `.md` ⇒ 该批上表数字在后续文档提交下**仍成立**，无须再冻结。
> **本批（`@e799098`，2026-12-02）**：上表已按实测重锚到本批 HEAD；本批是**纯文档修复批**（`scripts/README.md`、`docs/**`、`reports/**` 有改动，`lib/**` / `test/**` 零改动），而 `asset-ratio` 不计 `.md`/`.json` ⇒ **改文档不会推动上表数字**。需要重锚的唯一情形见上方「准入纪律」。

---

## 五、fragility 门化（2026-11-16 完成 · 原「已知红」已清零）

> 本节 5.1–5.2 保留的是**修复前的原状记录**（作为「判据假活」的实例证据）；修复动作与现状见 **5.3**。

### 5.1 原状（修复前）：`fragility:selftest` 红 —— 预存在，非归档动作造成

**读数**（可重跑）：

```
cd packages/dsh-punky-swarm && npm run fragility:selftest      # ⇒ exit=1
  正样本 12/13 · 负样本 5/5 · 干扰项 7/7
  按族：F-path 3/3 · F-line 2/3 · F-list 3/3 · F-count 3/3 · F-count-prose 1/1
  FAIL SP-5: 期望 severity=P3，实测=P2；期望 status=at-risk，实测=stale-out-of-range
```

**对照组**（证明与 2026-11-16 归档动作无关）：在 `HEAD` = `08d23fb` 的干净 worktree 上跑同一命令，得到**完全相同**的读数与 exit=1。

**根因**：`SP-5` 样本的内联文本是（**修复前**原文；样本本身已于 2026-11-16 换成 `lib/engine/dispatch.js:78`，见 §5.3 步 4 与 `scripts/audit/fragility.mjs` 的 `SP-5` 项）
⇒ **下方代码块内那条 `1333-1335` 的 `lib/engine/dispatch.js` 引用是「修复前原状」的历史锚（该文件现 **79** 行、行号已越界），逐字保留以与 `SP-5` 样本同文，不是活引用、勿据此回查**：

```
//   **不是**失败也不是成功；上层（`lib/engine/dispatch.js:1333-1335`）据此**不写 member.dispatch**
```

F-line 判据会把这个 `路径:NNN` 解析成对**真实文件**的引用。而 `lib/engine/dispatch.js` 现在是一个 **79 行的派发面门面（barrel）**——实现已拆到 6 个模块，对外导出面保持 40 名不变。于是 `1333-1335` 从「at-risk（余量小）」恶化成「stale-out-of-range（越界）」，自测按预置期望判红。

> **行数口径订正（2026-11-29 批 `punky-fix-ag-20261129`）**：上一版记「**80 行**」。唯一口径（`\n` 计数 + 末尾无换行时 +1）下是 **79**；
> 80 是 `split('\n').length` 口径（= 唯一口径 + 1）。命令：`(Get-Content -Encoding UTF8 lib/engine/dispatch.js).Count` ⇒ **79**（@`e5beb63`）。

**这不是样本过期，是样本忠实反映了真实世界已恶化。** 同类陈旧行号引用（修复前）仓内共 **8 处**，全部指向 79 行文件的不存在行号：

| 位置（修复前原状） | 引用 | 状态 | **符号锚 / 现状落点（@e5beb63 实核）** |
|---|---|---|---|
| `test/ac16-push-unconfirmed.test.js:8` | `dispatch.js:1333-1335` | 越界 | 已改符号名：`lib/engine/dispatch-core.js` 的 `PUSH_UNCONFIRMED` 分支（`lib/engine/dispatch-core.js` 内 `pushed.errorCode === 'PUSH_UNCONFIRMED'`） |
| `test/ac16-push-unconfirmed.test.js:20` | `dispatch.js:1294` | 越界 | 已改叙述：`lib/engine/dispatch.js` 的 lane 绑定读取 `bindingMap instanceof Map ? bindingMap.get(lane) : null`；符号 `laneBindingOf()`（定义点 `lib/engine/dispatch-bind.js`，经 `lib/engine/dispatch.js` barrel 再导出） |
| `test/ac16-push-unconfirmed.test.js:23` | `dispatch.js:1186` | 越界 | 已改符号名：`lib/engine/dispatch-core.js` 的 `mode:'degraded'` 分支 |
| `test/dispatch-form-pairing.test.js:138` | `dispatch.js:1148`（canNarrow） | 越界 | 该注释已不存在；现落点为 `agentPreset: PRESET` + `presetCoverage` 夹具，收窄判据在 `lib/provider-dsh/agent.js` 的 `canNarrow()` |
| `test/f1-dispatch-activation-gate.test.js:121` | `dispatch.js:1148`（canNarrow） | 越界 | 已改符号名：`lib/provider-dsh/agent.js` 的 `canNarrow()` |
| `test/f1-dispatch-activation-gate.test.js:252` | `dispatch.js:948-960`（探针簇） | 越界 | **保留为历史陈述**（「provider 拆分中探针簇整簇删除」），不是活锚 |
| ~~`scripts/smoke/lib/checks-s.mjs:113`~~（**源件已删 2026-12-05**） | `dispatch.js:1234` / `:1240` | 越界 | 已改符号名：`lib/engine/dispatch-core.js` 的 `rejectedOf()`（作用域内定义，返回 `mode:'rejected'`）。**行位已不可复跑**：该文件随 `scripts/smoke/` 整族删除（用户 2026-12-05 裁决），本行仅作历史记录 |
| ~~`scripts/smoke/host-smoke.mjs:232`~~（**源件已删 2026-12-05**） | `dispatch.js:1075` / `:1085` | 越界 | 该注释已不存在；现该行是 `process.exitCode = 1;`（部署面回落分支）。**行位已不可复跑**：同上，源件已删 |

> **现状读数（@e5beb63，可重跑）**：代码面（`lib/` `test/` `scripts/` 的 `.js`/`.mjs`）遗留 `dispatch.js:NNN` 形式共 **3 处**，
> 且**无一处是陈旧活锚**：`scripts/audit/fragility.mjs` 的 `SP-5` 样本文本（`:78`，在界内、是**有效引用**）+ 同文件上方一行修复留痕注释 +
> `test/f1-dispatch-activation-gate.test.js` 的历史陈述。命令：
> `Get-ChildItem lib,test,scripts -Recurse -File -Include *.js,*.mjs | Select-String -Pattern 'dispatch\.js:\d+'` ⇒ **3 行**。
> ⇒ 「8 处陈旧行号引用」是**已闭合**的历史缺陷（`819c91b` 起按下方 B 方案改符号名），本表保留原状是**证据**，不是欠账。

**为什么一直没人发现**：`fragility` 有 npm script 入口（`npm run fragility`），但**不在 CI、不在 `npm test` 链路** ⇒ 改坏了没人知道。这正是本台账第三列要回答的问题。

**修法候选**（需裁决，勿擅自动手；**已按 B 落地**，见 §5.3 步 4）：
- **A**：把 8 处注释改成指向拆分后模块的真实位置（需逐处核实逻辑落点）。⚠ **订正**：原写「`canNarrow` 等符号在 `lib/engine/` 下已搜不到」——**不成立**。
  `canNarrow` 的**调用点**在 `lib/engine/dispatch-core.js`（`agentPort.canNarrow({...})` 的守卫处），**定义点**在 `lib/provider-dsh/agent.js`（`canNarrow(ask = {})`）。
  复算：`Get-ChildItem lib -Recurse -File -Filter *.js | Select-String -Pattern 'canNarrow'` ⇒ 两处均命中。
- **B**：把 8 处引用改成不带行号的符号名引用（如 `lib/engine/dispatch-core.js` 的 `rejectedOf()`），永久免于漂移
- **C**：把 `SP-5` 样本改成不依赖真实文件行数的合成目标（改判据本身，治本但需重新设计 F-line 自测）

推荐 **B**：行号引用是天然易腐的，符号名引用抗漂移；A 只是把下一次腐化推迟。

### 5.2 原状（修复前）：`--check` 也红，但没人知道

`fragility` 是完整的「报告 + 门 + 登记豁免」三件套：默认模式 exit 0（纯报告），`--check` / `--strict-all` 才可能 exit 1，`blocking = unregisteredOf(hits, new Set(['P1']))`。**但 `package.json` 里只有 `fragility` 与 `fragility:selftest`，没有 `fragility:check`** ⇒ 门能力建好、从未启用。

修复前实测 `--check` **exit 1**，blocking = **80 条未登记 P1**：F-path 60 / F-line 17 / F-count 3。

### 5.3 修复动作与现状

| 步 | 动作 | 效果 |
|---|---|---|
| 1 | 批量登记 live P1 的 F-path（60）与 F-count（3），reason `authoritative-source` / `behavior-count`，**每条带 note** | blocking 80 → 17 |
| 2 | 修 17 条 F-line 真债：`lib/*.ts` 引用改指现存 `.js` 并**去掉行号**（`.ts` 已随批 B1「取消 TS 双载体」整体删除）；2 处 `docs/**` 引用改叙述（该目录不入库）；1 处 `team-asset.js` 已删 → 改指 `flows.js` | blocking 17 → **0** |
| 3 | `SCAN_SKIP_DIRS` 加 `_archive`（归档面按定义不维护，其 6 条 P1 曾使门恒红；口径与 `asset-ratio.mjs` 一致） | 报告面 352 → 312 |
| 4 | SP-5 自测样本换成真实有效引用；8 处 `dispatch.js` 行号引用改为符号名引用（其中 2 处目标代码已消失→改历史陈述，1 处本就是历史陈述→不动） | selftest 12/13 → **13/13** |

**现状（可重跑）**：

```
node scripts/audit/fragility.mjs --check      # ⇒ exit 0
node scripts/audit/fragility.mjs --selftest   # ⇒ 正样本 13/13，全绿
                                             # stale-missing 命中：0 条（原 17）
```

2026-11-24 追加的三条复跑命令（`punky-fragility-hardening-20261124`）：

```
node scripts/audit/fragility.mjs --json        # ⇒ total 310 / registered 90 / unregistered 220（含 registry 面）
node scripts/audit/fragility.mjs --strict-all  # ⇒ exit 1（P2/P3 也阻断；文案已与退出码同源）
npm test                                       # ⇒ 含根 package.json 派生副本一致性一条腿（test/root-pkg-derived-sync.test.js）
```

**接线（2026-11-16 用户裁决 = 接 CI 独立 step）**：`.github/workflows/ci.yml` 的
`Check comment debt (fragility --check)` 一步，位于 `Run tests` **之前**（纯 node 只读扫描、约 3 秒、
不依赖 node_modules ⇒ 早失败可省掉后面的全量测试）。**不挂 `npm test`**：本地跑测试不必为注释债多等几秒，
PR/push 时拦一次足够。本地仍需手跑 `npm run fragility:check` 的场景：大批量改注释引用之后。

### 5.4 registry 的维护口径（重要 · 2026-11-16 已改匹配键）

registry 现 **41 条**（原 76 条按新键去重后；2026-11-23 追加 `test/identity-index.test.js#F-path` 一条；2026-11-28 按 `file#family` 零命中核查移除 4 条腐化登记：`test/merge-agent.test.js` 的 F-count、`test/capabilities-contract.test.js` 的 F-path、`test/preflight-packet.test.js` 的 F-path、`test/session-fallback.test.js` 的 F-path）。

**匹配键已从 `file#hitSha8` 改为 `file#family`**（用户 2026-11-16 裁决）。原判据是「按被引用行的内容 sha8 登记」⇒ **那一行注释一改，登记自动失效**，本批实测踩过一次（`test/auditlog-mount.test.js#14067c44` 因内容变化失效，其 P1 重新计入 blocking）。改键后：

- **登记粒度**从「单个命中」放宽到「某文件的某一族」⇒ 改注释不再让登记失效；
- `hitSha8` **降级为记录位**（仍存，供追溯「当初是哪一行登记的」），并新增 `sha8Drifted` 标记「这行内容变过但登记仍有效」；
- 同一 `file#family` 出现多条登记 ⇒ 打 `registryConflict` 并取第一条（**不静默、不合并 reason**）。出现该告警须人工处理。

**四口径区分（2026-11-24 · `punky-fragility-hardening-20261124`；2026-11-28 补第四桶）**：registry 的异常是四个**语义不同**的桶，
human 面各一条 `WARN:`、json 面各占一个字段。读者据此判断「是我登记错了」还是「我根本没登记」：

| 口径 | human 面 | json 面 | 语义 | 是否影响退出码 |
|---|---|---|---|---|
| `invalid`（结构残缺） | `WARN: N 条登记条目无效（结构不全，未生效、未豁免任何命中）：` ＋ 逐条 `entries[i] … 缺 …` | `registry.invalid[]` / `registry.invalidCount` | 条目**没生效**：缺 `file` / 缺 `hitSha8` / 缺 `family`（且无 `id`；**`family` 为纯空白也按缺处理**，2026-11-25 起）/ 条目为 `null`。命中照旧算未登记 | 否（但命中所属 P1 会因「未登记」而红） |
| `incomplete`（已生效但不合规） | `WARN: N 条登记缺 reason/note（无 note 的登记视为无效）` | 命中对象上的 `registered` 非空 ＋ `registryWarning: incomplete` | 条目**已生效**（命中被豁免），但 `note` 缺失或 `reason` 不在闭集内 | 否 |
| `conflict`（同键多条） | `WARN: N 条 registryConflict（同 file#family 多条登记，取第一条；被丢弃的须人工合并或删除）：<键>` | `registry.conflicts` / `registry.conflictKeys` | 同 `file#family` 登记了多次，按既定语义取**第一条**，其余被丢弃 | 否 |
| `unreadable` / `unparseable`（读不到 / 解析不了） | stderr 四行 `REGISTRY_UNREADABLE …` | **stdout 为空**（`--json` 与 `--print-registry-candidates` 均不出体） | 账本一条也读不到 ⇒ **不可归因** | **是（exit 2）** |

> **空 stdout 是刻意的**（2026-11-28 · `punky-assess-followup-20261128` 的 AG-4）：降级体会让 consumer 的
> `parsed.hits ?? []` 读成「零命中」（静默绿）。坏表下 `--json` / `--print-registry-candidates` 一律
> exit 2 且 stdout 0 字符；`registry` 文件**不存在**仍是合法空表（exit 0、`registry.present=false`）。

**两类 WARN 不可混读**：`invalid` 的条目**一次也没有**成为豁免（诊断面与豁免面物理分离，无效条目永不进
按 `file#family` 建的豁免表）；`incomplete` 的条目则是**已经生效**的。实测对照（2026-11-24，夹具走
`--registry <临时表>`，仓内零写入）：把 `scripts/audit/fragility.mjs#F-path` 那条的 `hitSha8` 删掉 ⇒
`registered 90 → 87`、未登记 P1 `0 → 3`、`--check` exit 1，同时 human 面出现「1 条登记条目无效」并点名
`entries[7]`，json 面 `registry.invalidCount = 1`、`invalid[0].missing = ["hitSha8"]`；而把同一条的 `note`
删掉 ⇒ `registered` 仍 90、exit 仍 0、WARN 走 `incomplete` 那条。差出的 3 条是**一条登记覆盖的 3 条 P1 命中**，
不是 3 条登记条目。

json 面顶层现有 9 个键：`schemaVersion` / `root` / `head` / `families` / `summary` / `hits` / `stats` /
`registry` / `durationMs`。`registry` 块为
`{present, entriesCount, expired, conflicts, conflictKeys, invalid, invalidCount}`；`SCHEMA_VERSION` **保持 1**
（本轮未改任何字段的**语义**、只改了一个计数字段的**名字**，故不产生新 schema 版本；该改名的兼容性判定见下）。

> **计数字段名 = `entriesCount`（2026-11-25 改名，原名 `entries`）**：`--json` 这一面此键装的是**条数**，
> 而 `--print-registry-candidates` 输出的是 registry **骨架文件**、其顶层 `entries` 是**数组**。同名异型对
> 读两面的机器是陷阱（同一把键取到两种类型），故报告面改名。注意这**不是**纯追加式兼容 —— 它对曾读
> `registry.entries` 的外部消费者是破坏性改名；能改的依据是实机 grep 证仓内零消费者（`registry.entries`
> 排除本脚本后 exit 1）。若日后要对外承诺该 JSON，须按破坏性变更另行评估。

维护要点：
- 改动了被登记的行 ⇒ **不再需要**重登记（键已放宽）；但新增同族命中会自动被已有登记覆盖，须确认那条豁免对新增命中是否仍成立。
- 每条必须有 `note`（无 note 的登记被工具视为无效并打 `registryWarning: incomplete`）。
- `review` 字段本批统一填 `2027-02-16`（3 个月后复查）。

### 5.5 已归档 / 已删除脚本的悬空引用核定（2026-11-16）

核实范围：`scripts-cleanup-20261115` 归档 10 个 + `scripts-cleanup-20261116` 归档 12 个 + 更早**整体删除** 3 个（`build-sync-guard` / `audit-dead-code` / `copy-ts-built`），全仓 45 处命中。

| 面 | 处数 | 处置 |
|---|---|---|
| 注入面 `cordis.patch.yml` + 镜像面 `agent.cordis.yml` | 2 | **不改** —— 已明写「`sync-guidance.mjs` 已弃用（手动维护足够）」 |
| 细则面 `references/discipline.md` | 4 | **不改** —— 均已标注「已弃用 / 已废除 / 勿再调用」 |
| 技能面 `skills/software-team/SKILL.md` | 2 | **不改** —— 已标注「弃用并归档至 `scripts/_archive/`」 |
| `docs/` 历史审计报告 | 17 | **不改** —— 原始读数记录，改动即篡改证据 |
| 活代码面 | 20 → 15 | **改 11 处**；余 15 处全部带正确的归档 / 删除标注 |

**活代码面 11 处的三类**：

1. **过时事实（最危险，3 处）**：`lib/state/gates.js` 原写「（本文件与 `gates/**/*.ts` 是手写源，对应 `.js` 由 `tsc` + `copy-ts-built.mjs` 生成）⇒ **只改 `.ts`**（手改 `.js` 会被下一次构建静默回退）」——而 `tsconfig.build.json`、`scripts/copy-ts-built.mjs` 均**不存在**、全包**零 `.ts` 文件** ⇒ 这段话会让人以为 `gates.js` 是产物而**不敢改**。连同 `test/g10-reach-probe.mjs`、`test/governance-toolban.test.js` 同一失效机制共 3 处，已按事实改写。
2. **已归档脚本被当「退出码约定」先例（3 处）**：`check-vocab-counts.mjs` / `smoke/host-smoke.mjs` / `speclang-validate.mjs` 原以 `sync-guidance.mjs`（或连 `pkg-hashes.mjs`）为「`2` = 无法判定」的同档先例 ⇒ 统一改指在役的 `scripts/evidence-guard.mjs`。
3. **历史陈述（5 处）**：`fragility` 边界清单 2 处 + `capabilities-contract.test.js` 2 处 + `wave-plan-checkpoints.test.js` 1 处，语义保留、补「已归档 / 已整体删除」标注。

**清理判据**：不是「零提及」，而是**每处提及都如实说明该文件的现状**。核后端活代码面 15 处全部达标 —— 没有一处指向不存在的文件却不说明。

**配套**：`baselines/test-baseline.json` 重冻（断言 11976 → 11976 **零变化**、tests 2468 → 2468、tautologies 0；仅 `test/` 3 文件行数 ±1）⇒ 证明本轮只动注释、未动任何断言。

### 5.7 提交归属勘误（2026-11-16）

`13e129e`（提交信息为「按实现绑定判据删除 mcp-loopback 相邻端口探测断言」）**除该主题外还包含 §16「成员干预阶梯」的改动**：

- `presets/punky-preset/references/discipline.md` **+85 行**（§16 全文与 §16.1）
- `cordis.patch.yml` 与 `presets/punky-preset/agent.cordis.yml` 各 **+5 行**（纪律条数 30 → 31，§13 的「patch 31 / preset 31」声明已同步）

**成因**：该提交用了 `git add -A`，把当时工作区里**另一个会话的进行中改动**一并纳入，而提交信息未提及。后续提交改为**逐文件 `git add`**。

**处置**（用户 2026-11-16 裁决）：**保持现状、不重写历史**，在此登记真实归属。内容自洽性已核：两侧注入面逐字一致、纪律条数两侧同步、§13 声明已跟。

### 5.8 另一处仍然已知的红

| 项 | 读法 | 状态 |
|---|---|---|
| `H-02`（冒烟） | ~~`npm run smoke:host`~~ → **入口已删（2026-12-05）** | **无对象**：原预存在常红（`apply()` 对缺 guard/panel 行的裸配置告警，用户 2026-11-15 裁「不动行为，仅留痕」）—— 其载体 `scripts/smoke/` 整族已于 2026-12-05 按用户裁决删除（批 `punky-audit-fixes-a-20261205`）⇒ 该项随载体消失而闭合，**不再有可复跑的读法** |
| `mcp-loopback` 相邻端口检查 | （已删除） | **已按「实现方式绑定」判据删除**：原 `test/mcp-loopback.test.js:315` 断言「`port+1..port+9` 全部可 bind」以证「实现未偷迁端口」—— 属用外部探测推断**不可观察的内部尝试历史**，且判法无法区分「实现占了」与「其它并发测试占了」⇒ 全量并行偶发红。用户 2026-11-16 改判「修」，处置 = **删该断言**（不是改成能稳定通过的版本），改由三条**可观察**断言等价覆盖：无 `mcp-port.json` / `settled.port` 不变 / `address` 为 null。baseline 已重冻（asserts −1） |

