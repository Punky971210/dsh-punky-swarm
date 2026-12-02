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

// topic 接线单测
//   T1 topic 默认关：面板读点 readPanelTopicConfig 缺省 {enabled:false}；未装配 onStateChange 的 store 零行为变化（无发布无落盘）
//   T2 发布接线：topic 运行时 start → publishStateChange → 订阅方收到 swarm.<type>.<sid>.<bid> + mailbox broadcast 落盘
//   T3 readTopic 精确过滤（命名规范点分倒置可过滤）
//   T4 未 start 零发布（不落盘不抛错）
//   T5 配置变更镜像：swarm.config.changed 仅进程内分发（无 session 归属不落 mailbox）
//   T6 store 集成：onStateChange 接线 publishStateChange → setMember/setPhase 发布（member.settled/batch.phase）
//   T7 failed-escalate：连续 3 次 failed → batch.phase 事件一并发布
//   T8 启停幂等（重复 start/stop 无异常）
//   T10 AC-12 第三子句承判：缺省 config 下 `topic runtime started` 日志行数 == 0（对照组：显式开 ⇒ 命中非空）
//   T11 AC-13 第一/二子句承判：dispose() 后 store/config 订阅回调被调次数 == 0（对照组：dispose 前各 1）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/state/store.js';
// 批 punky-topic-migrate-20261202（§S-2 T-5）：`capabilities` 段该子键的读点随能力迁入面板行，
//   引擎能力注册表已无该键（按注册表读点读它现在返回 undefined）⇒ 判据对象换人、判据语义不变。
// 批 punky-audit-fix-20261202（lane e5-topic）：装配工厂一并取件 —— AC-12 第三子句 / AC-13 第一二子句的
//   承判对象是 `installPanelTopic` 的**装配行为**（日志面 / 退订面），不是读点本身。
import { readPanelTopicConfig, installPanelTopic } from '../lib/panel/topic-assembly.js';
// 批 punky-topic-migrate-20261202：两件 topic 模块归位面板行（`lib/comms/**` → `lib/panel/**`）。
import { createTopicRuntime } from '../lib/panel/topic-runtime.js';
import { subscribeTopic, emitTopic } from '../lib/panel/topic.js';
import { readUnacked } from '../lib/comms/mailbox.js';
import { runLane } from './helpers/gate-fixture.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-topicw-'));
const S = 'sess-t';
const B = 'b1';

