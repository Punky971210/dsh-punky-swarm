# Tasks · 事件 schema 版本化 ＋ 完成判据设计声明 ＋ 唤醒消息来源戳

> 追溯性任务清单：全部条目在本变更基线（`627d2f4`）之后的分支上**已是实现态**，故一律勾选。
> 勾选意为「声称已落地」，**不**意为「已通过审计」——达成与否由 `specs/**/spec.md` 的 Scenario 与
> `code-review-report.md`（`openspec/changes/intent-scope-declaration/`）逐条判定。
> 提交流水：`282aa56`（I-1/I-2/提案）、`3249766`（注入点）、`44fdfc6`（F-01 修复）。

## 1. 事件 schema 版本化

- [x] 1.1 `lib/state/event-types.js` 尾追 `EVENT_SCHEMA_VERSION = 1` + 命名避碰注释（与 `scripts/dev/test-chain.mjs` 的 `READOUT.schemaVersion` 语义无关；与 `wave-plan.js` 的 `SCHEMA_VERSION` 独立）<!-- anchor: lib/state/event-types.js:231 -->
- [x] 1.2 `lib/state/store/events.js` 的 `newEvent` 返回体在 `ts`/`type` 之后追加 `schema: EVT.EVENT_SCHEMA_VERSION`；零新增 import（`:20` 已 `import * as EVT`）<!-- anchor: lib/state/store/events.js:154 -->
- [x] 1.3 覆盖性核验：`events.push({` 字面量直推 **0** 处，`events.push(` 共 47 处全传 `newEvent` ⇒ 改一处即全覆盖 <!-- cmd: grep -c "events.push({" ⇒ 0；grep -c "events.push(" ⇒ 47 -->

## 2. 只读 replay 投影

- [x] 2.1 新增 `lib/engine/replay-projection.js`，导出 `projectReplay(batch)`，返回恰好四键 `{verdict, lanes, anomalies, schemaVersion}` <!-- anchor: lib/engine/replay-projection.js:96 -->
- [x] 2.2 `verdict` 闭集 6 值 / `anomalies[].kind` 闭集 4 值，均 `Object.freeze` 常量化并导出（`VERDICT_VALUES` / `ANOMALY_KINDS`）<!-- anchor: replay-projection.js:65 / :68 -->
- [x] 2.3 `lanes` 记录恰 5 键 `{lane, state, terminal, events, source}`，按 lane id 字典序排序、可复算 <!-- anchor: replay-projection.js:155-172 -->
- [x] 2.4 旧批兼容：无 `schema` 字段 ⇒ `schemaVersion === 0` 且不抛；有事件但无一带 `schema` ⇒ 追加一条聚合 `legacy-schema` anomaly <!-- anchor: replay-projection.js:118-121 / :151-153 -->
- [x] 2.5 纯函数面：零 I/O、不 push 事件、不改入参；成员态闭集单点复用 `lib/schema.js`，不另立字面量表 <!-- anchor: replay-projection.js:61 / :71；测试用 structuredClone 快照 + deepEqual 锁只读性 -->
- [x] 2.6 新增测试 `test/replay-projection.test.js` 10 例（新批 = 1 / 旧批 = 0 不抛 / anomalies 空 / 只读深比较 / 键序 / 残批）⇒ `tests 10 / pass 10 / fail 0` <!-- cmd: node --test test/replay-projection.test.js -->

## 3. 完成判据设计声明

- [x] 3.1 `presets/punky-preset/references/discipline.md` §0b 内新增「### 五、完成的判据：引擎侧证据 ＋ 门链合取」，纯追加 9 行 / 删除 0 行 <!-- anchor: discipline.md:95；git diff --numstat ⇒ 9 0 -->
- [x] 3.2 新节明写：门链 = **8 硬门逐门 `throw`** ＋ **1 软 preflight（`soft: true` 仅 `log.warn`）**，并把「agent 自报降级为触发信号」写成判据句 <!-- anchor: discipline.md:99-103；member-gates.js:184-360、soft 标在 :350 -->
- [x] 3.3 `README.md` 文档节加一行 §0b 指针（既有两行表格与后节未动）<!-- anchor: README.md:169 -->

