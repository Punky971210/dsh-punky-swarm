/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/identity-title-harvest.test.js —— title 档（`agent-N` 寻址）的三段纯函数。
//
// 背景：引擎自派只拿得到会话 id，`agent-N` 是宿主 registry 分配的，**只出现在 `list_agents` 投影里**
//   （其描述恰为 `labelOf(batchId, lane)`）⇒ 由 post-execute 观察该工具、把可读名回填进身份表。
// 本文件锁三件事：① `labelOf` 与逆函数往返；② 行文本解析口径；③ 回填**只配已存在的行**、且幂等。
//
// 纪律：不写数量断言以外的脆弱锚定；逐条断言**行为**（命中/跳过/幂等/不造假）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { labelOf, labelPartsOf } from '../lib/engine/dispatch-bind.js';
import { createIdentityIndex, identityEntryOf, resolveIdentity, applyRosterRows } from '../lib/bridge/identity-index.js';
import { rosterRowsOf, installDispatchRegistration } from '../lib/bridge/dispatch-register.js';

// ══ A. label 往返 ══════════════════════════════════════════════════════════════════════
test('A1 labelOf ⇄ 逆函数往返：任意 batch/lane 都还原', () => {
  for (const [b, l] of [['b-1', 'e-lane'], ['punky-x', 'p1-spec'], ['n2-live-verify-20261118', 'a1-audit']]) {
    assert.deepEqual(labelPartsOf(labelOf(b, l)), { batchId: b, lane: l });
  }
});

test('A2 非法 label 一律返回 null（不猜）', () => {
  for (const bad of [null, undefined, 42, '', 'agent-8', 'punky-swarm:', 'punky-swarm:b-1', 'punky-swarm::lane', 'punky-swarm:b:a:c']) {
    assert.equal(labelPartsOf(bad), null, '应拒：' + JSON.stringify(bad));
  }
});

// ══ B. 名册行解析 ══════════════════════════════════════════════════════════════════════
test('B1 真实行形态：em dash / en dash / ASCII hyphen 三种分隔符都认', () => {
  const text = [
    'agent-8 [running] \u2014 punky-swarm:b-1:e-lane',
    'agent-9 [inactive] \u2013 punky-swarm:b-2:e2',
    'agent-10 [running] - punky-swarm:b-3:e3',
  ].join('\n');
  const rows = rosterRowsOf({ content: [{ type: 'text', text }] });
  assert.deepEqual(rows, [
    { title: 'agent-8', batchId: 'b-1', lane: 'e-lane' },
    { title: 'agent-9', batchId: 'b-2', lane: 'e2' },
    { title: 'agent-10', batchId: 'b-3', lane: 'e3' },
  ]);
});

test('B2 无 label 的行（root / 非本套件成员）被跳过，不造假身份', () => {
  const text = ['lead [running] \u2014 root agent', 'agent-1 [inactive] \u2014 某调研子代理'].join('\n');
  assert.deepEqual(rosterRowsOf({ content: text }), []);
});

test('B3 content 两形态（string / 块数组）口径一致', () => {
  const one = 'agent-8 [running] \u2014 punky-swarm:b-1:e-lane';
  const a = rosterRowsOf({ content: one });
  const b = rosterRowsOf({ content: [{ type: 'text', text: one }] });
  assert.deepEqual(a, b);
});

test('B4 结果对象缺失/空 ⇒ 空数组（永不抛）', () => {
  for (const bad of [null, undefined, {}, { content: null }, { content: '' }]) {
    assert.deepEqual(rosterRowsOf(bad), []);
  }
});

// ══ C. 回填：只配已存在的行、幂等、不新建 ══════════════════════════════════════════════
const bed = () => {
  const idx = createIdentityIndex();
  idx.set('sess-abc', identityEntryOf('sess-abc', { batchId: 'b-1', lane: 'e-lane' }));
  return idx;
};

test('C1 命中已存在的行 ⇒ title 回填，resolveIdentity 走 title 档', () => {
  const idx = bed();
  assert.equal(resolveIdentity(idx, 'agent-8'), null, '前置：回填前 title 档必 miss');
  const filled = applyRosterRows(idx, [{ title: 'agent-8', batchId: 'b-1', lane: 'e-lane' }]);
  assert.equal(filled, 1);
  const hit = resolveIdentity(idx, 'agent-8');
  assert.equal(hit?.via, 'title');
  assert.equal(hit?.batchId, 'b-1');
  assert.equal(hit?.lane, 'e-lane');
});

test('C2 只配 batchId+lane 都对上的行；配不上就跳过，**不新建行**', () => {
  const idx = bed();
  const before = [...idx.keys()].length;
  const filled = applyRosterRows(idx, [
    { title: 'agent-8', batchId: 'b-1', lane: 'WRONG-LANE' },
    { title: 'agent-9', batchId: 'b-other', lane: 'e-lane' },
  ]);
  assert.equal(filled, 0, '两个都只有半对 ⇒ 全跳过');
  assert.equal([...idx.keys()].length, before, '表规模不得变（不造假身份）');
});

