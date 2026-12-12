# Spec Delta · 事件 schema 版本化与只读 replay 投影

## Purpose

给批事件面一个**可机器比对的版本标识**与一个**只读折叠读面**，使跨版本 / 跨批次的事件形状差异可判定，
而不是靠人读 `log_export` 的 markdown 投影判断「这批是不是老格式」。

## ADDED Requirements

### Requirement: 事件携带 schema 版本

`newEvent` 产出的每条事件 SHALL 携带整数键 `schema`，取值恒等于 `EVENT_SCHEMA_VERSION`（当前 `1`）。
既有键 `ts` / `type` 与调用方传入的 `fields` 的键名与语义 SHALL 保持不变；`schema` SHALL NOT 覆盖任何调用方字段。

#### Scenario: 新事件带版本

- **WHEN** 在 `packages/dsh-punky-swarm` 跑 `node -e "import('./lib/state/store/events.js').then(async m=>{const s=await import('./lib/state/event-types.js');console.log(m.newEvent(s.EVT_BATCH_PHASE,{x:1}).schema)})"`
- **THEN** 输出 SHALL 为 `1`，且返回对象 SHALL 同时含 `ts`、`type`、`x` 三个既有键

#### Scenario: 覆盖面无绕过路径

- **WHEN** 在 `lib/` 下扫 `events.push({`（字面量直推事件对象）
- **THEN** 命中数 SHALL 为 `0`；`events.push(` 总数 SHALL 全部以 `newEvent(` 为参数（当前 47 处）

### Requirement: 旧批零迁移可读

对不含 `schema` 字段的历史批，投影 SHALL 正常返回结果，`schemaVersion` SHALL 为 `0`，SHALL NOT 抛错。

#### Scenario: 旧批不抛错

- **WHEN** 对 `{events:[{ts:'t',type:'x'}], lanes:{}}` 跑 `projectReplay`
- **THEN** 返回 SHALL 含 `schemaVersion === 0`，且进程退出码 SHALL 为 `0`（不抛）

### Requirement: 投影返回四键闭集

`projectReplay(batch)` SHALL 返回**恰好四个键**：`verdict`、`lanes`、`anomalies`、`schemaVersion`。
`verdict` SHALL ∈ `{merged, failed, skipped, conflict, running, unknown}`；`anomalies[].kind` SHALL ∈
`{malformed-event, unknown-lane, illegal-transition, legacy-schema, schema-invalid, mixed-schema}`；两个闭集 SHALL 以 `Object.freeze` 常量化并导出。

#### Scenario: 键集与闭集

- **WHEN** 对任一合法批跑 `projectReplay` 并 `Object.keys()` 结果
- **THEN** 键集 SHALL 恰为上述四键（顺序不约束）；且当 `anomalies` 非空时每个元素的 `kind` SHALL 落在六值闭集内

### Requirement: 非法 schema 逐条可定位

对 `schema` 键**在场**但值不满足「整数且 `>= 1`」的事件（字符串版本、浮点、`0`、负数），投影 SHALL 产出一条
`{ kind: 'schema-invalid', index, schema }`，其中 `index` 为该事件在 `events` 的下标、`schema` 为该键**原值**（SHALL NOT 做类型转换）；
该事件 SHALL NOT 计入 `schemaVersion` 的取值，且 SHALL NOT 被跳过——它若是 `member.settled`，其态折叠 SHALL 照常发生。
`schema` 键**缺席**的历史事件 SHALL NOT 触发该异常。

#### Scenario: 字符串版本不被读成旧批

- **WHEN** 在 `packages/dsh-punky-swarm` 跑 `node --input-type=module -e "const M=await import('./lib/engine/replay-projection.js');console.log(JSON.stringify(M.projectReplay({events:[{type:'x',schema:'1'}],lanes:{}}).anomalies))"`
- **THEN** 输出 SHALL 含 `{"kind":"schema-invalid","index":0,"schema":"1"}`（`schema` 仍是字符串 `"1"`），且 SHALL 含一条 `legacy-schema`

#### Scenario: 非法 schema 不阻断折叠

- **WHEN** 对 `{events:[{type:'member.settled',lane:'L1',to:'running',schema:'1'}],lanes:{L1:'pending'}}` 跑 `projectReplay`
- **THEN** `lanes[0].state` SHALL 为 `running`、`lanes[0].source` SHALL 为 `events`，且 `anomalies` SHALL 同时含 `schema-invalid` 与 `legacy-schema`

### Requirement: 混合批给批级读数

当 `events.length > 0` 且 `0 < schemaBearing < events.length` 时，投影 SHALL 产出**至多一条**
`{ kind: 'mixed-schema', bearing, total, schemaVersion }`，其中 `bearing` 为带合法 `schema` 的事件条数、`total` 为事件总数
（SHALL 含 malformed 事件）、`schemaVersion` 为本批最终值；该异常 SHALL NOT 与 `legacy-schema` 同时出现。

#### Scenario: 半批 v1 半批裸事件

- **WHEN** 对 `{events:[{type:'x',schema:1},{type:'y'}],lanes:{}}` 跑 `projectReplay`
- **THEN** `anomalies` SHALL 恰为 `[{"kind":"mixed-schema","bearing":1,"total":2,"schemaVersion":1}]`

