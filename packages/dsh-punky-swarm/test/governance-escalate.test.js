/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

// 护栏违规计数升级（governance-escalate）测试。
// 段边界契约（防双写）：本文件以「段」划分——
//   §1 纯函数段（T1-T5）：countGovernanceRefusals 窗口评估（本段）；
//   §2 集成段（T10-T21）：store 方法 + 桥接归属升级链；
//   任何段不得越段改写。T6-T9 编号空缺（编号从 T5 跳 T10），勿重排编号。
// 纯函数段纪律：零 IO / 零副作用——直接以构造事件序列测 countGovernanceRefusals（不建 store）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { countGovernanceRefusals, DEFAULT_ESCALATION_PRIMITIVES } from '../lib/governance/escalation.js';
import { EVT_GOVERNANCE_REFUSAL } from '../lib/state/event-types.js';

// 固定评估基准（epoch ms）——纯函数确定性：now 显式注入，不依赖 Date.now()
const NOW = Date.parse('2026-09-02T00:10:00.000Z');
const WINDOW_MS = 600000; // 600000（10 分钟）

// 事件构造 helper：ts 用 ISO 串（批事件流 newEvent 基座形态 store.js:113）；相对 now 偏移秒数
const refusal = (offsetSec, primitive = 'DENY') => ({
  ts: new Date(NOW - offsetSec * 1000).toISOString(),
  type: EVT_GOVERNANCE_REFUSAL,
  primitive,
});
const mkEvent = (type, fields = {}) => ({ ts: new Date(NOW - 5000).toISOString(), type, ...fields });

// ---- §1 纯函数段：countGovernanceRefusals（窗口评估 + primitive 过滤）----

test('T1: 空/undefined events → count=0', () => {
  assert.equal(countGovernanceRefusals([], { now: NOW }), 0);
  assert.equal(countGovernanceRefusals(undefined, { now: NOW }), 0);
  assert.equal(countGovernanceRefusals(null, { now: NOW }), 0);
});

test('T2: 窗内 3 条 DENY → 3；窗口外不计（边界：ts === now-windowMs 计、ts < now-windowMs 不计）', () => {
  // 窗内 3 条：距 now 60s / 300s / 边界恰为 600s（ts === now - windowMs → 计）
  const events = [
    refusal(60),
    refusal(300),
    refusal(WINDOW_MS / 1000), // ts === now - windowMs 边界 → 计
    // 窗口外：距 now 600s + 1ms（ts < now - windowMs → 不计）
    { ...refusal((WINDOW_MS + 1) / 1000), ts: new Date(NOW - WINDOW_MS - 1).toISOString() },
  ];
  assert.equal(countGovernanceRefusals(events, { now: NOW, windowMs: WINDOW_MS }), 3);
  // 显式边界核对：仅边界一条 + 窗外一条 → 1
  assert.equal(
    countGovernanceRefusals(
      [
        { ...refusal(WINDOW_MS / 1000), ts: new Date(NOW - WINDOW_MS).toISOString() }, // 边界 → 计
        { ...refusal((WINDOW_MS + 1) / 1000), ts: new Date(NOW - WINDOW_MS - 1).toISOString() }, // 窗外 → 不计
      ],
      { now: NOW, windowMs: WINDOW_MS },
    ),
    1,
  );
});

test('T3: primitive 过滤——primitives=[DENY] 时 NARROW/DEFER 不计，只数 DENY', () => {
  const events = [
    refusal(60, 'DENY'),
    refusal(120, 'NARROW'),
    refusal(180, 'DEFER'),
  ];
  assert.equal(countGovernanceRefusals(events, { now: NOW, primitives: ['DENY'] }), 1);
  // 默认 primitives = ['DENY','NARROW']：DENY+NARROW 计、DEFER 不计
  assert.equal(countGovernanceRefusals(events, { now: NOW }), 2);
  assert.deepEqual(DEFAULT_ESCALATION_PRIMITIVES, ['DENY', 'NARROW']);
});

