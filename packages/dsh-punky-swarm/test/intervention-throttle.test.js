/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/intervention-throttle.test.js —— N-2 干预节流守卫的**判据矩阵**。
//
// 纪律：不写数量断言（避免假绿/假红与对实现的错误锚定），逐条断言**行为**：
//   放行 / 拒绝、拒因前缀、拒因是否带状态摘要、fail-open 是否成立。
// 判据源：报告 `reports/component-selection-and-adoption-plan-20261118.md` §B-3 + Q-18「约束兼增强」。
import test from 'node:test';
import assert from 'node:assert/strict';
import { Context } from '@deepseek-ai/cordis';
import { ToolRuntime } from '@deepseek-ai/dsh-tools';
import { apply as mountNativeExecutor } from '@deepseek-ai/dsh-tool-executor-native';
import {
  GUARDED_TOOL, INTERVENTION_THROTTLED, throttleConfigOf,
  laneOfTarget, lastObservedTsOf, lastBaselineTsOf, hasLaneActivityAfter, snapshotOf, interventionDecision,
  installInterventionThrottle,
} from '../lib/tools/intervention-throttle-guard.js';
import { EVT_INTERVENTION_BASELINE, EVT_INTERVENTION_OBSERVED } from '../lib/state/event-types.js';
// 【P0 配置面 · AG-10】跨面同判用例需要校验器侧的同一个解析函数（两面同源才算「收敛成一套门限」）。
import { resolveGovernanceConfig } from '../lib/governance/config.js';

const T0 = '2026-11-18T00:00:00.000Z'; // dispatch
const T1 = '2026-11-18T00:10:00.000Z'; // 上次干预（observed）
const T2 = '2026-11-18T00:11:00.000Z'; // 某个 lane 级活动
const ms = (s) => Date.parse(s);

const laneOf = (events) => ({ lanes: { L1: 'running' }, events });

const dispatchEv = { ts: T0, type: 'member.dispatch', lane: 'L1', workerSessionId: 'w1' };
const observedEv = { ts: T1, type: EVT_INTERVENTION_OBSERVED, lane: 'L1' };
const cpEv = { ts: T2, type: 'worktree.checkpoint', lane: 'L1' };

/** 假 ctx：`serviceOf` 先读 `ctx[name]`，故直挂 agentTeams 即可（无需真 cordis）。 */
const fakeCtx = () => ({ agentTeams: { listMembers: () => [{ name: 'w1', id: 'sess-w1' }] } });
const fakeIndex = () => new Map([['sess-w1', { sessionId: 's1', batchId: 'b1', lane: 'L1' }]]);
// 【P0 配置面 · AG-01】**生产形态**夹具：与 `lib/index.js:567-568` 装配点传入的插件 config 同形
//   —— 治理配置的唯一生产形态是 `governance.hook.*`（`resolveGovernanceConfig(config?.governance?.hook ?? {})`）。
//   旧夹具用 `governance.throttle`（= 守卫旁路读的那条键域）恰好绕开了这个断点，让 AG-01 在单测里不可见。
const fakeDeps = (batch, { enforce = true, observe = true, windowMs = 300_000, index = fakeIndex() } = {}) => ({
  store: { readBatch: () => batch },
  config: { governance: { hook: { throttle: { observe, enforce, windowMs } } } },
  dispatchIndex: index,
});

const execOf = (args) => ({ name: GUARDED_TOOL, arguments: args, agent: { session: { id: 'leader-1' } } });

// ══ 1. 适用面：只拦 send_message ═══════════════════════════════════════════════════════
test('非 send_message 一律不适用（skip，不放行也不拒）', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const deps = fakeDeps(batch);
  const dec = interventionDecision({ name: 'batch_status', arguments: {} }, fakeCtx(), deps, ms(T2));
  assert.equal(dec.verdict, 'skip');
  assert.equal(dec.why, 'not-guarded-tool', 'skip 必须带可归因的 why（B-2/F-3 的可观测性要求）');
});

test('目标名缺失 ⇒ 不适用（不猜）', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const deps = fakeDeps(batch);
  for (const args of [{ message: 'hi' }, { agent: '', message: 'hi' }]) {
    const dec = interventionDecision(execOf(args), fakeCtx(), deps, ms(T2));
    assert.equal(dec.verdict, 'skip');
    assert.equal(dec.why, 'target-name-missing');
  }
});

// ══ 2. fail-open：解析不到 lane 一律放行 ═════════════════════════════════════════════════
test('dispatchIndex 非本套件派发（空表）⇒ fail-open 放行，且 why 可归因', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const deps = fakeDeps(batch, { index: new Map() });
  const r = laneOfTarget(fakeCtx(), deps, null, 'w1');
  assert.equal(r.lane, null);
  assert.equal(r.why, 'index-miss-after-roster', '名册查到了 id 但索引里没有该次派发');
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), deps, ms(T2));
  assert.equal(dec.verdict, 'skip');
  assert.equal(dec.why, 'index-miss-after-roster');
});

// 【2026-11-21 活体验证后补】本条是**真修复的回归锁**：`dispatch-register.js#extractWorkerSessionId`
//   在结构化 id 缺失时会把结果文本里的 `subagent <name>` 当 id 回填 ⇒ `dispatchIndex` 的键可能就是
//   **名字本身**（`agent-2` 这种）。守卫只走名册反查时这一档会静默空转——本批活体验证就是这么栽的。
test('dispatchIndex 以**名字**为键时直命中（不再依赖名册）', () => {
  const batch = laneOf([dispatchEv]);
  const byName = new Map([['agent-2', { sessionId: 's1', batchId: 'b1', lane: 'L1' }]]);
  const deps = fakeDeps(batch, { index: byName });
  const r = laneOfTarget(fakeCtx(), deps, null, 'agent-2');
  assert.deepEqual(r.lane, { sessionId: 's1', batchId: 'b1', lane: 'L1' });
  assert.equal(r.why, 'index-by-name');
  const dec = interventionDecision(execOf({ agent: 'agent-2', message: 'hi' }), fakeCtx(), deps, ms('2026-11-18T00:12:00.000Z'));
  assert.equal(dec.verdict, 'allow');
  assert.equal(dec.observed.lane, 'L1', '直命中后必须能走到观察事件（本批缺陷的正解）');
});

