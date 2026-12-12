# Proposal · 事件 schema 版本化 ＋ 完成判据设计声明 ＋ 唤醒消息来源戳

> **追溯性 change（retrospective）**：本 change 描述的是 `packages/dsh-punky-swarm` **已在分支
> `slim/publish-surface-20261207` 落地**的改动（`282aa56` / `3249766` / `44fdfc6`，基线 `627d2f4`），
> 由 `sdflow-code-review` 的 finding **F-05** 触发补建 —— 报告原文：本轮 5 件实质改动没有 change 包覆盖，
> 后续 `sdflow-done verify` 无对账面（`openspec/changes/intent-scope-declaration/code-review-report.md` §1.1）。
>
> 意图生成方式：逐条转写**实现前**已有的判据源 —— 批次 `ext-survey-fix-20261211b` 的 `plan/spec.md`
> （§4.2 I-2 接口契约、AC-E1/E2/E3 共 33 条验收项）＋ 用户裁决（「I-1+I-2 直接推进」「连同注入点那一并提交」）＋
> 外部调研报告 `I-1`/`I-2` 两条建议（`exec/external-survey.md`）。**未从 `git diff` 反推意图**，故不存在
> 「拿实现自证需求」的循环。

## Why

三块改动各自解决一个已登记缺口，但此前都没有权威意图面：

1. **事件没有版本**：`events[]` 是批 JSON 内的数组，事件形状全仓 0 处携带版本标识
   （`schemaVersion` 在 `lib/` 命中 0，对照 `schema` 201 行 / 77 文件）⇒ 跨版本事件面无法机器比对，
   调参后的旧批与新批在审计侧不可区分。
2. **「完成」缺少成文判据**：`merged` 前置门链在代码里是 8 硬门 + 1 软 preflight，但纪律正文从未写下
   「agent 自报不是完成凭据」这一判据本身，外部只能从实现反推；调研报告的三方独立印证
   （TRON 五阶段门禁 / Agentao fail-closed / Qualixar 行为契约）需要一个可引用的落点。
3. **唤醒消息无来源标识**：`swarm_report` 触发的 Leader 唤醒以 user 角色投递，语义上是**插件注入的成员回报**
   而非用户指令；下游消费者（压缩审计等）无法按来源区分。

## What Changes

逐条可判定断言（每行带实现锚点；`DONE` 指「已落地」而非「已通过审计」）。

