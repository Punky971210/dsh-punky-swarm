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

// test/acceptance-waiver-event.test.js —— finding `R-3` 的回归面：**验收豁免 ≠ 真人裁决**。
// ─────────────────────────────────────────────────────────────────────────────
// 缺陷（修前实测量）：`acceptance-waiver:<任意非空理由>` 放行后，`member-gates.js` 把它记成
//   `EVT_HUMAN_DECISION` ⇒ **一行任何 agent 都能写的 note 文本**在事件流上与「真人裁决了这条 lane」
//   不可区分（审计面据此会读到假的裁决留痕）。
//
// 判据（本文件的唯一主张）：豁免放行必须落**独立事件类型**，且 `human.decision` 只留给真证据路径。
//
// 逐条对照（成对构造，只差一个变量）：
//   · W-1 常量面：`acceptance.waiver` 与 `human.decision` 是两个不同的登记项（单点在 event-types.js）；
//   · W-2 链路面（★核心）：note 带非空 waiver ⇒ merged + 落 `acceptance.waiver`（`note` 保留
//     `acceptance-waiver: ` 前缀 + `reason` 机械可读）+ **零** `human.decision`；
//   · W-3 空理由：门面 `waiverRejected:'empty-reason'` 保留；链面仍拒（`GATE_ACCEPTANCE_UNCOVERED`）
//     且**不落**任何豁免事件（空理由不算推翻 ⇒ 也不该留豁免痕迹）；
//   · W-4 对照组（防「一刀切删掉 human.decision」）：`member-gates.js` 的 needHuman / handoff-exception
//     两条真证据路径**仍**发射 `EVT_HUMAN_DECISION`。
//
// 纪律：不写条数统计型断言；对照组成对构造只差 waiver 行本身。

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { createGates } from '../lib/state/gates.js';
import { declaredSubtasksDetailOf } from '../lib/state/resume.js';
import * as EVT from '../lib/state/event-types.js';
import { threeTierTasks, seedArtifacts, assessC } from './helpers/gate-fixture.mjs';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEMBER_GATES_ABS = path.join(PKG_ROOT, 'lib', 'state', 'store', 'member-gates.js');

const SAVED_HANDOFF_ENV = process.env.PSWARM_HANDOFF_GATE;
delete process.env.PSWARM_HANDOFF_GATE;
after(() => {
  if (SAVED_HANDOFF_ENV === undefined) delete process.env.PSWARM_HANDOFF_GATE;
  else process.env.PSWARM_HANDOFF_GATE = SAVED_HANDOFF_ENV;
});

const SID = 'sess-acceptance-waiver';
const EXEC = { agent: { session: { id: SID } } };
const CODE = 'GATE_ACCEPTANCE_UNCOVERED';
const PRIMS = { declaredSubtasksDetailOf };

// ══ W-1 常量面：两个语义不同的登记项 ══════════════════════════════════════════════════════════
test('W-1 事件类型登记：`acceptance.waiver` 与 `human.decision` 是两个独立常量（单点在 event-types.js）', () => {
  assert.equal(EVT.EVT_ACCEPTANCE_WAIVER, 'acceptance.waiver', '豁免事件的 type 值须稳定（改值即静默断链）');
  assert.notEqual(EVT.EVT_ACCEPTANCE_WAIVER, EVT.EVT_HUMAN_DECISION,
    '★豁免事件不得与真人裁决共用一个 type（finding R-3 的核心）');
  // 单点纪律：调用点必须引用常量，不得散布裸字面量。
  const src = fs.readFileSync(MEMBER_GATES_ABS, 'utf8');
  // 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:73`/`:75`】原形态把**引号样式**
  //   写进了判据（码值改用双引号即假红），且 `includes` 只认一种写法（双引号裸字面量反而漏网）。
  //   ⇒ 改造两面：① 裸字面量检测改为**引号无关 + 从常量值派生**（派生出正则，值改了判据自动跟随，
  //   不再有第二份字面量）；② 常量引用检查改为**词边界正则**（空白/换行/注释重排不影响）。
  //   残留静态面的理由（如实声明）：`是否引用了常量` 不是运行期可观察事实 —— 值相同时行为完全一致；
  //   值漂移面由 W-2 的行为断言兜住（`ofType(..., EVT.EVT_ACCEPTANCE_WAIVER)` 落空即红，含零 human.decision 反向判据）。
  const bareLiteralRe = new RegExp('[\'"]' + EVT.EVT_ACCEPTANCE_WAIVER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\'"]');
  assert.equal(bareLiteralRe.test(src), false,
    '`member-gates.js` 不得出现裸字面量 \'' + EVT.EVT_ACCEPTANCE_WAIVER + '\'（须经 EVT.EVT_ACCEPTANCE_WAIVER；引号样式不限）');
  assert.match(src, /\bEVT\.EVT_ACCEPTANCE_WAIVER\b/, '豁免分支须引用常量 EVT.EVT_ACCEPTANCE_WAIVER');
});