test('roster 不可用（无 agentTeams 服务）⇒ fail-open 放行，why=roster-unavailable', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const deps = fakeDeps(batch);
  const r = laneOfTarget({}, deps, null, 'w1');
  assert.equal(r.lane, null);
  assert.equal(r.why, 'roster-unavailable');
});

test('roster 查询抛错 ⇒ 不猜、放行（不视作「没有该成员」）', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const deps = fakeDeps(batch);
  const boom = { agentTeams: { listMembers: () => { throw new Error('roster down'); } } };
  const r = laneOfTarget(boom, deps, null, 'w1');
  assert.equal(r.lane, null);
  assert.equal(r.why, 'roster-query-failed');
});

// ══ 3. 判据矩阵 ═══════════════════════════════════════════════════════════════════════
test('首次干预（无 observed 基线）⇒ 放行，并给出状态快照', () => {
  const batch = laneOf([dispatchEv]);
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), fakeDeps(batch), ms(T2));
  assert.equal(dec.verdict, 'allow');
  assert.equal(dec.observed.lane, 'L1');
  assert.equal(dec.observed.durationMs, ms(T2) - ms(T0), '本 stint 时长 = now − dispatch');
});

test('enforce=false ⇒ 窗口内无活动也放行（只观察不拦）', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), fakeDeps(batch, { enforce: false }), ms(T2));
  assert.equal(dec.verdict, 'allow');
});

test('enforce=true ＋ 窗口内 ＋ 自上次干预后无新活动 ⇒ 拒绝', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), fakeDeps(batch), ms(T2));
  assert.equal(dec.verdict, 'deny');
  assert.ok(dec.reason.startsWith(INTERVENTION_THROTTLED), '拒因须带可定位前缀');
  assert.ok(dec.reason.includes('L1'), '拒因须点名目标 lane');
  assert.ok(dec.reason.includes('member_settle'), '拒因须给出正确出口（结算不受本守卫约束）');
});

test('enforce=true ＋ 窗口内 ＋ 上次干预后成员已有新动作 ⇒ 放行（那一轮已过）', () => {
  const batch = laneOf([dispatchEv, observedEv, cpEv]);
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), fakeDeps(batch), ms('2026-11-18T00:12:00.000Z'));
  assert.equal(dec.verdict, 'allow');
});

test('enforce=true ＋ 超过窗口 ＋ 无活动 ⇒ 放行（兜底，防永久锁死）', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), fakeDeps(batch), ms('2026-11-18T00:20:00.000Z'));
  assert.equal(dec.verdict, 'allow');
});

// ══ 4. 「活动」的口径：批级事件不得冒充本 lane 有进展 ═══════════════════════════════════
test('批级事件（无 lane 字段）不算本 lane 的活动 ⇒ 仍拒', () => {
  const batch = laneOf([
    dispatchEv, observedEv,
    { ts: T2, type: 'batch.phase', phase: 'running' }, // 无 lane 字段
    { ts: T2, type: 'lane.stalled', lane: 'L2' },      // 别的 lane
  ]);
  assert.equal(hasLaneActivityAfter(batch, 'L1', ms(T1)), false);
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), fakeDeps(batch), ms('2026-11-18T00:12:00.000Z'));
  assert.equal(dec.verdict, 'deny');
});

test('observed 事件自身不算活动（否则每次观察都会把基线推平）', () => {
  const batch = laneOf([dispatchEv, observedEv, { ts: T2, type: EVT_INTERVENTION_OBSERVED, lane: 'L1' }]);
  assert.equal(hasLaneActivityAfter(batch, 'L1', ms(T1)), false);
});

// ══ 5. 纯原语：基线与快照 ═══════════════════════════════════════════════════════════════
test('lastObservedTsOf 取最近一条 observed；无则 null', () => {
  assert.equal(lastObservedTsOf(laneOf([dispatchEv]), 'L1'), null);
  assert.equal(lastObservedTsOf(laneOf([dispatchEv, observedEv]), 'L1'), ms(T1));
});

test('snapshotOf 无 checkpoint 时 hasCheckpoint=false（不冒充 0 毫秒）', () => {
  const snap = snapshotOf(laneOf([dispatchEv]), 'L1', ms(T2));
  assert.equal(snap.hasCheckpoint, false);
  assert.equal(snap.sinceCheckpointMs, null);
});

test('snapshotOf 有 checkpoint 时给出距今毫秒', () => {
  const snap = snapshotOf(laneOf([dispatchEv, cpEv]), 'L1', ms('2026-11-18T00:16:00.000Z'));
  assert.equal(snap.hasCheckpoint, true);
  assert.equal(snap.sinceCheckpointMs, ms('2026-11-18T00:16:00.000Z') - ms(T2));
});

// ══ 6. 配置解析：非法值回落缺省（守卫不得静默失效）═══════════════════════════════════════
//   【P0 配置面 · AG-01 / AC-FIX-01】全部用例改喂**生产形态** `governance.hook.throttle`。
//   旧夹具用 `governance.throttle`，恰好是守卫旁路读的那条键域 ⇒ 生产断点（配置到不了守卫）
//   在单测里恒绿。改喂生产形态后，若守卫仍读旁路，本节三键会全落缺省 ⇒ 直接红。
test('AC-FIX-01① 生产形态 governance.hook.throttle：三键逐键等于提交值（AG-01 读口径）', () => {
  const cfg = throttleConfigOf({ config: { governance: { hook: { throttle: { observe: false, enforce: true, windowMs: 60_000 } } } } });
  assert.equal(cfg.observe, false, 'observe=false 必须到达守卫（否则关不掉观察面）');
  assert.equal(cfg.enforce, true, 'enforce=true 必须到达守卫（否则拒绝面整体死代码）');
  assert.equal(cfg.windowMs, 60_000, 'windowMs 必须按提交值生效');
  // 生产装配同时给 `config` 与 `readConfig`（`lib/index.js:1237-1244`：热更快照优先）——
  //   `runtime.json` 改完不重启即生效靠的就是这条路径，故两种入口都必须认出同一个键域。
  const viaHot = throttleConfigOf({ readConfig: () => ({ governance: { hook: { throttle: { observe: false, enforce: true, windowMs: 60_000 } } } }) });
  assert.equal(viaHot.enforce, true, 'readConfig（热更快照）路径必须同样认出 governance.hook.throttle');
  assert.equal(viaHot.windowMs, 60_000, 'readConfig 路径的 windowMs');
});