// 【r2 同步 · B2/B3/A1】旧 fixture 直接构造 raw wavePlan（lane **无 layer**、批次无 exec/audit）——
//   与 r2「拒绝免检」冲突：① 无 `layer` 的 lane 不得整 lane 免检（B2 ⇒ `GATE_LANE_LAYER_MISSING`）；
//   ② 零执行零验收不得 complete（B3 ⇒ `GATE_COMPLETE_NO_TIER`）；③ plan 产物必须被下游 consume（A1）。
//   ⇒ 统一构造**合规三层形态**：laneIds 归 exec 层，附 plan 层（产物被消费）+ audit 层。
const SPEC_OK = '# spec\n## 概述\n- x\n## 问题\n- x\n## 方案\n- x\n## 需求\n- x\n## 验收标准\n- x\n## 约束\n- y\n';
function makeBatch(store, batchId, laneIds) {
  const wavePlan = {
    team: 'generic',
    wavePlan: [{
      wave: 1,
      tasks: [
        { id: 'p1', layer: 'plan', produce: ['plan/spec.md'], cmd: 'spec' },
        ...laneIds.map((id) => ({ id, layer: 'exec', consume: ['plan/spec.md'], outputs: ['exec/' + id + '.md'], cmd: 'x', deps: ['p1'] })),
        { id: 'a1', layer: 'audit', consume: ['plan/spec.md'], produce: ['audit/r.md'], cmd: 'review', deps: laneIds },
      ],
    }],
  };
  store.createBatch(S, { batchId, wavePlan, phase: 'running' });
  return batchId;
}
function writeArt(batchId, rel, content) {
  const abs = path.join(root, 'sessions', S, 'artifacts', batchId, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}
function seedTierArtifacts(batchId, laneIds) {
  writeArt(batchId, 'plan/spec.md', SPEC_OK);                              // entry 门 presence 硬约束
  for (const id of laneIds) writeArt(batchId, 'exec/' + id + '.md', 'out'); // exit 门：声明产物须在场
  writeArt(batchId, 'audit/r.md', 'review');
}

function mailboxRootOf(sessionId, batchId) {
  return path.join(root, 'sessions', sessionId, 'mailbox', batchId);
}

test('T1 topic 默认关：readPanelTopicConfig 缺省 {enabled:false}；无 onStateChange 装配 → 零行为变化', () => {
  // §S-2 T-5：三态判据（缺省 / 空对象 / 显式开）逐条保留，断言对象由 readCapability 改指面板读点。
  assert.equal(readPanelTopicConfig({}).enabled, false);
  assert.equal(readPanelTopicConfig({ capabilities: { topic: {} } }).enabled, false);
  assert.equal(readPanelTopicConfig({ capabilities: { topic: { enabled: true } } }).enabled, true);
  // 未装配钩子的 store：迁移照常、无发布异常
  const store = createStore(root);
  const bid = makeBatch(store, 't1', ['x']);
  seedTierArtifacts(bid, ['x']); // r2 同步：合规三层批的声明产物必须在场
  assert.doesNotThrow(() => {
    runLane(store, S, bid, 'p1');
    runLane(store, S, bid, 'x');
    runLane(store, S, bid, 'a1');
    store.setPhase(S, bid, 'complete');
  });
  const b = store.readBatch(S, bid);
  assert.equal(b.lanes.x, 'merged');
  assert.equal(b.phase, 'complete');
});

test('T2 发布接线：start 后 publishStateChange → 订阅方收到命名 topic + mailbox broadcast 落盘', () => {
  const rt = createTopicRuntime({}, { root });
  rt.start();
  const seen = [];
  const unsub = subscribeTopic('swarm.member.settled.' + S + '.' + B, (p) => seen.push(p));
  const res = rt.publishStateChange({ type: 'member.settled', sessionId: S, batchId: B, lane: 'x', from: 'pending', to: 'running', note: null });
  assert.equal(res.delivered, 1, '进程内分发');
  assert.equal(res.sent, 1, 'root+session+batch 齐备 → mailbox 落盘');
  assert.ok(res.ackId);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].type, 'member.settled');
  assert.equal(seen[0].lane, 'x');
  assert.equal(seen[0].to, 'running');
  assert.ok(seen[0].ts, '载荷含 ts');
  // mailbox broadcast 落盘 + readUnacked 可读
  const items = readUnacked(mailboxRootOf(S, B), { type: 'broadcast' });
  assert.equal(items.length, 1);
  assert.equal(items[0].message.topic, 'swarm.member.settled.' + S + '.' + B);
  assert.deepEqual(items[0].message.payload.lane, 'x');
  unsub();
  rt.stop();
});

test('T3 readTopic 精确过滤：命名点分倒置（前缀固定）可精确过滤', () => {
  const rt = createTopicRuntime({}, { root });
  rt.start();
  // 独立批次（避免与 T2 同 box 消息累积干扰断言）
  const B3 = 'b3';
  const topicA = 'swarm.batch.phase.' + S + '.' + B3;
  const topicB = 'swarm.member.settled.' + S + '.' + B3;
  rt.publishStateChange({ type: 'batch.phase', sessionId: S, batchId: B3, from: 'planning', to: 'running' });
  rt.publishStateChange({ type: 'member.settled', sessionId: S, batchId: B3, lane: 'y', from: 'running', to: 'failed' });
  const as = rt.readTopic(root, { sessionId: S, batchId: B3, topic: topicA });
  const bs = rt.readTopic(root, { sessionId: S, batchId: B3, topic: topicB });
  assert.equal(as.length, 1);
  assert.equal(as[0].payload.type, 'batch.phase');
  assert.equal(bs.length, 1);
  assert.equal(bs[0].payload.type, 'member.settled');
  // 不同批次 topic 不匹配（session/batch 冗余内嵌可辨识）
  assert.equal(rt.readTopic(root, { sessionId: S, batchId: 'b-other', topic: topicA }).length, 0);
  rt.stop();
});