test('T4: 非目标事件不打断——穿插 member.settled/worktree.checkpoint/batch.phase，窗口计数不受干扰', () => {
  const events = [
    refusal(60),
    mkEvent('member.settled', { lane: 'l1', from: 'pending', to: 'merged' }),
    refusal(120),
    mkEvent('worktree.checkpoint', { lane: 'l1', step: 1, total: 2 }),
    refusal(180),
    mkEvent('batch.phase', { from: 'running', to: 'paused', reason: 'manual' }),
  ];
  assert.equal(countGovernanceRefusals(events, { now: NOW }), 3);
});

test('T5: 窗口语义 vs 连续语义——DENY→merged→DENY→DENY（非连续但窗内）→ count=3', () => {
  const events = [
    refusal(60), // DENY
    mkEvent('member.settled', { lane: 'l1', from: 'review', to: 'merged' }), // 打断「连续」但不打断窗口
    refusal(120), // DENY
    refusal(180), // DENY
  ];
  // 3 条全部在窗内且均计入 → 窗口语义证明（若按「连续」语义会因 merged 中断而归 0/1）
  assert.equal(countGovernanceRefusals(events, { now: NOW }), 3);
});

// ---- §2 集成段（T10-T21）：store 方法 + 桥接归属升级链 ----
// 分层测法：
//   - store 层（T10-T15/T17/T18）：直引 createStore + store.recordGovernanceRefusal（升级链在
//     store 方法内闭环——记录/窗口评估/棘轮升级单次原子写）；
//   - topic 层（T19）：全链（createStore onStateChange → topic runtime → subscribeTopic，镜像
//     topic-wiring.test.js 形态——governance-escalate 的 batch.phase 一并 emitStateChange）；
//   - 装配层（T16/T20a/T21）：apply + fake ctx 全链路（lib/index.js refusalEventBridge：归属映射 /
//     关态零路径 / 抛错隔离，镜像 governance-hotconfig.test.js assemblyCtx 先例）；
//   - config 层（T12 配置侧 / T20b）：resolveGovernanceConfig escalation 校验回退 + 快照感知。
// 依赖标注（如实、不伪造通过）：真实登记点（写 member.dispatch）未决（裁决中）——
//   读侧骨架 dispatchIndex 就绪、登记点落地形态端到端已验证；
//   本段 T16（映射 miss 静默降级）即当前无登记点下的真实出厂语义；T20a/T21 的「映射命中」形态
//   经 member.dispatch 事件直写模拟（dispatchIndex 读侧重建入口）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/state/store.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { EVT_BATCH_PHASE, EVT_BATCH_GOVERNANCE_ESCALATE, EVT_BATCH_FAILED_ESCALATE } from '../lib/state/event-types.js';
import { applyPatchRows as apply } from './helpers/panel-row.mjs';
import { eventStreamFileOf } from '../lib/governance/receipt-store.js';
import { resolveGovernanceConfig } from '../lib/governance/config.js';
// 批 punky-topic-migrate-20261202：两件 topic 模块归位面板行（`lib/comms/**` → `lib/panel/**`）；T19 全链语义不变。
import { createTopicRuntime } from '../lib/panel/topic-runtime.js';
import { subscribeTopic } from '../lib/panel/topic.js';
import { writeRuntime, assemblyCtxHostFull } from './helpers/gate-fixture.mjs';

// G7 下沉（2026-09-22）：seedBatch 并入 helpers/governance-fixture.mjs（与 preset-config 同形单轴差）；别名导入保持调用点零改动。
import { seedGovernanceBatch as seedBatch } from './helpers/governance-fixture.mjs';

// ── §2 helpers（store 层宿主：独立临时 root，与 §1 纯函数段零 IO 纪律互不干扰）──
const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-gesc-'));
const S2 = 'sess-gesc';
const gStore = createStore(root2);
// 默认 escalation 注入形态（对齐 config resolve 显式开启：enabled:true + 默认阈值/窗口/计入集）
const ESC_ON = { enabled: true, threshold: 3, windowMs: 600000, primitives: DEFAULT_ESCALATION_PRIMITIVES };

