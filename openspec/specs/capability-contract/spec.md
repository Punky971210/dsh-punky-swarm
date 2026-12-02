# Spec 基线

<!-- 追溯性 capability：`capability-contract` —— 本文件描述 packages/dsh-punky-swarm 装配面**已实现**的
     能力契约（键集 / 配置路径 / 缺省值 / 消费方 / 声明面差异）。真源 = `lib/assembly/schema.js#CAPABILITY_REGISTRY`
     与 `cordis.patch.yml`。本文件只收编现状（IS-4），不提出任何改动；行号锚按 AG-05 口径写「路径:行 + 符号名」双写。 -->

## Purpose

定义引擎装配能力契约面的唯一事实：`CAPABILITY_REGISTRY` 恰有九个能力键，每键携带配置路径、缺省值与消费方，并显式区分「注册表键集（9）」与「装配行实际声明面（7）」两个不同口径，使审计核键集而不是数 YAML 节点。

## Requirements

### Requirement: 能力键集恰为九个且以注册表为唯一真源

`CAPABILITY_REGISTRY`（`lib/assembly/schema.js:27`）SHALL 恰含九个条目，键集 MUST 等于下表九键、顺序无关。
任何键的新增或删除 MUST 按契约变更处理，MUST NOT 以「配置项调整」名义静默进行。
「九键」是**注册表口径**，MUST NOT 被读作「`cordis.patch.yml` 里有九段 `capabilities` 配置」。

下表为九键逐名冻结清单（「装配面声明」列的 ✅/❌ 与行号即声明面口径的机读证据）：

| # | 键 | 配置路径 | 注册表缺省 | 装配面声明 | 消费者（注册表 `consumers` 原文要旨） |
|---|---|---|---|---|---|
| 1 | `aip` | `aip`（顶层，非 `capabilities.*`） | `{enabled:true}` | ✅ `cordis.patch.yml:27` | `tools/register.js` catalog + `api.js` `/tools` 端点 |
| 2 | `auditlog` | `capabilities.auditlog` | `AUDITLOG_DEFAULTS`（`lib/auditlog/config.js:39`） | ❌ 未声明 ⇒ 走缺省 | `lib/index.js` `apply()` → `mountAuditLog`、`lib/auditlog/sink.js` |
| 3 | `discovery` | `capabilities.discovery` | `DISCOVERY_DEFAULTS`（`enabled:false`） | ✅ `cordis.patch.yml:56`（`enabled:false`） | **零消费者**（已退役，见下第 4 条需求） |
| 4 | `injectBudget` | `capabilities.injectBudget` | `{enabled:true, perItemBytes:3072, perBlockBytes:12288, totalBytes:32768, headBytes:2048, tailBytes:1024}` | ❌ 未声明 ⇒ 走缺省 | `comms/inject-budget.js`、`engine/dispatch.js`、`tools/handoff-tools.js`、`tools/swarm-comms.js`、`tools/handoff-assert-guard.js` |
| 5 | `logs` | `capabilities.logs` | `{enabled:false}` | ✅ `cordis.patch.yml:101`（`enabled:true`，**覆盖**注册表缺省） | `tools/log-tools.js` 的 `log_export` 注册 |
| 6 | `trajectory` | `capabilities.trajectory` | `TRAJECTORY_DEFAULTS`（`enabled:true` / `autoFail:false` / `failConfidence:0.85`） | ✅ `cordis.patch.yml:58` | `index.js` 桥接订阅 |
| 7 | `verify` | `capabilities.verify` | `VERIFY_DEFAULTS`（`enabled:true`） | ✅ `cordis.patch.yml:95`（`mode:advisory`） | `index.js` `mountVerify` 捕获 hook（只捕获证据落台账） |
| 8 | `watch` | `capabilities.watch` | `WATCH_DEFAULTS`（`intervalsMinutes:[10,20,30]` / `maxMissed:3` / `scanIntervalMinutes:1`） | ✅ `cordis.patch.yml:72` | `index.js` watchdog + `watch/lane-heartbeat.js` |
| 9 | `worktree` | `capabilities.worktree` | `{enabled:true, mergeAgent:{enabled:false, model:null, timeoutMs:600000}}` | ✅ `cordis.patch.yml:82` | `tools/lane-tools.js` 三工具注册 |