test('配置读口径唯一：历史键域 governance.throttle / 裸 throttle 已删除（不得两套并存）', () => {
  // 历史键域（2026-11-21 前）：守卫读 `governance.throttle ?? throttle`，而治理配置的唯一生产形态是
  //   `governance.hook.throttle` ⇒ 那条旁路让配置在真实装配下**永不到达**守卫（AG-01）。
  // 本用例断言旁路**已删**：这两种形态必须落缺省。若哪天有人把旁路加回来，这里必红。
  const legacyGov = throttleConfigOf({ config: { governance: { throttle: { observe: false, enforce: true, windowMs: 60_000 } } } });
  assert.equal(legacyGov.enforce, false, 'governance.throttle（旁路键域）不再被认');
  const legacyBare = throttleConfigOf({ config: { throttle: { observe: false, enforce: true, windowMs: 60_000 } } });
  assert.equal(legacyBare.enforce, false, '裸 throttle（旁路键域）不再被认');
});

test('windowMs 非法 ⇒ 回落缺省 300000（≤0 会让判据恒放行，必须兜住）', () => {
  assert.equal(throttleConfigOf({ config: { governance: { hook: { throttle: { windowMs: 0 } } } } }).windowMs, 300_000);
  assert.equal(throttleConfigOf({ config: { governance: { hook: { throttle: { windowMs: -1 } } } } }).windowMs, 300_000);
  assert.equal(throttleConfigOf({ config: { governance: { hook: { throttle: { windowMs: 'x' } } } } }).windowMs, 300_000);
});

test('enforce 缺省关（新增拒绝路径须显式开启）；observe 缺省开', () => {
  const d = throttleConfigOf({ config: {} });
  assert.equal(d.enforce, false);
  assert.equal(d.observe, true);
});

test('AC-FIX-04 双面同判：同一 windowMs 在守卫与校验器得到同一读数（AG-10）', () => {
  const both = (v) => {
    const warns = [];
    const guardMs = throttleConfigOf({ config: { governance: { hook: { throttle: { windowMs: v } } } } }).windowMs;
    const validatorMs = resolveGovernanceConfig({ throttle: { windowMs: v } }, { warn: (m) => warns.push(m) }).throttle.windowMs;
    return { guardMs, validatorMs, warns };
  };
  // 非法值：两面都必须回落到同一缺省（旧读数：500 ⇒ 守卫 500 / 校验器 300000；"60000" ⇒ 守卫 60000 / 校验器 300000）
  for (const bad of [500, '60000']) {
    const r = both(bad);
    assert.equal(r.validatorMs, 300_000, `校验器：windowMs=${JSON.stringify(bad)} 须回落缺省`);
    assert.equal(r.guardMs, 300_000, `守卫：windowMs=${JSON.stringify(bad)} 须回落同一缺省（不得静默接受）`);
    assert.equal(r.guardMs, r.validatorMs, `两面读数必须相等（windowMs=${JSON.stringify(bad)}）；实际守卫=${r.guardMs} 校验器=${r.validatorMs}`);
    assert.ok(r.warns.length > 0, `非法值必须响亮 warn（windowMs=${JSON.stringify(bad)}）`);
  }
  // 正面对照：有效值两面原样接受
  for (const good of [1000, 60_000]) {
    const r = both(good);
    assert.equal(r.guardMs, good, `守卫须原样接受有效值 ${good}`);
    assert.equal(r.validatorMs, good, `校验器须原样接受有效值 ${good}`);
    assert.equal(r.guardMs, r.validatorMs, `两面读数必须相等（windowMs=${good}）`);
  }
});

// ══ 7. 真实 dispatch 路径（真 cordis Context + 真宿主 ToolRuntime）═════════════════════════
//   为什么必须补这一层：上面全部用假 ctx 验的是**判据**；本层验的是「守卫确实于 `execute` **之前**
//   短路」—— 判据写对但接线错时，唯一会红的读数就在这里（床写法同 `test/write-provenance.test.js`）。
function realBed(deps) {
  const app = new Context();
  app.systemPrompt = { tools() {}, section() {} };
  app.agentTeams = { listMembers: () => [{ name: 'w1', id: 'sess-w1' }] };
  const rt = new ToolRuntime(app, { maxParallelSubCalls: 4 });
  // 【0.2.2-rc.1】执行器须显式挂载，否则每次 execute 都是「executor unavailable」（床的缺口，非守卫行为）。
  mountNativeExecutor(app);
  let executed = 0;
  rt.register({
    name: GUARDED_TOOL,
    description: 'throttle probe',
    parameters: { type: 'object', properties: {} },
    output: { schema: { type: 'object' }, render: () => [] },
    async execute() { executed += 1; return { ok: true }; },
  });
  rt.guard((execution) => {
    const dec = interventionDecision(execution, app, deps);
    if (dec === null) return undefined;
    return dec.verdict === 'deny' ? dec.reason : undefined;
  });
  return { rt, count: () => executed };
}

async function callSend(rt, args) {
  const out = await rt.execute({
    calls: [{ id: 'c1', name: GUARDED_TOOL, arguments: args }],
    signal: new AbortController().signal,
    agent: { session: { id: 'leader-1' } },
  });
  return out && Array.isArray(out.results) ? (out.results[0]?.result ?? null) : out;
}

//   ⚠ 时间戳必须**相对 `Date.now()`**：真实 dispatch 路径里守卫取不到注入的 `nowMs`（生产签名无该参数），
//     固定字面量（如 2026-11-18）与当下相差数天 ⇒ 落进「超窗口放行」兜底分支，测试会假红。
const relEv = (offsetMs, type, extra = {}) => ({
  ts: new Date(Date.now() + offsetMs).toISOString(), type, lane: 'L1', ...extra,
});

test('真实 dispatch：enforce 拒时 execute **未被调用**（计数器证，不是推断）', async () => {
  const batch = laneOf([relEv(-3_600_000, 'member.dispatch'), relEv(-60_000, EVT_INTERVENTION_OBSERVED)]);
  const { rt, count } = realBed(fakeDeps(batch));
  const r = await callSend(rt, { agent: 'w1', message: 'hi' });
  assert.equal(count(), 0, '拒 ⇒ 工具体不得执行');
  assert.equal(r?.isError, true, '宿主 post-result 必须 isError');
});

