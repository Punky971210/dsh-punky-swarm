/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/identity-title-wiring.test.js —— **接线贯通**测试：身份表引用是否真的走到收割点。
//
// 为什么单开这一份：本轮在同一个失效模式上错了两次 ——
//   ① `mountDispatchRegistration` 参数收了 `identityIndex`，但没放进传给
//      `installDispatchRegistration` 的字面量；
//   ② `installTools` 参数收了 `identityIndex`，但没放进传给 `createTools` 的字面量。
// 两个漏法的共同形态：**收到参数但不往下传**。静态读代码看不出来（签名里有），运行时也不报错
//   （`deps?.identityIndex` 是 undefined，写点被 `instanceof Map` 静默跳过），只能在活体查表才发现。
//
// 本文件用**公开入口** `installDispatchRegistration` 把这段锁住：
//   传入 identityIndex ⇒ 喂一条 `list_agents` 结果 ⇒ `identityMapping()` 必须出现回填后的行。
// 判据是**引用贯通后的可观测结果**，不是「某个字段存在」。任何一跳断掉，这里就红。
import test from 'node:test';
import assert from 'node:assert/strict';
import { installDispatchRegistration } from '../lib/bridge/dispatch-register.js';
import { createIdentityIndex, identityEntryOf, resolveIdentity } from '../lib/bridge/identity-index.js';

/**
 * 最小 ctx：`installDispatchRegistration` 只要求 `ctx.on === 'function'`。
 * 它返回的 disposer 我们直接丢弃（本测试不关心卸载面）。
 */
function wiringCtxStub(capture) {
  return {
    on(event, listener) { capture.event = event; capture.listener = listener; return () => {}; },
    logger: { warn() {}, info() {} },
  };
}

/** 模拟宿主 `tools/post-execute` 的一次调用：`(exec, result, next)`。 */
/** 最小 store 桩：installDispatchRegistration 要求 store 存在，否则整体 inert（本测试不走写事件面）。 */
const FAKE_STORE = { appendEvent() {} };

const fire = (listener, name, result) => listener({ name, arguments: {}, agent: { session: { id: 'sess-lead' } } }, result, () => {});

const listAgentsResult = (rows) => ({ content: [{ type: 'text', text: rows.join('\n') }] });

test('W-1 传入的 identityIndex 被真正使用：list_agents 结果回填后 identityMapping 可见 title', () => {
  const capture = {};
  const identityIndex = createIdentityIndex();
  identityIndex.set('sess-w1', identityEntryOf('sess-w1', { batchId: 'b-1', lane: 'e-lane' }));

  const reg = installDispatchRegistration(wiringCtxStub(capture), { store: FAKE_STORE, dispatchIndex: new Map(), identityIndex });
  assert.equal(typeof capture.listener, 'function', '前置：应注册 post-execute 监听器');
  assert.equal(capture.event, 'tools/post-execute');

  fire(capture.listener, 'list_agents', listAgentsResult(['agent-7 [running] \u2014 punky-swarm:b-1:e-lane']));

  // 引用贯通的可观测证据：收割后 title 档可命中
  assert.equal(resolveIdentity(identityIndex, 'agent-7')?.via, 'title', 'chained: 回填必须落到**同一个** Map 引用上');
  const mapping = reg.identityMapping();
  assert.equal(mapping['sess-w1']?.title, 'agent-7', 'identityMapping() 必须反映回填结果（AG-3 的可读面）');
});

test('W-2 identityIndex 缺席 ⇒ 整条链 no-op 且不抛（向后兼容，C-5）', () => {
  const capture = {};
  const reg = installDispatchRegistration(wiringCtxStub(capture), { store: FAKE_STORE, dispatchIndex: new Map() });
  assert.doesNotThrow(() => fire(capture.listener, 'list_agents', listAgentsResult(['agent-7 [running] \u2014 punky-swarm:b-1:e-lane'])));
  assert.deepEqual(reg.identityMapping(), {}, '无身份表 ⇒ 空映射，不得抛');
});

test('W-3 非 list_agents 工具不触发回填（分支不误伤其它工具）', () => {
  const capture = {};
  const identityIndex = createIdentityIndex();
  identityIndex.set('sess-w1', identityEntryOf('sess-w1', { batchId: 'b-1', lane: 'e-lane' }));
  installDispatchRegistration(wiringCtxStub(capture), { store: FAKE_STORE, dispatchIndex: new Map(), identityIndex });

  fire(capture.listener, 'batch_status', listAgentsResult(['agent-7 [running] \u2014 punky-swarm:b-1:e-lane']));
  assert.equal(resolveIdentity(identityIndex, 'agent-7'), null, '非 list_agents 结果不得被当作名册收割');
});

test('W-4 名册行与本表无交集 ⇒ 不新建行、不造假身份（C-9）', () => {
  const capture = {};
  const identityIndex = createIdentityIndex();
  identityIndex.set('sess-w1', identityEntryOf('sess-w1', { batchId: 'b-1', lane: 'e-lane' }));
  const before = JSON.stringify([...identityIndex]);
  installDispatchRegistration(wiringCtxStub(capture), { store: FAKE_STORE, dispatchIndex: new Map(), identityIndex });

  fire(capture.listener, 'list_agents', listAgentsResult(['agent-99 [running] \u2014 punky-swarm:b-other:e-other']));
  assert.equal(JSON.stringify([...identityIndex]), before, '表内容不得变');
});
