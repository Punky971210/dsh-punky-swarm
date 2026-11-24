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

// test/settle-output-gate.test.js —— 批 `punky-wave2b-settle-gates-20261125` · lane `E1`（B-3.a）
//
// 判据源：`plan/spec-20261125-wave2b.md` §验收标准 B（AC-B3A-1..6）＋ §验收标准 A（AC-ORDER-1 / AC-ORDER-2）。
//
// 反例如何能红（逐条可证伪，禁恒真）：
//   · 门写成「总是放行」⇒ 全部拒态用例红；
//   · 门写成「总是拒」⇒ AC-B3A-1② / AC-B3A-3 / AC-B3A-4 的放行面红；
//   · 只判 note 轴（不判在场轴）⇒ AC-B3A-2 的「problems 含两条」红；
//   · 只判在场轴 ⇒ AC-B3A-1① / AC-B3A-4 红；
//   · 自写第二套在场判据（不看 `empty-reason:`）⇒ AC-B3A-5 红；
//   · 插桩位置挪到 needHuman 之前 ⇒ AC-ORDER-1 红；挪到 checkpoints 之后 ⇒ AC-ORDER-2 红；
//   · 对 audit lane 豁免 note 轴（Leader 已裁**不豁免**）⇒ audit-note-axis 用例红。
//
// 纪律：不写「用例数 / 断言数」型断言（本批 spec §验收标准 口径）；对照组成对构造**只差一个变量**
//   （note），否则「拒/放行」的差别无法归因到本门。
//   出口交接门与 checkpoint 门都要**显式中和**（父进程可能已置 `PSWARM_HANDOFF_GATE`），
//   否则它们会抢答本门的用例（造出与本门无关的假红，先例见 `test/checkpoints-gate.test.js` 头注）。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { createGates } from '../lib/state/gates.js';
import { threeTierTasks, seedArtifacts, seedArtifactFile, assessC } from './helpers/gate-fixture.mjs';

const SAVED_HANDOFF_ENV = process.env.PSWARM_HANDOFF_GATE;
delete process.env.PSWARM_HANDOFF_GATE;
after(() => {
  if (SAVED_HANDOFF_ENV === undefined) delete process.env.PSWARM_HANDOFF_GATE;
  else process.env.PSWARM_HANDOFF_GATE = SAVED_HANDOFF_ENV;
});

const SID = 'sess-settle-output';
const EXEC = { agent: { session: { id: SID } } };
const CODE = 'GATE_SETTLE_EMPTY_OUTPUT';

/** 门级夹具（**纯函数面**）：只建 root + 落盘产物，不经 store（门的判据原料全部来自 cx 与盘上事实）。 */
function mkGatesRoot(batchId, artifacts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-settleout-'));
  for (const [rel, body] of Object.entries(artifacts)) seedArtifactFile(root, SID, batchId, rel, body);
  return { root, gates: createGates(root) };
}

/** 纯函数面的合成批次（只要 `wavePlan.tasks` / `events` 两个面；`smoke` 由事件判定，不读字段）。 */
function syntheticBatch(tasks, { smoke = false } = {}) {
  return {
    batchId: 'b-synthetic',
    lanes: {},
    wavePlan: [{ tasks }],
    events: smoke ? [{ type: 'batch.smoke' }] : [],
  };
}