function makeRunningBatch(batchId, lanes) {
  const plan = buildWavePlan({ batchId, tasks: lanes.map((id) => ({ id })) });
  gStore.createBatch(S2, { batchId, wavePlan: plan, phase: 'running' });
  return batchId;
}
// 可计入 refusal 记录（入口直调；第 i 条 receiptId=ri、lane l1、DENY、ruleRefs=['R1']）
function record(batchId, i, over = {}) {
  return gStore.recordGovernanceRefusal(S2, batchId, {
    lane: 'l1', receiptId: 'r' + i, primitive: 'DENY', ruleRefs: ['R1'], tool: 'bash', escalation: ESC_ON, ...over,
  });
}
const escEvs = (batchId) => gStore.readBatch(S2, batchId).events.filter((e) => e.type === EVT_BATCH_GOVERNANCE_ESCALATE);
const phaseEvs = (batchId) => gStore.readBatch(S2, batchId).events.filter((e) => e.type === EVT_BATCH_PHASE);
const refEvs = (batchId) => gStore.readBatch(S2, batchId).events.filter((e) => e.type === EVT_GOVERNANCE_REFUSAL);

// 时间旅行（窗口过期模拟）：直读批文件改写目标事件 ts 后写回（单测串行、无并发写者，原子写语义不必须）
function rewriteEventTs(batchId, type, newTs) {
  const file = gStore.batchFile(S2, batchId);
  const batch = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const e of batch.events) if (e.type === type) e.ts = newTs;
  fs.writeFileSync(file, JSON.stringify(batch, null, 2));
}
// 注入一条历史 refusal 事件（直写——recordGovernanceRefusal 只追加「当下」ts，窗外形态需直写构造）
function injectRefusal(batchId, { receiptId, ts }) {
  const file = gStore.batchFile(S2, batchId);
  const batch = JSON.parse(fs.readFileSync(file, 'utf8'));
  batch.events.push({ ts, type: EVT_GOVERNANCE_REFUSAL, lane: 'l1', receiptId, primitive: 'DENY', ruleRefs: ['R1'], tool: 'bash' });
  fs.writeFileSync(file, JSON.stringify(batch, null, 2));
}

// ── 装配级 fake ctx：`assemblyCtxHostFull()` 基线 + `preCount()`（取自 'helpers/gate-fixture.mjs'；F4 收敛，原 11 份同名副本）
function freshRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'punky-gesc-assem-'));
}
// 最小 ToolExecution（带 agent 会话 id——收据 sessionId 来源 = exec.agent.session.id，wiring.js:98）
function execOf(name, args, sessionId) {
  return {
    name, arguments: args,
    callId: 'call-' + name + '-' + Math.random().toString(36).slice(2, 8),
    agent: { session: { id: sessionId } },
  };
}
// 1 条 hard 越界规则（bash + rm -rf → DENY，ruleRefs=['R001'] 非空 → 可计入，T12 之外的正常收据形态）
const RULE_RM_RF = {
  id: 'R001',
  tools: ['bash'],
  match: { path: '/cmd', op: 'regex', pattern: 'rm -rf' },
  violations: [{ code: 'V001', category: 'hard', message: '强制删除命令被护栏禁止' }],
};
// 装配批预置（辅助 createStore 与 apply 内部 store 同 root 文件系统互见；buildWavePlan 建 running 批）

// ---- §2 T10-T15：store 方法升级链（记录/评估/棘轮升级/phase 闸/resume）----

;

test('T11: 未达阈值不触发（2 条 < 默认阈值 3 → 仍 running、无升级事件）；threshold 键真实生效（=2 时 2 条即触发）', () => {
  makeRunningBatch('b-t11a', ['l1']);
  record('b-t11a', 1);
  record('b-t11a', 2);
  const b = gStore.readBatch(S2, 'b-t11a');
  assert.equal(b.phase, 'running', '2 条未达阈值 3 → 不触发');
  assert.deepEqual(escEvs('b-t11a'), [], '无 batch.governance-escalate（空集契约：整数组逐项）');
  assert.equal(phaseEvs('b-t11a').filter((e) => e.reason === 'governance-escalate').length, 0);
  // threshold 键可配（防阈值硬编码回归）：threshold=2 → 2 条即达阈值
  makeRunningBatch('b-t11b', ['l1']);
  for (let i = 1; i <= 2; i++) {
    gStore.recordGovernanceRefusal(S2, 'b-t11b', {
      lane: 'l1', receiptId: 'r' + i, primitive: 'DENY', ruleRefs: ['R1'], tool: 'bash',
      escalation: { ...ESC_ON, threshold: 2 },
    });
  }
  assert.equal(gStore.readBatch(S2, 'b-t11b').phase, 'paused', 'threshold=2 → 2 条即触发');
});

