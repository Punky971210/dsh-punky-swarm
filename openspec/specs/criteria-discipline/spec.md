# Spec 基线

<!-- 追溯性 capability：`criteria-discipline` —— 本文件描述 packages/dsh-punky-swarm 已落地的**判据纪律**：
     评估三问、判定记录口径、比例读数的无目标值裁定、判据自指的两形态分辨。真源 = `docs/criteria-ledger.md`
     （判据可信度）+ `scripts/README.md` §四（规模比例读数）。本文件只收编现状（IS-4），不提出任何改动；
     并按本规格自身要求，只做**指针式引用**，不复制台账表体。 -->

## Purpose

定义「一条判据值不值得信」的三问纪律、判定不了时的记录口径、比例读数只作观察不作门禁的裁定，以及判据自指两种相反形态的分辨规则，使判据质量讨论不再依赖口头共识与记忆。

## Requirements

### Requirement: 评估任一判据必答三问

对任一判据的评估 SHALL 回答三问，缺一即评估不完整：

| 问 | 问的是什么 | 为什么必须问 |
|---|---|---|
| **Q1 有无对照组** | 有没有证据证明**它变红过**（或存在能让它变红的构造） | 没有对照组的判据无法区分「检查通过」与「检查根本没跑」；本仓出现过「判据存在、判定恒真」的形态 |
| **Q2 有没有人在读** | 它红了之后**谁会知道** | 15 个零入口脚本、8 处陈旧行号引用、`fragility:selftest` 长期红 —— 都不是「没写判据」，是「写了没人看」 |
| **Q3 断言的是不是事实** | 它断言的对象在实现里**确实是这样**吗，还是只断言了「源码文本长得像这样」 | 断言源码文本的判据会在实现正常演进时假红，或反过来让实现被文本锚死 |

#### Scenario: 缺对照组即降级

- **WHEN** 某判据答不出 Q1（从未变红且无可构造的红路）
- **THEN** 其可信度 MUST 降级，MUST NOT 与「有对照组」并列陈述
- **AND** 该缺口 SHALL 在台账「处置」列留痕

#### Scenario: 无读者不得算作覆盖

- **WHEN** 某判据红了但无人（人或 CI）会知道（Q2 = 没人）
- **THEN** 结论 SHALL 为「有效但无读者」，MUST NOT 计入可信层
- **AND** MUST NOT 以「判据存在」冒充「能力已被检查」

#### Scenario: 断言文本不等于断言事实

- **WHEN** 判据断言的是 `lib/` 源码文本形状（Q3 = 不确定）
- **THEN** MUST 按第 5 条需求的判别规则处理
- **AND** MUST NOT 直接当作行为已正确

### Requirement: 判定不了时必须写「未核」

任何判据的评估结论 SHALL 落为具体结论或 `未核` 二者之一。判定不了时 MUST 写 `未核` 并给出风险，MUST NOT 留空、MUST NOT 写「正常」。
`未核` 在本仓台账中 SHALL 被视为**有信息量**的取值 —— 它标出的是「没人真正查过的地方」，而不是「查了没问题的地方」。

#### Scenario: 不许留空

- **WHEN** 某判据的 Q1/Q2/Q3 有一项没有证据
- **THEN** 该格 SHALL 写 `未核`
- **AND** 风险 SHALL 同时写明，MUST NOT 只留一个词

#### Scenario: 未核与正常互斥

- **WHEN** 复核台账某行
- **THEN** 其取值 SHALL 属于「具体结论」∪{`未核`}
- **AND** 「正常」MUST NOT 作为未取证时的填充词出现

### Requirement: 比例读数不设目标值、不阻断、不进 CI

用户 2026-12-01 裁决 `Q-P05-1`：**不设比例阈值** ⇒ 比例读数 SHALL 不设目标值、不阻断合并、不进 CI，其唯一用途是回答「这仓有多少代码在检查另外多少代码」。
任何形如「比例阈值 = N」「低于 N 即不合并」的表述 MUST NOT 出现在本仓规格与判据中。

#### Scenario: 裁决锚必须带

- **WHEN** 引用「不设比例阈值」这条口径
- **THEN** MUST 同时给出裁决锚 `Q-P05-1` 与日期 2026-12-01
- **AND** 只给结论不给锚 MUST 判为不可追溯

#### Scenario: 读数只作观察

- **WHEN** 使用比例读数
- **THEN** 其角色 SHALL 限于观察（不设目标值、不阻断、不进 CI）
- **AND** MUST NOT 被写成任何形式的合并门条件

### Requirement: 规模与比例读数只留一份真源

规模与比例读数的唯一真源 SHALL 是 `scripts/README.md` §四 的资产比例表；`docs/criteria-ledger.md` §4.2 SHALL 只做指针式引用，MUST NOT 另立第二份读数表。
引用读数 MUST 写「锚 + 复跑命令 + 现值」三件套，并写明「改码后须重锚」。

#### Scenario: 第二份读数表即缺陷