| SP | 变更（可判定断言） | 涉及面 | 实现锚点 |
|---|---|---|---|
| SP-01 | `lib/state/event-types.js` 导出 `EVENT_SCHEMA_VERSION = 1`，值为整数常量 | 状态面 | `lib/state/event-types.js:231` |
| SP-02 | `newEvent` 返回体在 `ts`/`type` 之后**只追加** `schema` 键（`schema: EVT.EVENT_SCHEMA_VERSION`），既有键名与事件类型一字不动 | 状态面 | `lib/state/store/events.js:154` |
| SP-03 | 新增 `lib/engine/replay-projection.js`，导出 `projectReplay(batch)`，返回**恰好四键** `{verdict, lanes, anomalies, schemaVersion}` | 状态面 | `lib/engine/replay-projection.js:96` |
| SP-04 | `verdict` 闭集恰 6 值（`merged/failed/skipped/conflict/running/unknown`），`anomalies[].kind` 闭集恰 4 值（`malformed-event/unknown-lane/illegal-transition/legacy-schema`），均 `Object.freeze` | 状态面 | `replay-projection.js:65` / `:68` |
| SP-05 | 每条 lane 记录恰 5 键 `{lane, state, terminal, events, source}`；`lanes` 按 lane id 字典序排序（投影可复算） | 状态面 | `replay-projection.js:161-172` |
| SP-06 | **旧批兼容**：事件无 `schema` 字段时 `schemaVersion` 为 `0` 且**不抛错**；有事件但无一带 `schema` 时追加一条聚合 `legacy-schema` anomaly（不逐条刷屏） | 状态面 | `replay-projection.js:118-121` / `:151-153` |
| SP-07 | `projectReplay` 是**纯函数**：零 I/O、不 push 事件、不改入参；成员态闭集与迁移表**单点复用** `lib/schema.js`（`MEMBER_STATES` / `isMemberTerminal` / `canTransitionMember`），不另立字面量表 | 状态面 | `replay-projection.js:61` / `:71` / `:168` |
| SP-08 | `discipline.md` §0b 新增「### 五、完成的判据：引擎侧证据 ＋ 门链合取」：明写 agent 自报降级为触发信号，门链 = **8 硬门逐门 `throw`** ＋ **1 软 preflight（`soft: true` 仅 `log.warn`，不参与合取）**，锚 `member-gates.js:184-360` | 文档面 | `presets/punky-preset/references/discipline.md:95` / `:99` |
| SP-09 | `README.md` 文档节加一行指向 §0b 的指针 | 文档面 | `packages/dsh-punky-swarm/README.md:169` |
| SP-10 | `lib/provider-dsh/agent.js` 导出 `SWARM_WAKE_SOURCE_KIND = 'plugin:punky-swarm'`，并在 `notifyLeader` 的 `followup` 调用前给消息**盖章** `source.kind`（新建对象，不原地改入参） | 工具面·宿主契约面 | `lib/provider-dsh/agent.js:34` / `:358-359` |
| SP-11 | 盖章只对**平凡对象** `message.source` 展开；字符串/数组等非对象一律当空对象处理（防 `{...'ab'}` 展开成字符索引键伪结构） | 工具面 | `lib/provider-dsh/agent.js:354-357` |
| SP-12 | 红线：本轮**不动** `commitBatch` 写序（CAS→IMM→handoffs→atomicWrite）、**不动** `member-gates.js` 八门顺序、**不动** IMM-1/2/3、**不新增** `GATE_*` 码 | 状态面 | `git diff --stat 627d2f4 -- lib/state/store.js lib/state/store/member-gates.js lib/state/gates lib/tools/handoff-tools.js package.json` ⇒ 空输出 |

## Non-Goals

- **不做事件外置轨迹文件**（JSONL）：外部对照 Agentao 有 append-only 轨迹 + 7 版冻结 schema；本轮只做**最小侵入**的版本标识 + 只读投影，不外置、不改写盘路径。
- **不做 schema 迁移/回填**：旧批保持无 `schema` 字段原样可读，不做批量重写。
- **不改宿主配置**：`compaction-weave-gate.engine.extraReferenceSourceKinds` 的 `plugin:punky-swarm` 登记在宿主 profile（`~/.dsh/profiles/next/cordis.patch.yml:423-425` 已登记），不属本仓写域。
- **不覆盖 I-3（intent/scope 提案）**：那部分在 `openspec/changes/intent-scope-declaration/`。
- **不含 F-02/F-03/F-04 三条评审残差**（非整数 `schema` 静默落旧批 / 混合批无 anomaly / `source` 三态误标）：它们要动闭集契约，见 `tasks.md` §5「未做」。
- **不承诺 `merge` 后语义**：`merged` 的证伪面（伪造产物、改 mtime）不在本 change。

## 影响面与回退

| 面 | 影响 | 回退 |
|---|---|---|
| 事件形状 | 每条新事件多一个 `schema` 键；47 处 `events.push(` 全经 `newEvent`（字面量直推 0 处）⇒ 无绕过路径 | 删 `schema` 键 + 删常量即可；旧批本就不带该键，不受影响 |
| 读面 | 新增只读投影，不接任何门禁/派发路径 | 删模块即可，零调用方 |
| 宿主消息 | 唤醒消息多一个 `source.kind` | 未登记的部署会落进「未知来源」路径 ⇒ 登记为前提（已在 profile 完成） |
| 纪律正文 | §0b 追加 9 行（删除 0 行） | 删该节；外部行锚漂移见 `tasks.md` §5 |
