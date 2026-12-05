# 判据可信度台账（criteria ledger）

> 建立于 2026-11-16（用户裁决：开线 B）。基线 HEAD `f47e843`，包版本 0.6.2。
> 与 `scripts/README.md` 的分工：**那份管「脚本还在不在用」，这份管「判据还值不值得信」。**
> 两份都要读，但只有这份回答「它坏了谁会知道」和「它断言的东西是不是真的」。

---

## 怎么读这份台账

### 三问各是什么

| 问 | 问的是什么 | 为什么必须问 |
|---|---|---|
| **Q1 有无对照组** | 有没有证据证明**它变红过**（或存在能让它变红的构造） | 没有对照组的判据无法区分「检查通过」与「检查根本没跑」。历史上本仓出现过「判据存在、判定恒真」的形态 |
| **Q2 有没有人在读** | 它红了之后**谁会知道** | 本仓 15 个零入口脚本、8 处陈旧行号引用、`fragility:selftest` 长期红 —— 都不是「没写判据」，是「写了没人看」 |
| **Q3 断言的是不是事实** | 它断言的对象在实现里**确实是这样**吗，还是只断言了「源码文本长得像这样」 | 断言源码文本的判据会在实现正常演进时假红，或反过来让实现被文本锚死 |

### 判定不了时怎么写

**必须写「未核」并给出风险，不许留空、不许写「正常」。** 本台账里「未核」这个词是**有信息量的**：它标出的是「没人真正查过的地方」，而不是「查了没问题的地方」。

### 本台账自身的维护义务

这份台账如果没人维护，会变成第 27 个「存在但没人读」的东西。所以写明：

| 谁会改它 | 什么时候必须改 | 改哪几列 |
|---|---|---|
| 新增/归档 `scripts/` 脚本的人 | 提交前 | 一、1.2~1.4 对应行（与 `scripts/README.md` 台账**同一动作**，两处一起改） |
| 改 `package.json` scripts 或 `.github/workflows/ci.yml` 的人 | 提交前 | 一、1.1 行的「触发」列 + 三、失效条件 |
| 动 `baselines/run-baseline.json` 的人 | 基线重冻时 | 一、1.1 `baseline 棘轮` 行的 Q1 列（重冻是否带 `--reason`） |
| 改 fragility registry 匹配口径的人 | 同批 | 一、1.5 `fragility 登记面` 行 |
| 任何人 | 每季度复查一次「处置」列 | 全表 `review` 位（当前统一 `2027-02-16`） |
| 动「既有断言谓词」或新增**显式前提断言**的人 | 提交前 | 本表**不另立允列** —— 唯一真源是 `reports/assertion-rewrite-allowlist.md`（ND-4 允列 v2：注释/锚文本、等待机制替换、env 复原与清理钩子、标注文字、**显式前提断言**五类 + 准入四条 (a)~(d)）。本行只作**指针**，允许项与准入条件一律以该文件为准，**勿在此复制成第二份真源** |

---

## 一、总表

### 1.1 每次提交必跑（自动化链路 · 改坏了立刻知道）

> 全仓**真正自动化**的判据共 **4 条**：`npm test` 主体、其尾部钩子 `evidence-guard`（这两条本地也跑），
> 以及 CI 的 `gen-root-pkg --check` 与 `fragility --check`（这两条**只在 CI 跑**，本地不自动 ⇒ 见 §三 V-3 的可绕过面）。

