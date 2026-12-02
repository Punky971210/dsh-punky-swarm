# Spec Delta

## Purpose

定义装配三行的行序契约、九个 core port 键与「跨行只经 corePort」的依赖方向，使层位与依赖方向成为可复核断言，而不是只活在注释里的口头纪律。

## ADDED Requirements

### Requirement: 装配三行按 guard 前、引擎中、面板后排序

`cordis.patch.yml` 的 `- insert:` 列表 SHALL 按 `dsh-punky-guard` → `dsh-punky-swarm` → `dsh-punky-panel` 的行序装配。行序是契约，不是口味；现值行号为 `19` / `21` / `182`。

#### Scenario: 行号升序

- **WHEN** 在 `packages/dsh-punky-swarm` 复跑 `Select-String -Path cordis.patch.yml -Pattern '^\s+- id: (dsh-punky-(guard|swarm|panel))$'`
- **THEN** 命中 SHALL 依次为 `dsh-punky-guard`、`dsh-punky-swarm`、`dsh-punky-panel`，且行号 SHALL 升序

#### Scenario: guard 晚于引擎行的失效形态

- **WHEN** guard 行被排到引擎行之后
- **THEN** core 装配期 SHALL 取不到 `corePort('guard')`，SHALL 只落一条 warn 并进入零拦截态（不报错）；该状态 SHALL 判为漏拦，属越基线

#### Scenario: 面板早于引擎行的失效形态

- **WHEN** panel 行被排到引擎行之前
- **THEN** 其首次 `corePort(...)` SHALL 抛 `PORT_NOT_READY`，属越基线

### Requirement: 三行中只有引擎行声明配置

`cordis.patch.yml` 三行中 SHALL 只有 `dsh-punky-swarm` 行写 `config:`。guard 行 SHALL NOT 写（其唯一源是引擎行的配置快照，经 `mount()` 入参取得）；panel 行 SHALL NOT 写（经 `corePort('config').read()` 取）。

#### Scenario: 第二份配置导致恒放行

- **WHEN** 给 guard 行另写一份 `config:`
- **THEN** 其生效来源 SHALL 变为该份；写入空表时护栏 SHALL 恒放行（ALLOW）；该形态 SHALL 判为越基线

### Requirement: 九个端口键与四条端口语义

`lib/core-ports.js` SHALL 登记九个端口键：`config`、`store`、`hooks`、`presets`、`toolFace`、`httpSurface`、`batchFeed`、`panelSurface`、`guard`。模块 SHALL 同时满足四条语义：未登记即 fail-closed、同键一次性、批量登记原子、模块零依赖。

端口表（逐名，9 件，登记点 = 实现归属）：

| # | 键 | 对应单点 | 登记点 |
|---|---|---|---|
| 1 | `config` | X-1 `runtime.json` 快照 | `lib/hot/config-watch.js#start` |
| 2 | `store` | X-2 批状态与事件流 | `lib/index.js`（`createStorePort`） |
| 3 | `hooks` | X-3 三订阅者冻结节序 | `lib/index.js`（`createHooksPort`） |
| 4 | `presets` | X-4 presetCatalog | `lib/index.js`（`loadPresetTable` 之后） |
| 5 | `toolFace` | X-5 常驻工具名单 | `lib/index.js`（`registerResident` 之前） |
| 6 | `httpSurface` | X-6 延迟绑定 HTTP 面 | `lib/index.js`（`bindHttpSurfaceDeferred`） |
| 7 | `batchFeed` | X-7 批次文件读面 | `lib/index.js`（`createBatchFeed`） |
| 8 | `panelSurface` | L1 面板装配体 | `lib/panel/index.js#apply` |
| 9 | `guard` | 护栏装配入口 | `lib/guard/index.js#apply` |

#### Scenario: 键集与实现两侧相等

