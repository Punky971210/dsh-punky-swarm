# Spec Delta

## Purpose

定义引擎能力注册面的键集、每键的配置路径与消费者，使审计能对着实现复核能力面，而不是对着文档复核文档。

## ADDED Requirements

### Requirement: 能力注册面恰有九个键

引擎的能力注册表 SHALL 恰含九个键：`aip`、`auditlog`、`discovery`、`injectBudget`、`logs`、`trajectory`、`verify`、`watch`、`worktree`。每个键 SHALL 带配置路径、缺省值与消费者三项。键集是注册面的事实，SHALL NOT 由任何文档另行发明或增补。

#### Scenario: 键集与基线一致

- **WHEN** 在 `packages/dsh-punky-swarm` 复跑 `node -e "import('./lib/assembly/schema.js').then(m=>console.log(m.CAPABILITY_REGISTRY.map(e=>e.key).sort().join(',')))"`
- **THEN** 输出 SHALL 为 `aip,auditlog,discovery,injectBudget,logs,trajectory,verify,watch,worktree`（9 键）；任缺一键或多出一键 SHALL 判为越基线

#### Scenario: 每键三元组齐备

- **WHEN** 读注册表任一条目
- **THEN** 条目 SHALL 含配置路径、缺省值、消费者清单三项，缺任一项 SHALL 判为越基线

### Requirement: 装配声明面少于注册面

`cordis.patch.yml` 引擎行 SHALL 只声明注册面九键中的七个（`aip` 顶层 + `capabilities.` 下六个）；`injectBudget` 与 `auditlog` SHALL 不出现在 patch 中，走各自缺省。「九」是注册表键集，不是 patch 段数。

#### Scenario: 数 YAML 节点不得误判缺项

- **WHEN** 审计在引擎行 `config:` 下数能力段
- **THEN** 读数 SHALL 为 7，且这 7 ≤ 注册面 9 SHALL 视为预期结果，SHALL NOT 据此判定 `injectBudget` / `auditlog` 缺失

#### Scenario: 两个缺省键仍然生效

- **WHEN** 读 `injectBudget` 与 `auditlog` 的运行期缺省
- **THEN** `injectBudget` SHALL 为启用（预算位 3072 / 12288 / 32768 / 2048 / 1024 字节），`auditlog` SHALL 为开启；两者 SHALL NOT 因 patch 未声明而失效

### Requirement: 已退役能力键保留而实现不保留

`discovery` SHALL 保留为注册表键、缺省 `false`、零消费者；其实现与对外 HTTP 路由已删除。把该键改回 `true` SHALL 只恢复「缺省读取」，SHALL NOT 恢复已删实现。

#### Scenario: 改回 true 不恢复能力

- **WHEN** 把装配面 `capabilities.discovery.enabled` 改为 `true` 并重启
- **THEN** 引擎 SHALL 只读到该配置值，且 SHALL NOT 出现任何发现面端点或消费者被重新装配

#### Scenario: 缺省值不变

- **WHEN** 不声明该键
- **THEN** 该键的生效值 SHALL 为 `false`

### Requirement: 能力键集合不含面板话题能力

注册面 SHALL NOT 含 `topic` 键。面板话题配置的读取面归面板行（`lib/panel/topic-assembly.js#readPanelTopicConfig`）；其配置子键保留，但归属面板行，不归能力注册面。

#### Scenario: 不得数成第十键

- **WHEN** 把注册表键集与任何能力表求并
- **THEN** `topic` SHALL 不在键集内；凡把它列为能力键的表述 SHALL 判为越基线

#### Scenario: 话题配置仍可读

- **WHEN** 面板行读取话题配置
- **THEN** SHALL 经面板行自身的读取面取得，SHALL NOT 经能力注册面
