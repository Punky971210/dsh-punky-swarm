/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/batch-status-lane-activity.test.js —— N-2 的 `batch_status.laneActivity` 投影。
//
// 为什么单独成文件：本项是**读面契约**（`output.schema` 的 `additionalProperties: false`
//   ⇒ 漏加键会让整个字段**被宿主静默剥掉**），与守卫判据是两个面，混在守卫测试里会被当附件略过。
//
// 纪律：不写数量断言；逐条断言**投影语义**——非终态给时长、终态显式标 terminal 且不冒充 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { buildWavePlan } from '../lib/wave-plan.js';

const S = 'sess-la';
const B = 'b-la';
const EXEC = { agent: { session: { id: S } } };

/** 真实写入口造批（禁裸 JSON）：`buildWavePlan` → `store.createBatch`。 */
function bed() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-la-'));
  const store = createStore(root);
  const ctx = { tools: { register: () => {}, guard: () => () => {} }, logger: console };
  const made = createTools(ctx, { store, root, config: {} });
  const tools = made?.tools ?? made ?? [];
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  // 不声明 `layer`：一旦声明 exec 即触发三层契约（须配 audit lane），与本投影无关。
  //   `skipped` 不走 `runMergedGateChain`，故无需 layer/产物门。
  const plan = buildWavePlan({
    batchId: B,
    tasks: [{ id: 'run1', cmd: 'x' }, { id: 'done1', cmd: 'x' }, { id: 'pending1', cmd: 'x' }],
  });
  store.createBatch(S, { batchId: B, wavePlan: plan, phase: 'running' });
  // 状态迁移一律走 store 的真实写入口（`setMember` 会落 `member.settled` 事件，
  //   `stintRunningSinceOf` 正是按该类事件取 stint 起点）。
  store.setMember(S, B, 'run1', 'running');
  // 终态用 `skipped`：`merged` 会走 `runMergedGateChain`（要求产物在场），与本投影无关；
  //   投影按 `TERMINAL_MEMBER_STATES`（merged/failed/skipped/conflict）**统一处理**，四态同一条代码路径。
  store.setMember(S, B, 'done1', 'skipped');
  return { byName, store };
}

test('LA-1 非终态 lane 给 runningSince + durationMs（这正是 recentEvents 20 条窗口外拿不到的数）', async () => {
  const { byName } = bed();
  const out = await byName.batch_status.execute({ batchId: B, session: S }, EXEC);
  const a = out.laneActivity;
  assert.ok(a, 'laneActivity 必须在返回体里（缺键 ⇒ output.schema 漏声明，字段被宿主剥掉）');
  assert.ok(a.run1, 'run1 须在投影内');
  assert.equal(a.run1.state, 'running');
  assert.equal(a.run1.terminal, false);
  assert.equal(typeof a.run1.durationMs, 'number', 'running lane 必须有已跑时长（数字）');
  assert.ok(a.run1.durationMs >= 0);
  assert.equal(typeof a.run1.runningSince, 'string', 'runningSince 须为可读时间串');
  assert.ok(Number.isFinite(Date.parse(a.run1.runningSince)), 'runningSince 须可被 Date.parse');
});

test('LA-2 终态 lane **显式标 terminal** 且 durationMs=null（不冒充 0、不冒充无记录）', async () => {
  const { byName } = bed();
  const out = await byName.batch_status.execute({ batchId: B, session: S }, EXEC);
  const d = out.laneActivity.done1;
  assert.equal(d.state, 'skipped');
  assert.equal(d.terminal, true, '终态须显式标注，不得靠「字段缺席」表达');
  assert.equal(d.durationMs, null, '终态不给时长——null 而非 0（0 会被读成「刚刚结算」）');
  assert.equal(d.runningSince, null);
});

test('LA-3 未派发 lane 也在投影内，但 runningSince/durationMs 为 null', async () => {
  const { byName } = bed();
  const out = await byName.batch_status.execute({ batchId: B, session: S }, EXEC);
  const p = out.laneActivity.pending1;
  assert.equal(p.state, 'pending');
  assert.equal(p.terminal, false);
  assert.equal(p.runningSince, null, '无派发事件 ⇒ 无 stint 起点（不猜一个假时间）');
  assert.equal(p.durationMs, null);
});

test('LA-4 投影覆盖批次内**每条** lane（不漏项，否则「跑了多久」会漏看某条）', async () => {
  const { byName } = bed();
  const out = await byName.batch_status.execute({ batchId: B, session: S }, EXEC);
  assert.deepEqual(Object.keys(out.laneActivity).sort(), Object.keys(out.lanes).sort());
});

test('LA-5 多批列表读面**不**投影 laneActivity（列表要快，见 limit 段预算纪律）', async () => {
  const { byName } = bed();
  const out = await byName.batch_status.execute({ session: S }, EXEC);
  const row = (out.batches ?? [])[0];
  assert.ok(row, '前置：列表读面至少一条');
  assert.equal('laneActivity' in row, false, '列表投影不得夹带活动度（避免整目录扫描被放大成 O(lanes)）');
});

// ══ LA-6 渲染面（2026-11-18 活体验证发现的缺陷回归锁）═══════════════════════════════════
//   缺陷原形：字段只进 `output.schema` 与 `execute` 返回值，没进 `render`。而 `execute` 的返回
//   只经 `render` 转成 content blocks（`TEXT_OUTPUT` 不携带结构化 value）⇒ **会话内的 Leader 看不到**，
//   等于整项改动对使用者无效。本用例把它锁死：渲染文本必须带 `activity=`。
test('LA-6 渲染面必须带 activity=：否则 Leader 拿不到这两个数（本次活体验证抓到的缺陷）', async () => {
  const { byName } = bed();
  const out = await byName.batch_status.execute({ batchId: B, session: S }, EXEC);
  const blocks = byName.batch_status.output.render({ batchId: B }, out);
  const text = blocks.map((b) => b.text ?? '').join(' ');
  assert.match(text, /activity=/, '渲染文本必须含 activity= 段（字段进 schema 不进 render = 对 Leader 不可读）');
  // 终态 lane 只计数、不铺开分钟数（避免长行盖住 phase/settled）
  assert.match(text, /\(\+\d+ terminal\)/, '终态 lane 须以 (+N terminal) 形式计数');
  // 非终态 lane 必须逐个出现；拿不到起点时写 `n/a` 而不是 `0m`（不冒充「刚刚开始」）
  for (const [lane, a] of Object.entries(out.laneActivity)) {
    if (a.terminal) continue;
    if (a.durationMs == null) assert.ok(text.includes(lane + '=n/a'), 'lane ' + lane + ' 拿不到起点 ⇒ 须渲染 n/a（不冒充 0）');
    else assert.ok(text.includes(lane + '='), '非终态 lane ' + lane + ' 必须出现在 activity 段');
  }
});