test('T4 未 start 零发布：publishStateChange 返回 not-started，不落盘不抛错', () => {
  const rt = createTopicRuntime({}, { root }); // 未 start
  const res = rt.publishStateChange({ type: 'member.settled', sessionId: S, batchId: B, lane: 'z', from: 'a', to: 'b' });
  assert.deepEqual(res, { published: false, reason: 'not-started' });
  // 缺字段 → invalid-event
  rt.start();
  const res2 = rt.publishStateChange({ type: 'member.settled' });
  assert.equal(res2.reason, 'invalid-event');
  rt.stop();
});

test('T5 配置变更镜像：swarm.config.changed 仅进程内分发（无 session 归属不落 mailbox）', () => {
  const rt = createTopicRuntime({}, { root });
  rt.start();
  const seen = [];
  const unsub = subscribeTopic('swarm.config.changed', (p) => seen.push(p));
  const before = fs.existsSync(mailboxRootOf(S, B)) ? fs.readdirSync(path.join(mailboxRootOf(S, B), 'broadcast')).filter((f) => !f.startsWith('.')).length : 0;
  const res = rt.publishConfigChanged({ key: 'capabilities', value: { topic: { enabled: true } }, config: {} });
  assert.equal(res.delivered, 1);
  assert.equal(res.sent, 0, '无 sessionId/batchId → 不落 mailbox');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].key, 'capabilities');
  const after = fs.existsSync(mailboxRootOf(S, B)) ? fs.readdirSync(path.join(mailboxRootOf(S, B), 'broadcast')).filter((f) => !f.startsWith('.')).length : 0;
  assert.equal(after, before, '镜像不落盘');
  unsub();
  rt.stop();
});

test('T6 store 集成：onStateChange 接线 publishStateChange → setMember/setPhase 发布', () => {
  const rt = createTopicRuntime({}, { root });
  rt.start();
  const store = createStore(root, { onStateChange: (ev) => rt.publishStateChange(ev) });
  const bid = 't6';
  // r2 同步：合规三层形态（无 layer 的 lane 不再免检；exit 门要求声明产物在场）
  const wavePlan = {
    team: 'generic',
    wavePlan: [{
      wave: 1,
      tasks: [
        { id: 'p1', layer: 'plan', produce: ['plan/spec.md'], cmd: 'spec' },
        { id: 'x', layer: 'exec', consume: ['plan/spec.md'], outputs: ['exec/x.md'], cmd: 'x', deps: ['p1'] },
        { id: 'a1', layer: 'audit', consume: ['plan/spec.md'], produce: ['audit/r.md'], cmd: 'review', deps: ['x'] },
      ],
    }],
  };
  store.createBatch(S, { batchId: bid, wavePlan }); // phase 缺省 planning
  seedTierArtifacts(bid, ['x']);
  const settled = [];
  const phases = [];
  const us = subscribeTopic('swarm.member.settled.' + S + '.' + bid, (p) => settled.push(p));
  const up = subscribeTopic('swarm.batch.phase.' + S + '.' + bid, (p) => phases.push(p));
  // setPhase running（planning→running）
  store.setPhase(S, bid, 'running');
  assert.equal(phases.length, 1, 'batch.phase 发布');
  assert.equal(phases[0].from, 'planning');
  assert.equal(phases[0].to, 'running');
  // setMember 迁移（pending→running→review→merged）：每次结算发布 member.settled
  store.setMember(S, bid, 'x', 'running');
  store.setMember(S, bid, 'x', 'review');
  store.setMember(S, bid, 'x', 'merged', '验 onStateChange 接线：setMember 每次迁移都发布 member.settled');
  assert.deepEqual(settled.map((p) => p.to), ['running', 'review', 'merged'],
    '三次迁移须发布三次且 to 序列逐位相符（既证条数也证每次迁移到哪；实际=' + JSON.stringify(settled.map((p) => p.to)) + '）');
  assert.equal(settled[0].to, 'running');
  assert.equal(settled[2].to, 'merged');
  assert.equal(settled[2].lane, 'x');
  us(); up();
  rt.stop();
});

test('T7 failed-escalate：连续 3 次 failed → batch.phase（running→paused）一并发布', () => {
  const rt = createTopicRuntime({}, { root });
  rt.start();
  const store = createStore(root, { onStateChange: (ev) => rt.publishStateChange(ev) });
  const bid = makeBatch(store, 't7', ['a', 'b', 'c']);
  const phases = [];
  const up = subscribeTopic('swarm.batch.phase.' + S + '.' + bid, (p) => phases.push(p));
  // 三个 lane 依次 failed → 第 3 次触发 failed-escalate（running→paused）
  for (const l of ['a', 'b', 'c']) store.setMember(S, bid, l, 'failed');
  const b = store.readBatch(S, bid);
  assert.equal(b.phase, 'paused', 'failed-escalate 生效');
  const esc = phases.filter((p) => p.to === 'paused');
  assert.equal(esc.length, 1, 'batch.phase running→paused 发布');
  assert.equal(esc[0].reason, 'failed-escalate');
  up();
  rt.stop();
});

