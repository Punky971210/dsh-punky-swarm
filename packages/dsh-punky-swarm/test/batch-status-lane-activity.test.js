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
import * as EVT from '../lib/state/event-types.js';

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
  // 非终态 lane 必须逐个出现；拿不到起点时写 `n/a` 而不是 `0m`（不冒充「刚刚开始」）。
  //   【AG-04 起】token 形态为 `<state>/<Nm|n/a>` ⇒ 本条改为「lane 在段内 + 时长部分仍有读数」，
  //   语义与改前逐条等价（仍锁 n/a 不冒充 0m、仍锁分钟数在场），态名由 AG-04 用例单独锁。
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [lane, a] of Object.entries(out.laneActivity)) {
    if (a.terminal) continue;
    assert.match(text, new RegExp('(^|[,\\s=])' + esc(lane) + '=[^,\\s]+'), '非终态 lane ' + lane + ' 必须出现在 activity 段');
    if (a.durationMs == null) {
      assert.match(text, new RegExp(esc(lane) + '=[^,\\s]*n\\/a'),
        'lane ' + lane + ' 拿不到起点 ⇒ 须渲染 n/a（不冒充 0）');
    } else {
      // 分隔符（`/`）不在此锁 —— 那属 AG-04 的态前缀契约；本项只锁「分钟读数在场且数值对得上」。
      assert.match(text, new RegExp(esc(lane) + '=[^,\\s]*' + Math.round(a.durationMs / 60000) + 'm'),
        'lane ' + lane + ' 须带本 stint 已跑分钟数（既有读数不回退）');
    }
  }
});

// ══ AG-04 渲染面必须带 lane 态（批 sdflow-p1-fix-20261122 / lane e2-ag04）═══════════════════════
//   缺陷原形：`laneActivityOf` **早已返回 `state`**（`query-tools.js:109`），但渲染段只拼时长
//   ⇒ `running`/`review`/`idle` 三者同形（刚造态都是 `0m`）：Leader 读不出「在跑 / 等结算 / 已空闲」，
//   而 `log_export.description` 恰写着「用 batch_status 的 laneActivity 看哪条 lane 跑得久」。
//   判据纪律（照 plan/acceptance-p1.md 的 AC-P1-02）：
//     · 只断言 **render 文本**，**不**断言 `laneActivity[].state`（修复前就在，写了恒绿）；
//     · 期望值由返回对象**现算**（时长取 `durationMs`），不写死分钟数字 ⇒ 时长读数回退必红；
//     · 造态一律走真实写入口（`setMember` / `appendEvent(EVT_LANE_STALLED)` + `recycleStalledLane`）。
const S4 = 'sess-ag04';
const B4 = 'b-ag04';
const EXEC4 = { agent: { session: { id: S4 } } };

/** 同批四态（running / review / idle / pending）+ 一条终态（skipped）。 */
function bedFourStates() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-ag04-'));
  const store = createStore(root);
  const ctx = { tools: { register: () => {}, guard: () => () => {} }, logger: console };
  const made = createTools(ctx, { store, root, config: {} });
  const tools = made?.tools ?? made ?? [];
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  // 不声明 `layer`：声明 exec 即触发三层契约（须配 audit lane），与本投影无关（同 `bed()`）。
  const plan = buildWavePlan({
    batchId: B4,
    tasks: ['run1', 'rev1', 'idle1', 'pend1', 'done1'].map((id) => ({ id, cmd: 'x' })),
  });
  store.createBatch(S4, { batchId: B4, wavePlan: plan, phase: 'running' });
  store.setMember(S4, B4, 'run1', 'running');
  store.setMember(S4, B4, 'rev1', 'running');
  store.setMember(S4, B4, 'rev1', 'review');
  // `idle` 的唯一写入口（C-6：迁移表刻意无「入 idle」边）：running → lane.stalled → recycleStalledLane
  store.setMember(S4, B4, 'idle1', 'running');
  store.appendEvent(S4, B4, EVT.EVT_LANE_STALLED, { lane: 'idle1' });
  store.recycleStalledLane(S4, B4, 'idle1');
  // pend1 保持建批默认态（pending），不设任何迁移。
  store.setMember(S4, B4, 'done1', 'skipped');
  return { byName };
}

/** 抽 `activity=` 段并切成 `{lane, token}`；尾部 `(+N terminal)` 汇总剥掉（由独立断言守）。 */
function activityTokensOf(text) {
  const at = text.indexOf('activity=');
  assert.ok(at >= 0, '渲染文本必须含 activity= 段，实测：' + text);
  // `activity=` 是批次行末段，取到行尾；`(+N terminal)` 汇总内含空格，故不能用 `\S+` 截断。
  const seg = text.slice(at + 'activity='.length).replace(/\(\+\d+ terminal\)\s*$/, '').trim();
  return seg.split(',').map((pair) => {
    const i = pair.indexOf('=');
    return { lane: pair.slice(0, i), token: pair.slice(i + 1) };
  });
}

test('AG-04 activity= 必须带 lane 态：running/review/idle/pending 四态不得同形', async () => {
  const { byName } = bedFourStates();
  const out = await byName.batch_status.execute({ batchId: B4, session: S4 }, EXEC4);
  const text = byName.batch_status.output.render({ batchId: B4 }, out).map((b) => b.text ?? '').join(' ');
  const byLane = Object.fromEntries(activityTokensOf(text).map((t) => [t.lane, t.token]));
  // 态字面来自「造态即产物」（构造事实），**不**拿 `laneActivity[].state` 当 oracle —— 那是恒绿面。
  const STATES = { run1: 'running', rev1: 'review', idle1: 'idle', pend1: 'pending' };
  // ① 四态 token 两两不同（修复前 running/review/idle 同形 `0m`，加上 pend1 的 `n/a` 只剩 2 个取值）
  const four = Object.keys(STATES).map((l) => byLane[l]);
  assert.equal(new Set(four).size, four.length,
    '四态 token 必须两两不同，实测取值 ' + JSON.stringify(four) + '（不同取值数 ' + new Set(four).size + '）');
  // ② 每个 token 内含其自身态名（四态各自字面出现）
  for (const [lane, state] of Object.entries(STATES)) {
    assert.ok(byLane[lane].includes(state),
      'lane ' + lane + ' 的 token 须含态名 ' + state + '，实测 ' + JSON.stringify(byLane[lane]));
  }
  // ③ 既有读数不回退：期望值由返回对象现算 ⇒ 丢时长 / 单位变 / 拿不到起点却写 0m 都会红。
  for (const [lane, state] of Object.entries(STATES)) {
    const a = out.laneActivity[lane];
    assert.ok(a, '前置：lane ' + lane + ' 须在 laneActivity 内（本项只是渲染面的判据，不代替投影判据）');
    const dur = typeof a.durationMs === 'number' ? Math.round(a.durationMs / 60000) + 'm' : 'n/a';
    assert.equal(byLane[lane], state + '/' + dur,
      'lane ' + lane + '（' + state + '）须渲染成 <state>/<时长>，实测 token=' + JSON.stringify(byLane[lane])
      + '（期望 ' + JSON.stringify(state + '/' + dur) + '）');
  }
  // ③ 终态 lane 仍走 `(+N terminal)` 汇总、不逐条铺开（R-3：长行不得盖住 phase/settled）
  assert.match(text, /\(\+\d+ terminal\)/, '终态 lane 须仍以 (+N terminal) 汇总（既有读数不回退）');
  assert.equal('done1' in byLane, false, '终态 lane 不得逐条铺开进 activity 逐项');
});