test('T12: 全排除——状态门收据（ruleRefs=[]）/ REQUIRE_APPROVAL / DEFER / PAUSE 默认不计入（零记录零升级）；不可配原语配置侧剔除回退', () => {
  makeRunningBatch('b-t12', ['l1']);
  const arg = (over) => ({ lane: 'l1', receiptId: 'rx', primitive: 'DENY', ruleRefs: ['R1'], tool: 'bash', escalation: ESC_ON, ...over });
  // 逐类排除（store 方法守卫与计入过滤同标准：返回 null、零事件、零升级）
  assert.equal(gStore.recordGovernanceRefusal(S2, 'b-t12', arg({ ruleRefs: [] })), null, '状态门收据（ruleRefs=[]）永不计数（T12）');
  assert.equal(gStore.recordGovernanceRefusal(S2, 'b-t12', arg({ primitive: 'REQUIRE_APPROVAL' })), null, 'REQUIRE_APPROVAL ask（initiated）不计（§1.5）');
  assert.equal(gStore.recordGovernanceRefusal(S2, 'b-t12', arg({ primitive: 'DEFER' })), null, 'DEFER 默认不计（primitives 不含）');
  assert.equal(gStore.recordGovernanceRefusal(S2, 'b-t12', arg({ primitive: 'PAUSE' })), null, 'PAUSE 默认不计（primitives 不含）');
  const b = gStore.readBatch(S2, 'b-t12');
  assert.deepEqual(refEvs('b-t12'), [], '排除类全部零记录（空集契约：整数组逐项）');
  assert.equal(b.phase, 'running', '无升级');
  assert.deepEqual(escEvs('b-t12'), [], '空集契约');
  // 正例对照（可计入 DENY 记录 1 条——证明排除是类别过滤而非全拒）
  assert.ok(record('b-t12', 9));
  // P4 不可改造（Leader 裁定）：refEvs 元素除 type 外在本文件无可证身份字段；
  // type 已被 filter 锁死（恒等）⇒ 造身份只能是伪装（type 恒真 / 猜 reason 得 [undefined] 假绿）。保留计数。
  assert.equal(refEvs('b-t12').length, 1);
  // 配置侧：REQUIRE_APPROVAL/状态门不可配入（resolveEscalationConfig 剔除非法、剔空回退默认、warn 留痕）
  const warns = [];
  const c1 = resolveGovernanceConfig({ escalation: { primitives: ['DENY', 'REQUIRE_APPROVAL'] } }, { warn: (m) => warns.push(m) });
  assert.deepEqual(c1.escalation.primitives, ['DENY'], '非法原语剔除、合法保留（REQUIRE_APPROVAL 不可配入）');
  const c2 = resolveGovernanceConfig({ escalation: { primitives: ['REQUIRE_APPROVAL', 'ALLOW'] } }, { warn: (m) => warns.push(m) });
  assert.deepEqual(c2.escalation.primitives, ['DENY', 'NARROW'], '全非法剔空 → 回退默认计入集');
  assert.ok(warns.length >= 2, '非法原语 warn 留痕');
  // threshold/windowMs 非法回退默认（§4 校验）
  const c3 = resolveGovernanceConfig({ escalation: { threshold: 0, windowMs: 500 } }, { warn: (m) => warns.push(m) });
  assert.equal(c3.escalation.threshold, 3, 'threshold <1 回退默认 3');
  assert.equal(c3.escalation.windowMs, 600000, 'windowMs <1000 回退默认 600000');
});