test('C3 幂等：同一行重复回填第二次返回 0，且行内容不变', () => {
  const idx = bed();
  const rows = [{ title: 'agent-8', batchId: 'b-1', lane: 'e-lane' }];
  assert.equal(applyRosterRows(idx, rows), 1);
  const after1 = JSON.stringify([...idx]);
  assert.equal(applyRosterRows(idx, rows), 0, '第二次应为 no-op');
  assert.equal(JSON.stringify([...idx]), after1);
});

test('C4 id 档优先级不被 title 抢：命中 id 时 via=id', () => {
  const idx = bed();
  applyRosterRows(idx, [{ title: 'agent-8', batchId: 'b-1', lane: 'e-lane' }]);
  const hit = resolveIdentity(idx, 'sess-abc');
  assert.equal(hit?.via, 'id');
});

test('C5 坏入参：index 非 Map / rows 非数组 / 元素缺字段 ⇒ 返回 0 且不抛', () => {
  assert.equal(applyRosterRows(null, []), 0);
  assert.equal(applyRosterRows(bed(), null), 0);
  assert.equal(applyRosterRows(bed(), [{ title: '', batchId: 'b-1', lane: 'e-lane' }]), 0);
  assert.equal(applyRosterRows(bed(), [{ title: 'agent-8' }]), 0);
});

// ══ D. AG-03 · 同 (batchId,lane) 多代 worker：回填必须绑活行（AC-P1-01）════════════════════════
//
// 失效现场（AG-03 根因，已实测）：同一 lane 返工后身份表里留下**两行**同 `(batchId,lane)`，
//   `applyRosterRows` 按插入序取**首个匹配**并 `break` ⇒ 可读名落到上一代已死行、活行恒 `null`、
//   `filled` 记了 1 行却填给死行（虚报）。判别信息（会话 id 代际）恰好是名册投影里没有的那一项。
//
// 本段造态走**生产写点**（`installDispatchRegistration` 的 post-execute 观察者 + 意图登记），
//   不手搓行 —— 否则测的是夹具而不是生产。

/** 生产接线床：返回一个 `fire(name, args, result)` 直捣 post-execute 监听器。 */
const wiringBed = (identityIndex, warns) => {
  const captured = {};
  const ctx = {
    on(event, listener) { captured.event = event; captured.listener = listener; return () => {}; },
    logger: { warn: (m) => warns.push(m), info: (m) => warns.push(m) },
  };
  installDispatchRegistration(ctx, {
    store: { appendEvent() {} },
    dispatchIndex: new Map(),
    identityIndex,
    logger: ctx.logger,
  });
  return (name, args, result) => captured.listener(
    { name, arguments: args, agent: { session: { id: 'sess-lead' } } }, result, () => {});
};

/** 一次真实派发的两跳：`member_set_status(running)` 落意图 → `subagent` 结果带出 worker 会话 id。 */
const dispatchWorker = (fire, batchId, lane, workerSessionId) => {
  fire('member_set_status', { status: 'running', batchId, lane }, { value: {} });
  fire('subagent', {}, { value: { subagentId: workerSessionId } });
};

const rosterRows = (batchId, lane) => [{ title: 'agent-9', batchId, lane }];
const rowSnapshot = (index) => new Map([...index].map(([k, r]) => [k, JSON.stringify(r)]));
const changedKeysOf = (index, before) => [...index]
  .filter(([k, r]) => before.get(k) !== JSON.stringify(r)).map(([k]) => k);

test('AG-03 / AC-P1-01 同 lane 返工：可读名绑活行、死行不被改写、反查解活行、filled 与快照 diff 一致', () => {
  const B = 'b-1';
  const L = 'e-lane';
  const identityIndex = createIdentityIndex();
  const warns = [];
  const fire = wiringBed(identityIndex, warns);

  // ① 旧代登记（引擎自派拿不到可读名 ⇒ title null）
  dispatchWorker(fire, B, L, 'sess-OLD-dead');
  // ② 旧代被名册收割到可读名 agent-7
  assert.equal(applyRosterRows(identityIndex, [{ title: 'agent-7', batchId: B, lane: L }]), 1,
    '前置：旧代应能被名册回填（否则本用例没造出「死行已有 title」的现场）');
  assert.equal(identityIndex.get('sess-OLD-dead')?.title, 'agent-7');
  // ③ 返工：同 (batchId,lane) 的活代登记
  dispatchWorker(fire, B, L, 'sess-NEW-live');
  assert.equal(identityIndex.get('sess-NEW-live')?.title, null, '前置：活代登记时 title 恒 null');

  const before = rowSnapshot(identityIndex);
  const filled = applyRosterRows(identityIndex, rosterRows(B, L));
  const changed = changedKeysOf(identityIndex, before);

  // AC-P1-01①：活行拿到可读名
  assert.equal(identityIndex.get('sess-NEW-live')?.title, 'agent-9',
    'AC-P1-01① 同 lane 返工后，可读名必须落到**活行**；落到死行即 AG-03 原形');
  // AC-P1-01②：死行不得被改写
  assert.equal(identityIndex.get('sess-OLD-dead')?.title, 'agent-7',
    'AC-P1-01② 死行（上一代 worker）的 title 不得被本次回填改写');
  // AC-P1-01③：反查必须解到活行
  assert.equal(resolveIdentity(identityIndex, 'agent-9')?.workerSessionId, 'sess-NEW-live',
    'AC-P1-01③ 用活 worker 的可读名反查，必须解到活 worker 的会话 id');
  // AC-P1-01④：filled 与实际变化行一一对应（禁写死数字）
  assert.equal(filled, changed.length,
    'AC-P1-01④ filled 必须等于前后快照 diff 现算的变化行数（实际变化行=' + JSON.stringify(changed) + '）');
  if (filled > 0) {
    assert.notEqual(identityIndex.get('sess-NEW-live').title, null,
      'AC-P1-01④ 只要 reported filled>0，活行的 title 就必须非 null（虚报的定义式）');
  }
});

