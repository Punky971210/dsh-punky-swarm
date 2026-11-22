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
import { rosterRowsOf } from '../lib/bridge/dispatch-register.js';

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