#### Scenario: 键集与冻结清单双向一致

- **WHEN** 读取 `CAPABILITY_REGISTRY.map(e => e.key).sort()`
- **THEN** 结果 SHALL 等于 `aip,auditlog,discovery,injectBudget,logs,trajectory,verify,watch,worktree`
- **AND** 条数 SHALL 等于 9，两向差集均 MUST 为空

#### Scenario: 声明面口径与注册表口径分离

- **WHEN** 统计 `cordis.patch.yml` 引擎行 `config:` 下的能力声明段
- **THEN** 顶层 SHALL 只有 `aip` 一段（`:27`），`capabilities:` 段（`:52`）下 SHALL 只有 `discovery`（`:56`）/ `trajectory`（`:58`）/ `watch`（`:72`）/ `worktree`（`:82`）/ `verify`（`:95`）/ `logs`（`:101`）六段
- **AND** 声明段合计 SHALL 等于 7，`injectBudget` 与 `auditlog` MUST NOT 在 patch 中出现
- **AND** 该 7 ≠ 注册表 9 的差额 SHALL 被解释为「走注册表缺省」而不是「能力缺失」

#### Scenario: 声明面可覆盖注册表缺省

- **WHEN** 某键在注册表的缺省为关闭而在 patch 中显式开启（本仓实例 = `logs`）
- **THEN** 生效值 SHALL 取 patch 声明值
- **AND** 注册表缺省 MUST NOT 被当作生效值引用

### Requirement: 每个能力键携带配置路径、缺省与消费方三元组

每个注册表条目 MUST 至少含 `key` / `path` / `default` / `consumers` 四字段，`path` SHALL 为字符串数组（顶层键为长度 1），`consumers` SHALL 为非空字符串数组。
缺省值 MUST 单点定义，MUST NOT 在实现侧散落同义字面量（`injectBudget` 的四层阈值唯一源 = 该条目；`auditlog` 缺省唯一源 = `AUDITLOG_DEFAULTS`）。

#### Scenario: 缺省值不复制

- **WHEN** 需要 `auditlog` 的缺省读数
- **THEN** 唯一来源 SHALL 是 `lib/auditlog/config.js:39` 的 `AUDITLOG_DEFAULTS`
- **AND** `lib/assembly/schema.js:53` SHALL 只引用该常量，MUST NOT 内联第二份数值

#### Scenario: 消费方可对到仓内模块

- **WHEN** 任取一条 `consumers` 条目
- **THEN** 其点名模块 SHALL 在 `lib/` 下存在（或为已登记退役说明）
- **AND** 无法对到模块的消费方条目 SHALL 按缺陷登记，MUST NOT 当作无消费者

### Requirement: `topic` 已删出注册表且不得被恢复为能力键

`topic` MUST NOT 出现在 `CAPABILITY_REGISTRY` 中，MUST NOT 被列为第十个能力键。
配置路径 `capabilities.topic` 子键保留，但其归属 SHALL 为**面板行**，唯一读点 = `lib/panel/topic-assembly.js:58` 的 `readPanelTopicConfig()`；热更许可由 `lib/hot/config-watch.js` 的 `PANEL_OWNED_CAPS_KEYS` 承接。

#### Scenario: 不得数成十键

- **WHEN** 校验能力键集
- **THEN** `topic` SHALL 不在结果集中
- **AND** 任何把 `topic` 列为能力键的写法 SHALL 判为错误（正确表述：「已删出注册表，归属迁至面板行」）

#### Scenario: 子键仍在但归属面板行

- **WHEN** 读取 `capabilities.topic` 配置子键
- **THEN** 唯一读取点 SHALL 是 `lib/panel/topic-assembly.js:58` 的 `readPanelTopicConfig()`
- **AND** 引擎侧 MUST NOT 出现第二处读取点

### Requirement: `discovery` 是「键保留 + 实现已删」

`discovery` 键 MUST 保留在注册表中，其缺省 SHALL 为 `enabled:false`，`consumers` SHALL 显式标注「已退役、零消费者」。
把该值改回 `true` MUST 只恢复「缺省读取」，MUST NOT 被理解为恢复已删除的实现。

#### Scenario: 改回 true 不复活实现