test('AG-03 / AC-P1-01 状态侧唯一化：同 (batchId,lane) 只留一条活行，上一代被标 superseded 且留痕', () => {
  const B = 'b-1';
  const L = 'e-lane';
  const identityIndex = createIdentityIndex();
  const warns = [];
  const fire = wiringBed(identityIndex, warns);

  dispatchWorker(fire, B, L, 'sess-OLD-dead');
  dispatchWorker(fire, B, L, 'sess-NEW-live');

  const live = [...identityIndex].filter(([, r]) => r && r.batchId === B && r.lane === L && r.superseded !== true);
  assert.deepEqual(live.map(([k]) => k), ['sess-NEW-live'],
    '同 (batchId,lane) 的**活行必须唯一**，且是最后写入的那一代（实际活行=' + JSON.stringify(live.map(([k]) => k)) + '）');
  assert.equal(identityIndex.get('sess-OLD-dead')?.superseded, true,
    '上一代必须被标 superseded（死行可辨识，这是回填不再猜行的前提）');
  assert.equal(identityIndex.get('sess-NEW-live')?.superseded, undefined,
    '活行不得带 superseded 标记（行形状仍由 identityEntryOf 单点构造）');
  assert.ok(warns.some((m) => String(m).includes('identity-superseded')),
    '标 superseded 必须可观测（warn 含 identity-superseded）；本仓已吃过「静默兜底零归因」的亏。实际留痕=' + JSON.stringify(warns));
});

test('AG-03 唯一化不误伤：跨批同 lane、同批不同 lane 的行都不得被标 superseded', () => {
  const identityIndex = createIdentityIndex();
  const warns = [];
  const fire = wiringBed(identityIndex, warns);

  dispatchWorker(fire, 'b-1', 'e-lane', 'sess-b1-e-lane-1');
  dispatchWorker(fire, 'b-1', 'e-other', 'sess-b1-e-other-1');
  dispatchWorker(fire, 'b-2', 'e-lane', 'sess-b2-e-lane-1');
  // 只在 (b-1, e-lane) 上换代
  dispatchWorker(fire, 'b-1', 'e-lane', 'sess-b1-e-lane-2');

  assert.equal(identityIndex.get('sess-b1-e-lane-1')?.superseded, true, '同批同 lane 的上一代应被取代');
  assert.equal(identityIndex.get('sess-b1-e-other-1')?.superseded, undefined,
    '同批**不同 lane** 的行不得被误伤');
  assert.equal(identityIndex.get('sess-b2-e-lane-1')?.superseded, undefined,
    '**不同批**同 lane 的行不得被误伤（批次隔离是身份表唯一性的边界）');
  assert.equal(warns.filter((m) => String(m).includes('identity-superseded')).length, 1,
    '只有真正被取代的那一条要留痕（误伤会在这里暴露成多条）');
});

test('AG-03 唯一化幂等：重复写入同一 (batchId,lane) 不再重复标记、不再刷痕', () => {
  const identityIndex = createIdentityIndex();
  const warns = [];
  const fire = wiringBed(identityIndex, warns);

  dispatchWorker(fire, 'b-1', 'e-lane', 'sess-gen-1');
  dispatchWorker(fire, 'b-1', 'e-lane', 'sess-gen-2');
  const marksAfterSecond = warns.filter((m) => String(m).includes('identity-superseded')).length;
  const snapshot = rowSnapshot(identityIndex);

  // 重入：同一代再来一次（登记守卫 + 幂等标记 ⇒ 表与留痕都不应再变）
  fire('member_set_status', { status: 'running', batchId: 'b-1', lane: 'e-lane' }, { value: {} });
  fire('subagent', {}, { value: { subagentId: 'sess-gen-2' } });

  assert.equal(warns.filter((m) => String(m).includes('identity-superseded')).length, marksAfterSecond,
    '幂等重入不得再落一条 identity-superseded 留痕');
  assert.deepEqual([...identityIndex.keys()], [...snapshot.keys()], '幂等重入不得增删行');
  assert.equal(identityIndex.get('sess-gen-1')?.superseded, true, '已死行保持 superseded（重复标记是 no-op）');
  assert.equal(identityIndex.get('sess-gen-2')?.superseded, undefined, '活行仍不得被标记');
});