test('T8 启停幂等：重复 start/stop 无异常（契约验收⑤）', () => {
  const rt = createTopicRuntime({}, { root });
  assert.doesNotThrow(() => { rt.start(); rt.start(); });
  assert.doesNotThrow(() => { rt.stop(); rt.stop(); });
  // 停后再起可继续发布
  rt.start();
  const res = rt.publishStateChange({ type: 'member.settled', sessionId: S, batchId: B, lane: 'w', from: 'a', to: 'b' });
  assert.equal(res.published !== false, true);
  rt.stop();
});

test('T9 topicOf 命名规范：swarm.<type>.<sid>.<bid>（点分倒置，前缀固定）', () => {
  const rt = createTopicRuntime({}, { root });
  assert.equal(rt.topicOf('member.settled', 's1', 'b1'), 'swarm.member.settled.s1.b1');
  assert.equal(rt.topicOf('batch.phase', 's2', 'b2'), 'swarm.batch.phase.s2.b2');
  // 与底层 emitTopic 互通：runtime 复用的即 topic.js 的订阅面
  const seen = [];
  const unsub = subscribeTopic('swarm.batch.phase.s2.b2', (p) => seen.push(p));
  emitTopic('swarm.batch.phase.s2.b2', { x: 1 });
  assert.deepEqual(seen, [{ x: 1 }]);
  unsub();
});

// ══ A1-MUST-1 / A1-MUST-2 的承判用例（批 punky-audit-fix-20261202 · lane e5-topic）════════════════
// 上游 `punky-topic-migrate-20261202` 的 gap-list 把这两条登记为「不阻断该批，须在下一批闭合」：
//   · A1-MUST-1 → AC-12 第三子句「缺省 config 下含 `topic runtime started` 的日志行数 == 0」**无用例承判**
//     （实测 `Select-String test/*.test.js -Pattern 'topic runtime started'` = 0 命中）；
//   · A1-MUST-2 → AC-13 第一/二子句「`dispose()` 后 store 状态事件回调 == 0 次、`config` 订阅回调 == 0 次」
//     **无用例承判**，且 `lib/panel/topic-assembly.js:177` 的 `if (!runtime) return;` 会把订阅泄漏短路成零帧。
// 两条都按「**实现改错即变红**」写：每组各带一个对照组，证明「0」不是因为日志面/接线面根本没接上。

/** 日志收集器：装配体把同一个 logger 传给运行时工厂，故本收集器同时看到装配日志与 `start()` 日志。 */
function makeLogCollector() {
  const lines = [];
  const at = (level) => (msg) => lines.push({ level, msg: String(msg) });
  return {
    logger: { debug: at('debug'), info: at('info'), warn: at('warn'), error: at('error') },
    started: () => lines.filter((l) => l.msg.includes('topic runtime started')),
  };
}