// ══ W-2 链路面（核心）：waiver 放行落独立事件、零 human.decision ═════════════════════════════════
function tasksWithAcceptance() {
  return threeTierTasks(['e1']).map((t) => (t.id === 'e1'
    ? {
      ...t,
      subtasks: [
        { id: 's1', target: 'exec/e1.md', acceptance: '探针 `node scripts/probe.mjs` exit 0' },
        { id: 's2', target: 'exec/e1.md', acceptance: '反向构造：人为删掉接住行 ⇒ 必须拒' },
      ],
    }
    : t));
}

async function mkHarness(batchId) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-waiver-'));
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
  assessC(store, SID, { rationale: 'fixture：验收豁免事件用例的建批前置评估（三层 DAG 多依赖 ⇒ C 档）' });
  await by.wave_plan.execute({ batchId, team: 'software-team', tasks: tasksWithAcceptance(), assembly: { auditLane: 'a1' } }, EXEC);
  await by.batch_phase.execute({ batchId, phase: 'running' }, EXEC);
  seedArtifacts(root, SID, batchId, ['e1']);
  // 推到 review 并逐项留痕（满足 checkpoint 门 ⇒ 覆盖门才是链上第一个不足）。
  await by.member_set_status.execute({ batchId, lane: 'e1', status: 'running' }, EXEC);
  for (const id of ['s1', 's2']) {
    await by.lane_checkpoint.execute({ batchId, laneId: 'e1', message: '完成 ' + id, subtaskId: id }, EXEC);
  }
  await by.member_set_status.execute({ batchId, lane: 'e1', status: 'review' }, EXEC);
  return { root, store, by, batchId };
}

const ofType = (store, batchId, type) => (store.readBatch(SID, batchId)?.events ?? []).filter((e) => e.type === type);

test('W-2 链路面：note 带非空 waiver ⇒ merged + 落 `acceptance.waiver`（带前缀与 reason）+ ★零 human.decision', async () => {
  const h = await mkHarness('w-waiver');
  try {
    const note = '交付 exec/e1.md\nacceptance-waiver: 现场人工核过（附截图）\n';
    const r = await h.by.member_settle.execute({ batchId: 'w-waiver', lane: 'e1', status: 'merged', note }, EXEC);
    assert.equal(r.status, 'merged', 'waiver 是人工可推翻口 ⇒ 链上仍须 merged（零回归）');
    assert.equal(ofType(h.store, 'w-waiver', 'gate.acceptance.uncovered').length, 0,
      'waiver 路径不得落拒码事件');

    const wv = ofType(h.store, 'w-waiver', EVT.EVT_ACCEPTANCE_WAIVER);
    assert.equal(wv.length > 0, true, '★豁免放行须落 acceptance.waiver 事件：'
      + JSON.stringify(ofType(h.store, 'w-waiver', EVT.EVT_ACCEPTANCE_WAIVER)));
    assert.equal(wv.every((e) => String(e.note ?? '').startsWith('acceptance-waiver: ')), true,
      '`note` 须保留行首标签前缀（与 `human:` / `handoff-exception:` 同族的行首纪律）：'
      + JSON.stringify(wv.map((e) => e.note)));
    assert.equal(wv.some((e) => e.reason === '现场人工核过（附截图）'), true,
      '`reason` 须机械可读（不要求读方正则切 note）');
    assert.equal(wv.every((e) => e.lane === 'e1'), true, '事件须点名 lane');

    // ★核心反向判据：一行 AI 文本不得冒充真人裁决。
    assert.equal(ofType(h.store, 'w-waiver', EVT.EVT_HUMAN_DECISION).length, 0,
      '★豁免放行**不得**记 human.decision（修前该事件就在这里）');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); }
});

