# Spec Delta

<!-- 追溯性 capability：本文件描述 packages/dsh-punky-swarm 工作树中已实现的引擎自持身份与干预节流观察面。
     意图来源为 plan/intent.md 的 SP-01…SP-20；不读 git diff 正文。 -->

## Purpose

定义集群治理引擎如何在不依赖宿主名册的前提下自持身份寻址能力，并给出一条只观察不拒绝的干预节流观察面与被
`batch_status` 读出的 lane 活动时长契约。这四条需求共同保证「谁在跑、跑了多久、Leader 该不该再追问」可由引擎
自身回答，而不是每次都指望宿主名单与人的记忆。

## ADDED Requirements

### Requirement: 四层身份寻址

引擎 SHALL 自持一张身份索引，并按 id → name → title → roster 的固定顺序解析目标名，MUST NOT 因某行 `title`
字面量等于另一行 id 而改变该顺序。同名 `title` SHALL 取插入序最后一条并落一条 warn；四层皆不命中时 SHALL
返回 `null` 而非猜测。该索引 MUST NOT 被用于批归属判定。

#### Scenario: title 字面量与他人 id 冲突时 id 优先

- **WHEN** 身份索引中存在 A 行 `title` 为 `agent-9`，同时存在 B 行 id 为 `agent-9`
- **THEN** 解析 `agent-9` SHALL 以 `via:'id'` 命中 B 行，而不得命中 A 行
- **AND** 结果对象 SHALL 携带 `via` 字段标明命中层级

#### Scenario: 同名 title 取最后一条并告警

- **WHEN** 两行身份携带完全相同的 `title`，且此前无 id 或 name 命中
- **THEN** 解析结果 SHALL 等于插入序最后一条
- **AND** warn 告警 SHALL 恰被调用一次

#### Scenario: 四层全 miss 不猜

- **WHEN** 目标名在 id、name、title、宿主 roster 四层均不存在
- **THEN** 解析函数 SHALL 返回严格 `null`
- **AND** MUST NOT 返回任意一条近似行或抛出未定义错误

### Requirement: 干预节流观察面

每次**放行**的 `send_message` MUST 落一条 `intervention.observed` 事件，载荷 SHALL 含 `durationMs` /
`sinceCheckpointMs` / `hasCheckpoint` / `sinceLastInterventionMs`，前两者允许 `null` 但键 MUST NOT 缺席。
`observe` 缺省 `true`、`enforce` 缺省 `false`、`windowMs` 缺省 `300000`；`enforce` 为 `false` 时守卫 MUST
只观察不拒绝，且判据 SHALL fail-open（无基线 / 超窗口 / 自基线后有干预外事件 ⇒ 放行）。

#### Scenario: enforce 关闭时只观察不拒绝

- **WHEN** `enforce` 为 `false` 且 Leader 在窗口内对同一 lane 发出第二条 `send_message`
- **THEN** 该次调用 SHALL 放行
- **AND** 事件面 SHALL 出现一条 `intervention.observed`，其 `hasCheckpoint` 为布尔值

#### Scenario: 目标解析不回本批 lane 时不落事件

- **WHEN** `send_message` 的目标名无法解析回本批任一 lane
- **THEN** 调用 SHALL 放行
- **AND** MUST NOT 落 `intervention.observed` 事件

#### Scenario: 窗口零值不静默失效

- **WHEN** 配置给出 `windowMs ≤ 0` 或非数值
- **THEN** 解析 SHALL 回落缺省 `300000` 并产生一条响亮 warn
- **AND** 判据 MUST NOT 因该非法值退化为恒放行

### Requirement: lane 活动时长读面与渲染

`batch_status` 单批读面 SHALL 含 `laneActivity`，其键集 MUST 等于 `lanes` 键集，每项 SHALL 含 `state` /
`terminal` / `runningSince` / `durationMs`；终态 lane SHALL 为 `terminal:true` 且 `durationMs:null`。
单批回执文本 SHALL 含 `activity=` 段：非终态 lane 以 `<lane>=<N>m` 或 `<lane>=n/a` 呈现，终态 lane 只以
`(+N terminal)` 计数；`runningSince` 为 `null` 时 MUST NOT 渲染成 `0m`；多批列表读面 MUST NOT 投影
`laneActivity`。

#### Scenario: 未派发 lane 双 null 不冒充零耗时

- **WHEN** 某 lane 尚未派发，其 `runningSince` 与 `durationMs` 均为 `null`
- **THEN** 回执文本 SHALL 呈现该 lane 为 `n/a`
- **AND** MUST NOT 呈现为 `0m`

#### Scenario: 终态 lane 只计数不铺开

- **WHEN** 批内存在已结算 lane
- **THEN** 回执 `activity=` 段 SHALL 以 `(+N terminal)` 汇总呈现
- **AND** MUST NOT 逐条展开这些终态 lane 的时长

#### Scenario: 多批列表不投影活动时长

- **WHEN** 调用方以「列全部批次」口径读取
- **THEN** 回执 MUST NOT 含 `laneActivity` 或 `activity=` 段

### Requirement: 工具描述承载使用指引并受长度上限约束

`batch_status.description` SHALL 提及 `laneActivity` 语义（每 lane 已跑时长、终态标 `terminal`）且长度
MUST ≤ 220 字符；`log_export` 描述 SHALL 含成员停摆取证用途；`member_settle` 描述 SHALL 含「只能喊 / 才能收 /
不经过干预节流守卫 / `settle(failed)` 不代表成员已停」。该使用指引 MUST 落在工具定义面，MUST NOT 通过修改
`presets/punky-preset/references/discipline.md` 承载。

#### Scenario: 描述长度与要素同时成立

- **WHEN** 读取 `batch_status` 的工具描述
- **THEN** 其长度 SHALL ≤ 220 字符
- **AND** 文本 SHALL 命中 `laneActivity` 语义要素

#### Scenario: 纪律索引未被扩写

- **WHEN** 比对 `presets/punky-preset/references/discipline.md` 与基线 `81f7b3d`
- **THEN** 该文件 SHALL 零 diff
- **AND** 三条使用指引 SHALL 均在工具定义面各自命中