## 4. 唤醒消息来源戳

- [x] 4.1 `lib/provider-dsh/agent.js` 导出 `SWARM_WAKE_SOURCE_KIND = 'plugin:punky-swarm'`，注释写明宿主侧 `compaction-weave-gate.engine.extraReferenceSourceKinds` 须同步登记（现已在 `~/.dsh/profiles/next/cordis.patch.yml:423-425` 登记）<!-- anchor: agent.js:34 -->
- [x] 4.2 `notifyLeader` 在 `followup` 前新建 `stamped` 对象盖章 `source.kind`；不原地改入参 <!-- anchor: agent.js:358-359 -->
- [x] 4.3 只对平凡对象 `message.source` 展开（评审 F-01 修复：防 `{...'ab'}` 展开成字符索引键）<!-- anchor: agent.js:354-357；commit 44fdfc6 -->
- [x] 4.4 测试：`worker-notify-wake.test.js:149` 断言盖章值、`roster-port-hostname.test.js:198` 用 deepEqual 断言透传形状 ⇒ 两条文件合跑 `26 pass / 0 fail` <!-- cmd: node --test test/worker-notify-wake.test.js test/roster-port-hostname.test.js -->

## 5. 未做（显式排除，见 design D6 与评审报告 §4）

> 本节 5.1 / 5.2 / 5.3 / 5.5 已由批 `anomaly-closure-and-i4-verify-20261212`（lane `e1-anomaly`）闭环，
> 决策与替代方案见 design **D7**（D7 取代 D6 的「显式排除」结论）；**5.4 仍为 followup**（仓内约定「禁按行号引用」⇒ 只登记不订正）。

- [x] 5.1 **F-02**：`Number.isInteger(ev.schema)` 之外的类型（字符串/浮点版本）当前静默落回「旧批」分支（Minor，defer → 本批闭环：`schema` 键在场且值非「整数且 >= 1」⇒ 逐条 `schema-invalid`，不再落旧批）<!-- anchor: lib/engine/replay-projection.js:145 -->
- [x] 5.2 **F-03**：混合批（部分事件带 `schema`、部分不带）不产生 anomaly，`schemaVersion` 只取最大（Minor，defer → 本批闭环：`0 < schemaBearing < events.length` ⇒ 一条 `mixed-schema` 聚合）<!-- anchor: lib/engine/replay-projection.js:184 -->
- [x] 5.3 **F-04**：`state` 回落到常量初值时 `source` 被标成 `'declared'`，来源读数失真（Minor，defer → 本批闭环：`source` 三值 `events|declared|initial`，兜底初值标 `initial`）<!-- anchor: lib/engine/replay-projection.js:198 -->
- [ ] 5.4 **F-06**：`discipline.md` +9 行使 ≥95 的外部行锚整体漂移 +9（`openspec/ledgers/**` 实测 14 处）；仓内约定「禁按行号引用」⇒ 只登记不订正（followup）
- [x] 5.5 `openspec/changes/<change>/.outside-voice/` 未被 `.gitignore` 忽略；将来真做 outside-voice fan-out 前须补 `**/.outside-voice/`（否则按 sdflow 协议应 fail-loud 停跑）（本批闭环：仓根 `.gitignore` 补目录级规则）<!-- anchor: .gitignore:50 -->

## 6. 红线自检

- [x] 6.1 `git diff --stat 627d2f4 -- lib/state/store.js lib/state/store/member-gates.js lib/state/gates lib/tools/handoff-tools.js package.json` ⇒ **空输出**（写序 / 八门 / 交接门 / IMM / 包面一字未动）
- [x] 6.2 未新增任何 `GATE_*` 码
- [x] 6.3 提交后复跑 `npm test` ⇒ 段表 6 行全 `exit 0`、`newRed: []`、套件 283 件（271 并发 + 12 串行）