test('真实 dispatch：放行时 execute 正常执行（守卫不得误拦首次干预）', async () => {
  const batch = laneOf([relEv(-3_600_000, 'member.dispatch')]); // 无 observed 基线 ⇒ 首次干预
  const { rt, count } = realBed(fakeDeps(batch));
  const r = await callSend(rt, { agent: 'w1', message: 'hi' });
  assert.equal(count(), 1, '放行 ⇒ 工具体须执行');
  assert.notEqual(r?.isError, true, '放行不得 isError');
});

// ══ 8. 身份表四档（批 `roster-selfhold-20261121` §S4 · AC-6②）═══════════════════════════════
//   为什么必须补这一组：宿主 `agentTeams` 撤销 `listMembers` 后，上面 ⓪/③ 两档在真实运行时**双双失效**，
//   N-2 寻址实际只剩「名字直查」；身份表是本批给它的正解。判据 = 四个新 `why` 值各至少可达一次，
//   且**既有七个值一字不改**（上面 21 例就是它们的回归锁）。
//
//   行形状与 `lib/bridge/identity-index.js#identityEntryOf` 同形；此处用字面量构造，
//   以**不改动本文件既有 import 面**（AC-6 要求既有用例一字不改）。
const identityOf = (entries) => new Map(entries.map(([id, row]) => [
  id, { name: id, title: null, batchId: 'b1', lane: 'L1', ...row },
]));
const lane = { sessionId: 's1', batchId: 'b1', lane: 'L1' };

test('S4① identity-by-id：目标直接是身份表键 ⇒ 认身份后向 dispatchIndex 取批归属', () => {
  const deps = {
    ...fakeDeps(laneOf([dispatchEv]), { index: new Map([['ws-9', { ...lane }]]) }),
    identityIndex: identityOf([['ws-9', { title: 'agent-9' }]]),
  };
  const r = laneOfTarget({}, deps, null, 'ws-9');
  assert.deepEqual(r.lane, lane, '批归属取自 dispatchIndex（C-2：身份表不参与批归属判定）');
  assert.equal(r.why, 'identity-by-id', 'id 档归因');
});

test('S4② identity-by-title：目标是宿主可读名 ⇒ title 档认身份，并能走到观察事件', () => {
  const batch = laneOf([dispatchEv]);
  const deps = {
    ...fakeDeps(batch, { index: new Map([['ws-9', { ...lane }]]) }),
    identityIndex: identityOf([['ws-9', { title: 'agent-9' }]]),
  };
  const r = laneOfTarget({}, deps, null, 'agent-9');
  assert.deepEqual(r.lane, lane, 'title ⇒ worker 会话 id ⇒ 批归属');
  assert.equal(r.why, 'identity-by-title', 'title 档归因（可区分于 id 命中）');
  const dec = interventionDecision(execOf({ agent: 'agent-9', message: 'hi' }), {}, deps, ms('2026-11-18T00:12:00.000Z'));
  assert.equal(dec.verdict, 'allow', '首次干预 ⇒ 放行');
  assert.equal(dec.observed.lane, 'L1', '放行后观察事件的 lane 必须正确（证明守卫真跑通，不是只算出 why）');
});

test('S4③ identity-by-name：键被名字污染（历史键域）时按 name 档命中', () => {
  // 键 = 名字（`extractWorkerSessionId` 正则回填的后果），`name` 仍记真 id ⇒ 用真 id 反查必须命中
  const deps = {
    ...fakeDeps(laneOf([dispatchEv]), { index: new Map([['ws-7', { ...lane }]]) }),
    identityIndex: identityOf([['agent-7', { name: 'ws-7', title: 'agent-7' }]]),
  };
  const r = laneOfTarget({}, deps, null, 'ws-7');
  assert.deepEqual(r.lane, lane, 'name 档把真 id 认回来');
  assert.equal(r.why, 'identity-by-name', 'name 档归因');
});

test('S4④ identity-miss：有身份表但无该人且名册面不在 ⇒ 归因 identity-miss（不再冒充 roster-unavailable）', () => {
  const deps = { ...fakeDeps(laneOf([dispatchEv])), identityIndex: identityOf([['ws-9', { title: 'agent-9' }]]) };
  assert.equal(laneOfTarget({}, deps, null, 'ghost').why, 'identity-miss',
    '「有身份表、没有这个人」必须与「面不在」可辨（P3 的可观测性缺陷的正解）');
  const dec = interventionDecision(execOf({ agent: 'ghost', message: 'hi' }), {}, deps, ms(T2));
  assert.equal(dec.verdict, 'skip', '解析不到 lane ⇒ fail-open（不拦）');
  assert.equal(dec.why, 'identity-miss', 'skip 的 why 必须原样透出（可归因）');
});

test('S4 优先级：身份档先于 index-by-name（历史脏键不得抢走身份命中）', () => {
  // dispatchIndex 里同时存在「名字为键的脏行」与「真 id 行」；身份表认得出这个名字
  const index = new Map([
    ['agent-5', { sessionId: 's-old', batchId: 'b0', lane: 'L-old' }], // 键域漂移留下的脏行
    ['ws-5', { ...lane }],
  ]);
  const deps = { ...fakeDeps(laneOf([dispatchEv]), { index }), identityIndex: identityOf([['ws-5', { title: 'agent-5' }]]) };
  const r = laneOfTarget({}, deps, null, 'agent-5');
  assert.equal(r.why, 'identity-by-title', '① 档必须先于 ② 档（S4 的顺序是硬约束）；实际=' + r.why);
  assert.equal(r.lane?.lane, 'L1', '取身份行的 l1，不得被脏行 L-old 抢走；实际=' + JSON.stringify(r.lane));
});