- **WHEN** 某文档另立一张规模/比例表
- **THEN** 该文档 SHALL 判为造出第二份读数源（必然长出第三个互相矛盾的读数）
- **AND** 处置 SHALL 是改回指针式引用

#### Scenario: 三件套缺一不可

- **WHEN** 在任何文档里引用比例读数
- **THEN** MUST 同时给出锚（commit）、复跑命令、现值
- **AND** 锚失效时 SHALL 以命令现值为准，MUST NOT 沿用旧锚数值

#### Scenario: 改码后必须重锚

- **WHEN** 修改 `lib/**` 或 `test/**` 使任一面行数或文件数变化
- **THEN** MUST 重跑 `node scripts/asset-ratio.mjs --json` 并重锚该表
- **AND** 未重锚即提交 SHALL 视为该表立刻过时

### Requirement: 判据自指的两种形态必须分开处理

「自指」在本仓 SHALL 按两种相反形态分开判定，MUST NOT 一刀切禁止：

| 形态 | 台账位置 | 判定 | 规格表述 |
|---|---|---|---|
| `E5` 型自指判据（两侧**运行期**双向核算、**不写死期望值**） | `docs/criteria-ledger.md` §1.5 的 `E5` 行、§二 第一层「可信」 | ✅ **高水位范本**，本仓判据质量标杆；在役例：`evidence-guard` 的 `A≡B`（现算）、`panel-render` 的 `T-S1`（段↔bundle 逐字节） | **保留并推荐**：新判据应对齐此形态 |
| 禁的「自指」：**以判据自身存在 / 自身文本为断言对象** | `docs/criteria-ledger.md` §1.5 的 `E2` 行（源码文本断言，风险最高族） | ❌ **禁**：断言源码文本会在实现正常演进时假红，或把实现锚死 | **禁**：判据不得只断言「文件存在」「源码含某串」；须断言**可观察行为**或**运行期双向核算** |

一句话口径：**禁「判据断言自己」，不禁「判据运行期自核算」**。前者是 `E2` 型假绿/假红源，后者是 `E5` 型最高可信度来源。

#### Scenario: E5 型被保留而非误禁

- **WHEN** 某判据两侧都运行期现算、不写死期望值（如 `A≡B`）
- **THEN** 该形态 SHALL 被判为正向范式并保留
- **AND** MUST NOT 被「判据不得自指」一句话误杀

#### Scenario: E2 型被禁且有判别规则

- **WHEN** 某判据以源码文本为断言对象
- **THEN** 判别规则 SHALL 为：**能写出等价行为断言 ⇒ 属实现绑定，可清或改写成行为断言；写不出 ⇒ 属架构约束，保留**
- **AND** MUST NOT 无判别地一律删除

#### Scenario: 判据族分族口径在场

- **WHEN** 需要判断某判据属哪一族及其风险
- **THEN** 分族 SHALL 至少覆盖 `E1` 行为断言 / `E2` 源码文本断言 / `E3` 数量断言 / `E4` 文档检查断言 / `E5` 自指判据 / `E6` fragility 登记面
- **AND** 各族的 Q1/Q2/Q3 与处置 SHALL 以台账为准（本文件不复写数值）

### Requirement: 台账自身带维护义务与失效条件

`docs/criteria-ledger.md` SHALL 自带维护义务表（谁在什么时机改哪几列）与失效条件（出现即整体失效、须重做而非小改）。
失效条件 MUST 至少含：判据族拆分口径变更、读数口径改宽、自动化入口增删、fragility 的 blocking 定义或 registry 匹配键变更。

#### Scenario: 改口径须先确认前置

- **WHEN** 修改台账
- **THEN** MUST 先确认失效条件前三项未被碰过
- **AND** 已碰过时 SHALL 走「重做台账」而非小改

#### Scenario: 入口变化即整列重判

- **WHEN** 新增/删除 CI step、npm script 或 `npm test` 钩子
- **THEN** Q2 整列 SHALL 重判（入口态改变后原结论失效）
- **AND** MUST NOT 沿用旧 Q2 结论

### Requirement: 代码锚点写「路径:行 + 符号名」双写

引用代码位置 SHALL 写成 `文件路径:起-止` ＋ `符号名` 双写，且**符号名是判据主体**，行号只作「快速跳到大致位置」。
新增或改写锚点时只写裸 `file:行` 而不带符号名的 SHALL 判为缺陷。

#### Scenario: 裸行号锚算缺陷

- **WHEN** 新增一条代码位置锚点
- **THEN** MUST 同时写符号名
- **AND** 只写 `file:行` SHALL 判为缺陷（行号会随实现漂移，符号名不会）

#### Scenario: 行号漂移不改判据语义

- **WHEN** 行号因实现演进发生漂移
- **THEN** 判据语义 SHALL 由符号名维持，MUST NOT 因行号变化而失效
- **AND** 行号 SHALL 只作定位辅助

### Requirement: 规格层不得成为第二份读数源