| # | 族 | 载体 | 触发 | Q1 有无对照组 | Q2 有没有人在读 | Q3 断言的是不是事实 | 判据类型 | 处置 |
|---|---|---|---|---|---|---|---|---|
| A1 | `npm test` 主体 | `test/*.test.js` **284 文件** @`766042a`（历史 283 @`e5beb63`）；用例四项**只在本文件 §四 的读数块给出**（唯一出处，勿在此另写快照）。历史：`281 文件 / 2542 用例（pass 2537 · fail 0 · skipped 1 · todo 4）@`1a8b736` + 批 `punky-guard-machine-20261128`。**一律复算取命令现值、勿追写快照**；唯一 skip 是 `L5 AC-T5` 设计内未武装 | `npm test` → CI `Run tests` | **部分**：60/273 文件（22.0%）含对照组或变异可达性构造（词面判定，非逐条核实）——⚠ **该比例与分母按 273 文件时计，此后文件数已多轮增长（现树见 E1 行），比例从未重算**。其余文件为「构造输入→断言输出」的直接断言，**没有自证会变红** | `npm test` 红 / CI 红 | 逐条未核（284 文件不可能逐条读）。**已知的假面来自 J 族**（源码文本断言、数量断言），不来自行为断言主体 | 行为断言（主体） | 保留。**不要**为覆盖率好看而给每个用例补「变异自证」——那会把测试量再翻一倍 |
| A2 | `evidence-guard` | `scripts/evidence-guard.mjs` 710 行（`(Get-Content -Encoding UTF8 scripts/evidence-guard.mjs).Count`，@`e5beb63`） | `npm test` **末尾钩子** | **有，且是全仓最强的**：`RED-1`~`RED-4` 反伪造构造、`L3-AC-2b 变①` 空目标集必须 RED、`变⑥` 正负同口径、`对照组：无 env 时结论为 RED`（`test/test-evidence-guard.test.js:375` 的 `runGuard()` 无 env 分支：`plain.ok === false`） | `npm test` 红 | **是**：A/B 两侧均**运行期计算**（`A=273` / `B=273` 实测），不写死期望值；`S1/S2` 自校验 | 覆盖完整性判据 | 保留。这是本仓唯一「判据自身有对照组」的范本，其他判据应照此写 |
| A3 | `baseline 棘轮` | `baselines/run-baseline.json` + `test/test-baseline.test.js` | `npm test` | **有**：`test/baseline-snapshot-cli.test.js` 的 `cli-9 B-13` 用例断言 `RED：用例数低于基线` 这条 stderr（`assert.match(r.stderr, /RED：用例数低于基线/)`），即证明该判据会红；本会话实测过一次真红（删 1 条断言 ⇒ 5 项全红） | `npm test` 红 | **是**：读数由 `baseline-snapshot-core` 现算，非写死 | 数量断言（棘轮，**绑定"禁静默删断言"这一功能**） | 保留。本条是「数量断言**绑定功能**」的合法范例——它绑定的是治理功能本身 |
| A4 | CI `gen-root-pkg --check` | `scripts/gen-root-pkg.mjs` | CI（**本地不跑**） | **有**：漂移时打印前 20 行差异并 exit 1（`ci.yml` 注释原文）；**是否跑过真红**＝未核 | CI 红 | **是**：比对派生层与真源 | 结构断言 | 保留。注意本地可绕过（V-3 可绕过面） |
| A5 | CI `fragility --check` | `scripts/audit/fragility.mjs` 1699 行（`(Get-Content -Encoding UTF8 scripts/audit/fragility.mjs).Count`，@`e5beb63`） | CI（**本地不跑**，需手跑 `npm run fragility:check`） | **有**：`--selftest` 正样本 13/13 · 负样本 5/5 · 干扰项 7/7；2026-11-28 实测 `--check` **退出码 0**（未登记 P1 = 0）—— 原先那 4 条存量 `F-line stale-missing` 已由同批**改造夹具**消除（`test/provider-facade-guard.test.js` 的合成夹具路径改运行期拼接，断言面不减少、`fragility-registry.json` 未动）；⚠ **`exit 0` 不是恒真**：未登记 P1 > 0 时仍 `exit 1`（可达构造 = 新增任一未登记 P1；历史读数「4 条存量 ⇒ exit 1」见批 `punky-r-fixup-20261128` 的 `plan/fixup-spec.md`），**且禁以「批量登记清零」代替改造缺陷**（见 §1.2 B1 行）；「改一条已登记行 ⇒ 旧机制必红、新机制仍绿」的对照仍成立 | CI 红（本地红只有人主动跑） | **是**：blocking = 未登记 P1 命中数，实算 | 结构断言 + 登记豁免 | 保留。⚠ 本地可绕过面见 V-3 |
| A6 | CI 前置（两条，**不是判据**） | `Install dependencies` / `Seed real-home fixture` | CI | — | — | — | 环境前置 | 记录在案，避免被当成「已检查」的条目 |
| A7 | **装配面验证** | 预设加载 / 钩子接线 / 热更后装配正确性 | — | — | — | — | **不在本仓维护** | **明确不维护**（2026-11-28 用户裁决）：该面由 **DSH 插件安装方式**承担检验，插件不再维护此项。本仓只负责「工具能注册 / schema 能编译 / 门码自洽 / 用例全绿」。⚠ **读者勿把本仓「全绿」读作「装配正确」**；`reports/decision-20261127-host-dep-decouple.md` 净损族分解中的装配/热更/钩子族属**有意放弃**，**非欠账**。此条存在的意义就是防误判：入册前本会话曾把该缺口反复报为「必须补的判据真空」 |

> **`baselines/**` 写权边界（BG-15 追记，2026-11-29）**：`baselines/run-baseline.json` 是 **Leader 重冻面（批外动作）**，
> **不在任何 exec lane 写域**。上一版 `AC-11′` 的「改动只落在声明面」允许面**未列该项**（实测 `e5beb63..HEAD` 差集含它）
> ⇒ 属**判据面漏项**，按「漏项 ≠ 施工者越界」处置；若确有 exec lane 需要改它，须在该件 MANIFEST 标 `owner:Leader`。
> 本条只登记边界与读数，不改 A3 行「baseline 棘轮」的任何判定。

### 1.2 有入口·需手动（`package.json` 有 script，但没人自动跑）

| # | 族 | 载体 | 触发 | Q1 | Q2 | Q3 | 类型 | 处置 |
|---|---|---|---|---|---|---|---|---|
| B1 | `fragility` 报告面 | 同 A5 | `npm run fragility` | 同 A5 | **基本没人**：报告面 `未登记 P2/P3 = 204` 条 @ `7e9d494` 树（上一批时点读数；本批新增测试件后现树为 **208**，该数随测试面增长，复算取命令现值），无任何消费方 | 实算 | 结构断言 | **已处置（2026-11-16）**：默认**只展开 P1**（能 blocking 的那档），P2/P3 只给计数，明细改 `--p2p3` 显式索取。实测默认输出 **30+ 行 → 11 行**（`--p2p3` 63 行）。`--check` 语义未动。**没有**采用「批量登记清零」——那会让登记失去意义 |
| B2 | ~~`neighbor-scan`~~ | ~~`scripts/neighbor-scan.mjs` 570 行~~ → **已归档，文件不再在盘** | `npm run quantity:scan` | **未核**：未验证它是否有「能红的构造」 | **没人**：无 CI、无 test 依赖 | 未核 | 数量断言（邻位身份） | **已归档（2026-11-16）** → `_archive/scripts-cleanup-20261116b/`。理由：写不出「何时跑」（`scripts/README.md` §二 准入规则第 1 条）+ 与 A3 baseline 棘轮疑似重叠。`quantity:scan` 入口已从 `package.json` 移除 |
| B3 | ~~`host-smoke`~~ **已删** | ~~`scripts/smoke/host-smoke.mjs` 439 行（@`e5beb63`）~~ —— 整族 6 件 / 1753 行 | ~~`npm run smoke:host`~~（入口同批移除） | — | — | — | 宿主级冒烟 | **已删（2026-12-05）**：**已于 2026-12-05 按用户裁决删除**（原话「删掉，没有存在必要」；批 `punky-audit-fixes-a-20261205` · lane `e3-smoke`）。**理由**：与本台账原诊断一致 —— 「`H-02` 预存在常红且无人修 ⇒ 常红的冒烟等于没有冒烟」这一点成立；一个永远红、无 CI、无 test 依赖、无任何消费方的判据不构成判据，留着只增维护面 |
| B4 | `arch-check` | `scripts/arch-check.mjs` 276 行（同上命令法，@`e5beb63`） | 手动 | **有**：fail-closed 设计（白名单外新增跨域依赖即拒） | **没人**：用户已裁「结构未定型，不进 CI」 | 未核 | 结构断言 | 保留（用户已裁）。但需在台账里承认：**这条判据当前事实上不生效** |
| B5 | ~~`tsc` 类型检查~~ | ~~`npm run check`~~ | — | — | — | **不成立** | 语法解析（冒充类型检查） | **已移除（2026-11-17）**：`package.json` 的 `"check": "tsc -p tsconfig.json"` **已删除**。依据：该门零独有覆盖 —— `checkJs:false` 不检查 .js 类型、`include` 仅 15/194 文件、本地未装 `typescript` ⇒ 跑不起来；而**语法错误本来就会被 `npm test` 在 import 阶段抓到**。`tsconfig.json` 与 devDependency `typescript` 保留但已在文件头**明确标注不接线**，并写明「若真要启用类型门的三步」（`checkJs:true` + 扩 include + 改名 `typecheck`）。详见 `docs/test-spec-compliance.md` §一 V-3 第 1 条 |

### 1.3 test 依赖（被 `test/` import 或 spawn ⇒ `npm test` 红）

| # | 族 | 载体 | Q1 | Q2 | Q3 | 类型 | 处置 |
|---|---|---|---|---|---|---|---|
| C1 | 基线 CLI | `baseline-snapshot.mjs` 243 + `-core.mjs` 470（逐文件 `(Get-Content -Encoding UTF8 <f>).Count`，@`e5beb63`） | 有（见 A3） | `npm test` 红 | 是 | 数量断言 | 保留 |
| C2 | 规格记账门 | `check-spec-accounting.mjs` 149（同上命令法，@`e5beb63`） | 未核 | `npm test` 红 | 是（核对 plan 派下的规格检查是否在验收里有读数或显式记未执行） | 文档检查 | 保留 |
| C3 | 词表计数 | ~~`scripts/check-vocab-counts.mjs` **266** 行（@`766042a`）~~ → **已归档（2026-12-01 · P-09）** → `scripts/_archive/punky-slim-retire-20261201/`，`Test-Path` = `False` | **已归档，判据对象消失**：72 条 `kind:'gate'` 词条与 `gateCodeKnown` 读者同批删除 ⇒ 两侧核算的**对象已不存在**，留着只会恒红或恒绿 | 无人读（登记在册但已不在盘） | **不成立**（无对象可断言，原「两侧运行期核算」的自指特性随之消失） | 自指判据（已退役） | **不再保留**。「不写期望值」的在役范本改指 A2 `evidence-guard`（`scripts/evidence-guard.mjs`，A/B 两侧运行期计算，`Test-Path` = `True`） |
| C4 | 读数一致性 | `scripts/readings-consistency.mjs` **665** 行（`(Get-Content -Encoding UTF8 scripts/readings-consistency.mjs).Count`，@`766042a`） | 未核 | `npm test` 红（2 个 test） | 是（runner 与 guard 的用例数恒等式） | 数量断言 | 保留 |
| C5 | 事件重放校验 | `scripts/replay-verify.mjs` **228** 行（`(Get-Content -Encoding UTF8 scripts/replay-verify.mjs).Count`，@`766042a`） | 未核 | `npm test` 红 | 是（裁决逻辑在纯函数，CLI 是薄壳） | 行为断言 | 保留 |
| C6 | 安装三面自检 | `scripts/selfcheck-install.mjs` **205** 行（`(Get-Content -Encoding UTF8 scripts/selfcheck-install.mjs).Count`，@`766042a`） | **有**：CI 专门 `Seed real-home fixture` 作前置，注释写明「不预置 ⇒ 守卫空转」 | `npm test` 红 | 是 | 结构断言 | 保留。这条的对照组设计值得抄：**为了让守卫非空转而预置前置**，比「无前置就跳过」强 |
| C7 | 安装冒烟 | `smoke-install.mjs` 585 | 未核 | `npm test` 红 | 是 | 行为断言 | 保留 |
| C8 | 夹具重复度 | `audit/dup-similarity.mjs` 231 | 未核 | `npm test` 红（2 个 test） | 是（同函数名顶层定义两两比函数体） | 结构断言 | 保留 |

### 1.4 手动工具（不是判据，是写判据时的工具/尺子）

| # | 族 | 载体 | Q1 | Q2 | Q3 | 类型 | 处置 |
|---|---|---|---|---|---|---|---|
| D1 | 资产比例读数 | `asset-ratio.mjs` 113 | **无，且刻意不设**：不设阈值、不阻断、exit 恒 0 | 本会话用了，历史无记录 | 是（现算） | 读数（非判据） | 保留。**它一旦变成门，就会诱导「为了让读数好看而删测试」**——这条理由写在文件头，别改 |
| D2 | panel 拼装 | `assemble-panel.mjs` 126 | **有**：`panel-render.test.js` 的 T-S1 断言段↔bundle 逐字节一致 | `npm test` 红（经 T-S1） | 是 | 结构断言 | 保留 |
| D3 | SpecLang 薄壳 | `speclang-validate.mjs` 166 | 未核 | 无人自动跑 | 是（薄壳不是第二校验器） | 外部校验器 | 保留 |
| D4 | id 锚定计数模板 | `id-anchor-count.mjs` 177 | 无（是模板，不是判据） | — | 是（整行锚定，禁子串匹配） | 模板 | 保留。**它是「怎么数数才不算数数判据」的写法样例** |
| D5 | ~~工具面止损~~ | ~~`tool-face-audit.mjs` 169~~ → **已归档，文件不再在盘** | 未核 | **没人**：自述「⚠ 无明确复跑时机」 | 未核 | 结构断言 | **已归档（2026-11-16）** → `_archive/scripts-cleanup-20261116b/`。**订正**：原记「连带 `tool-face-diff.mjs` 零消费者」——**错**。`test/tool-face-ledger.test.js:105` 动态 import 它、`:125` 起子进程探针，属**真行为消费** ⇒ 其状态为 `test 依赖`，不待裁。另：归档件内的 `import './tool-face-diff.mjs'` 已成断链（归档件不再可运行，属预期） |

### 1.5 判据类型分族（跨载体，回答「哪种判据最容易失真」）

| # | 族 | 规模（实测） | Q1 | Q2 | Q3 | 处置 |
|---|---|---|---|---|---|---|
| E1 | **行为断言** | `test/` 主体 **284 文件** @`766042a`（= §四 读数块的唯一出处；`(Get-ChildItem test -Recurse -File -Filter *.test.js).Count` ⇒ **284**；历史 283 @`e5beb63`、282 是批 `punky-guard-machine-20261128` 交付树时点、281 是 `@1a8b736`） | **约四分之一**有变异自证（词面判定，非逐条核实；旧记「22.0%」= 60/273 系 273 文件时点且**分子未重算**，按不可复现删数，勿再引用） | `npm test` 红 | **最可信的一类**：断言的是可观察行为 | 保留 |
| E2 | **源码文本断言** | 测试文件读 `lib/` 源码当数据；fragility F-path 命中 **85** 站点 / 已登记 **76**（2026-11-28 在**基准提交 `1a8b736` 树**实测 `node scripts/audit/fragility.mjs`；⚠ 站点数随「新增读源码断言」即时增长，复算一律取命令现值、勿追写快照；旧值「90 站点 / 已登记 80」系 2026-11-16 提交 `04a5733` 整树重扫读数，**非笔误**；原记「**51** 个测试文件」无可复现口径，已按「删数保语义」去掉该数） | fragility `--selftest` 有；存量断言本身无自证 | `npm test` 红 | **风险最高的一类**。判别规则（用户裁决 Q1）：**能写出等价行为断言 ⇒ 属实现绑定，可清或改行为断言；写不出 ⇒ 属架构约束，保留** | 逐条按上述规则清；已清 5 处（`cf639a5`），保留 4 处改写点 |
| E3 | **数量断言** | F-list **47** 站点（登记 4）· F-count **4** 站点（全登记）· 具名期望表多处于 `test/`（2026-11-28 实测，同上命令） | 部分有 | `npm test` 红 | **风险次高**。本仓三次误判均出在此族：全局 `logger.warn` 条数当判据被无关 warn 打穿 / `grep -c` 数数三例实证不可满足 / 注释里的 `GATE_*` 码数量与代码不符 | **不绑定功能的数量断言不建**；已建的列候选 |
| E4 | **文档检查断言** | `test/integration-comfyui-glue.test.js`（文档防漂移）+ `check-spec-accounting` | 未核 | `npm test` 红 | 是（显式设计的防漂移，不是「测文档」） | 保留。**只允许防漂移用途**；「测试件检验文档内容」不在册 |
| E5 | **自指判据** | `check-vocab-counts`（**已归档**，见 §1.3 C3）/ `evidence-guard` 的 A≡B / `panel-render` T-S1 | **有**（E5 在役项全部带自证） | `npm test` 红 | 是（运行期核算，无写死期望） | 保留。这是本仓判据质量的高水位，新判据应对齐 |
| E6 | **fragility 登记面** | `fragility-registry.json`（**不锚精确条数**：随登记增删而变；2026-11-28 当场实测 **41 条** = `F-path` 35 / `F-count` 3 / `F-list` 2 / `F-line` 1，批 `punky-followup-pool-20261128` 删除了 4 条已腐化登记；匹配键 `file#family`） | **有**：`--selftest` 13/13 正 · 5/5 负 · 7/7 干扰 | CI 红 | 是。⚠ **匹配口径已于 2026-11-16 改 `file#family`**（原 `file#hitSha8`）：`hitSha8` 降为记录位 + `sha8Drifted` 标记；同键多条打 `registryConflict` 不静默 | 保留。维护：改被登记行后不必重登记（口径已放宽），但 `registryConflict` 出现时须处理 |

### 1.6 口径订正：锚定形态与被测载体不匹配的两条无牙判据

> **追加节（append-only，2026-12-02）**：来源 = 上游批 `punky-openspec-init-20261202` 的 `audit/gap-list.md:52-57`（`G-3`）。
> 本批 `punky-debt-fix-20261202` / lane `e3-criteria` 落地：两条订正口径 ＋ 可复用探针（§1.6.5）＋ 对照组（§1.6.6）＋ 新纪律 `Q-PP-1`（§1.6.4）＋ followup `FU-NEW-1`（§1.6.1）。
> **1.1~1.5 既有行一字未改**，本节**不重算**任何历史读数 —— 它只订正「这条判据该怎么核」。

**判定原理（一句话）**：判据的锚定前缀必须与被测载体的**真实字形**同形。差一个字符不是「测错了」，是「**永远测不到**」——
恒红者永不可能通过、恒真者永不可能失败，两者都是**零信息量**判据，而它们在台账里长得和「绿」一模一样。

| 方向 | 形态 | 本仓实例 |
|---|---|---|
| **恒红**（永远 `False`） | 锚定前缀在载体上**根本不存在** | `D-F`（`AC-3①`，§1.6.1）、`P-4` / `H-7`（`AC-8②`，§1.6.2） |
| **恒真**（永远 `True`） | 比较的一方恒为 `null` / 空集 | `D-C2`（拿「hash 不变」去断言**不存在的文件**，`null` 比较恒真；已由 `plan/global-baseline.json` 的 `findings.D-C2` 自订正为 `exists=false`） |

#### 1.6.1 `D-F`（= `AC-3①`）端口键比对：锚定 `^\|` 打在 `//` 开头的头注上 ⇒ 恒红

| 项 | 内容 |
|---|---|
| 原判据 | `plan/spec-4blocks.md` 的 `AC-3 层与依赖方向` 段 ①，读 `lib/core-ports.js` |
| 被测载体（AG-05 双写） | `lib/core-ports.js:36-46` 的「**端口键清单（9 个，逐名冻结）**」**头注表**；每行**行首是 `//`**，键名在反引号内 |
| 缺陷机理 | 原字形锚定「行首即竖线」，头注行首是 `//` ⇒ **结构性 0 命中**（不是写得少，是永远读不到） |
| 实测（本批） | `PLAN_GLYPH_COUNT=0` ⇒ `IMPL_COUNT=0` ⇒ `EQUAL=False` **恒成立**：spec 那一侧写什么都不可能绿 |
| 订正字形 | 见下方代码块（`NEW`），可达 |
| 阳性读数（本批复跑） | `FIX_GLYPH_COUNT=9`；键集（字典序）= `batchFeed,config,guard,hooks,httpSurface,panelSurface,presets,store,toolFace` |
| 对照组 | §1.6.6 的 `A1` / `A2` / `A3`（删一行 ⇒ 8；键改名 ⇒ 集合失配；去掉 `//` ⇒ 订正字形 0 / 原字形 9） |
| 状态标注 | **✅ 已收口**（2026-12-03 `F-9`：补 `listCorePorts()` 后走运行期键集合口径，执行体见下方 `FU-NEW-1` 段） |

```text
# 原字形（plan/spec-4blocks.md AC-3 段 ①；本批实测 0 命中 ⇒ 恒红）
^\|\s*\d+\s*\|\s+`([a-zA-Z]+)`
# 订正字形（本批实测 9/9 命中）
^//\s*\|\s*\d+\s*\|\s*`([a-zA-Z]+)`
# 头注表实形（lib/core-ports.js:38，行首是 `//`）
//   | 1 | `config` | X-1 runtime.json 快照 | `lib/hot/config-watch.js#start`
```

**为什么不能走「`import` 读登记表」（本批实测：结构性不可达）** —— 这是最容易被下一个批重复踩的坑，三读数留证：

```text
CORE_PORTS_EXPORTS      = corePort,hasCorePort,registerCorePort,registerCorePorts,unregisterCorePort   # 无枚举器
HAS_REGISTRY_ENUMERATOR = false                                                                        # 无 list/keys/entries/names 类导出
EMPTY_ASSEMBLY_CALL     = PORT_NOT_READY (registered=[])                                               # 空装配一调即抛
```

两条独立理由：① 登记表 `REGISTRY` 是模块私有 `Map`（`lib/core-ports.js` 的 `const REGISTRY = new Map()`），
`corePort(name)` 对未登记键 **fail-closed 抛错**（同文件的 `notReadyError()`）⇒ 外部既拿不到 `Map`、也拿不到「当时的键集合」；
② **读数方向也错**：登记表装的是**运行期已登记**的键（空装配 = `[]`），而 `AC-3①` 要核的是**源码声明的 9 键** —— 两者不是同一份事实。

**followup `FU-NEW-1` → ✅ 已实现（2026-12-03，`F-9`）**：`lib/core-ports.js` 已增只读枚举导出
`listCorePorts()` —— 返回 `[...REGISTRY.keys()]`，空装配返回 `[]`（不抛）、返回**新数组**（调用方改它不影响
`REGISTRY`）、**保持登记序**（不排序：顺序本身是装配序的可观察面）。`AC-3①` 口径随即按 §1.6.3 第一行
改为**运行期键集合断言**，执行体 = `test/core-ports-enumerate.test.js`：
`E-1..E-5` 锚枚举语义（空装配/登记序/摘除/与 `hasCorePort` 一致/只读边界），
`E-6` 锚头注表恰 9 键且键名集合 = 冻结清单，`E-7` 是「**删一行必红**」对照组（选型表第四行要求）。
**残余边界（须知）**：本判据只证「枚举导出与头注表**各自**自洽」，**不证**「装配后 9 键真被登记」——
后者需真实 `apply()` 装配，本仓仍无该执行体。原 followup 的装配侧目标**未达成**，不冒充已修。

#### 1.6.2 `P-4` / `H-7`（= `AC-8②`）本项目段在场：锚定 `^##` 打在块标量缩进行上 ⇒ 恒红

| 项 | 内容 |
|---|---|
| 原判据 | `plan/spec-4blocks.md` 的 `AC-8 零全局污染 + config 实例化 + 写域互斥` 段 ② |
| 被测载体（AG-05 双写） | `openspec/config.yaml:24` 的 `context: \|` **块标量**；段标题在 `:35`，实形 = **2 空格缩进** ＋ `## 本项目｜punky-swarm 引擎仓实况（…）`。副锚 = `:21` 的顶层键 `schema: sdflow-spec-driven` |
| 缺陷机理 | 块标量正文**必须**缩进 ⇒ 段标题**不可能**顶格 ⇒ 锚定 `^##` 结构性不可达（与「写得少」无关） |
| 实测（本批） | 原字形 `^## 本项目` = **0**；放开缩进 `^\s*## 本项目` = **1**；无锚点 `## 本项目` = **1** |
| 订正口径（**首选 · 结构化**） | `YAML.parse(openspec/config.yaml)` 读**解析值**：`doc.schema === 'sdflow-spec-driven'` ∧ `doc.context` 内 `## 本项目` 段计数 = 1 ∧ `doc.context` 内 `punky-edu` = 0 |
| 阳性读数（本批复跑） | `B0_SCHEMA=sdflow-spec-driven`；`B0_SECTION_COUNT=1`；`B0_PUNKY_EDU=0`（`doc.context` 是 `string`，长 1909） |
| 过渡态备选（只改字形、不起 node） | `^\s*## 本项目` —— 可达，但**只防缩进、防不住「标题被挪到块标量之外」**（假绿构造 = §1.6.6 `B2`）。**首选仍是解析口径** |
| 依赖前提 | `yaml@2.9.1` 已在 `devDependencies` 且已装（`node_modules/yaml/package.json` 在场）⇒ **零新增依赖**。⚠ 探针**只能**放 `test/`、`scripts/` 或内联命令：`lib/**` 零 import `yaml` 是**发布完整性**硬约束（`yaml` 不在 `dependencies`，而 `files` 含 `scripts`） |
| 对照组 | §1.6.6 的 `B1`~`B4` |

```text
# 原字形（plan/spec-4blocks.md AC-8 段 ②；本批实测 0 命中 ⇒ 恒红）
^## 本项目
# 过渡态字形（只放开缩进；防不住块标量外置，不够）
^\s*## 本项目
# 订正口径（首选）：读解析值，不读行首字形
YAML.parse(config.yaml).context  内含 `## 本项目` 段 ×1  ∧  .schema === 'sdflow-spec-driven'
```

#### 1.6.3 口径选型表（**未来批照抄这张表，不要照抄某个具体正则**）

| 要核什么 | 口径（照抄） | 反例（本仓已发生） |
|---|---|---|
| 登记表 / 键集合，且有**只读枚举导出** | `import()` 读导出对象，断言**键存在性 / 键集合** | 读源码文本数字形 |
| 登记表**无**枚举导出（私有 `Map`，如本批 `core-ports`） | 字形口径 ＋ **必带「缺一行必红」对照组** ＋ 登记 followup 求枚举导出 | 假装 `import` 已经能读到；或写「已修」而无 followup |
| YAML / JSON 的**键与段** | `YAML.parse` / `JSON.parse` 读**解析值**，断言键存在性或解析后子串计数 | 断言行首字形（缩进 / 块标量必破：`AC-8②`） |
| 头注 / 注释里的**可读表**（无结构化面） | 字形口径，锚定**完整行首**（含注释符），并给「删一行必红」对照 | 只锚定 `^\|` / `^##` 这类**跳过了载体前缀**的锚 |
| 运行期事实（行为） | 跑它，断言**可观察输出** | 读实现源码当证据（E2 族） |

#### 1.6.4 新纪律 `Q-PP-1`（阳性前置）—— 治复发，不是治实例

只修上面两条实例不治根：三例的共同成因是**「期望读数」与「判据」出自同一份没跑过的心智模型**。所以立纪律：

> **`Q-PP-1`（阳性前置）**：写验收判据（`AC-*`）或新增任何判据时，「期望读数」**必须**先由一条**已跑出非 0 / 非空读数**的探针产出，再抄进判据。**禁**凭心智模型直接写期望值。

可机检的四条（判断某条 AC 是否满足 `Q-PP-1`，缺一条即视为未满足）：

| # | 要求 | 反例（本仓已发生） |
|---|---|---|
| 1 | 「期望读数」能追到**一条当场跑过的命令**（命令原文 ＋ 读数 ＋ 时点） | `AC-3①` 的 `IMPL_COUNT=9` 从未被跑出过一次 |
| 2 | 该命令在**同树同点**跑出**非 0 / 非空**读数（全 0 或空 = 没测） | `AC-3①` 实测 0，却被读成「批前现值红」而非「判据坏」 |
| 3 | 必须带**至少一条对照组**，且形态是「**构造坏数据 ⇒ 必红**」，不是「换个说法再断言一次」 | `AC-8②` 无「块标量外置」构造 ⇒ 假绿无人发现 |
| 4 | 「目标文件尚不存在」**不算**阳性读数（它只能写在「批前现值」列） | `AC-8②` 的段标题在 `:35` 已存在，判据仍判 0 ⇒ 有文件 ≠ 有读数 |

**适用面**：plan 层全部 `AC-*` ＋ exec 层新增判据。**同源追认**：`D-C2`（恒真方向）的教训 —— 对比式判据必须核**存在性**（`exists=false`），
不得核「值不变」（`null` 比较恒真）。

#### 1.6.5 可复用探针：**内联命令块**（本批裁决：不新建脚本文件）

> 可复用性由「**复制即跑**」满足 —— 下面两块命令**原文粘贴**到 PowerShell 即可，不必理解代码；
> 两块都自带 `Set-Location`，落 `D:\dsh\Punky-multi-agent-engine` 的任意目录下都能跑。
> 命令形态遵守门禁 `L3-W01`（禁 `node <script>` 段首形态；管道输入走 `node --input-type=module -`，**不是**重定向）。

**探针 A · `AC-3①` 端口键（字形口径；纯 PowerShell，不依赖 node / yaml）**

```powershell
Set-Location D:\dsh\Punky-multi-agent-engine\packages\dsh-punky-swarm
# 订正字形（期望 9）
$fix = (Select-String -Path lib\core-ports.js -Pattern '^//\s*\|\s*\d+\s*\|\s*`([a-zA-Z]+)`' -AllMatches |
  ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
"FIX_GLYPH_COUNT=$($fix.Count)"; "FIX_GLYPH_KEYS=$($fix -join ',')"
# 原字形复算（期望恒 0 ⇒ 原判据恒红）
$old = (Select-String -Path lib\core-ports.js -Pattern '^\|\s*\d+\s*\|\s+`([a-zA-Z]+)`' -AllMatches |
  ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value })
"PLAN_GLYPH_COUNT=$($old.Count)"
```

本仓真值（2026-12-02 本 lane 实跑）：

```text
FIX_GLYPH_COUNT=9
FIX_GLYPH_KEYS=batchFeed,config,guard,hooks,httpSurface,panelSurface,presets,store,toolFace
PLAN_GLYPH_COUNT=0
```

**探针 B · `AC-8②` 本项目段（解析口径；需 node ＋ `yaml`，已随 `devDependencies` 在场）**

```powershell
Set-Location D:\dsh\Punky-multi-agent-engine\packages\dsh-punky-swarm
@'
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
const cnt = (s, x) => s.split(x).length - 1;
const raw = readFileSync('../../openspec/config.yaml', 'utf8');
const doc = parse(raw);
const ctx = typeof doc?.context === 'string' ? doc.context : '';
console.log('PARSED_SCHEMA=' + doc?.schema);
console.log('PARSED_CONTEXT_TYPE=' + typeof doc?.context + ' LEN=' + ctx.length);
console.log('PARSED_CONTEXT_SECTION_COUNT=' + cnt(ctx, '## 本项目'));
console.log('PARSED_CONTEXT_PUNKY_EDU_COUNT=' + cnt(ctx, 'punky-edu'));
console.log('GLYPH_ANCHORED=' + (raw.match(/^## 本项目/gm) || []).length
  + ' GLYPH_INDENTED=' + (raw.match(/^\s*## 本项目/gm) || []).length);
'@ | node --input-type=module -
```

本仓真值（2026-12-02 本 lane 实跑）：

```text
PARSED_SCHEMA=sdflow-spec-driven
PARSED_CONTEXT_TYPE=string LEN=1909
PARSED_CONTEXT_SECTION_COUNT=1
PARSED_CONTEXT_PUNKY_EDU_COUNT=0
GLYPH_ANCHORED=0 GLYPH_INDENTED=1
```

> **判读规则**：`PARSED_CONTEXT_SECTION_COUNT` 才是 `AC-8②` 的读数；`GLYPH_*` 两个数只用于**证明原判据恒红**（`ANCHORED=0`）与
> 「放开缩进只是缓解」（`INDENTED=1` 仍防不住 §1.6.6 `B2` 的外置假绿）。**禁**拿 `GLYPH_INDENTED=1` 当验收读数。

##### 1.6.5.1 为什么**不**落成脚本文件（三条理由 ＋ 一个折中）

| # | 理由 | 可核事实 |
|---|---|---|
| 1 | 新建脚本 = **零消费者判据**，正是本仓已诊断的头号病 | 本台账 §二 第三层（`B3 host-smoke` 常红无人修 / `B4 arch-check` 红了 5 天无人知）就是活样本 |
| 2 | 它**防不住第四次** | 脚本只能钉住这 2 条实例；复发机制是「写 AC 时不做阳性前置」，只有 `Q-PP-1`（§1.6.4）治得住 |
| 3 | 成本不是 0，是**三处联动** | 新脚本 ⇒ `scripts/` 30→31 件、+约 100 行 ⇒ ① `scripts/README.md` §一 台账加 1 行（准入规则 3）② 该文件 §四 读数变 ⇒ 批后需重锚 ③ `package.json` 的 `files` 已含 `scripts` ⇒ **发布面扩面** |

**折中（本批采用）**：口径 ＋ 对照组写成**内联可粘贴命令块**（本节与 §1.6.6）⇒ 不新增文件、不新增台账行、不动发布面。

##### 1.6.5.2 若日后推翻本节裁决（最小实现规格，成本即刻可知）

`scripts/dev/probe-batch-ac.mjs`：`--ports=<lib/core-ports.js>` / `--config=<openspec/config.yaml>` / `--selftest`，
三态 exit（`0` = 判据可满足且绿 / `1` = 判据不可满足（如恒 0 命中）/ `2` = UNKNOWN），同 `scripts/check-memory-caliber.mjs` 的 0/1/2 idiom，
约 100 行；**落地时必须同批补**：`scripts/README.md` §一 台账 1 行 ＋ 该件 §四 读数重算 ＋ 一条 `test/` 消费用例（否则又是零消费者判据）。

#### 1.6.6 对照组：构造坏数据 ⇒ **必红**（缺一组即视为本条无牙）

> 七组全部是**内存构造**（不写盘、不改被测文件）：`A*` 改 `lib/core-ports.js` 的**文本副本**，`B*` 合成 YAML 串或读 `config.yaml` 解析值。
> **期望：每一行都命中「必红读数」列**。哪一行没红 ⇒ 对应那半条判据仍是假绿，本节即作废。

```powershell
Set-Location D:\dsh\Punky-multi-agent-engine\packages\dsh-punky-swarm
@'
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const NEW = /^\/\/\s*\|\s*\d+\s*\|\s*`([a-zA-Z]+)`/gm;
const OLD = /^\|\s*\d+\s*\|\s+`([a-zA-Z]+)`/gm;
const keys = (t, re) => [...t.matchAll(re)].map((m) => m[1]);
const cnt = (s, x) => s.split(x).length - 1;
const ctxOf = (d) => (typeof d?.context === 'string' ? d.context : '');
const src = readFileSync('lib/core-ports.js', 'utf8');

// A 组：core-ports（内存构造，不写盘）
console.log('A1_DEL_ROW=' + keys(src.replace(/^\/\/\s*\|\s*9\s*\|.*$/m, ''), NEW).length);
const a2 = keys(src.replace('`panelSurface`', '`panelSurfX`'), NEW);
console.log('A2_RENAMED_HAS_ORIG=' + a2.includes('panelSurface') + ' A2_RENAMED_HAS_NEW=' + a2.includes('panelSurfX'));
const a3 = src.replace(/^\/\/\s*(\|\s*\d+\s*\|)/gm, '$1');
console.log('A3_UNCOMMENTED_NEW=' + keys(a3, NEW).length + ' A3_UNCOMMENTED_OLD=' + keys(a3, OLD).length);

// B 组：config.yaml（真值 + 合成坏数据）
const good = parse(readFileSync('../../openspec/config.yaml', 'utf8'));
console.log('B0_SCHEMA=' + good?.schema + ' B0_SECTION_COUNT=' + cnt(ctxOf(good), '## 本项目'));
console.log('B1_NO_SECTION=' + cnt(ctxOf(parse('schema: x\ncontext: |\n  ## 通用｜x\n  正文\n')), '## 本项目'));
const b2raw = 'schema: x\n## 本项目｜假\ncontext: |\n  ## 通用｜x\n  正文\n';
console.log('B2_OUTSIDE_GLYPH=' + (b2raw.match(/^## 本项目/gm) || []).length + ' B2_OUTSIDE_PARSED=' + cnt(ctxOf(parse(b2raw)), '## 本项目'));
console.log('B3_DUP=' + cnt(ctxOf(parse('schema: x\ncontext: |\n  ## 本项目｜a\n  ## 本项目｜b\n')), '## 本项目'));
const b4 = parse('schema: spec-driven\ncontext: |\n  ## 通用｜x\n');
console.log('B4_BAD_SCHEMA_OK=' + (b4?.schema === 'sdflow-spec-driven'));
'@ | node --input-type=module -
```

本仓实测（2026-12-02 本 lane，原文粘贴上面整块跑出）：

```text
A1_DEL_ROW=8
A2_RENAMED_HAS_ORIG=false A2_RENAMED_HAS_NEW=true
A3_UNCOMMENTED_NEW=0 A3_UNCOMMENTED_OLD=9
B0_SCHEMA=sdflow-spec-driven B0_SECTION_COUNT=1
B1_NO_SECTION=0
B2_OUTSIDE_GLYPH=1 B2_OUTSIDE_PARSED=0
B3_DUP=2
B4_BAD_SCHEMA_OK=false
```

| 组 | 构造（坏数据） | 必红读数（期望） | 实测 | 它证明了什么 |
|---|---|---|---|---|
| `A1` | 从 `lib/core-ports.js` 文本副本删掉第 9 行（`guard`） | 9 → **8** | `8` | 订正字形**数得住行**，不是恒 9 |
| `A2` | 把键 `` `panelSurface` `` 改名为 `` `panelSurfX` `` | 原名消失、新名出现 | `ORIG=false / NEW=true` | 与 spec 键集比对**会翻假**（`AC-3①` 的 `EQUAL` 有牙） |
| `A3` | 把表行搬到行首（去掉 `//` 前缀） | 订正 **0** / 原字形 **9** | `NEW=0 / OLD=9` | 原字形只在**不存在的载体形态**上「有效」；订正字形是唯一对得上真实载体的那一个 |
| `B1` | 合成 YAML：`context` 内删掉本项目段 | 段计数 **0** | `0` | 解析口径会红，不是恒 1 |
| `B2` | 合成 YAML：`## 本项目` 写在**块标量之外**（顶格、`context:` 之外） | 字形 **1** / 解析 **0** | `GLYPH=1 / PARSED=0` | **字形口径假绿实例** —— 这就是首选解析口径、而非 `^\s*##` 的唯一理由 |
| `B3` | 合成 YAML：本项目段**重复两次** | 计数 **2** | `2` | 判的是「段计数 = 1」，重复也会红（不是 `includes` 过就绿） |
| `B4` | 合成 YAML：`schema:` 改回缺省 `spec-driven` | `SCHEMA_OK=false` | `false` | `schema` 值参与判定，不是只核段标题 |

**结论（本节的作用）**：两条订正后的口径**均能跑出非 0 / 非空阳性读数**（§1.6.5 的 `9` 与 `B0_SECTION_COUNT=1`），
且**七组坏数据全部必红** ⇒ 不再是恒 0 / 恒真。**这三件（口径 ＋ 探针 ＋ 对照组）合起来才满足 `Q-PP-1`**：任何一条不齐，就是又一次「期望读数出自没跑过的心智模型」。

---

#### 1.6.7 写判据前的三核（`F-1` / `F-2` / `F-5@hygiene`，2026-12-04 落）—— 命题撤回、净额口径、读数时点

> **定位**：`Q-PP-1`（§1.6.4）治「期望读数凭心智模型写」；本节治**更上游**一层——**判据要断言的命题本身**站不站得住。三条同族：失败都在「写判据的人没先核前提」，不在判据的字形。**本节只规定怎么核，不规定核出什么。**

**三核一句话（写判据 / `AC-*` 前逐条自查；口径与反例见下表）**：① **写判据前须核命题未被上游撤回**；② **「净额」须指明整提交还是文件组**；③ **语料总量读数须带上界时间戳**。

| # | 核什么 | 口径（照抄） | 反例（本仓已发生，带读数） |
|---|---|---|---|
| ① **命题前提** | 判据要求产物断言的结论，是否已被**上游正式撤回** | 引用任一命题前两问：**编号可解析**（`编号@短码` → `docs/label-ledger.md` 的载体列 → 该批 `audit/gap-list.md` 行）＋ **裁决可查**（回该批 `decisions/` 核该命题是否已被撤回）；解析不到或已撤回 ⇒ 该命题**只能作反例**，不得作为判据要求 | 判据源 `D-1` 要求断言「`blocking` 有探针义务、`followup` 没有」⇒ 该命题已被 `R-1` 撤回：实测同命令同分母下 `followup` 探针率 **29.7%** ＞ `blocking` **24.5%**（命令率 13.5% ＞ 12.0%）。照原文排工 ⇒ 治法错落到产出侧按档位加码，白花一批 lane |
| ② **量选口径** | 「净额 / 增量 / 差值 / 漂移」类读数，**量的对象**是整提交、文件组还是目录 | 必须写清 `git show --numstat <sha> -- <路径清单>` 的**路径清单**与**算式**；换口径可给出相反结论 ⇒ 两口径并列、或显式声明选哪个及理由 | `a210d58` 整提交净 **+781**（`871/90`）vs 文件组（`test/helpers/patch-config.mjs` / `test/assembly-schema.test.js` / `test/governance-config.test.js`）净 **+69**（added 157 − deleted 88）。e1 量选整提交 ⇒ 搜不到 `+69` ⇒ 假 `UNKNOWN`，把 `D-3` 错降为 `pass-with-gap` |
| ③ **读数时点** | 「语料总量 / 文件数 / 条目数」类读数，是否带上界时间 | 形态 = `<读数> @ <ISO 时间或 commit sha>`（命令原文）；不带时点的总量读数**不得**作跨人复算判据，只可作场内归因 | `gap-list.md` 文件数 e2 记 **135**、复算 **136**，`## blocking` 39→**40**（同步 +1 ⇒ 漂移源是新增单文件、非计数口径分歧）。两数各自都对，缺的只是时点 ⇒ 后续读者只能判「与复跑不符」 |

**与前几节的分工**：字形层面的订正见 §1.6.1~§1.6.3，期望读数层面的订正见 §1.6.4（`Q-PP-1`）＋ §1.6.6（对照组）；本节再往上退一层，管**判据之前**（引的命题 / 量的对象 / 读的时点）。三条**不新增门、不新增拒码**：它们是写判据时的自查项，不是运行期校验。

---

## 二、三问合起来说明什么

把三问交叉后排出来的**真实分层**（这是本台账的主要结论）：

| 层 | 判据 | 特征 |
|---|---|---|
| **第一层 · 可信** | A2 `evidence-guard`、A3 `baseline 棘轮`、E5 自指判据、C6 安装自检 | **有对照组 + 有读者 + 断言事实**，三者齐 |
| **第二层 · 有效但无读者** | A4/A5 两条 CI 步（本地可绕过）、B2~/B3~/B5 | 判据本身不假，但**没人读的那一半时间等于不存在** |
| **第三层 · 事实已不定** | B1 fragility 报告面 204 条 @ `7e9d494`（本批增至 208，复算取命令现值；`212` 是 `04a5733` 当年值，勿再引用）、B3 `host-smoke` 常红、B4 `arch-check` 未接线 | 判据还在，但它断言的事已经没人维护 |
| **第四层 · 需要按规则清** | E2 源码文本断言（85 站点 @ `1a8b736`）、E3 数量断言 | 判据本身能跑，但断言的**对象选错了** |

**一句话**：这个仓不缺判据（**278** 个 `.test.js` 文件；`npm test` 用例数与 `scripts/` 面件数/行数**一并取 §四 的读数块**，勿在此另写数字 + 5 CI 步），缺的是**第一层之外的东西被当成第一层来信任**。台账的价值就在于把「第二/三/四层」显式标出来——在此之前它们混在一起，看上去都是「已覆盖」。（规模读数一律取 §四 的读数块，勿在此另写快照。）

---

## 三、本台账的失效条件

出现下列任一变化时，这份台账整体失效，须重做而不是小改：

1. **判据族拆分口径变更** —— 例如把 `test/` 按目录拆成新族、或 `scripts/` 新准入规则改变状态枚举。台账的「族」是按当前载体划分的，载体变了族就没了。
2. **读数口径改宽** —— `asset-ratio.mjs` 的口径（生产面只算 `lib/**/*.js`；行数按 `\n` 计数 + 末尾无换行时 +1；排除 `node_modules`/`.git`/`_archive`/`out`）一旦改动，本台账所有规模读数与 Q3 判定同时失效。**这是本仓已发生过一次的真实事故**：维护规划曾用「排除 `lib/panel/`」的口径而不写声明，与治理方案的口径差 5458 行。
3. **自动化入口增删** —— 新增/删除 CI step、npm script、`npm test` 钩子。Q2 列整列依赖「入口态」，入口一变整列都要重判。
4. **`fragility` 的 blocking 定义或 registry 匹配键变更** —— E6 与 E2 的处置列直接依赖它。
5. **`lib/core-ports.js` 增出登记表枚举导出**（`listCorePorts()` 一类，见 §1.6.1 `FU-NEW-1`）—— `AC-3①` 的**字形口径是过渡态**；
   枚举导出一旦存在，该条须立即改为**运行期键存在性断言**（§1.6.3 选型表第一行），并同步 §1.6.1 的「状态标注」。**留着字形口径不换 ⇒ 台账自身失效。**

改本文件的人：**改之前先确认上面前三条没被碰过。**

**锚点写法约定（AG-05，2026-11-29 起本仓台账通用）**：凡引用代码位置，一律写成 **`文件路径:起-止` ＋ `符号名` 双写**，且符号名是判据主体 —— 形如
`` `lib/engine/dispatch-core.js` 的 `rejectedOf()` ``。范本 = `reports/tech-debt-ledger-20261021.md` 的 REG 条目（已在盘、已复现成立）。
**理由**：行号锚每次改动都可能腐化（本批实测 `lib/panel/api.js` 的 `readJsonBody()` 定义点在同一批内就从 `:358` 漂到 `:394`），
而符号名不会；行号留着只为「快速跳到大致位置」。**新增/改写锚点时不带符号名的裸 `file:行` 一律算缺陷。**

---

## 四、读数与复算命令

> **本节是本台账唯一的「读数块」**（AG-10 收敛：A1 / E1 / 本节原先各写一套文件数与用例数，本批收敛于此）。
> 全表任何位置提到 `test/*.test.js` 文件数或 `npm test` 用例四项时，**只引用本节**，不再另写快照。

```bash
cd packages/dsh-punky-swarm

# 规模与比例（唯一口径真源）
node scripts/asset-ratio.mjs

# 判据门
node scripts/audit/fragility.mjs --check      # 退出码 = 未登记 P1 是否为 0（2026-11-28 实测 0；原 4 条存量 F-line stale-missing 已由同批夹具改造消除；exit 0 非恒真）
node scripts/audit/fragility.mjs --selftest   # ⇒ 正 13/13 · 负 5/5 · 干扰 7/7

# 全量测试（约 80s）
npm test                                      # ⇒ 见下方「用例四项」
```

### 4.1 用例四项与文件数（唯一出处）

| 项 | 读数 | 取值时点与命令 |
|---|---|---|
| `test/*.test.js` 文件数 | **284** | `@766042a`；`(Get-ChildItem test -Recurse -File -Filter *.test.js).Count` ⇒ 284（历史：283 @`e5beb63`；281 @`1a8b736`；282 是批 `punky-guard-machine-20261128` 交付树时点） |
| `npm test` tests | **2573** | `@766042a` 干净树实测（见下「取值口径」）；`npm test` 的 TAP 汇总行 `ℹ tests 2573` |
| pass | **2568** | 同上（`ℹ pass 2568`） |
| fail | **0** | 同上（`ℹ fail 0`） |
| skipped | **1** | 同上（`ℹ skipped 1`；唯一 skip = `L5 AC-T5` 设计内未武装） |
| todo | **4** | 同上（`ℹ todo 4`）；`2568 + 1 + 4 = 2573` 自洽 |

> **取值口径（必须连这句一起引用）**：四项取自 **`@766042a` 的干净树**（`git status --porcelain` = **0 行** ⇒ 读数**就是**该 commit 读数，即 `AC-10′` 的**形态甲**）；命令 `npm test`（六段，`READOUT.exitCode` = 0）。
> 历史：上一版记 `2565 / pass 2560 / fail 0 / skipped 1 / todo 4`（「`e5beb63` ＋ 同批 `e2-wiring` 未提交改动」的工作树时点）。**归因订正（BG-05，2026-11-29 现算）**：原记的「含段 2 `evidence-guard` exit 1」**不是真红**，而是**跨 lane 竞态快照** —— 段 1 跑完时并行 lane 的新测试文件尚未创建，段 2 撞上该 lane 的 TDD RED 窗口，`A\B` 因此差一条记录；同一树同批复跑即 `exit 0`。另「需把新文件登记进 `evidence-guard`」属**伪需求**：该脚本的 `files[]` 由 `listTargetFiles(dir)` **运行期枚举**（现算 284 条、含 `test/governance-assembly-mount.test.js`），并不存在人工登记表。再上一版记 `2510 / pass 2502 / fail 0 / skipped 4`（@`f47e843`）。两者均为**历史读数**，已由本表取代。

### 4.2 规模与比例（**只留引用，不复制读数**）

> **读数唯一真源 = `scripts/README.md` §四 的资产比例表**（BL-2：本台账原在此另立一份独立规模表，两份读数互斥且都比 HEAD 旧 —— 2026-12-02 批 `punky-audit-fix-20261202` 已删表体，改为引用）。
> **现值一律现跑**：`node scripts/asset-ratio.mjs --json`（在包根执行；行数口径见 §4.4）。该表带锚点 commit 与复算命令，**本台账不再复写数字** —— 同一事实写两处，就必然再长出第三个互相矛盾的读数。
> 用户 2026-12-01 已裁 `Q-P05-1`：**不设比例阈值** ⇒ 这条读数不设目标值、不阻断、不进 CI，只用于回答「这仓有多少代码在检查另外多少代码」。

**演化石（历史，非现值；每段自带 `@commit`，不可与现值混算）**：

- `@f47e843`（台账建立基线）：`lib/` 194 / 35500 / 1.000 · `test/` 294（273 `.test.js` + 21 helper）/ 74458 / 2.097 · `scripts/` 26 / 8908 / 0.251 · 判据合计 320 / 83366 / **2.348** · 生产占比 29.9%。
- `@e5beb63`：`lib/` 210 / 40899 · `test/` 306 / 74963 · `scripts/` 31 / 13130 · 判据合计 337 / 88093 / **2.154** · 31.7%。
- `@766042a` 及其之后（`@5da4fa6` → 批 `punky-criteria-trim-20261201` → 现值 `@e799098`）的完整演化链**只维护在 `scripts/README.md` §四 的演化石**：本台账从 `@766042a` 这一档起不再复写，避免与真源互斥。

**`e5beb63..766042a` 的差额归因（历史证据，保留原文口径）**：`git diff --numstat e5beb63 766042a -- lib test scripts` ⇒
`lib` **+241** = 新增 `lib/guard/assembly-state.js` 153 ＋ `lib/guard/{index,wiring,write-path-guard}.js` 净 +42 ＋ `lib/panel/{api,surface}.js` 净 +46（文件 210→211）；
`test` **+315** = 新增 `test/governance-assembly-mount.test.js`（文件 306→307）；
`scripts` **+16** = `scripts/asset-ratio.mjs` 净 +2 ＋ `scripts/baseline-snapshot-core.mjs` 净 +14（文件数不变 31）。
⇒ 上述改动**已全部随 `@766042a` 提交**（该时点 `git status --porcelain` = 0 行），不存在「未提交件」这一层读数。

### 4.3 历史读数（`@f47e843`）—— **已并入 §4.2 的演化石**

> 本处原有一张 5 行的 `@f47e843` 规模表（表头先是「当前读数」、后改标「历史读数」）。BL-2 要求**读数只留一份真源**，故**表改为单行演化石**（见 §4.2 第一条），**信息一条未减**：5 个面的文件数 / 行数 / 相对比与生产占比全部保留在那一行里。
> 保留本节位置是为了让按「§4.3」导航的读者能找到它；**不要再把表加回来** —— 加回来就等于又造一个读数源。

### 4.4 行数口径（唯一，禁用写法见下）

**唯一口径** = `scripts/asset-ratio.mjs` 的 `lineCount()`：`行数 = 文件内 '\n' 字符数 +（文件非空且末尾无换行符时 +1）`。

**等价手工复核**：`(Get-Content -Encoding UTF8 <file>).Count` —— 实测 11/11 文件逐值相同（证据表见批 `punky-fix-ag-20261129` 的 `plan/fix-spec.md` §0）。

**禁用写法**：

| 禁用写法 | 实际含义 | 与唯一口径的关系 |
|---|---|---|
| `text.split('\n').length` | 末尾空串计入 | **恒 = 唯一口径 + 1**（文件以换行结尾时） |
| `Get-Content <f> \| Measure-Object -Line` | 非空行数 | 少算全部空行（`lib/index.js` 1614 vs 1652） |

> **口径变更说明（本批，必读）**：本台账上一版有一批「N 行」读数是 `split.len` 口径留下的（**恰好比唯一口径大 1**）。
> 本批按唯一口径重算后，这些数**集体小 1**：`1700→1699`、`440→439`、`80→79`、`377→376`、`711→710`，
> 以及 §1.2–1.4 的 12 处脚本行数（如 `244→243`、`471→470`、`150→149`、`666→665`、`229→228`、`206→205`、`586→585`、`232→231`、`127→126`、`167→166`、`178→177`、`277→276`）。
> **这是尺子换了，不是文件变短了** —— 不要当成新错误，也不必「加 1 折回去」。