test('T13: phase 非 running（planning / manual paused）→ refusal 记录照写、不升级（无 governance 升级事件）', () => {
  // planning（createBatch 缺省 phase）：3 条记录照写、零升级
  gStore.createBatch(S2, { batchId: 'b-t13a', wavePlan: buildWavePlan({ batchId: 'b-t13a', tasks: [{ id: 'l1' }] }) });
  for (let i = 1; i <= 3; i++) record('b-t13a', i);
  assert.equal(gStore.readBatch(S2, 'b-t13a').phase, 'planning');
  // P4 不可改造（Leader 裁定）：refEvs 元素除 type 外在本文件无可证身份字段；
  // type 已被 filter 锁死（恒等）⇒ 造身份只能是伪装（type 恒真 / 猜 reason 得 [undefined] 假绿）。保留计数。
  assert.equal(refEvs('b-t13a').length, 3, '记录照写（C4 不受 phase 闸挡）');
  assert.deepEqual(escEvs('b-t13a'), [], '不升级（C5 评估仅 running）（空集契约：整数组逐项）');
  // manual paused（running → setPhase paused，非升级路径）：记录照写、无 governance 升级事件
  makeRunningBatch('b-t13b', ['l1']);
  gStore.setPhase(S2, 'b-t13b', 'paused');
  for (let i = 1; i <= 3; i++) record('b-t13b', i);
  const bb = gStore.readBatch(S2, 'b-t13b');
  assert.equal(bb.phase, 'paused');
  // P4 不可改造（Leader 裁定）：refEvs 元素除 type 外在本文件无可证身份字段；
  // type 已被 filter 锁死（恒等）⇒ 造身份只能是伪装（type 恒真 / 猜 reason 得 [undefined] 假绿）。保留计数。
  assert.equal(refEvs('b-t13b').length, 3, 'paused 期间记录照写');
  assert.deepEqual(escEvs('b-t13b'), [], '不升级（空集契约：整数组逐项）');
  assert.equal(phaseEvs('b-t13b').filter((e) => e.reason === 'governance-escalate').length, 0, '手动 paused 无 governance reason 事件');
});

test('T14: paused 后继续 refusal → 记录照写、升级事件仍 1 条（phase 闸不重复，镜像 failed-escalate.test.js:127-138）', () => {
  makeRunningBatch('b-t14', ['l1']);
  record('b-t14', 1);
  record('b-t14', 2);
  record('b-t14', 3);
  assert.equal(gStore.readBatch(S2, 'b-t14').phase, 'paused');
  record('b-t14', 4); // paused 后继续可计入 refusal（phase 非 running → 只记不评）
  const b = gStore.readBatch(S2, 'b-t14');
  assert.equal(b.phase, 'paused', 'phase 保持 paused');
  // P4 不可改造（Leader 裁定）：refEvs 元素除 type 外在本文件无可证身份字段；
  // type 已被 filter 锁死（恒等）⇒ 造身份只能是伪装（type 恒真 / 猜 reason 得 [undefined] 假绿）。保留计数。
  assert.equal(refEvs('b-t14').length, 4, '记录照写（第 4 条已追加）');
  // P4 缺采样点（Leader 裁定）：本应改 P2 增量（追加前后差 0），但「第 4 条 refusal 写入之前」
  // 的时点在本 block 未定位 ⇒ M-2 允许加采样行 ≠ 可乱选采样点；硬插基线会变假绿。保留计数。
  assert.equal(escEvs('b-t14').length, 1, '升级事件仍 1 条（不重复）');
});

;

// ---- §2 T16-T18：归属静默降级（装配层）/ 双源并存 / 载荷摘要 ----

