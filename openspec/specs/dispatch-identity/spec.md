# dispatch-identity Specification

## Purpose
定义引擎自派 worker 时的成员身份契约：名字必须在宿主侧合法、可读、可从批次数据复算，撞名时有降级路径，
且名字本身不得成为任何判定的输入。目的是让"这一轮是谁在跑"在会话标题与名册里可读，同时不把展示层
的身份引入治理链。

## Requirements

### Requirement: 引擎自派时声明成员名

引擎派发 lane 时 MUST 向宿主 activation spec 顶层传 `name`，形态为 `<lane-slug>-<批次哈希前 4 位十六进制>`。
`lane-slug` MUST 归一化为宿主合法形式；名字 MUST 满足宿主的 `^[a-z][a-z0-9-]{0,31}$` 且不得为 `lead`。

#### Scenario: 合法名与批次哈希一致

- **WHEN** 以批次 id `punky-skill-merge-20261203` 派发 lane `p1-spec`
- **THEN** 宿主侧成员名 SHALL 为 `p1-spec-224b`，其中 `224b` SHALL 等于 `sha256('punky-skill-merge-20261203')` 的前 4 个十六进制字符

#### Scenario: lane id 含非法字符时归一化

- **WHEN** lane id 含大写字母、下划线或连续连字符
- **THEN** 归一化后的 slug SHALL 只含 `[a-z0-9-]`、SHALL 以字母起首、SHALL 在截断后长度不超过 32 且不再以连字符结尾

#### Scenario: lane id 归一化后为空

- **WHEN** lane id 归一化后得到空串（例如全为非法字符）
- **THEN** slug SHALL 回退为固定占位词，且最终名字 SHALL 仍满足宿主合法形式

### Requirement: 撞名时降级而不失败

宿主报告成员名重复或非法时，引擎 MUST 剥掉 `name` 并重试一次派发；重试成功后成员 SHALL 以宿主默认名
运行，MUST NOT 因此判派发失败，也 MUST NOT 进入重试循环。

#### Scenario: 宿主报重名

- **WHEN** 宿主返回重名错误
- **THEN** 引擎 SHALL 在剥掉 `name` 后重试一次，且该次成功时 SHALL 记录一条可核的降级告警

#### Scenario: 重试仍失败

- **WHEN** 剥掉 `name` 的重试仍失败
- **THEN** 引擎 SHALL 按既有派发失败路径处置，MUST NOT 无限重试

### Requirement: 成员名可从事件面复算

成员名 MUST 是 `(batchId, lane)` 的纯函数输出。派发事件 MUST NOT 携带 `name` 字段；审计需要名字时
MUST 能从事件已带的 `lane` 与批文件给出的 `batchId` 现算得到。

#### Scenario: 从事件面复算

- **WHEN** 审计只拿到派发事件的 `lane` 与所属批次的 `batchId`
- **THEN** 按本契约的派生规则复算 SHALL 得到与宿主侧完全相同的名字

#### Scenario: 名字成为判定输入时须重新评估

- **WHEN** 任何判据开始以成员名作为归属、权限或去重依据
- **THEN** 「事件不携带 name」这一决定 SHALL 失效，MUST 重新评估是否落字段

### Requirement: 成员名不参与判定

成员名 MUST 只用于宿主会话标题与名册展示。交接、认领、结算、门禁等全部判定 MUST 以 lane id 与
worker 会话 id 为依据，MUST NOT 读取成员名。

#### Scenario: 名册里同一 lane 的旧代

- **WHEN** 同一 `(batchId, lane)` 存在被标记为已取代的旧成员行
- **THEN** 判定链 SHALL 只认活行，且 SHALL NOT 因两代名字相同而混淆（区分依据是会话 id）

#### Scenario: 名字降级后治理不受影响

- **WHEN** 成员回落为宿主默认名
- **THEN** 该 lane 的交接与结算 SHALL 照常进行，MUST NOT 因名字不同而产生任何门禁差异