// ══ 9. 真守卫装配（installInterventionThrottle）· P0 配置面 AC-FIX-01② / AG-08 ═══════════════════
//   为什么必须走**真装配**而不只是真 `ToolRuntime` + 手挂 `rt.guard(...)`：第 7 节那层验的是
//   「判据 + 接线顺序」，但它自己手写 guard 回调、自己决定「放行要不要落事件」——而 AG-08 的缺陷
//   **恰在守卫体内**（`:257-269` 无条件 appendEvent）。只有让 `installInterventionThrottle` 亲自挂，
//   才能观察到 `observe:false` 到底关不关得掉观察面。
//
//   哨兵 store：`appendEvent` 既收集调用（供集合语义断言），也把事件**真写回 batch**——
//   否则第二次调用读不到基线事件（`lastObservedTsOf` 恒 null ⇒ 恒「首次干预」⇒ 永远不可能 deny）。
function installBed(deps, { behavior = 'ok' } = {}) {
  const app = new Context();
  app.systemPrompt = { tools() {}, section() {} };
  app.agentTeams = { listMembers: () => [{ name: 'w1', id: 'sess-w1' }] };
  const rt = new ToolRuntime(app, { maxParallelSubCalls: 4 });
  mountNativeExecutor(app);
  let executed = 0;
  const mode = { current: behavior };
  rt.register({
    name: GUARDED_TOOL,
    description: 'throttle install probe',
    parameters: { type: 'object', properties: {} },
    output: { schema: { type: 'object' }, render: () => [] },
    async execute() {
      executed += 1;
      // 【AG-05】可切换的投递失败面：抛错 ⇒ 宿主把它变成 `isError:true` 的结果（= 投递没成功）。
      if (mode.current === 'fail') throw new Error('send_message: agent w1 not found（投递失败）');
      return { ok: true };
    },
  });
  const installed = installInterventionThrottle(app, deps);
  return { rt, count: () => executed, installed, setBehavior: (b) => { mode.current = b; } };
}

/** 哨兵 store：事件真写回 batch（建立基线）+ 另存一份供集合语义断言。 */
function sentinelStoreOf(batch) {
  const seen = [];
  return {
    seen,
    store: {
      readBatch: () => batch,
      appendEvent(sessionId, batchId, type, payload = {}) {
        const ev = { ts: new Date().toISOString(), type, ...payload };
        seen.push({ sessionId, batchId, ...ev });
        batch.events.push(ev);
      },
    },
  };
}

test('AC-FIX-01② 真守卫装配 + 生产形态：首次放行、窗口内第二次被拒且工具体未执行（AG-01 端到端）', async () => {
  const batch = laneOf([relEv(-3_600_000, 'member.dispatch')]);
  const { seen, store } = sentinelStoreOf(batch);
  // 生产形态：`governance.hook.throttle`（60s 窗口）
  const deps = { store, config: { governance: { hook: { throttle: { observe: true, enforce: true, windowMs: 60_000 } } } }, dispatchIndex: fakeIndex() };
  const { rt, count, installed } = installBed(deps);
  assert.equal(installed, true, '真装配必须注册成功（否则以下两读数无意义）');

  const first = await callSend(rt, { agent: 'w1', message: 'hi' });
  assert.notEqual(first?.isError, true, '首次干预（无基线）⇒ 放行');
  assert.equal(count(), 1, '放行 ⇒ 工具体执行一次');

  const second = await callSend(rt, { agent: 'w1', message: 'hi again' });
  assert.equal(second?.isError, true, '窗口内第二次（其间无新活动）⇒ 必须被拒（旧代码：enforce 恒读 false ⇒ 恒放行）');
  assert.equal(count(), 1, '被拒 ⇒ 工具体不得执行');
  assert.ok(seen.length >= 1, '放行档落过观察基线（第二次拒的依据）');
});

test('AC-FIX-05 observe:false 是真开关：enforce:true 下放行不落 intervention.observed（AG-08）', async () => {
  // 对照组 `observe:true`：同输入 ⇒ 事件集合**恰含一条**且三键在场
  const batchOn = laneOf([relEv(-3_600_000, 'member.dispatch')]);
  const on = sentinelStoreOf(batchOn);
  const bedOn = installBed({
    store: on.store,
    config: { governance: { hook: { throttle: { observe: true, enforce: true, windowMs: 60_000 } } } },
    dispatchIndex: fakeIndex(),
  });
  assert.equal(bedOn.installed, true);
  await callSend(bedOn.rt, { agent: 'w1', message: 'hi' });
  const observedEvs = on.seen.filter((e) => e.type === EVT_INTERVENTION_OBSERVED);
  assert.equal(observedEvs.length, 1, '对照组：observe:true 恰落一条观察事件；实际=' + JSON.stringify(on.seen.map((e) => e.type)));
  const ev = observedEvs[0];
  assert.equal(ev.lane, 'L1', '观察事件须点名目标 lane');
  for (const k of ['durationMs', 'sinceCheckpointMs', 'hasCheckpoint']) {
    assert.ok(k in ev, '观察事件须带快照键 ' + k + '；实际=' + JSON.stringify(Object.keys(ev)));
  }

  // 实验组 `observe:false` + `enforce:true`：同输入 ⇒ **观察事件集合**必须为**空集**
  //
  // 【2026-11-22 基线解耦 · 判据面校正】旧断言是 `assert.deepEqual(off.seen, [])`（= **零事件**），
  //   它把「observe 关掉」误读成「什么都不记」——而 AC-FIX-05 的原文只要求
  //   「`observe:false` ⇒ **`intervention.observed`** 事件集合为空」，从没要求「无任何记录」。
  //   这条过宽的断言恰好**禁止了正解**：基线若与观察事件共用一条事件，`observe:false` 就必然连带关掉
  //   `enforce`（U-3 的形态）；要让两个开关独立，基线必须落一条**别的**事件 ⇒ 本断言必然红。
  //   ⇒ 收窄到判据源原文的口径（观察集合为空），另立正面断言（基线必须存在）+ 端到端断言（仍能拒）。
  const batchOff = laneOf([relEv(-3_600_000, 'member.dispatch')]);
  const off = sentinelStoreOf(batchOff);
  const bedOff = installBed({
    store: off.store,
    config: { governance: { hook: { throttle: { observe: false, enforce: true, windowMs: 60_000 } } } },
    dispatchIndex: fakeIndex(),
  });
  assert.equal(bedOff.installed, true);
  const r = await callSend(bedOff.rt, { agent: 'w1', message: 'hi' });
  assert.notEqual(r?.isError, true, 'observe:false 只关观察面，不改变「首次干预放行」');
  const offObserved = off.seen.filter((e) => e.type === EVT_INTERVENTION_OBSERVED);
  assert.deepEqual(offObserved, [], 'observe:false ⇒ 观察事件集合必须为空集（AC-FIX-05 原文口径；旧代码此处非空 ⇒ 红）');
  // 【F-3】集合语义：`observe:false` 档的事件面必须**恰为** `{baseline}`。
  //   为什么补这一条：上一行的按 type 过滤式断言对「多落一条**任意第三种**事件」无判别力
  //   （a2b §6.2 变异 15 实测：多落一条 `intervention.noise` ⇒ 仍 `pass 37 / fail 0`）；
  //   而改前的 `deepEqual(off.seen, [])` 虽能抓它、却**禁止了正解**（解耦要求该档必须有基线事件）。
  //   ⇒ 用集合语义同时拿到两面：观察面空集（上一行）+ 不得有第三种事件（本行），且不禁止基线存在。
  assert.deepEqual(off.seen.map((e) => e.type).sort(), [EVT_INTERVENTION_BASELINE],
    'observe:false 档事件面必须恰为 {intervention.baseline}：观察面空集，且不得有任何第三种事件（F-3）；实际='
    + JSON.stringify(off.seen.map((e) => e.type)));
  // 解耦的**正面**断言：基线不受 observe 门控 ⇒ observe:false 时基线照建（否则 enforce 不可触发）。
  const offBaseline = off.seen.filter((e) => e.type === EVT_INTERVENTION_BASELINE);
  assert.equal(offBaseline.length, 1, 'observe:false 仍须落一条节流基线（解耦核心：两开关互不遮蔽）；实际='
    + JSON.stringify(off.seen.map((e) => e.type)));
  // 端到端：基线在场 ⇒ 窗口内第二次必须被拒（U-3 的正解；修复前此读数恒 allow）。
  const second = await callSend(bedOff.rt, { agent: 'w1', message: 'hi again' });
  assert.equal(second?.isError, true, 'observe:false + enforce:true 窗口内第二次必须被拒（U-3）');
  assert.equal(bedOff.count(), 1, '被拒 ⇒ 工具体不得执行（第二次不再进 execute）');
});