/** 端口替身：Set 扇出 + **逐回调**计次（退订失效 ⇒ 计数继续增长，与「零帧」可区分）。 */
function makeFanoutPort() {
  const subs = new Set();
  let hits = 0;
  return {
    subs,
    hits: () => hits,
    subscribe(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
    notify(payload) { for (const cb of [...subs]) { hits += 1; cb(payload); } },
  };
}

/** 端口缺席的**显式**装配面：`ports[name] === null` ⇒ `portOf` 直接回 null，不吃宿主真实端口。 */
const NO_PORTS = { store: null, config: null };

test('T10 AC-12 第三子句：缺省 config ⇒ `topic runtime started` 日志行数 == 0（对照组：显式开 ⇒ 命中非空）', () => {
  // ── 对照组 A：缺省 config（`{}`）—— 本子句的取值面 ────────────────────────────────────────
  const off = makeLogCollector();
  const hOff = installPanelTopic({ ctx: { effect() {}, logger: off.logger }, readConfig: () => ({}), ports: NO_PORTS });
  assert.ok(hOff, '夹具前提：ctx.effect 在场 ⇒ 装配句柄非空（否则工厂早退会让本用例恒绿）');
  assert.equal(readPanelTopicConfig({}).enabled, false, '夹具前提：缺省配置读点判关');
  assert.equal(hOff.state().started, false, '夹具前提：缺省 config 下不建运行时（零路径）');
  assert.equal(off.started().length, 0,
    '缺省 config 下不得出现 `topic runtime started`（行数须 == 0）；实际=' + JSON.stringify(off.started()));
  hOff.dispose();

  // ── 对照组 B（反假绿）：同一夹具显式开 ⇒ 必须有命中行 ───────────────────────────────────────
  //   若「== 0」是因为日志面压根没接上（收集器/工厂断链），本对照会一起为 0 ⇒ 当场暴露恒真。
  //   （实测显式开时命中的是**两行**：运行时 `start()` 的 `topic runtime started` 与装配句柄的
  //   `topic capability enabled: topic runtime started (…)` ⇒ 本对照只断「非空」，不锁行数形态。）
  const on = makeLogCollector();
  const hOn = installPanelTopic({
    ctx: { effect() {}, logger: on.logger },
    readConfig: () => ({ capabilities: { topic: { enabled: true } }, root }),
    ports: NO_PORTS,
  });
  assert.equal(hOn.state().started, true, '对照组：显式开 ⇒ 运行时已 start');
  assert.equal(on.started().length > 0, true,
    '对照组：显式开须至少 1 行含 `topic runtime started`（证明日志面活着，`== 0` 不是恒真）；实际='
    + JSON.stringify(on.started()));
  hOn.dispose();
});

test('T11 AC-13 第一/二子句：dispose() 后 store 状态事件回调 0 次、config 订阅回调 0 次（对照组：dispose 前各 1 次）', () => {
  const storePort = makeFanoutPort();
  const configPort = makeFanoutPort();
  const log = makeLogCollector();
  const h = installPanelTopic({
    ctx: { effect() {}, logger: log.logger },
    readConfig: () => ({ capabilities: { topic: { enabled: true } }, root }),
    ports: {
      store: { onStateChange: (cb) => storePort.subscribe(cb) },
      config: { subscribe: (cb) => configPort.subscribe(cb) },
    },
  });
  assert.ok(h, '夹具前提：ctx.effect 在场 ⇒ 装配句柄非空');
  // 关键前提：运行时**在**。否则 `if (!runtime) return;` 会把订阅泄漏短路成「回调看起来没被调」⇒ 本用例恒绿。
  assert.equal(h.state().started, true,
    '夹具前提：显式开 ⇒ 运行时在（否则 store 回调的 `if (!runtime) return;` 会短路成零帧，判据失效）');

  const stateEv = { type: 'member.settled', sessionId: S, batchId: B, lane: 'x', from: 'a', to: 'b' };
  const cfgEv = { key: 'capabilities', value: { topic: { enabled: true } }, config: {} };
  storePort.notify(stateEv);
  configPort.notify(cfgEv);
  assert.equal(storePort.hits(), 1, '对照组：dispose 前 store 状态事件回调须被调 1 次；实际=' + storePort.hits());
  assert.equal(configPort.hits(), 1, '对照组：dispose 前 config 订阅回调须被调 1 次；实际=' + configPort.hits());

  h.dispose();

  const storeBefore = storePort.hits();
  const configBefore = configPort.hits();
  storePort.notify(stateEv);
  configPort.notify(cfgEv);
  assert.equal(storePort.hits() - storeBefore, 0,
    'dispose() 后 store 状态事件回调被调次数须 == 0（`dispose` 里 `storeUn()` 不执行即红）；实际增量='
    + (storePort.hits() - storeBefore));
  assert.equal(configPort.hits() - configBefore, 0,
    'dispose() 后 config 订阅回调被调次数须 == 0（`dispose` 里 `configUn()` 不执行即红）；实际增量='
    + (configPort.hits() - configBefore));
  // 结构旁证：退订须真的从端口订阅面移除（不只是回调内部 return）
  assert.deepEqual([storePort.subs.size, configPort.subs.size], [0, 0],
    '两端口订阅集在 dispose 后须为空；实际=' + JSON.stringify([storePort.subs.size, configPort.subs.size]));
});