- **WHEN** 在 `packages/dsh-punky-swarm` 用同一正则复跑两侧：`Select-String -Path lib\core-ports.js -Pattern '^\s*(//\s*)?\|\s*\d+\s*\|\s+`([a-zA-Z]+)`' -AllMatches`（实现侧表在块注释里，故 `//` 前缀可选；spec 侧同正则直接核对本文件端口表），取捕获组 2 后 `Sort-Object -Unique`
- **THEN** 两侧键集 SHALL 相等，且各为 9 个键（实测字典序 `batchFeed,config,guard,hooks,httpSurface,panelSurface,presets,store,toolFace`），`EQUAL=True`

#### Scenario: 未登记键不得静默返回

- **WHEN** 任一行调用 `corePort('<未登记键>')`
- **THEN** SHALL 抛出 `PORT_NOT_READY`，SHALL NOT 返回 `undefined` 让调用方静默走空分支

#### Scenario: 一次性与原子

- **WHEN** 同一键被第二次登记
- **THEN** SHALL 抛 `DUPLICATE_CORE_PORT`；确需换持有者时 SHALL 先 `unregisterCorePort` 再登记，并在调用点写明理由
- **AND** 批量登记中任一键冲突时 SHALL 整批不生效，SHALL NOT 留半登记态

#### Scenario: 模块零依赖可核

- **WHEN** 检查该模块的 import 语句
- **THEN** import 条数 SHALL 为 0（含 node 内建），以保持其为 import 图上的叶子（首求值环 SHALL 为 0）

### Requirement: 跨行只经 corePort

引擎行与面板行 SHALL NOT 直接 import 对方的实现模块；一行需要另一行能力时 SHALL 只能经 `corePort(name)` 取得。跨行唯一合法的热更面 SHALL 为 `corePort('config').subscribe`，SHALL NOT 直挂对方行事件。

#### Scenario: 话题能力已扶正面板行（反例形态）

- **WHEN** 面板行需要读话题配置
- **THEN** SHALL 经面板行自身实现（`lib/panel/topic-assembly.js`）读取，SHALL NOT import 引擎行；失效形态是能力留在引擎行、面板行反向 import 引擎，该形态 SHALL 判为越界

#### Scenario: 越界零残留

- **WHEN** 审计核对引擎行运行态字段集
- **THEN** 现值 SHALL 为 16 个字段，且 SHALL NOT 含 `topicRuntime` / `topicAttachUn` / `panelStream` 三字段（话题能力扶正时三字段真删除，SHALL NOT 留空壳）

### Requirement: preset 插件清单的唯一真源是 patch 第二段

运行时插件清单的唯一真源 SHALL 是 `cordis.patch.yml` 第二段 `- insert:`（preset 注册行 `dsh-agent-preset-punky`）的 `config.plugins`。`presets/punky-preset/agent.cordis.yml` 与宿主侧 `~/.dsh/.agent-presets/punky-preset/` SHALL 均为不生效副本。

#### Scenario: 误把副本当生效面导致双挂

- **WHEN** 审计或改动人把副本当作生效清单并据此改插件
- **THEN** 运行时 SHALL 仍按 patch 内清单装配；此时同名插件 SHALL 出现双挂征兆（重复注册 / 全部 401），该状态 SHALL 判为越基线

### Requirement: 域依赖口径是棘轮

域依赖口径 SHALL 为棘轮：`.punky/arch.yml` 白名单冻结当前实测现状，只阻止新增坏边，不追溯历史。规格 SHALL 只登记口径、复跑命令与现值，SHALL NOT 主张该检查 `exit 0`。

#### Scenario: 现值登记而非通过判据

- **WHEN** 在 `packages/dsh-punky-swarm` 复跑 `node scripts/arch-check.mjs`
- **THEN** 现行读数 SHALL 为 `exit 1`，计数 `files=201 specifiers=733 crossEdges=284 allowedPairs=72`（4 个未授权域对 / 5 条边）；此读数是登记值，SHALL NOT 被表述为「已通过」

#### Scenario: 新增坏边才变红

- **WHEN** 新增一条白名单外的跨域 import
- **THEN** 该命令的未授权域对计数 SHALL 上升而变红；历史坏边 SHALL NOT 因新增检查而追溯变红
