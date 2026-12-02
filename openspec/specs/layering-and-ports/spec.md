# Spec 基线

<!-- 追溯性 capability：`layering-and-ports` —— 本文件描述 packages/dsh-punky-swarm 已实现的**层位与依赖方向**
     契约：三行行序、九键核心端口层、跨行「只经 corePort」硬约束，以及域依赖面的棘轮口径。
     真源 = `cordis.patch.yml`、`lib/core-ports.js`、`lib/index.js`、`lib/panel/**`、`.punky/arch.yml`（仓根）。
     本文件只收编现状（IS-4），不提出任何改动。 -->

## Purpose

定义三行装配的行序契约、九键核心端口层的四条硬语义，以及「引擎行与面板行互不 import、只经 `corePort` 取件」这条跨行依赖方向的唯一合法形态，使「两行不直接 import」从注释纪律升级为可机检的规格。

## Requirements

### Requirement: 三行行序是契约而非排版口味

`cordis.patch.yml` 的 `- insert:` 列表内 SHALL 依次出现三行：护栏行 `dsh-punky-guard` MUST 排在引擎行 `dsh-punky-swarm` **之前**，面板行 `dsh-punky-panel` MUST 排在引擎行**之后**。
行序写反 MUST 视为契约违反；引擎侧 SHALL 只以 warn 暴露，MUST NOT 静默降级为「功能正常」。

| 行 | 实现 | 层位 | 行序硬约束 | 写 `config:`？ |
|---|---|---|---|---|
| 护栏行 `dsh-punky-guard` | `lib/guard/**`（`exports['./guard']`） | 宿主层 | **必须排在引擎行之前** | ❌ 不写（唯一源 = 引擎行快照经 `mount()` 入参） |
| 引擎行 `dsh-punky-swarm` | `lib/**` | 宿主层 | 中间 | ✅ **唯一**写 `config:` 的行 |
| 面板行 `dsh-punky-panel` | `lib/panel/**`（`exports['./panel']`） | 宿主层 | **必须排在引擎行之后** | ❌ 不写（经 `corePort('config').read()` 取） |

#### Scenario: 护栏行排在引擎行之前

- **WHEN** 按行号升序读取三行 id
- **THEN** 顺序 SHALL 为 `dsh-punky-guard` → `dsh-punky-swarm` → `dsh-punky-panel`（实测行号 `19` → `21` → `182`）
- **AND** 该顺序 MUST NOT 被当作可调参数

#### Scenario: 护栏行写反只告警不漏拦

- **WHEN** 护栏行排在引擎行之后（行序写反）
- **THEN** 引擎侧 SHALL 走「端口缺席」分支并打一条响亮 warn（`lib/index.js:1063` 的 `mountGuard()`）
- **AND** 结果 SHALL 为 `{installed:false, inert:true, reason:'guard-row-absent'}` —— 即护栏面 = **零拦截**
- **AND** 该失败 MUST NOT 被读作「装配成功」

#### Scenario: 面板行排前即抛

- **WHEN** 面板行排在引擎行之前
- **THEN** 其首次 `corePort(...)` 取件 SHALL 抛 `PORT_NOT_READY`
- **AND** MUST NOT 回落为静默空分支

### Requirement: 只有引擎行写 `config:`

三行中 SHALL 只有引擎行写 `config:`（承载 `aip` / `capabilities` / `governance` / `modes` / `dispatch`）。
护栏行 MUST NOT 写 `config:` —— 其配置唯一源 = 引擎行静态快照经 `mount()` 入参；写第二份 SHALL 导致引擎行快照缺 `governance` ⇒ `resolveGovernanceConfig({})` ⇒ 规则表空 ⇒ 恒 `ALLOW`。
面板行 MUST NOT 写 `config:` —— 其唯一读取面 = `corePort('config').read()`。

#### Scenario: 护栏行不写 config 是单源要求

- **WHEN** 护栏行的装配入参需要治理配置
- **THEN** 唯一来源 SHALL 是引擎行快照经 `corePort('guard').mount({ cfgIn, resolvedCfg, ... })` 传入（`lib/index.js:1069`）
- **AND** 护栏行 MUST NOT 自持第二份治理配置

#### Scenario: 面板行经端口读配置

- **WHEN** 面板行需要生效配置
- **THEN** 唯一读取面 SHALL 是 `corePort('config').read()`（`lib/panel/surface.js:50`）
- **AND** 面板行 MUST NOT 声明 `config:` 段

### Requirement: 核心端口层九键逐名冻结