#### Scenario: 全合法或全无来源时不出该异常

- **WHEN** 分别对 `{events:[{type:'x',schema:1}]}`（全带合法 schema）与 `{events:[{type:'x'},{type:'y'}]}`（全不带）跑 `projectReplay`
- **THEN** 前者 `anomalies` SHALL 为 `[]`，后者 `anomalies` SHALL 只含 `legacy-schema`（不含 `mixed-schema`）

### Requirement: 批级聚合槽只回答版本面

两个批级聚合槽 SHALL 只描述**版本维度**，SHALL NOT 承担结构维度：

- `legacy-schema` 的语义 SHALL 读作「本批**没有任何一条事件携带合法 `schema`**」，SHALL NOT 被读作「本批事件结构完好但属旧格式」——结构损坏由 `malformed-event` 逐条承载（带 `index`）。因此**全畸形批同样会得到一条 `legacy-schema`**，这是「批级槽答版本面、逐条槽答结构面」的口径选择，不是缺陷。
- `mixed-schema` 的 `bearing` / `total` SHALL 被读作**版本分布**（带合法版本 vs 不带），SHALL NOT 被读作结构质量；结构问题一律看 `malformed-event`。

#### Scenario: 全畸形批的两类信号可区分

- **WHEN** 对 `{events:[{},{}],lanes:{}}`（两条结构损坏事件）跑 `projectReplay`
- **THEN** `anomalies` SHALL 含两条**带 `index`** 的 `malformed-event`，另加**一条不带 `index`** 的 `legacy-schema{count:2}`；
  读者 SHALL 按「有 `index` = 逐条结构问题 / 无 `index` = 批级版本事实」区分，`count` SHALL NOT 被读作「损坏事件数」

### Requirement: 版本判据只覆盖 JSON 可表达值

`schema` 判据的取值域 SHALL 为 **JSON 可表达值**（键缺席 / `null` / 数字 / 字符串 / 布尔 / 对象 / 数组）。
`undefined` 与 `NaN` SHALL NOT 被视为需要覆盖的输入：`newEvent` 恒写整数版本，批文件经 `JSON.parse` 读入，
二者在该链路上**不可产生**；若以内存构造方式传入，其读面表现（`schema` 键消失 / 变 `null`）属序列化属性，不构成判据缺陷。

#### Scenario: 真实批的版本取值形态

- **WHEN** 对任一由引擎写出的批文件取事件 `schema` 取值集合
- **THEN** SHALL 只出现整数（当前恒为 `1`）；SHALL NOT 出现字符串、`null`、`undefined` 或 `NaN`

### Requirement: lane 记录可复算

`lanes` SHALL 是按 lane id 字典序排序的数组，每条记录恰 5 键 `{lane, state, terminal, events, source}`；
`source` SHALL ∈ `{events, declared, initial}`（三值穷尽且互斥），标明 `state` 取自 `member.settled` 事件折叠、批声明态、
还是 `INITIAL_LANE_STATE` 常量初值；`state` 的取值与优先级 SHALL 保持不变（折叠态 → 声明态 → 常量初值）。

#### Scenario: 同输入两次投影同形状

- **WHEN** 对同一批对象连续调用两次 `projectReplay`
- **THEN** 两次返回 SHALL 逐键相等（浅层到 `lanes` 数组元素级），且原 batch 对象 SHALL NOT 被修改

### Requirement: 投影是纯函数且不另立状态真源

`projectReplay` SHALL 零 I/O、不 push 事件、不改入参；成员态闭集、终态判定与迁移表 SHALL 单点复用
`lib/schema.js` 的 `MEMBER_STATES` / `isMemberTerminal` / `canTransitionMember`，SHALL NOT 在投影模块内另写一份字面量表。

#### Scenario: 复用面可核

- **WHEN** 读 `lib/engine/replay-projection.js` 的 import 段
- **THEN** SHALL 含自 `../schema.js` 引入上述三项；文件内 SHALL NOT 出现成员态字面量数组（如 `['pending','running',…]`）

### Requirement: 逐条异常与批级聚合槽可机械区分

`anomalies` 元素 SHALL 分两类且在形状上可区分：**逐条异常**带 `index`（`malformed-event` / `unknown-lane` / `illegal-transition` / `schema-invalid`），
**批级聚合槽**不带 `index`、改带统计字段（`legacy-schema` 带 `count`；`mixed-schema` 带 `bearing` + `total`）。
因此 `anomalies.length` SHALL NOT 被读作「缺陷事件数」；消费方须按「有 `index` = 逐条 / 无 `index` = 批级事实」区分。

#### Scenario: 全非法批的异常形状

- **WHEN** 对含两条非法 `schema`（`'1'` 与 `0`）与一条无 `schema` 事件的批跑 `projectReplay`
- **THEN** `anomalies` SHALL 含两条带 `index` 的 `schema-invalid`，外加**一条**不带 `index`、带 `count` 的 `legacy-schema`；
  且 SHALL NOT 出现 `mixed-schema`（与 `legacy-schema` 互斥）
