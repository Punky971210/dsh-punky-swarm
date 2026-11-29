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
| B3 | `host-smoke` | `scripts/smoke/host-smoke.mjs` 439 行（`(Get-Content -Encoding UTF8 scripts/smoke/host-smoke.mjs).Count`，@`e5beb63`） | `npm run smoke:host` | **未核** | **没人**：无 CI、无 test 依赖 | 未核 | 宿主级冒烟 | **待裁**：`H-02` 预存在常红（用户 2026-11-15 裁「不动行为，仅留痕」）。常红的冒烟等于没有冒烟 |
| B4 | `arch-check` | `scripts/arch-check.mjs` 276 行（同上命令法，@`e5beb63`） | 手动 | **有**：fail-closed 设计（白名单外新增跨域依赖即拒） | **没人**：用户已裁「结构未定型，不进 CI」 | 未核 | 结构断言 | 保留（用户已裁）。但需在台账里承认：**这条判据当前事实上不生效** |
| B5 | ~~`tsc` 类型检查~~ | ~~`npm run check`~~ | — | — | — | **不成立** | 语法解析（冒充类型检查） | **已移除（2026-11-17）**：`package.json` 的 `"check": "tsc -p tsconfig.json"` **已删除**。依据：该门零独有覆盖 —— `checkJs:false` 不检查 .js 类型、`include` 仅 15/194 文件、本地未装 `typescript` ⇒ 跑不起来；而**语法错误本来就会被 `npm test` 在 import 阶段抓到**。`tsconfig.json` 与 devDependency `typescript` 保留但已在文件头**明确标注不接线**，并写明「若真要启用类型门的三步」（`checkJs:true` + 扩 include + 改名 `typecheck`）。详见 `docs/test-spec-compliance.md` §一 V-3 第 1 条 |

### 1.3 test 依赖（被 `test/` import 或 spawn ⇒ `npm test` 红）

| # | 族 | 载体 | Q1 | Q2 | Q3 | 类型 | 处置 |
|---|---|---|---|---|---|---|---|
| C1 | 基线 CLI | `baseline-snapshot.mjs` 243 + `-core.mjs` 470（逐文件 `(Get-Content -Encoding UTF8 <f>).Count`，@`e5beb63`） | 有（见 A3） | `npm test` 红 | 是 | 数量断言 | 保留 |
| C2 | 规格记账门 | `check-spec-accounting.mjs` 149（同上命令法，@`e5beb63`） | 未核 | `npm test` 红 | 是（核对 plan 派下的规格检查是否在验收里有读数或显式记未执行） | 文档检查 | 保留 |
| C3 | 词表计数 | `scripts/check-vocab-counts.mjs` **266** 行（`(Get-Content -Encoding UTF8 scripts/check-vocab-counts.mjs).Count`，@`766042a`） | 未核 | `npm test` 红（3 个 test） | **是，且是本仓自指判据的范本**：两侧**运行期**核算，本件不写任何期望码数 | 自指判据 | 保留。这条是「不写期望值」的正面样本 |
| C4 | 读数一致性 | `scripts/readings-consistency.mjs` **665** 行（`(Get-Content -Encoding UTF8 scripts/readings-consistency.mjs).Count`，@`766042a`） | 未核 | `npm test` 红（2 个 test） | 是（runner 与 guard 的用例数恒等式） | 数量断言 | 保留 |
| C5 | 事件重放校验 | `scripts/replay-verify.mjs` **228** 行（`(Get-Content -Encoding UTF8 scripts/replay-verify.mjs).Count`，@`766042a`） | 未核 | `npm test` 红 | 是（裁决逻辑在纯函数，CLI 是薄壳） | 行为断言 | 保留 |
| C6 | 安装三面自检 | `scripts/selfcheck-install.mjs` **205** 行（`(Get-Content -Encoding UTF8 scripts/selfcheck-install.mjs).Count`，@`766042a`） | **有**：CI 专门 `Seed real-home fixture` 作前置，注释写明「不预置 ⇒ 守卫空转」 | `npm test` 红 | 是 | 结构断言 | 保留。这条的对照组设计值得抄：**为了让守卫非空转而预置前置**，比「无前置就跳过」强 |
| C7 | 安装冒烟 | `smoke-install.mjs` 585 | 未核 | `npm test` 红 | 是 | 行为断言 | 保留 |
| C8 | 夹具重复度 | `audit/dup-similarity.mjs` 231 | 未核 | `npm test` 红（2 个 test） | 是（同函数名顶层定义两两比函数体） | 结构断言 | 保留 |

### 1.4 手动工具（不是判据，是写判据时的工具/尺子）

| # | 族 | 载体 | Q1 | Q2 | Q3 | 类型 | 处置 |
|---|---|---|---|---|---|---|---|
| D1 | 资产比例读数 | `asset-ratio.mjs` 111 | **无，且刻意不设**：不设阈值、不阻断、exit 恒 0 | 本会话用了，历史无记录 | 是（现算） | 读数（非判据） | 保留。**它一旦变成门，就会诱导「为了让读数好看而删测试」**——这条理由写在文件头，别改 |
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
| E5 | **自指判据** | `check-vocab-counts` / `evidence-guard` 的 A≡B / `panel-render` T-S1 | **有**（E5 全部带自证） | `npm test` 红 | 是（运行期核算，无写死期望） | 保留。这是本仓判据质量的高水位，新判据应对齐 |
| E6 | **fragility 登记面** | `fragility-registry.json`（**不锚精确条数**：随登记增删而变；2026-11-28 当场实测 **41 条** = `F-path` 35 / `F-count` 3 / `F-list` 2 / `F-line` 1，批 `punky-followup-pool-20261128` 删除了 4 条已腐化登记；匹配键 `file#family`） | **有**：`--selftest` 13/13 正 · 5/5 负 · 7/7 干扰 | CI 红 | 是。⚠ **匹配口径已于 2026-11-16 改 `file#family`**（原 `file#hitSha8`）：`hitSha8` 降为记录位 + `sha8Drifted` 标记；同键多条打 `registryConflict` 不静默 | 保留。维护：改被登记行后不必重登记（口径已放宽），但 `registryConflict` 出现时须处理 |