`lib/core-ports.js` 的端口键集 SHALL 恰为九个，逐名冻结如下；追加键 MUST 走本表登记，MUST NOT 在别处另起「谁读谁是唯一」的口头约定。

| # | 键 | 对应单点 | 登记点（实现归属） |
|---|---|---|---|
| 1 | `config` | X-1 `runtime.json` 快照 | `lib/hot/config-watch.js#start` |
| 2 | `store` | X-2 批状态与事件流 | `lib/index.js`（`createStorePort`） |
| 3 | `hooks` | X-3 三订阅者冻结节序 | `lib/index.js`（`createHooksPort`） |
| 4 | `presets` | X-4 `presetCatalog` | `lib/index.js`（`loadPresetTable` 之后） |
| 5 | `toolFace` | X-5 常驻工具名单 | `lib/index.js`（`registerResident` 之前） |
| 6 | `httpSurface` | X-6 延迟绑定 HTTP 面 | `lib/index.js`（`bindHttpSurfaceDeferred`） |
| 7 | `batchFeed` | X-7 批次文件读面 | `lib/index.js`（`createBatchFeed`） |
| 8 | `panelSurface` | L1 面板装配体 | `lib/panel/index.js#apply` |
| 9 | `guard` | 护栏装配入口 | `lib/guard/index.js#apply` |

#### Scenario: 端口键集与实现头注双向一致

- **WHEN** 抽取 `lib/core-ports.js` 头注表的九个键
- **THEN** 键集 SHALL 等于 `batchFeed,config,guard,hooks,httpSurface,panelSurface,presets,store,toolFace`
- **AND** 条数 SHALL 等于 9

#### Scenario: 改表须同核另一处抄写

- **WHEN** 修改 `lib/core-ports.js` 的端口键表
- **THEN** MUST 同时核 `lib/index.js` 顶部导入段的「登记段 = …」行
- **AND** 该两处 SHALL 被视作同一份事实的两份抄写（历史上已分叉过一次：表列 7 键、实现已 9 键）

### Requirement: 端口层四条语义是硬约束

端口层 SHALL 逐条满足下列四条语义，缺一条即该层价值不成立：

1. **fail-closed**：未登记键 `corePort(name)` SHALL **抛** `PORT_NOT_READY`，MUST NOT 返回 `undefined`；
2. **一次性**：同键重复登记 SHALL 抛 `DUPLICATE_CORE_PORT`；确需换持有者 MUST 先 `unregisterCorePort(name)` 再登记，且须在调用点写明理由；
3. **原子**：`registerCorePorts(entries)` 任一键冲突 SHALL 整批不生效，MUST NOT 留半登记态；
4. **零依赖**：本模块 SHALL NOT import 任何东西（含 node 内建）——它是全仓 import 图上的叶子，否则 `hot/config-watch.js` 与 `lib/index.js` 同时 import 即引入首求值环（`esm-first-eval` 冻结 SCC = 0）。

#### Scenario: 未登记键抛错而非返回 undefined

- **WHEN** 对未登记的键调用 `corePort(name)`
- **THEN** 调用 SHALL 抛错且 `err.code` 等于 `PORT_NOT_READY`（`lib/core-ports.js:73`）
- **AND** 返回值 MUST NOT 是 `undefined`

#### Scenario: 重复登记被拒

- **WHEN** 对已持有者的键再次 `registerCorePort(name, impl)`
- **THEN** SHALL 抛错且 `err.code` 等于 `DUPLICATE_CORE_PORT`（`lib/core-ports.js:85`）
- **AND** 提示 SHALL 指向「先 `unregisterCorePort` 再登记」

#### Scenario: 批量登记不留半态

- **WHEN** `registerCorePorts(entries)` 中任一键冲突
- **THEN** 整批 SHALL 不生效
- **AND** 已尝试的其它键 MUST NOT 处于已登记态

#### Scenario: 零依赖可机检

- **WHEN** 检索 `lib/core-ports.js` 的 `import` 语句
- **THEN** 命中数 SHALL 为 0
- **AND** 一旦出现任一 `import`，本条 SHALL 判红

### Requirement: 引擎行与面板行互不 import，只经 `corePort`

引擎行与面板行 MUST NOT import 对方实现模块。一行要另一行的能力 SHALL **只能**经 `corePort(name)` 端口层取得。
跨行**唯一**合法热更面 SHALL 是 `corePort('config').subscribe`，MUST NOT 直挂对方行事件（契约 H-CST-4）。

#### Scenario: 跨行能力经端口而非 import