// ══ W-3 空理由：门面读数保留 + 链面不落任何豁免痕迹 ═════════════════════════════════════════════
test('W-3 空理由 waiver：门面 `waiverRejected:"empty-reason"` 保留；链面仍拒且不落豁免事件', async () => {
  // 门面（纯函数）：理由为空 ⇒ 不构成推翻，但降级须**显式标注**（不静默按「无 waiver」处理）。
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-waiver-pure-'));
  try {
    const gates = createGates(root);
    const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '验收项一' }] };
    const batch = { batchId: 'w-pure', lanes: {}, wavePlan: [{ tasks: [t] }], events: [] };
    const v = gates.checkAcceptanceCoverage(SID, 'w-pure', batch, 'e1', 'acceptance-waiver:   \n', PRIMS);
    assert.equal(v.ok, false, '空理由不得放行（否则等于 always-pass 后门）');
    assert.equal(v.code, CODE);
    assert.equal(v.waiverRejected, 'empty-reason', '★降级须显式登记（finding 明令保留该读数）');
    assert.equal(v.waiver, null, '空理由不得回传 waiver（否则调用方会误落豁免事件）');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }

  // 链面：同一 note 走 member_settle ⇒ 拒，且事件面零豁免、零 human.decision。
  const h = await mkHarness('w-empty');
  try {
    await assert.rejects(
      () => h.by.member_settle.execute({ batchId: 'w-empty', lane: 'e1', status: 'merged', note: 'acceptance-waiver:   \n' }, EXEC),
      (e) => new RegExp('^' + CODE).test(String(e.message)),
      '空理由 waiver 在链上必须拒（实得 ' + '未抛' + '）',
    );
    assert.equal(ofType(h.store, 'w-empty', EVT.EVT_ACCEPTANCE_WAIVER).length, 0,
      '空理由不构成推翻 ⇒ 不得落豁免事件（否则留下假的豁免痕迹）');
    assert.equal(ofType(h.store, 'w-empty', EVT.EVT_HUMAN_DECISION).length, 0,
      '空理由路径更不得落 human.decision');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); }
});

// ══ W-4 对照组：human.decision 的两条真证据路径仍在（防「一刀切删掉」）═══════════════════════════
test('W-4 对照组：needHuman 证据 / handoff-exception 两条路径仍发射 EVT_HUMAN_DECISION（未被本改动摘掉）', () => {
  const src = fs.readFileSync(MEMBER_GATES_ABS, 'utf8');
  const hits = src.split('\n').filter((line) => line.includes('EVT.EVT_HUMAN_DECISION'));
  // 形态判据（非数量判据）：两条真证据路径各有一行发射位 —— `handoff-exception` 一行，
  //   另有 needHuman 证据路径（其行内不含 `handoff-exception`）。
  assert.equal(hits.some((line) => line.includes('handoff-exception')), true,
    '★handoff-exception 真证据路径仍须发射 human.decision：' + JSON.stringify(hits));
  assert.equal(hits.some((line) => !line.includes('handoff-exception')), true,
    '★needHuman 证据路径仍须发射 human.decision（未被本改动摘掉）：' + JSON.stringify(hits));
  assert.equal(hits.some((line) => line.includes('acceptance-waiver')), false,
    '★豁免分支不得再出现在 human.decision 的发射行里：' + JSON.stringify(hits.filter((l) => l.includes('acceptance-waiver'))));
});
