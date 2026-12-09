# Proposal · 引擎当前系统基线（baseline）

> **本 change 是 baseline（基线）**：它描述 `packages/dsh-punky-swarm` **当前已经成立**的系统事实，
> **不为任何具体改动立约**、不提出待实现需求、**不与任何在飞批次或工作树 diff 关联**。
> 判据源：`IS-4`「baseline change 描述当前系统，四块内容全部收编仓内既有事实，不关联任何具体改动」。
>
> 读它的价值 = **给后续审计与变更一个外部锚**：先有一份写下来的「当前系统是什么」，
> 才可能判断某次改动是否偏离；没有它，审计只能拿台账证台账，形成自证循环。
>
> 与在役 change 的关系：`openspec/changes/engine-held-identity-and-intervention-observe/`（2026-11-22）
> 是另一 scope 的**追溯性 change**。本 change 与它零交集：不引用其内容、不继承其意图面、不修改其任何一个字节。

## Why

本仓 `openspec/specs/` 长期为**整层空**（仅 `.gitkeep` 占位），唯一非空子树是上一轮 sdflow 的在役 change。
缺的不是「几个文档」，而是**审计基线的独立性**：没有 spec 层时，审计只能用两份自己也可能过时的台账
（`docs/criteria-ledger.md` + `scripts/README.md`）互相引证 —— 判据与「判据所描述的系统」互为出处，
任何合规性结论都能被同一批文字证成，这正是上一轮审计失效的形态。

补齐的路径必须先有「现状」：愿景面不可机械复核（它描述的是希望而不是事实），待办面更不可
（它还没发生）。因此本 change 只做一件事 —— 把当前系统四块既有事实，写成**可复跑复核**的断言。

四块为何是这四块：每一块都已在仓内有唯一真源，本 change 是「收编」，不是「新造规范」。

| 块 | 唯一真源 | 不收编的后果 |
|---|---|---|
| ① 能力契约面 | `lib/assembly/schema.js#CAPABILITY_REGISTRY` + `cordis.patch.yml` | 审计只读得到「9 键」这个数字，读不到「谁消费它、哪个键只留在册」 |
| ② 层与依赖方向 | `cordis.patch.yml` 行序硬约束 + `lib/core-ports.js` 头注 + `.punky/arch.yml` | 「两行不直接 import」只活在注释里，跨会话即失传 |
| ③ 不可变面 | `docs/frozen-surfaces.md` | 冻结禁令与解冻程序每次都要重读全文 |
| ④ 判据纪律 | `docs/criteria-ledger.md` | Q1/Q2/Q3 与「不设比例阈值」两条裁决没有 spec 锚 |

## What Changes

**本 change 不改变任何东西。** 逐面声明（避免被误读为改动清单）：

| 面 | 本 change 的动作 |
|---|---|
| 源码 / 配置 / 脚本 | **无**。`packages/dsh-punky-swarm/**` 零字节改动 |
| 运行时行为 | **无**。不新增、不移除、不修改任何行为、事件、工具面、配置缺省 |
| 主 spec（`openspec/specs/<capability>/spec.md`） | **不由本 change 写入**。本 change 的 `specs/` 是 **delta 面**，位于自身 change 目录下，archive 时才由 CLI 抬升 |
| 依赖 / 宿主面 | **无**。不写 `~/.claude/**`、不写 `~/.dsh/AGENTS.md`、不写 `~/.sdflow/**` |

交付物 = 四份基线 delta + 三份说明件，全部是「把既有事实写成可机械复核的断言」：

1. `specs/capability-contract/spec.md` —— 能力注册面当前**恰 9 键**、每键路径与消费者、注册面与装配声明面的差别。
2. `specs/layering-and-ports/spec.md` —— 装配三行行序硬约束 + 9 个 core port 键 + 「两行不直接 import、只经 `corePort`」。
3. `specs/frozen-surfaces/spec.md` —— 19 件冻结面逐名、三面删除前置、解冻三步程序、四条边界事实。
4. `specs/criteria-discipline/spec.md` —— Q1/Q2/Q3 三问、判定纪律、不设比例阈值、判据自指两形态分辨。

## Capabilities

### New Capabilities

- `capability-contract`: 引擎能力注册面的键集、每键配置路径与消费者，以及「注册面 9 键 vs 装配声明面 7 键」的计数纪律。
- `layering-and-ports`: 装配三行（guard / engine / panel）的行序契约、9 个 core port 键与端口四条语义、跨行只经 `corePort` 的依赖方向约束、preset 插件清单唯一真源、域依赖棘轮口径。
- `frozen-surfaces`: 已弃用但暂不可删的 19 件冻结面清单、三面各自删除前置、解冻与删除程序、边界事实与自省条款。
- `criteria-discipline`: 判据质量的 Q1/Q2/Q3 三问与判定纪律、不设比例阈值的裁决锚、判据自指两形态的准确边界。

### Modified Capabilities

（无。本 change 不修改任何既有 capability 的需求 —— 它本身即基线，此前无主 spec 可改。）

## Success Metrics

基线是否成立，不看「改动完成度」（本 change 无改动），只看**它作为外部锚是否可核**：