- **WHEN** 面板行需要引擎侧持有的装配体
- **THEN** 唯一取件路径 SHALL 是 `corePort(<name>)`（如 `corePort('httpSurface').ensure()`，`lib/panel/index.js:84`）
- **AND** 面板行源码 MUST NOT 出现指向 `lib/index.js` 或引擎行其它实现的静态 `import`

#### Scenario: 跨行热更只走 config 端口

- **WHEN** 面板行需要响应配置变化
- **THEN** 唯一合法接线 SHALL 是 `corePort('config').subscribe`（`lib/panel/topic-assembly.js:186`）
- **AND** 直挂引擎行事件 MUST 判为越界

#### Scenario: 反例 —— topic 能力的越界已被消除

- **WHEN** 复核 topic 能力的现行归属
- **THEN** 装配责任 SHALL 在面板行（`lib/panel/topic-assembly.js:83` 的 `installPanelTopic`）
- **AND** 引擎行 `lib/index.js` 中 `topicRuntime` / `topicAttachUn` / `panelStream` 三字段 SHALL 均为 0 命中（`rt` 字段 19 → **16**，越界零残留）
- **AND** 若三字段任一在引擎行重新出现，本条 SHALL 判红

### Requirement: 运行时插件清单唯一真源是装配行内联段

`cordis.patch.yml` 的 preset 注册行（`dsh-agent-preset-punky`，`config.plugins` 内联段）SHALL 是运行时插件清单的**唯一**真源。
`presets/punky-preset/agent.cordis.yml` 与 `~/.dsh/.agent-presets/punky-preset/` SHALL 均视为**不生效副本**；把它们当作有效清单 MUST 判为错误（历史事故：同名插件双挂、全部 401）。

#### Scenario: 副本自述不生效

- **WHEN** 打开 `presets/punky-preset/agent.cordis.yml`
- **THEN** 文件头 SHALL 自述「本文件**不是运行时真源（inert）**」
- **AND** 其正文 MUST NOT 被用于推导插件清单

#### Scenario: 清单只读装配行

- **WHEN** 需要枚举本仓实际装载的插件
- **THEN** 唯一读取面 SHALL 是 `cordis.patch.yml` 中 preset 注册行的 `config.plugins`
- **AND** 目录扫描口径（`agent-preset-registry` 扫盘）MUST NOT 被当作真源

### Requirement: 域依赖面是棘轮口径

跨域依赖的机读真源 SHALL 是仓根 `.punky/arch.yml`，口径 SHALL 为**棘轮**：白名单冻结当前实测现状，只阻止「新增坏边」，不追溯历史。
规格只登记「口径 + 复跑命令 + 现值」，MUST NOT 主张 `exit 0`，MUST NOT 以本规格为由改白名单。

#### Scenario: arch-check 现值如实登记

- **WHEN** 在包根执行 `node scripts/arch-check.mjs`
- **THEN** 退出码 SHALL 为 `1`，读数 SHALL 为 `files=201 specifiers=733 crossEdges=284 allowedPairs=72`
- **AND** 报出 SHALL 为 4 个未授权域对 / 5 条边（`guard -> engine` 2、`provider-dsh -> assembly` 1、`provider-dsh -> auditlog` 1、`provider-dsh -> bridge` 1）
- **AND** 该现值 MUST NOT 被写成「期望退出码 0」

#### Scenario: 白名单改动须给理由

- **WHEN** 向 `.punky/arch.yml` 的 `rules.allowed` 增列域对
- **THEN** 提交信息 SHALL 给出理由
- **AND** 该改动 MUST 经人 / Leader 审核

## 真源对账 (Evidence)

> 锚：`HEAD = 05451a5`（2026-12-02 实测）。命令在包根 `packages/dsh-punky-swarm` 执行；域依赖真源在仓根。