test('T17: 与 failed-escalate 双源并存——先到者 paused、后到者被 phase 闸挡（仅 1 条 paused 事件、reason 与先到者一致）', () => {
  // (a) failed-escalate 先到 → governance refusal 后到被挡（记录照写不升级）
  makeRunningBatch('b-t17a', ['f1', 'f2', 'f3', 'f4']);
  gStore.setMember(S2, 'b-t17a', 'f1', 'failed');
  gStore.setMember(S2, 'b-t17a', 'f2', 'failed');
  gStore.setMember(S2, 'b-t17a', 'f3', 'failed');
  assert.equal(gStore.readBatch(S2, 'b-t17a').phase, 'paused', 'failed-escalate 先触发');
  for (let i = 1; i <= 3; i++) record('b-t17a', i); // escalation 开启下 refusal 记录照写
  const ba = gStore.readBatch(S2, 'b-t17a');
  // P4 不可改造（Leader 裁定）：refEvs 元素除 type 外在本文件无可证身份字段；
  // type 已被 filter 锁死（恒等）⇒ 造身份只能是伪装（type 恒真 / 猜 reason 得 [undefined] 假绿）。保留计数。
  assert.equal(refEvs('b-t17a').length, 3, 'refusal 记录照写（C4 不受另一源 paused 挡）');
  assert.deepEqual(escEvs('b-t17a'), [], 'governance 升级被 phase 闸挡（C9 不叠加）（空集契约：整数组逐项）');
  const pausedA = phaseEvs('b-t17a').filter((e) => e.to === 'paused');
  assert.deepEqual(pausedA.map((e) => e.reason), ['failed-escalate'], '仅 1 条 paused 事件（身份 = reason 集合；换一条即红）');
  assert.equal(pausedA[0].reason, 'failed-escalate', 'reason 与先到者一致');
  // (b) governance-escalate 先到 → failed 结算后到被挡（结算照写不升级）
  makeRunningBatch('b-t17b', ['f1', 'f2', 'f3']);
  for (let i = 1; i <= 3; i++) record('b-t17b', i);
  assert.equal(gStore.readBatch(S2, 'b-t17b').phase, 'paused', 'governance-escalate 先触发');
  gStore.setMember(S2, 'b-t17b', 'f1', 'failed');
  gStore.setMember(S2, 'b-t17b', 'f2', 'failed');
  gStore.setMember(S2, 'b-t17b', 'f3', 'failed'); // 结算照写（lanes failed）但不升级（phase 非 running）
  const bb = gStore.readBatch(S2, 'b-t17b');
  assert.equal(bb.lanes.f3, 'failed', 'failed 结算照常写入（paused 期间不阻断结算）');
  // P4 缺采样点（Leader 裁定）：本应改 P2 增量（追加前后差 0），但「第 4 条 refusal 写入之前」
  // 的时点在本 block 未定位 ⇒ M-2 允许加采样行 ≠ 可乱选采样点；硬插基线会变假绿。保留计数。
  assert.equal(escEvs('b-t17b').length, 1, 'governance 升级事件仍 1 条');
  const pausedB = phaseEvs('b-t17b').filter((e) => e.to === 'paused');
  assert.deepEqual(pausedB.map((e) => e.reason), ['governance-escalate'], '仅 1 条 paused 事件（身份 = reason 集合；换一条即红）');
  assert.equal(pausedB[0].reason, 'governance-escalate', 'reason 与先到者一致');
  assert.equal(bb.events.filter((e) => e.type === EVT_BATCH_FAILED_ESCALATE).length, 0, 'failed-escalate 零事件（phase 闸挡第二源）');
});

;

// ---- §2 T19-T21：R2 发布（topic 全链）/ 关态零路径 + 热更感知 / 抛错隔离 ----

test('T19: R2 事件发布——governance-escalate 的 batch.phase 一并 emitStateChange（topic 订阅收到，镜像 topic-wiring.test.js T7）', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-gesc-topic-'));
  const rt = createTopicRuntime({}, { root });
  rt.start();
  const store19 = createStore(root, { onStateChange: (ev) => rt.publishStateChange(ev) });
  const S19 = 'sess-t19';
  const bid = 't19';
  store19.createBatch(S19, { batchId: bid, wavePlan: buildWavePlan({ batchId: bid, tasks: [{ id: 'l1' }] }), phase: 'running' });
  const phases = [];
  const up = subscribeTopic('swarm.batch.phase.' + S19 + '.' + bid, (p) => phases.push(p));
  for (let i = 1; i <= 3; i++) {
    store19.recordGovernanceRefusal(S19, bid, {
      lane: 'l1', receiptId: 'r' + i, primitive: 'DENY', ruleRefs: ['R1'], tool: 'bash', escalation: ESC_ON,
    });
  }
  const b = store19.readBatch(S19, bid);
  assert.equal(b.phase, 'paused', '升级触发');
  const paused = phases.filter((p) => p.to === 'paused');
  assert.deepEqual(paused.map((e) => e.reason + ':' + e.type), ['governance-escalate:batch.phase'], 'running→paused 发布恰 1 条（身份 = reason:type；换一条即红）');
  assert.equal(paused[0].reason, 'governance-escalate', '发布载荷 reason 区分双源');
  assert.equal(paused[0].type, 'batch.phase');
  up();
  rt.stop();
});