| 度量 | 判据（命令 / 读数） | 本基线现值 |
|---|---|---|
| 五类件齐备 | `Test-Path` 逐件 8 条（`.openspec.yaml` / `proposal.md` / `design.md` / `tasks.md` / `specs/<4 能力>/spec.md`） | **8 / 8 = True** |
| change marker 合法 | `Select-String -Path .openspec.yaml -Pattern '^schema:\s*(spec-driven\|sdflow-spec-driven)$'` | **恰 1 行**（`schema: sdflow-spec-driven`） |
| 在役 change 零改动 | `git diff --stat -- openspec/changes/engine-held-identity-and-intervention-observe` | **0 行** |
| 非 archive 的 change 目录 | `Get-ChildItem openspec\changes -Directory \| ? Name -ne 'archive'` | **2 个**（本 change + 在役 change） |
| 四块事实锚可复跑 | 各 `specs/*/spec.md` 的 `#### Scenario:` 命令 | 见四份 delta（键集 9 / 端口 9 / marker 19 / 关键词 8） |
| 写域不越界 | `git status --porcelain` | 只出 `openspec/changes/baseline-20261202/` |

## Non-Goals

以下**明确不在本 change 范围内**，列出是为了让审计不把它们算作基线遗漏：

| 项 | 不纳入的理由 |
|---|---|
| 愿景、路线图、里程碑、优先级 | 愿景面不可机械复核，混入基线会让「是什么」与「希望成为什么」不可分辨（`design.md` D-2） |
| 任何具体改动的规格化 | `IS-4` 明确 baseline 不关联具体改动；改动属各自 change 的 delta |
| 批量施工项与在飞批次编号 | 基线不是批次档案；挂批次号会让基线随批次生命周期一起过期 |
| 修 `.punky/arch.yml` 白名单 / 主张 `arch-check` `exit 0` | 属架构整改 scope；基线只登记现值（`exit 1` + 计数），不改判据 |
| 写主 spec（`openspec/specs/<capability>/spec.md`） | 主 spec 与 delta 是两条生命周期；本 change 只出 delta，archive 时由 CLI 抬升 |
| 写 `openspec/workflow/**` 与 `openspec/schemas/**` | 属另一写域；基线不承载工作流规则本体 |
| 向宿主注入托管区块（`~/.dsh/AGENTS.md` 等） | 属全局面；会让后续所有会话的指令面静默变化 |
| `impl-reports/` 子目录 | 该目录是既有 change 特有的过程登记（从已存在实现反向建 change），本 change 无同类过程可登记（`design.md` D-4） |

## Compliance

| 裁决 / 约束 | 本 change 的落点 |
|---|---|
| `IS-1` 建完整骨架（非目录占位） | 本 change 是 `changes/` 层的基线实例：8 件实件，非占位 |
| `IS-2` 落点 = 引擎仓根 | 全部落在 `<repo>/openspec/changes/baseline-20261202/**` |
| `IS-3` 不碰全局 | 零全局写入：不写 `~/.claude/**`、不写 `~/.dsh/AGENTS.md`、不写 `~/.sdflow/**` |
| `IS-4` baseline 描述当前系统 | `design.md` D-2 定调；`## Non-Goals` 前两条封住愿景与改动面 |
| `C-2` 不碰在役 change | 在役 change `git diff --stat` = 0 行（实测） |
| `C-6` 编码与写盘 | 8 件全为 UTF-8 无 BOM + LF（实测 `bom=false crlf=false`） |
| `C-7` 写域互斥 | `git status --porcelain` 只见本 change 目录，与 e1（`specs/**`、`config.yaml`）、e3（`workflow/**`、`schemas/**`）零交叠 |
| `C-9` 订正不可静默 | 凡台账/任务包口径与实测不符处，以实测为准并在 `design.md` 与本节显式登记，不静默改回 |

## Impact

**代码影响：零。** 本 change 是纯文档产物，全部落在 `openspec/changes/baseline-20261202/**`；不改源码、不跑 git 写操作、不动宿主配置、不改在役 change。

被**描述**（而非被修改）的实现面，相对 `packages/dsh-punky-swarm/`：

| 块 | 被描述的实现面 |
|---|---|
| ① 能力契约 | `lib/assembly/schema.js#CAPABILITY_REGISTRY`；`cordis.patch.yml` 引擎行 `config:` |
| ② 层与端口 | `cordis.patch.yml` 三行 insert；`lib/core-ports.js`；`.punky/arch.yml` |
| ③ 不可变面 | `lib/watch/**`（14 件）、`lib/comms/mailbox*.js` 与 `lib/mailbox-paths.js`（3 件）、`lib/aip/**`（2 件） |
| ④ 判据纪律 | `docs/criteria-ledger.md`；`scripts/README.md`（读数唯一真源） |

**效力声明（不可外推）**：本 change 凡引用件数 / 行数 / 比例等读数，一律给「锚 + 复跑命令 + 现值」三件套。
锚是**时点快照**，不是永久断言；锚失效时以复跑命令的现值为准，且改码后须重锚。