/** 链路夹具（与 `test/checkpoints-gate.test.js` 同构：真 store + 真工具面 + 真门链）。 */
async function mkHarness({ batchId, tasks, smoke = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-settleout-chain-'));
  const store = createStore(root);
  const ctx = {
    tools: { register: () => {}, guard: () => () => {} },
    logger: { warn: () => {}, info: () => {}, error: () => {} },
    subagents: {
      start: async (provider, request) => ({ provider, ...request, id: 'worker-stub-1', result: Promise.resolve({ output: [], stopReason: 'completed' }) }),
    },
  };
  const { tools } = createTools(ctx, { store, root, config: { dispatch: { provider: 'spawn' } } });
  const by = Object.fromEntries(tools.map((t) => [t.name, t]));
  assessC(store, SID, { rationale: 'fixture：空产物门用例的建批前置评估（三层 DAG 多依赖 ⇒ C 档）' });
  await by.wave_plan.execute({ batchId, team: 'software-team', tasks, assembly: { auditLane: 'a1' }, ...(smoke ? { smoke: true } : {}) }, EXEC);
  await by.batch_phase.execute({ batchId, phase: 'running' }, EXEC);
  seedArtifacts(root, SID, batchId, ['e1']);
  return { root, store, by, batchId };
}

const eventsOf = (store, batchId) => (store.readBatch(SID, batchId)?.events ?? []);
const ofType = (store, batchId, type) => eventsOf(store, batchId).filter((e) => e.type === type);

// ══ 纯函数面：① note 轴 ══════════════════════════════════════════════════════════════════════════
test('settle-output-note-empty [AC-B3A-1①] note 为 null ⇒ 拒 GATE_SETTLE_EMPTY_OUTPUT；产物在场不短路 note 判据', () => {
  const { gates } = mkGatesRoot('b-p1', { 'exec/e1.md': 'out' });
  const t = { id: 'e1', layer: 'exec', outputs: ['exec/e1.md'] };
  const v = gates.checkSettleOutputGate(SID, 'b-p1', syntheticBatch([t]), 'e1', null);
  assert.equal(v.ok, false, 'note 为 null 必须拒');
  assert.equal(v.code, CODE, '拒态码恒为本门唯一码');
  assert.deepEqual(v.present, ['exec/e1.md'], '在场轴照常判（不短路）⇒ present 仍应含在场件');
  assert.equal(v.problems.some((p) => p.includes('note 去空白后为空')), true,
    'problems 须点名 note 轴；实测=' + JSON.stringify(v.problems));
});

test('settle-output-note-blank [AC-B3A-1①] note 为纯空白（空格/换行/制表）⇒ 同样拒', () => {
  const { gates } = mkGatesRoot('b-p2', { 'exec/e1.md': 'out' });
  const t = { id: 'e1', layer: 'exec', outputs: ['exec/e1.md'] };
  for (const blank of ['', '   ', '\n\t  \n']) {
    const v = gates.checkSettleOutputGate(SID, 'b-p2', syntheticBatch([t]), 'e1', blank);
    assert.equal(v.ok, false, 'note=' + JSON.stringify(blank) + ' 必须拒（trim 后为空）');
    assert.equal(v.code, CODE);
  }
});

test('settle-output-pass [AC-B3A-1②] note 非空 + 声明产物在场 ⇒ 放行（与上条只差 note 一个变量）', () => {
  const { gates } = mkGatesRoot('b-p3', { 'exec/e1.md': 'out' });
  const t = { id: 'e1', layer: 'exec', outputs: ['exec/e1.md'] };
  const v = gates.checkSettleOutputGate(SID, 'b-p3', syntheticBatch([t]), 'e1', '交付 exec/e1.md；最小自检 exit 0');
  assert.equal(v.ok, true, 'note 非空 + 产物在场 ⇒ 必须放行；实测=' + JSON.stringify(v.problems));
  assert.equal(v.code, null);
  assert.deepEqual(v.problems, []);
  assert.deepEqual(v.present, ['exec/e1.md']);
  assert.equal(v.skipped, null, '有声明 lane 不得带任何 skipped（显式面只在豁免/降级时出现）');
});

// ══ 纯函数面：② 在场轴（含「两子判据并存」）══════════════════════════════════════════════════════
test('settle-output-none-present [AC-B3A-2] note 空 + 声明非空且无一在场 ⇒ problems 含**两条**，code 仍单一', () => {
  // 刻意**不落盘**任何产物 ⇒ 声明 2 件、在场 0 件
  const { gates } = mkGatesRoot('b-p4');
  const t = { id: 'e1', layer: 'exec', produce: ['exec/a.md'], outputs: ['exec/b.md'] };
  const v = gates.checkSettleOutputGate(SID, 'b-p4', syntheticBatch([t]), 'e1', '');
  assert.equal(v.ok, false);
  assert.equal(v.code, CODE, '两子判据并存时码仍单一（禁按子判据分码）');
  assert.equal(v.problems.length, 2, '两子判据各一条，禁只报首条；实测=' + JSON.stringify(v.problems));
  assert.equal(v.problems.some((p) => p.includes('note 去空白后为空')), true, '须有 note 轴一条');
  assert.equal(v.problems.some((p) => p.includes('无一在场')), true, '须有在场轴一条');
  assert.deepEqual(v.declared, ['exec/a.md', 'exec/b.md'], 'declared = produce ∪ outputs（保序去重）');
  assert.deepEqual(v.present, [], '无一在场');
});

test('settle-output-onepresent [AC-B3A-2 对照] 同构造但**恰一件**在场 ⇒ 在场轴放行（至少一件即可）', () => {
  const { gates } = mkGatesRoot('b-p5', { 'exec/b.md': 'out' });
  const t = { id: 'e1', layer: 'exec', produce: ['exec/a.md'], outputs: ['exec/b.md'] };
  const v = gates.checkSettleOutputGate(SID, 'b-p5', syntheticBatch([t]), 'e1', '交付 exec/b.md');
  assert.equal(v.ok, true, '至少一件在场即过在场轴；实测=' + JSON.stringify(v.problems));
  assert.deepEqual(v.present, ['exec/b.md']);
});

test('settle-output-empty-reason [AC-B3A-5] 空内容 + 独立行 empty-reason ⇒ 在场判据放行（不推翻既有合法通道）', () => {
  // 正文只有原因行（无其他实质内容）⇒ presenceJudge 的 `empty-reason` 通道放行 ⇒ 本门不得改判
  const { gates } = mkGatesRoot('b-p6', { 'exec/e1.md': 'empty-reason: 上游素材仍在导出队列（稍后补齐）\n' });
  const t = { id: 'e1', layer: 'exec', outputs: ['exec/e1.md'] };
  const v = gates.checkSettleOutputGate(SID, 'b-p6', syntheticBatch([t]), 'e1', '交付说明：见 empty-reason（素材稍后补齐）');
  assert.equal(v.ok, true, '既有空内容合法通道不得被本门推翻；实测=' + JSON.stringify(v.problems));
  assert.deepEqual(v.present, ['exec/e1.md']);
});

// ══ 纯函数面：豁免与显式降级 ═════════════════════════════════════════════════════════════════════
test('settle-output-smoke [AC-B3A-3] smoke 批 ⇒ 整条豁免（note 空也放行）且 skipped=smoke', () => {
  const { gates } = mkGatesRoot('b-p7');
  const t = { id: 'e1', layer: 'exec', outputs: ['exec/e1.md'] };
  const v = gates.checkSettleOutputGate(SID, 'b-p7', syntheticBatch([t], { smoke: true }), 'e1', null);
  assert.equal(v.ok, true, 'smoke 批必须整条豁免');
  assert.equal(v.skipped, 'smoke', '豁免须显式标注 skipped');
  assert.equal(v.code, null);
});

test('settle-output-no-declarations [AC-B3A-4] 零声明 lane ⇒ 只判 note 轴 + skipped=no-declarations（显式降级）', () => {
  const { gates } = mkGatesRoot('b-p8');
  const t = { id: 'e1', layer: 'exec' }; // 无 produce / outputs
  const reject = gates.checkSettleOutputGate(SID, 'b-p8', syntheticBatch([t]), 'e1', null);
  assert.equal(reject.ok, false, '零声明 lane 的 note 空仍须拒（降级不等于放行）');
  assert.equal(reject.code, CODE);
  assert.equal(reject.skipped, 'no-declarations', '降级须显式标注（不静默）');
  assert.deepEqual(reject.present, []);
  const pass = gates.checkSettleOutputGate(SID, 'b-p8', syntheticBatch([t]), 'e1', '本 lane 结构性无产物：只做只读核验，结论见回报');
  assert.equal(pass.ok, true, '零声明 + note 非空 ⇒ 放行');
  assert.equal(pass.skipped, 'no-declarations');
});

test('settle-output-lane-not-in-plan 不在 wavePlan.tasks 的 lane ⇒ 放行且 skipped=lane-not-in-plan（不抢答 exit 门）', () => {
  const { gates } = mkGatesRoot('b-p9');
  const v = gates.checkSettleOutputGate(SID, 'b-p9', syntheticBatch([]), 'ghost', null);
  assert.equal(v.ok, true);
  assert.equal(v.skipped, 'lane-not-in-plan');
});

test('settle-output-audit-note-axis audit lane 的 note 轴**不豁免**（Leader 裁决口径的可核证据）', () => {
  const { gates } = mkGatesRoot('b-p10', { 'audit/a1.md': 'review body' });
  const t = { id: 'a1', layer: 'audit', produce: ['audit/a1.md'] };
  const reject = gates.checkSettleOutputGate(SID, 'b-p10', syntheticBatch([t]), 'a1', null);
  assert.equal(reject.ok, false, 'audit lane 的产物面天然非空（在场轴天然满足）⇒ 拒只能来自 note 轴');
  assert.equal(reject.problems.length, 1, '仅 note 轴一条（在场轴应天然满足）；实测=' + JSON.stringify(reject.problems));
  assert.deepEqual(reject.present, ['audit/a1.md'], 'audit 产物在场');
});

// ══ 链路面：真门链（含三条门序区分构造中的前两条）══════════════════════════════════════════════
test('chain-note-empty-reject [AC-B3A-1①] 真门链：note 空 ⇒ 拒 GATE_SETTLE_EMPTY_OUTPUT，lane 保持 review，恰 1 条拒码事件', async () => {
  const h = await mkHarness({ batchId: 'b-c1', tasks: threeTierTasks(['e1']) });
  await h.by.member_set_status.execute({ batchId: 'b-c1', lane: 'e1', status: 'running' }, EXEC);
  await h.by.member_set_status.execute({ batchId: 'b-c1', lane: 'e1', status: 'review' }, EXEC);
  await assert.rejects(
    () => h.by.member_settle.execute({ batchId: 'b-c1', lane: 'e1', status: 'merged', note: '' }, EXEC),
    (e) => {
      assert.match(String(e.message), new RegExp('^' + CODE), '须以本门码拒 settle：' + e.message);
      return true;
    },
  );
  assert.equal(h.store.readBatch(SID, 'b-c1').lanes.e1, 'review', '拒后 lane 必须保持 review（不落 merged）');
  const evts = ofType(h.store, 'b-c1', 'gate.settle.empty_output');
  assert.equal(evts.length, 1, '拒态须恰落 1 条 gate.settle.empty_output');
  assert.equal(evts[0].code, CODE);
  assert.deepEqual(evts[0].declared, ['exec/e1.md'], '事件须带完整声明面');
  assert.deepEqual(evts[0].present, ['exec/e1.md'], '在场轴读数须一并留痕（证「拒只因 note」）');
});

test('chain-note-present-pass [AC-B3A-1②] 真门链：同构造 + note 非空 ⇒ merged（与上条只差 note 一个变量）', async () => {
  const h = await mkHarness({ batchId: 'b-c2', tasks: threeTierTasks(['e1']) });
  await h.by.member_set_status.execute({ batchId: 'b-c2', lane: 'e1', status: 'running' }, EXEC);
  await h.by.member_set_status.execute({ batchId: 'b-c2', lane: 'e1', status: 'review' }, EXEC);
  const r = await h.by.member_settle.execute({ batchId: 'b-c2', lane: 'e1', status: 'merged', note: '交付 exec/e1.md；最小自检 exit 0' }, EXEC);
  assert.equal(r.status, 'merged', 'note 非空 ⇒ 链上必须放行');
  assert.equal(ofType(h.store, 'b-c2', 'gate.settle.empty_output').length, 0, '放行路径不得落本门拒码');
});

test('chain-order-needhuman-before-empty [AC-ORDER-1] audit lane 声明 needHuman 且 note 空 ⇒ 先报 GATE_NEEDHUMAN_PENDING（证空产物门在 needHuman **之后**）', async () => {
  const h = await mkHarness({ batchId: 'b-c3', tasks: threeTierTasks(['e1']) });
  // 让 audit 产物正文带独立行 `needHuman: true`（needHuman 判据的既有形态）
  seedArtifactFile(h.root, SID, 'b-c3', 'audit/a1.md', 'needHuman: true\n\n# a1 验收\n- 待人工裁决\n');
  await h.by.member_set_status.execute({ batchId: 'b-c3', lane: 'a1', status: 'running' }, EXEC);
  await h.by.member_set_status.execute({ batchId: 'b-c3', lane: 'a1', status: 'review' }, EXEC);
  await assert.rejects(
    () => h.by.member_settle.execute({ batchId: 'b-c3', lane: 'a1', status: 'merged', note: '' }, EXEC),
    (e) => {
      assert.match(String(e.message), /^GATE_NEEDHUMAN_PENDING/,
        'needHuman 待决必须先于空产物门报出（否则空产物门在 needHuman 之前）：' + e.message);
      return true;
    },
  );
  assert.equal(ofType(h.store, 'b-c3', 'gate.settle.empty_output').length, 0,
    'needHuman 抢答时不得先落本门拒码事件');
});

test('chain-order-empty-before-checkpoints [AC-ORDER-2] exec lane note 空 + subtasks 已声明但零留痕 ⇒ 先报 GATE_SETTLE_EMPTY_OUTPUT（证本门在 checkpoints **之前**）', async () => {
  const tasks = threeTierTasks(['e1']).map((t) => (t.id === 'e1'
    ? { ...t, subtasks: [{ id: 's1', target: 'exec/e1.md' }, { id: 's2', target: 'exec/e2.md' }] }
    : t));
  const h = await mkHarness({ batchId: 'b-c4', tasks });
  await h.by.member_set_status.execute({ batchId: 'b-c4', lane: 'e1', status: 'running' }, EXEC);
  await h.by.member_set_status.execute({ batchId: 'b-c4', lane: 'e1', status: 'review' }, EXEC);
  await assert.rejects(
    () => h.by.member_settle.execute({ batchId: 'b-c4', lane: 'e1', status: 'merged', note: '' }, EXEC),
    (e) => {
      assert.match(String(e.message), new RegExp('^' + CODE),
        '零留痕时本门必须先于 checkpoint 门报出：' + e.message);
      return true;
    },
  );
  assert.equal(ofType(h.store, 'b-c4', 'gate.checkpoints.incomplete').length, 0,
    '本门抢答时不得先落 checkpoint 拒码（否则门序反了）');
});

test('chain-not-preempting-later-gates [门序 ③ 的本 lane 半面] note 非空 ⇒ 本门放行，后续门（checkpoints / handoff）照常接管', async () => {
  // AC-ORDER-3 的完整构造（subtasks 齐 + acceptance 未接住 + 出边未交 ⇒ GATE_ACCEPTANCE_UNCOVERED）
  //   依赖 **E2 的 acceptance-coverage 门**（本 lane 未落地）。本用例只证本 lane 的一面：
  //   note 非空时本门**不抢答**，链会继续走到后续门（读数如实记录实际码，不假定是哪个）。
  const tasks = threeTierTasks(['e1']).map((t) => (t.id === 'e1'
    ? { ...t, subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '探针 exit 0' }] }
    : t));
  const h = await mkHarness({ batchId: 'b-c5', tasks });
  await h.by.member_set_status.execute({ batchId: 'b-c5', lane: 'e1', status: 'running' }, EXEC);
  await h.by.member_set_status.execute({ batchId: 'b-c5', lane: 'e1', status: 'review' }, EXEC);
  let seen = null;
  await assert.rejects(
    () => h.by.member_settle.execute({ batchId: 'b-c5', lane: 'e1', status: 'merged', note: '交付 exec/e1.md' }, EXEC),
    (e) => {
      seen = String(e.message);
      assert.doesNotMatch(seen, new RegExp('^' + CODE),
        'note 非空 + 产物在场 ⇒ 本门必须放行，不得抢答后续门：' + seen);
      return true;
    },
  );
  assert.equal(ofType(h.store, 'b-c5', 'gate.settle.empty_output').length, 0, '本门不得留下拒码事件');
  assert.notEqual(seen, null, '后续门必须给出拒码（本门放行后链继续）');
  process.stdout.write('[settle-output] 门序③ 本 lane 半面读数：后续门实际码 = ' + String(seen).split(':')[0] + '\n');
});

test('chain-smoke-exempt [AC-B3A-3 链路面] smoke 批 + note 空 ⇒ merged 照常放行（整条豁免）', async () => {
  const tasks = threeTierTasks(['e1']).map((t) => (t.id === 'e1'
    ? { ...t, subtasks: [{ id: 's1', target: 'exec/e1.md' }, { id: 's2', target: 'exec/e2.md' }] }
    : t));
  const h = await mkHarness({ batchId: 'b-c6', tasks, smoke: true });
  await h.by.member_set_status.execute({ batchId: 'b-c6', lane: 'e1', status: 'running' }, EXEC);
  await h.by.member_set_status.execute({ batchId: 'b-c6', lane: 'e1', status: 'review' }, EXEC);
  const r = await h.by.member_settle.execute({ batchId: 'b-c6', lane: 'e1', status: 'merged', note: '' }, EXEC);
  assert.equal(r.status, 'merged', 'smoke 批的 note 空 + 零 checkpoint 都不得被拦');
  assert.equal(ofType(h.store, 'b-c6', 'gate.settle.empty_output').length, 0);
});