`openspec/specs/**` SHALL 只做指针式引用 —— 凡引用规模/比例/件数，MUST 写「锚 + 复跑命令 + 现值」三件套，且 MUST NOT 复制 `docs/criteria-ledger.md` 或 `scripts/README.md` 的表格体。
理由：同一事实写两处，必然再长出第三个互相矛盾的读数（本仓已实际发生过）。

#### Scenario: 规格与台账互相抄即缺陷

- **WHEN** 某 spec 复制了台账的读数表体
- **THEN** 该 spec SHALL 判为引入第二份读数源
- **AND** 处置 SHALL 是改成指针 + 三件套

#### Scenario: 锚失效以现值为准

- **WHEN** spec 中引用的锚（commit）已不可用或已过期
- **THEN** 读数 SHALL 以复跑命令的现值为准
- **AND** MUST NOT 让失效锚的旧数值继续充当现值

## 真源对账 (Evidence)

> 锚：`HEAD = 05451a5`（2026-12-02 实测）。命令在包根 `packages/dsh-punky-swarm` 执行。

| 断言 | 真源锚 | 复跑命令 | 现值 |
|---|---|---|---|
| 三问原文 | `docs/criteria-ledger.md:11-17`「三问各是什么」 | `Get-Content -Encoding UTF8 docs\criteria-ledger.md \| Select-Object -Skip 10 -First 8` | 三行表格：`Q1 有无对照组` / `Q2 有没有人在读` / `Q3 断言的是不是事实` |
| 「未核」记录口径 | `docs/criteria-ledger.md:19-21`「判定不了时怎么写」 | `Select-String -Path docs\criteria-ledger.md -Pattern '必须写「未核」'` | 命中 1 行 |
| 裁决锚 `Q-P05-1` | `docs/criteria-ledger.md` §4.2 | `Select-String -Path docs\criteria-ledger.md -Pattern 'Q-P05-1'` | 命中 1 行（「用户 2026-12-01 已裁 `Q-P05-1`：**不设比例阈值**」） |
| 比例读数唯一真源 | `scripts/README.md:137` §四；`docs/criteria-ledger.md` §4.2 为指针 | `Select-String -Path docs\criteria-ledger.md -Pattern '读数唯一真源'` | 命中 1 行（指向 `scripts/README.md` §四） |
| 比例现值三件套 | `scripts/README.md:137-174` §四读数块，锚 `@06cbc97` | `& node scripts/asset-ratio.mjs --json` | `lib` 200/40471、`test` 302/77383、`scripts` 30/12900、判据合计 332/90283/2.231、生产占比 31% |
| 判据族 `E1`..`E6` | `docs/criteria-ledger.md:93-105` §1.5 | `Get-Content -Encoding UTF8 docs\criteria-ledger.md \| Select-Object -Skip 92 -First 14` | `E1`..`E6` 六行在场 |
| `E5` 为高水位 | `docs/criteria-ledger.md` §1.5 `E5` 行 + §二 第一层 | `Select-String -Path docs\criteria-ledger.md -Pattern '高水位'` | 命中 1 行（「这是本仓判据质量的高水位」） |
| `E2` 判别规则 | `docs/criteria-ledger.md` §1.5 `E2` 行 | `Select-String -Path docs\criteria-ledger.md -Pattern '能写出等价行为断言'` | 命中 1 行 |
| 维护义务表 | `docs/criteria-ledger.md:23-36`「本台账自身的维护义务」 | `Select-String -Path docs\criteria-ledger.md -Pattern '本台账自身的维护义务'` | 命中 1 行 |
| 失效条件 | `docs/criteria-ledger.md:121-138` §三 | `Select-String -Path docs\criteria-ledger.md -Pattern '^## 三、本台账的失效条件'` | 命中 1 行 |
| 锚点双写约定 | `docs/criteria-ledger.md` §三末「锚点写法约定（AG-05）」 | `Select-String -Path docs\criteria-ledger.md -Pattern 'AG-05'` | 命中 1 行 |
| 行数口径唯一 | `docs/criteria-ledger.md` §4.4 | `Select-String -Path docs\criteria-ledger.md -Pattern '行数口径（唯一'` | 命中 1 行 |

## 约束

| # | 约束 | 复核方式 |
|---|---|---|
| CD-C1 | 「不设比例阈值」MUST 带裁决锚 `Q-P05-1` / 2026-12-01 | 结论与锚同时在场 |
| CD-C2 | 本仓规格 MUST NOT 出现任何形式的比例阈值等式或「低于 N 即不合并」 | 全文无「比例阈值＝数字」形态 |
| CD-C3 | 判据自指 MUST 分两形态：禁 `E2` 型、留 `E5` 型 | 两形态分别在场且判定相反 |
| CD-C4 | `未核` MUST 与「正常」严格区分 | 判定记录口径一条在场 |
| CD-C5 | 规格层 MUST NOT 复制台账表体（只指针 + 三件套） | 本文件无台账读数表体 |