test('AC-FIX-05 既有行为不得回退：observe:false && enforce:false 仍为 skip 且不落事件', () => {
  const batch = laneOf([dispatchEv, observedEv]);
  const { seen, store } = sentinelStoreOf(batch);
  const deps = { store, config: { governance: { hook: { throttle: { observe: false, enforce: false, windowMs: 60_000 } } } }, dispatchIndex: fakeIndex() };
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), deps, ms(T2));
  assert.equal(dec.verdict, 'skip');
  assert.equal(dec.why, 'observe-and-enforce-off');
  assert.deepEqual(seen, [], 'skip 档不得落事件');
});

// ══ 10. AC-10② · why 词表 11 值**逐值行为命中**（替代源码字面量探针）══════════════════════════
//   旧判据（作废）：`Select-String -Path lib/tools/intervention-throttle-guard.js -Pattern '<11 值>'`
//     ⇒ 实测 **8/11** 命中，缺的 3 个正是 `identity-by-id` / `identity-by-name` / `identity-by-title`：
//     它们在源码里是**动态拼装**（`'identity-by-' + ident.via`，`:111`），字面量根本不存在。
//     探针命中数与该分支是否可达**无因果关系**（`audit/gap-list.md` §四 形态③「判据锚数字对不上实测」）。
//   新判据：逐值喂输入，断言 `laneOfTarget(...)` / `interventionDecision(...)` 的**返回对象**里 `why`
//     逐字等于该值。值域 = 7 既有（`index-by-name` / `roster-unavailable` / `roster-name-miss` /
//     `roster-query-failed` / `index-miss-after-roster` / `not-guarded-tool` / `target-name-missing`）
//     + 4 新增（`identity-by-id` / `identity-by-name` / `identity-by-title` / `identity-miss`）。
//   本轮补的缺口：`roster-name-miss` 此前**零断言**（其余 10 值已有行为覆盖，散落在 §2/§8）。
// ══ 11. 基线解耦（2026-11-22 用户裁决「真解耦」）· U-3 / AG-05 ═════════════════════════════════
//   症状链（因果，不是并列）：
//     ① 基线读数只认 `intervention.observed`，而该事件受 `throttle.observe` 门控（AG-08 的修复）
//        ⇒ `observe:false` 时无基线 ⇒ `enforce` 永不触发（U-3，实测三连发 allow/allow/allow）；
//     ② 基线在 `execute` **之前**落事件 ⇒ 投递失败也建基线 ⇒ 修好后立即重试被拒，拒因谎称「无新活动」（AG-05）。
//   正解约束（用户裁决原文）：新增**不受 observe 门控**的基线真源，且写入时机挪到投递成功之后。
//   **禁止**让 `observe:false` 偷写 `intervention.observed` 凑基线（那是假修）。
const baselineEvOf = (ts) => ({ ts, type: EVT_INTERVENTION_BASELINE, lane: 'L1' });

test('基线解耦 · lastBaselineTsOf：新基线优先 / 存量回落旧口径并带 source / 无则 null', () => {
  assert.equal(lastBaselineTsOf(laneOf([dispatchEv]), 'L1'), null, '零干预 ⇒ 无基线');
  // 存量批次（升级前建的批）只有 observation 事件 ⇒ 必须仍能读出基线，且**来源可归因**
  assert.deepEqual(lastBaselineTsOf(laneOf([dispatchEv, observedEv]), 'L1'),
    { ms: ms(T1), source: 'legacy-observed' }, '存量回落必须带 source（静默回落 = 无法归因，属未闭合）');
  // 新基线在场 ⇒ 优先；更晚的 observed **不得**顶掉它（基线是真源，观察只是快照）
  const mixed = laneOf([
    dispatchEv, observedEv, baselineEvOf(T2),
    { ts: '2026-11-18T00:12:00.000Z', type: EVT_INTERVENTION_OBSERVED, lane: 'L1' },
  ]);
  assert.deepEqual(lastBaselineTsOf(mixed, 'L1'), { ms: ms(T2), source: 'baseline' },
    '新基线必须优先于任何 observed（否则 observe 一开就会把基线口径换回旧源）');
  // 别的 lane 不得串味
  assert.deepEqual(
    lastBaselineTsOf(laneOf([dispatchEv, baselineEvOf(T1), { ts: T2, type: EVT_INTERVENTION_BASELINE, lane: 'L2' }]), 'L1'),
    { ms: ms(T1), source: 'baseline' });
});