| 断言 | 真源锚 | 复跑命令 | 现值 |
|---|---|---|---|
| 三行行序 | `cordis.patch.yml:19` / `:21` / `:182` | `Select-String -Path cordis.patch.yml -Pattern '^\s+- id: dsh-punky-(guard\|swarm\|panel)$'` | `19` → `21` → `182` |
| 护栏行不写 `config:` | `cordis.patch.yml:18-20` | `Get-Content cordis.patch.yml \| Select-Object -Skip 17 -First 4` | 该行仅 `id` + `name` |
| 护栏行缺席路径 | `lib/index.js:1063` `mountGuard()` | `Select-String -Path lib\index.js -Pattern "hasCorePort\('guard'\)"` | 命中 1 行 |
| 护栏件取件 | `lib/index.js:1069` | `Select-String -Path lib\index.js -Pattern "corePort\('guard'\).mount"` | 命中 1 行 |
| 面板经端口读配置 | `lib/panel/surface.js:50` | `Select-String -Path lib\panel\surface.js -Pattern "corePort\('config'\).read"` | 命中 1 行 |
| 九端口键 | `lib/core-ports.js:17-28`（头注表） | `(Select-String -Path lib\core-ports.js -Pattern '^//\s*\|\s*\d+\s*\|\s+\``([a-zA-Z]+)\``' -AllMatches \| ForEach-Object { $_.Matches } \| ForEach-Object { $_.Groups[1].Value } \| Sort-Object -Unique) -join ','` | `batchFeed,config,guard,hooks,httpSurface,panelSurface,presets,store,toolFace` / 9 |
| `PORT_NOT_READY` | `lib/core-ports.js:73` | `Select-String -Path lib\core-ports.js -Pattern "PORT_NOT_READY"` | 命中 2 行（注释 `:25` + 抛出 `:73`） |
| `DUPLICATE_CORE_PORT` | `lib/core-ports.js:85` | `Select-String -Path lib\core-ports.js -Pattern "DUPLICATE_CORE_PORT"` | 命中 2 行（注释 `:27` + 抛出 `:85`） |
| 原子批量登记 | `lib/core-ports.js:108` `registerCorePorts` | `Select-String -Path lib\core-ports.js -Pattern 'export function registerCorePorts'` | 命中 1 行 |
| 零依赖（叶子） | `lib/core-ports.js` 全文 | `(Select-String -Path lib\core-ports.js -Pattern '^import ').Count` | `0` |
| 跨行热更唯一面 | `lib/panel/topic-assembly.js:186` | `Select-String -Path lib\panel\topic-assembly.js -Pattern "corePort\('config'\).subscribe"` | 命中 1 行 |
| topic 归属面板行 | `lib/panel/topic-assembly.js:83` `installPanelTopic` | `Select-String -Path lib\panel\topic-assembly.js -Pattern 'export function installPanelTopic'` | 命中 1 行 |
| 引擎行越界零残留 | `lib/index.js` 全文 | `Select-String -Path lib\index.js -Pattern 'topicRuntime\|topicAttachUn\|panelStream'` | `0` 行 |
| 面板行催挂经端口 | `lib/panel/index.js:84` | `Select-String -Path lib\panel\index.js -Pattern "corePort\('httpSurface'\).ensure"` | 命中 1 行 |
| 副本自述 inert | `presets/punky-preset/agent.cordis.yml:1` | `Get-Content -Encoding UTF8 presets\punky-preset\agent.cordis.yml \| Select-Object -First 1` | 「本文件**不是运行时真源（inert）**」 |
| 唯一清单真源 | `cordis.patch.yml:199` `dsh-agent-preset-punky` | `Select-String -Path cordis.patch.yml -Pattern '^\s+- id: dsh-agent-preset-punky$'` | 命中 1 行（`:199`） |
| 域依赖棘轮口径 | `.punky/arch.yml`（仓根）`mode: ratchet` | `Select-String -Path ..\..\.punky\arch.yml -Pattern '^mode: ratchet'` | 命中 1 行 |
| arch-check 现值 | `scripts/arch-check.mjs` | `& node scripts/arch-check.mjs; "ARCH_EXIT=$LASTEXITCODE"` | `files=201 specifiers=733 crossEdges=284 allowedPairs=72`，`ARCH_EXIT=1` |

## 约束

| # | 约束 | 复核方式 |
|---|---|---|
| LP-C1 | 三行行序 MUST NOT 被改写/重排；护栏行 MUST 在前、面板行 MUST 在后 | 行号序 `19 < 21 < 182` |
| LP-C2 | 端口层 MUST NOT 被改成「返回 undefined 让调用方自判」 | `PORT_NOT_READY` 抛出点在场 |
| LP-C3 | 跨行能力 MUST 经 `corePort`；直 import 对方实现即越界 | 面板行对引擎行实现的静态 `import` = 0 |
| LP-C4 | 域依赖现值 MUST 如实登记（含 `exit 1`），MUST NOT 主张 `exit 0`、MUST NOT 改白名单 | 本文件不含「exit 0」期望 |
| LP-C5 | 引用件数/读数 MUST 写「锚 + 复跑命令 + 现值」三件套 | 本文件全部数量断言均带命令 |
