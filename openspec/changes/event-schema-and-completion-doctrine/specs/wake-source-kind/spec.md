# Spec Delta · 唤醒消息来源戳

## Purpose

让「插件注入的成员回报」与「用户指令」在消息面上可区分：`swarm_report` 触发的 Leader 唤醒以 user 角色投递，
下游消费者（压缩审计、Weave 参考来源门等）需要按 `source.kind` 辨来源，而不是按正文猜。

## ADDED Requirements

### Requirement: 唯一盖章点

唤醒消息的来源标识 SHALL 只在 provider 边界盖一次：`lib/provider-dsh/agent.js` 的 `notifyLeader` 在调用宿主
`followup(message)` 之前构造新对象并写入 `source.kind`；SHALL NOT 在各调用点分别设置。

#### Scenario: 盖章值可核

- **WHEN** 在 `packages/dsh-punky-swarm` 跑 `node --test test/worker-notify-wake.test.js`
- **THEN** 断言 `msg.source.kind === 'plugin:punky-swarm'` 的用例 SHALL 通过

### Requirement: 常量单一真源

来源标识 SHALL 取自模块导出的常量 `SWARM_WAKE_SOURCE_KIND`（值 `plugin:punky-swarm`），
SHALL NOT 在别处硬编码同一字面量。

#### Scenario: 字面量不散落

- **WHEN** 在 `lib/` 下扫字面量 `plugin:punky-swarm`
- **THEN** 命中 SHALL 只在 `lib/provider-dsh/agent.js` 的常量定义与注释处（且注释须说明宿主 profile 的
  `compaction-weave-gate.engine.extraReferenceSourceKinds` 需同步登记该值）

### Requirement: 不改入参、不吞畸形输入

盖章 SHALL 新建对象，SHALL NOT 原地修改传入的 `message`；`message.source` SHALL 仅在是**平凡对象**时被展开，
字符串 / 数组等非对象 SHALL 当作空对象处理（防 `{...'ab'}` 展开成 `{0:'a',1:'b'}` 这类伪结构）。

#### Scenario: 畸形 source 不被展开

- **WHEN** 以 `{source:'ab'}` 作为 `message` 调 `notifyLeader`
- **THEN** 透传给 `followup` 的对象 SHALL 为 `source.kind === 'plugin:punky-swarm'` 且 SHALL NOT 含 `0`/`1` 数字键

### Requirement: 宿主侧登记为前提

该标识 SHALL 在宿主 profile 的 `compaction-weave-gate.engine.extraReferenceSourceKinds` 中登记，
否则该来源会落进「未知来源」路径；未登记的部署 SHALL 被视为部署前提未满足，而非本仓缺陷。

#### Scenario: 登记可核

- **WHEN** 在部署机读 `~/.dsh/profiles/<profile>/cordis.patch.yml` 的 `extraReferenceSourceKinds`
- **THEN** 列表 SHALL 含 `plugin:punky-swarm`