test('基线解耦 · 基线事件自身不算「成员活动」（否则它把基线推平 ⇒ 守卫恒放行）', () => {
  const batch = laneOf([dispatchEv, baselineEvOf(T1), baselineEvOf(T2)]);
  assert.equal(hasLaneActivityAfter(batch, 'L1', ms(T1)), false, '基线事件是引擎自写记账，不是成员动作');
  // 反面（判据不得宽到失去意义）：真正的成员活动仍必须算
  assert.equal(hasLaneActivityAfter(laneOf([dispatchEv, { ts: T2, type: 'worktree.checkpoint', lane: 'L1' }]), 'L1', ms(T1)), true);
});

const COMBO_MATRIX = [
  { observe: true, enforce: true, expect: ['allow', 'deny', 'deny'] },
  { observe: true, enforce: false, expect: ['allow', 'allow', 'allow'] },
  { observe: false, enforce: true, expect: ['allow', 'deny', 'deny'] }, // ← U-3 的正解就是这一行
  { observe: false, enforce: false, expect: ['allow', 'allow', 'allow'] },
];

test('基线解耦 · observe × enforce 四组合逐组合三连发（observe:false + enforce:true 必须能拒）', async () => {
  for (const c of COMBO_MATRIX) {
    const tag = 'observe=' + c.observe + ' enforce=' + c.enforce;
    const batch = laneOf([relEv(-3_600_000, 'member.dispatch')]);
    const { seen, store } = sentinelStoreOf(batch);
    const bed = installBed({
      store,
      config: { governance: { hook: { throttle: { observe: c.observe, enforce: c.enforce, windowMs: 60_000 } } } },
      dispatchIndex: fakeIndex(),
    });
    assert.equal(bed.installed, true, tag + '：真装配必须注册成功');
    const verdicts = [];
    for (let i = 1; i <= 3; i++) {
      const r = await callSend(bed.rt, { agent: 'w1', message: 'nudge #' + i });
      verdicts.push(r?.isError === true ? 'deny' : 'allow');
    }
    assert.deepEqual(verdicts, c.expect, tag + ' 三连发判定；实际=' + JSON.stringify(verdicts));
    // 观察集合恒受 observe 门控（AC-FIX-05 在两个 observe:false 组合里都必须成立）
    if (!c.observe) {
      assert.deepEqual(seen.filter((e) => e.type === EVT_INTERVENTION_OBSERVED), [],
        tag + ' ⇒ intervention.observed 必须为空集（AC-FIX-05 原文口径）');
    }
    // 基线恒**不受** observe 门控：只要有一轮放行且投递成功，基线就必须在场（解耦的判据）
    const baselineCount = seen.filter((e) => e.type === EVT_INTERVENTION_BASELINE).length;
    if (c.observe || c.enforce) {
      assert.ok(baselineCount >= 1, tag + ' ⇒ 投递成功后必须建立基线；实际=' + JSON.stringify(seen.map((e) => e.type)));
    } else {
      assert.deepEqual(seen, [], tag + ' ⇒ skip 档（两开关全关）不得落任何事件（既有行为不回退）');
    }
  }
});

test('AG-05 基线只在投递成功之后建立：投递失败不占掉干预窗口', async () => {
  const batch = laneOf([relEv(-3_600_000, 'member.dispatch')]);
  const { seen, store } = sentinelStoreOf(batch);
  const bed = installBed({
    store,
    config: { governance: { hook: { throttle: { observe: true, enforce: true, windowMs: 60_000 } } } },
    dispatchIndex: fakeIndex(),
  });
  assert.equal(bed.installed, true);
  // ① 投递失败（工具体抛错 ⇒ 宿主把结果标成 isError:true）
  bed.setBehavior('fail');
  const failed = await callSend(bed.rt, { agent: 'w1', message: 'first' });
  assert.equal(failed?.isError, true, '夹具证：本轮投递确实失败');
  assert.deepEqual(seen.filter((e) => e.type === EVT_INTERVENTION_BASELINE), [],
    '投递失败 ⇒ **不得**建立基线（AG-05；旧代码在 execute 之前落事件 ⇒ 此处非空 ⇒ 红）');
  // ② 修好后立即重试 ⇒ 必须仍被放行（旧代码：失败轮已建基线 ⇒ 被拒，且拒因谎称「自那之后无新活动」）
  bed.setBehavior('ok');
  const retry = await callSend(bed.rt, { agent: 'w1', message: 'retry' });
  assert.notEqual(retry?.isError, true, '上一轮投递失败不该占掉本轮的干预窗口（AG-05 的正解）');
  assert.equal(bed.count(), 2, '放行 ⇒ 工具体第二轮确实执行');
  // ③ 这一轮成功了 ⇒ 基线这才建立（一次，不多不少）
  const baselineEvs = seen.filter((e) => e.type === EVT_INTERVENTION_BASELINE);
  assert.equal(baselineEvs.length, 1, '投递成功后才建立基线；实际事件=' + JSON.stringify(seen.map((e) => e.type)));
  assert.equal(baselineEvs[0].lane, 'L1', '基线须点名目标 lane');
  // ④ 基线真的生效：窗口内再发 ⇒ 拒
  const third = await callSend(bed.rt, { agent: 'w1', message: 'third' });
  assert.equal(third?.isError, true, '基线生效后窗口内第三次必须被拒');
});

test('存量兼容：只有 intervention.observed 的旧批次仍能拒，且回落口径在决策面可读', async () => {
  // 旧批次（-30s 一条 observation 事件，窗口 60s）⇒ 基线按旧口径回落后仍然生效
  const batch = laneOf([relEv(-3_600_000, 'member.dispatch'), relEv(-30_000, EVT_INTERVENTION_OBSERVED)]);
  const { store } = sentinelStoreOf(batch);
  const bed = installBed({
    store,
    config: { governance: { hook: { throttle: { observe: true, enforce: true, windowMs: 60_000 } } } },
    dispatchIndex: fakeIndex(),
  });
  const r = await callSend(bed.rt, { agent: 'w1', message: 'hi' });
  assert.equal(r?.isError, true, '存量基线在场 ⇒ 窗口内必须能拒（回落不是摆设）');
  // 回落口径的机器可读读数（判据面）：决策对象必须点名取自旧源
  const dec = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), fakeDeps(laneOf([dispatchEv, observedEv])), ms(T2));
  assert.equal(dec.verdict, 'deny');
  assert.equal(dec.snapshot.baselineSource, 'legacy-observed', '拒因快照必须点名「基线取自旧口径」⇒ 回落可观测，非静默');
  // 对照：无基线的首次干预不得被标成 legacy（否则「回落」与「首次」不可辨）
  const first = interventionDecision(execOf({ agent: 'w1', message: 'hi' }), fakeCtx(), fakeDeps(laneOf([dispatchEv])), ms(T2));
  assert.equal(first.verdict, 'allow');
  assert.equal(first.baselineSource, null, '首次干预的基线来源必须是 null（与 legacy-observed 可辨）');
});