- **WHEN** 将 `capabilities.discovery.enabled` 置为 `true`
- **THEN** 生效的 SHALL 只有缺省读取路径
- **AND** `POST /api/dsh-punky-swarm/discover` 与 `GET /.well-known/aip` 两条路由 MUST NOT 因此重新出现

#### Scenario: 删键不是选项

- **WHEN** 考虑「既然零消费者，是否删除该键」
- **THEN** 结论 SHALL 为保留 —— 删键会连带改注册表键集与热更未知能力键的拒名单
- **AND** 该处置 MUST 记在注册表条目注释里（`lib/assembly/schema.js:29-30`）

## 真源对账 (Evidence)

> 锚：`D:\dsh\Punky-multi-agent-engine`，`HEAD = 05451a5`（2026-12-02 实测，`git status --porcelain` = 0 行）。命令一律在包根 `packages/dsh-punky-swarm` 执行。

| 断言 | 真源锚 | 复跑命令 | 现值 |
|---|---|---|---|
| 九键键集与条数 | `lib/assembly/schema.js:27` `CAPABILITY_REGISTRY` | `& node -e "import('./lib/assembly/schema.js').then(m=>console.log(m.CAPABILITY_REGISTRY.map(e=>e.key).sort().join(',')))"` | `aip,auditlog,discovery,injectBudget,logs,trajectory,verify,watch,worktree` / 9 |
| 逐键配置路径与缺省 | 同上 `:28`/`:31`/`:32`/`:33`/`:34`/`:40`/`:41`/`:44`/`:53` | `& node -e "import('./lib/assembly/schema.js').then(m=>{for(const e of m.CAPABILITY_REGISTRY)console.log(e.key,JSON.stringify(e.path),JSON.stringify(e.default))})"` | 与上表一致 |
| 声明面 7 段（`aip` + 6） | `cordis.patch.yml:27` / `:52` / `:56` / `:58` / `:72` / `:82` / `:95` / `:101` | `Select-String -Path cordis.patch.yml -Pattern '^\s+(aip|capabilities|discovery|trajectory|watch|worktree|verify|logs):'` | 8 行（含容器 `capabilities:`）⇒ 声明段 7 |
| `injectBudget` / `auditlog` 未声明 | `cordis.patch.yml` 全文 | `(Select-String -Path cordis.patch.yml -Pattern 'injectBudget|auditlog').Count` | `0` |
| `auditlog` 缺省单点 | `lib/auditlog/config.js:39` `AUDITLOG_DEFAULTS` | `& node -e "import('./lib/auditlog/config.js').then(m=>console.log(JSON.stringify(m.AUDITLOG_DEFAULTS)))"` | `{"enabled":true,"keepDays":14,...}` |
| `topic` 不在注册表 | `lib/assembly/schema.js:45-48`（注释）＋ `:54` 表尾 | `& node -e "import('./lib/assembly/schema.js').then(m=>console.log(m.CAPABILITY_REGISTRY.some(e=>e.key==='topic')))"` | `false` |
| `topic` 读点唯一 | `lib/panel/topic-assembly.js:58` `readPanelTopicConfig` | `Select-String -Path lib\**\*.js -Pattern 'readPanelTopicConfig'` | 定义 1 处（`:58`）＋调用点 `:130`/`:222` |
| 九键在役有判据 | `test/assembly-schema.test.js:94` | `Select-String -Path test\assembly-schema.test.js -Pattern 'all 9 capability keys'` | 命中 1 行 |

## 约束

| # | 约束 | 复核方式 |
|---|---|---|
| CC-C1 | 本文件 MUST NOT 引入 `CAPABILITY_REGISTRY` 之外的键，MUST NOT 把 `topic` 列为能力键 | 九键表与 `CAPABILITY_REGISTRY` 双向差集为空 |
| CC-C2 | 「9 = 注册表口径」与「7 = 声明面口径」MUST 同时在场，缺一即漏项 | 两处读数均可复跑，且差额有明文解释 |
| CC-C3 | 引用规模/件数 MUST 写「锚 + 复跑命令 + 现值」三件套，锚失效以命令现值为准 | 本文件全部数量断言均带命令 |
| CC-C4 | 本文件 MUST NOT 复制 `docs/criteria-ledger.md` / `scripts/README.md` 的读数表体，只允许指针式引用 | 只出现指针，不出现第二份读数表 |