---

## 二、三问合起来说明什么

把三问交叉后排出来的**真实分层**（这是本台账的主要结论）：

| 层 | 判据 | 特征 |
|---|---|---|
| **第一层 · 可信** | A2 `evidence-guard`、A3 `baseline 棘轮`、E5 自指判据、C6 安装自检 | **有对照组 + 有读者 + 断言事实**，三者齐 |
| **第二层 · 有效但无读者** | A4/A5 两条 CI 步（本地可绕过）、B2~/B3~/B5 | 判据本身不假，但**没人读的那一半时间等于不存在** |
| **第三层 · 事实已不定** | B1 fragility 报告面 204 条 @ `7e9d494`（本批增至 208，复算取命令现值；`212` 是 `04a5733` 当年值，勿再引用）、B3 `host-smoke` 常红、B4 `arch-check` 未接线 | 判据还在，但它断言的事已经没人维护 |
| **第四层 · 需要按规则清** | E2 源码文本断言（85 站点 @ `1a8b736`）、E3 数量断言 | 判据本身能跑，但断言的**对象选错了** |

**一句话**：这个仓不缺判据（**284** 个 `.test.js` 文件 / 当次 `npm test` 用例数见 §四 + **31** 个在役脚本 + 5 CI 步），缺的是**第一层之外的东西被当成第一层来信任**。台账的价值就在于把「第二/三/四层」显式标出来——在此之前它们混在一起，看上去都是「已覆盖」。（规模读数一律取 §四 的读数块，勿在此另写快照。）

---

## 三、本台账的失效条件

出现下列任一变化时，这份台账整体失效，须重做而不是小改：

1. **判据族拆分口径变更** —— 例如把 `test/` 按目录拆成新族、或 `scripts/` 新准入规则改变状态枚举。台账的「族」是按当前载体划分的，载体变了族就没了。
2. **读数口径改宽** —— `asset-ratio.mjs` 的口径（生产面只算 `lib/**/*.js`；行数按 `\n` 计数 + 末尾无换行时 +1；排除 `node_modules`/`.git`/`_archive`/`out`）一旦改动，本台账所有规模读数与 Q3 判定同时失效。**这是本仓已发生过一次的真实事故**：维护规划曾用「排除 `lib/panel/`」的口径而不写声明，与治理方案的口径差 5458 行。
3. **自动化入口增删** —— 新增/删除 CI step、npm script、`npm test` 钩子。Q2 列整列依赖「入口态」，入口一变整列都要重判。
4. **`fragility` 的 blocking 定义或 registry 匹配键变更** —— E6 与 E2 的处置列直接依赖它。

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

### 4.2 规模与比例（`node scripts/asset-ratio.mjs --json`，@`766042a`）

| 面 | 文件 | 行数 | 相对 `lib/` |
|---|---|---|---|
| `lib/`（生产，`lib/**/*.js`） | **211** | **41140** | 1.000 |
| `test/`（判据，含 23 个 helper） | **307** | **75278** | 1.830 |
| `scripts/`（在役，排除 `_archive`/`out`） | **31** | **13146** | 0.320 |
| 判据合计 | **338** | **88424** | **2.149** |
| 生产占比 | — | — | **31.8%** |

> **历史（`@e5beb63`，保留为对照、不是现值）**：`210 / 40899` · `306 / 74963` · `31 / 13130` · `337 / 88093` · `2.154` · `31.7%`。
> **差额逐项归因到 `e5beb63..766042a` 的提交集**（`git diff --numstat e5beb63 766042a -- lib test scripts`）：
> `lib` **+241** = 新增 `lib/guard/assembly-state.js` 153 ＋ `lib/guard/{index,wiring,write-path-guard}.js` 净 +42 ＋ `lib/panel/{api,surface}.js` 净 +46（文件 210→211）；
> `test` **+315** = 新增 `test/governance-assembly-mount.test.js`（文件 306→307）；
> `scripts` **+16** = `scripts/asset-ratio.mjs` 净 +2 ＋ `scripts/baseline-snapshot-core.mjs` 净 +14（文件数不变 31）。
> ⇒ 上表即 `@766042a` 的真值：上述改动**已全部随该 commit 提交**（`git status --porcelain` = 0 行），不存在「未提交件」这一层读数。

### 4.3 历史读数（`@f47e843`，**保留为对照，不是现值**）

表头原写「当前读数（实测于 `f47e843`）」——本批改标为**历史读数**：该表 5 行在 `@f47e843` 上逐格吻合（AG-06 已核），故**保留表、改标签、附现值**（不删表）。

| 面 | 文件 | 行数 | 相对 `lib/` |
|---|---|---|---|
| `lib/`（生产） | 194 | 35500 | 1.000 |
| `test/`（判据） | 294（273 `.test.js` + 21 helper） | 74458 | 2.097 |
| `scripts/`（在役） | 26 | 8908 | 0.251 |
| 判据合计 | 320 | 83366 | **2.348** |
| 生产占比 | — | — | **29.9%** |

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