// ══ 12. AC-10② · why 词表 11 值逐值行为命中（替代源码字面量探针）══════════════════════════════
//   旧判据（作废）：`Select-String -Path lib/tools/intervention-throttle-guard.js -Pattern '<11 值>'`
//     ⇒ 实测 **8/11** 命中，缺的 3 个正是 `identity-by-id` / `identity-by-name` / `identity-by-title`：
//     它们在源码里是**动态拼装**（`'identity-by-' + ident.via`，`:111`），字面量根本不存在。
//     探针命中数与该分支是否可达**无因果关系**（`audit/gap-list.md` §四 形态③「判据锚数字对不上实测」）。
//   新判据：逐值喂输入，断言 `laneOfTarget(...)` / `interventionDecision(...)` 的**返回对象**里 `why`
//     逐字等于该值。值域 = 7 既有（`index-by-name` / `roster-unavailable` / `roster-name-miss` /
//     `roster-query-failed` / `index-miss-after-roster` / `not-guarded-tool` / `target-name-missing`）
//     + 4 新增（`identity-by-id` / `identity-by-name` / `identity-by-title` / `identity-miss`）。
//   本轮补的缺口：`roster-name-miss` 此前**零断言**（其余 10 值已有行为覆盖，散落在 §2/§8）。
test('AC-10② why 词表 11 值逐值行为命中（7 既有 + 4 新增；不以源码字面量为据）', () => {
  const L = { sessionId: 's1', batchId: 'b1', lane: 'L1' };
  // 每个构造只做一件事：让**该条分支**可达。返回对象里的 `why` 就是判据读数。
  const cases = new Map([
    // ── 7 既有值 ──
    ['index-by-name', () => laneOfTarget(fakeCtx(), fakeDeps(laneOf([dispatchEv]), { index: new Map([['agent-2', { ...L }]]) }), null, 'agent-2')],
    ['roster-unavailable', () => laneOfTarget({}, fakeDeps(laneOf([dispatchEv])), null, 'w1')],
    ['roster-name-miss', () => laneOfTarget(fakeCtx(), fakeDeps(laneOf([dispatchEv]), { index: new Map() }), null, 'ghost')],
    ['roster-query-failed', () => laneOfTarget({ agentTeams: { listMembers: () => { throw new Error('roster down'); } } }, fakeDeps(laneOf([dispatchEv])), null, 'w1')],
    ['index-miss-after-roster', () => laneOfTarget(fakeCtx(), fakeDeps(laneOf([dispatchEv]), { index: new Map() }), null, 'w1')],
    ['not-guarded-tool', () => interventionDecision({ name: 'batch_status', arguments: {} }, fakeCtx(), fakeDeps(laneOf([dispatchEv])), ms(T2))],
    ['target-name-missing', () => interventionDecision(execOf({ message: 'hi' }), fakeCtx(), fakeDeps(laneOf([dispatchEv])), ms(T2))],
    // ── 4 新增值（身份表四档；`identity-by-*` 是**命中**档，故以 lane 非空为准）──
    ['identity-by-id', () => {
      const r = laneOfTarget({}, { ...fakeDeps(laneOf([dispatchEv]), { index: new Map([['ws-9', { ...L }]]) }), identityIndex: identityOf([['ws-9', { title: 'agent-9' }]]) }, null, 'ws-9');
      assert.deepEqual(r.lane, L, 'identity-by-id 必须是**命中**（why 只在命中档出现）');
      return r;
    }],
    ['identity-by-name', () => {
      const r = laneOfTarget({}, { ...fakeDeps(laneOf([dispatchEv]), { index: new Map([['ws-7', { ...L }]]) }), identityIndex: identityOf([['agent-7', { name: 'ws-7', title: 'agent-7' }]]) }, null, 'ws-7');
      assert.deepEqual(r.lane, L, 'identity-by-name 必须是命中档');
      return r;
    }],
    ['identity-by-title', () => {
      const r = laneOfTarget({}, { ...fakeDeps(laneOf([dispatchEv]), { index: new Map([['ws-9', { ...L }]]) }), identityIndex: identityOf([['ws-9', { title: 'agent-9' }]]) }, null, 'agent-9');
      assert.deepEqual(r.lane, L, 'identity-by-title 必须是命中档');
      return r;
    }],
    ['identity-miss', () => laneOfTarget({}, { ...fakeDeps(laneOf([dispatchEv]), { index: new Map() }), identityIndex: identityOf([['ws-9', { title: 'agent-9' }]]) }, null, 'ghost')],
  ]);
  //   词表 = 判据源明列的 11 值（**不是**从源码里读来的，也不是从用例反推的）
  const VOCAB = [
    'index-by-name', 'roster-unavailable', 'roster-name-miss', 'roster-query-failed',
    'index-miss-after-roster', 'not-guarded-tool', 'target-name-missing',
    'identity-by-id', 'identity-by-name', 'identity-by-title', 'identity-miss',
  ];
  for (const why of VOCAB) {
    const run = cases.get(why);
    assert.equal(typeof run, 'function',
      '词表值 `' + why + '` 缺行为用例 —— 「未命中就算过」正是旧判据的失效形态，此处必须判红');
    const r = run();
    assert.equal(r.why, why, 'why 必须逐字命中 `' + why + '`；实际=' + JSON.stringify(r.why));
  }
  //   反面：用例表里不得出现词表外的构造（防「用例在测一个判据源没要求的归因」）
  for (const why of cases.keys()) {
    assert.ok(VOCAB.includes(why), '用例构造了词表外的 why `' + why + '`（词表须同步更新）');
  }
});

