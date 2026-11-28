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

// test/acceptance-coverage-gate.test.js —— 批 `punky-wave2b-settle-gates-20261125` · lane `E2`（B-J5）
//
// 判据源：`plan/spec-20261125-wave2b.md` §验收标准 D（AC-BJ5-1..6）＋ §验收标准 A（AC-ORDER-3）。
//
// 反例如何能红（逐条可证伪，禁恒真）：
//   · 门写成「总是放行」⇒ AC-BJ5-1① / AC-BJ5-2 / AC-BJ5-3 的拒态用例红；
//   · 门写成「总是拒」⇒ AC-BJ5-1② / AC-BJ5-5 / AC-BJ5-6 / 四类 skipped 全红；
//   · 判据退化成「断言条数 ≥ 验收项条数」⇒ AC-BJ5-2 红（3 条同名断言 vs 3 条验收项是「3 ≥ 3」，
//     计数口径会假绿，本用例把它钉成**拒**）；
//   · 允许一条 evidence 复用到多个 subtask ⇒ AC-BJ5-3 红（s2 应计入 uncovered）；
//   · 只看 note、不读 `audit/gap-list.*` ⇒ AC-BJ5-6 红；
//   · 把 waiver 当成 always-pass（空理由也放行）⇒ waiver-empty-reason 用例红；
//   · 插桩挪到 checkpoint 门之前 ⇒ AC-ORDER-3/正交性用例红（会先报 checkpoints 码）；
//   *  插桩挪到 handoff 门之后 ⇒ AC-ORDER-3 的对照组红（会先报 GATE_HANDOFF_MISSING）。
//
// 纪律（本批 spec §验收标准 口径）：**不写条数统计型断言**；对照组成对构造**只差一个变量**（corpus 里
//   有无 id 键接住行 / waiver 行），否则「拒 vs 放行」的差别无法归因到本门。
//   出口交接门由 env 决定开关：缺省**关**（父进程可能已置 `PSWARM_HANDOFF_GATE`），
//   仅 AC-ORDER-3 的两个用例显式开启并在 finally 恢复（证明「本门在 handoff 之前」只能在门开启时可证）。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { createGates } from '../lib/state/gates.js';
import { declaredSubtasksDetailOf } from '../lib/state/resume.js';
import { threeTierTasks, seedArtifacts, seedArtifactFile, assessC } from './helpers/gate-fixture.mjs';

const SAVED_HANDOFF_ENV = process.env.PSWARM_HANDOFF_GATE;
delete process.env.PSWARM_HANDOFF_GATE;
after(() => {
  if (SAVED_HANDOFF_ENV === undefined) delete process.env.PSWARM_HANDOFF_GATE;
  else process.env.PSWARM_HANDOFF_GATE = SAVED_HANDOFF_ENV;
});

const SID = 'sess-acceptance-coverage';
const EXEC = { agent: { session: { id: SID } } };
const CODE = 'GATE_ACCEPTANCE_UNCOVERED';
const EVT_ACV = 'gate.acceptance.uncovered';
const EVT_CK = 'gate.checkpoints.incomplete';

/** 门级夹具（**纯函数面**）：只建 root（供 corpus 读 `audit/gap-list.*`），不经 store。 */
function mkGatesRoot(batchId, artifacts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-acv-'));
  for (const [rel, body] of Object.entries(artifacts)) seedArtifactFile(root, SID, batchId, rel, body);
  return { root, gates: createGates(root) };
}

/** 判据原料（**参数注入**面；与 store 侧 `CHECKPOINT_PRIMITIVES` 同一实现函数）。 */
const PRIMS = { declaredSubtasksDetailOf };

/** 纯函数面的合成批次（只要 `wavePlan.tasks` / `events`；`smoke` 由事件判定，不读字段）。 */
function syntheticBatch(tasks, { smoke = false } = {}) {
  return {
    batchId: 'b-synthetic',
    lanes: {},
    wavePlan: [{ tasks }],
    events: smoke ? [{ type: 'batch.smoke' }] : [],
  };
}

/** 链夹具（与 `test/settle-output-gate.test.js` / `test/checkpoints-gate.test.js` 同构）。 */
async function mkHarness({ batchId, tasks, smoke = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-acv-chain-'));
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
  assessC(store, SID, { rationale: 'fixture：验收覆盖门用例的建批前置评估（三层 DAG 多依赖 ⇒ C 档）' });
  await by.wave_plan.execute({ batchId, team: 'software-team', tasks, assembly: { auditLane: 'a1' }, ...(smoke ? { smoke: true } : {}) }, EXEC);
  await by.batch_phase.execute({ batchId, phase: 'running' }, EXEC);
  seedArtifacts(root, SID, batchId, ['e1']);
  return { root, store, by, batchId };
}

/** exec lane + 两个**带 acceptance** 的 subtask（声明序 s1 → s2）。 */
function tasksWithAcceptance(batchIdUnused) {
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

/** 把 e1 推到 review，并逐项留痕（满足 checkpoint 门 ⇒ 本门才是链上第一个不足）。 */
async function toReviewWithCheckpoints(h, batchId, ids = ['s1', 's2']) {
  await h.by.member_set_status.execute({ batchId, lane: 'e1', status: 'running' }, EXEC);
  for (const id of ids) {
    await h.by.lane_checkpoint.execute({ batchId, laneId: 'e1', message: '完成 ' + id, subtaskId: id }, EXEC);
  }
  await h.by.member_set_status.execute({ batchId, lane: 'e1', status: 'review' }, EXEC);
}

const eventsOf = (store, batchId) => (store.readBatch(SID, batchId)?.events ?? []);
const ofType = (store, batchId, type) => eventsOf(store, batchId).filter((e) => e.type === type);

// ══ 纯函数面：正反例成对（AC-BJ5-1）═════════════════════════════════════════════════════════════
test('acv-uncovered-reject [AC-BJ5-1①] subtask 有 acceptance 且 corpus 无该 id 行 ⇒ 拒 + 点名未覆盖项', () => {
  const { gates } = mkGatesRoot('b-p1');
  const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '探针 exit 0' }] };
  const v = gates.checkAcceptanceCoverage(SID, 'b-p1', syntheticBatch([t]), 'e1', '交付 exec/e1.md；最小自检 exit 0', PRIMS);
  assert.equal(v.ok, false, '有 acceptance 而无 id 键接住行 ⇒ 必须拒');
  assert.equal(v.code, CODE, '拒态码恒为本门唯一码（error 级，不回退 warning）');
  assert.deepEqual(v.uncovered, ['s1'], 'uncovered 必须点名未覆盖的 subtask id');
  assert.equal(v.problems.some((p) => p.includes('`s1`')), true,
    'problems 须点名是哪条验收项未覆盖；实测=' + JSON.stringify(v.problems));
});

test('acv-covered-pass [AC-BJ5-1②] 同构造 + note 补 id 键接住行 ⇒ 放行（与上条只差 corpus 一行）', () => {
  const { gates } = mkGatesRoot('b-p2');
  const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '探针 exit 0' }] };
  const note = '交付 exec/e1.md\nacceptance-cover: s1 -> node scripts/probe.mjs\n';
  const v = gates.checkAcceptanceCoverage(SID, 'b-p2', syntheticBatch([t]), 'e1', note, PRIMS);
  assert.equal(v.ok, true, '被接住 ⇒ 放行；实测=' + JSON.stringify(v.problems));
  assert.equal(v.code, null);
  assert.deepEqual(v.covered.map((c) => c.id), ['s1']);
  assert.equal(v.covered[0].evidence, 'node scripts/probe.mjs', 'evidence token 须原样回传（可核）');
  assert.equal(v.covered[0].source, 'note');
  assert.equal(v.skipped, null, '有 acceptance 且已判定 ⇒ 不得带 skipped（显式面只在豁免/降级出现）');
});

// ══ 纯函数面：反假绿 —— 禁数量断言（AC-BJ5-2）══════════════════════════════════════════════════
test('acv-repeat-same-assertion [AC-BJ5-2] 三条**同名**断言重复 3 次仍判未覆盖（证明判据不是条数比较）', () => {
  const { gates } = mkGatesRoot('b-p3');
  const t = {
    id: 'e1',
    layer: 'exec',
    subtasks: [
      { id: 's1', target: 'exec/e1.md', acceptance: '验收项一' },
      { id: 's2', target: 'exec/e1.md', acceptance: '验收项二' },
      { id: 's3', target: 'exec/e1.md', acceptance: '验收项三' },
    ],
  };
  // 断言条数（3）**不少于**验收项条数（3）—— 若判据写成计数比较，这里会假绿
  const note = ['交付 exec/e1.md', 'node scripts/x.mjs', 'node scripts/x.mjs', 'node scripts/x.mjs'].join('\n');
  const v = gates.checkAcceptanceCoverage(SID, 'b-p3', syntheticBatch([t]), 'e1', note, PRIMS);
  assert.equal(v.ok, false, '三行同名断言不含任何 id 键 ⇒ 必须拒（计数口径在此会假绿）');
  assert.equal(v.code, CODE);
  assert.deepEqual(v.uncovered, ['s1', 's2', 's3'], '三个 subtask 全部计入 uncovered（一条都没被接住）');
  assert.deepEqual(v.covered, [], 'covered 必须为空（同名断言不构成任何一条接住行）');
});

// ══ 纯函数面：evidence 不得跨 subtask 复用（AC-BJ5-3）═════════════════════════════════════════
test('acv-evidence-reuse [AC-BJ5-3] 同一 evidence 复用到两个 subtask ⇒ 后者计入 uncovered', () => {
  const { gates } = mkGatesRoot('b-p4');
  const t = {
    id: 'e1',
    layer: 'exec',
    subtasks: [
      { id: 's1', target: 'exec/e1.md', acceptance: '验收项一' },
      { id: 's2', target: 'exec/e1.md', acceptance: '验收项二' },
    ],
  };
  const note = 'acceptance-cover: s1 -> probe#1\nacceptance-cover: s2 -> probe#1\n';
  const v = gates.checkAcceptanceCoverage(SID, 'b-p4', syntheticBatch([t]), 'e1', note, PRIMS);
  assert.equal(v.ok, false, '一条断言不得冒充多重覆盖');
  assert.deepEqual(v.uncovered, ['s2'], '按声明序 s1 先占 ⇒ s2 未覆盖');
  assert.equal(v.uncoveredDetail.some((u) => u.id === 's2' && u.reason === 'evidence-reused'), true,
    '未覆盖成因须可核（evidence-reused）；实测=' + JSON.stringify(v.uncoveredDetail));
});

// ══ 纯函数面：四类 skipped（AC-BJ5-4）══════════════════════════════════════════════════════════
test('acv-skipped-plan-and-audit [AC-BJ5-4] plan / audit 只读 lane ⇒ 放行且 skipped=layer-not-exec', () => {
  const { gates } = mkGatesRoot('b-p5');
  const tasks = [
    { id: 'p1', layer: 'plan', produce: ['plan/spec.md'] },
    { id: 'a1', layer: 'audit', produce: ['audit/a1.md'] },
  ];
  for (const lane of ['p1', 'a1']) {
    const v = gates.checkAcceptanceCoverage(SID, 'b-p5', syntheticBatch(tasks), lane, '结论见产物', PRIMS);
    assert.equal(v.ok, true, lane + ' 为只读 lane ⇒ 必须放行');
    assert.equal(v.skipped, 'layer-not-exec', lane + ' 的豁免须显式标注');
  }
});

test('acv-skipped-smoke [AC-BJ5-4] smoke 批 ⇒ 放行且 skipped=smoke（整条豁免）', () => {
  const { gates } = mkGatesRoot('b-p6');
  const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '验收项一' }] };
  const v = gates.checkAcceptanceCoverage(SID, 'b-p6', syntheticBatch([t], { smoke: true }), 'e1', '冒烟批，无接住行', PRIMS);
  assert.equal(v.ok, true, 'smoke 批必须整条豁免');
  assert.equal(v.skipped, 'smoke');
});

test('acv-skipped-no-acceptance [AC-BJ5-4] 无 subtasks / acceptance 全空 ⇒ skipped=no-acceptance-declared', () => {
  const { gates } = mkGatesRoot('b-p7');
  for (const subtasks of [[], [{ id: 's1', target: 'exec/e1.md' }], [{ id: 's1', target: 'exec/e1.md', acceptance: '   ' }]]) {
    const t = { id: 'e1', layer: 'exec', subtasks };
    const v = gates.checkAcceptanceCoverage(SID, 'b-p7', syntheticBatch([t]), 'e1', '无验收项声明', PRIMS);
    assert.equal(v.ok, true, 'acceptance 全空 ⇒ 无判据可依，必须放行');
    assert.equal(v.skipped, 'no-acceptance-declared');
  }
});

test('acv-skipped-no-prims [AC-BJ5-4] prims 缺槽 ⇒ 放行且 skipped=no-checkpoint-primitives（显式，不静默）', () => {
  const { gates } = mkGatesRoot('b-p8');
  const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '验收项一' }] };
  const v = gates.checkAcceptanceCoverage(SID, 'b-p8', syntheticBatch([t]), 'e1', '无接住行', null);
  assert.equal(v.ok, true, '判据原料缺失不得硬判 ⇒ 放行');
  assert.equal(v.skipped, 'no-checkpoint-primitives');
});

// ══ 纯函数面：人工可推翻口（AC-BJ5-5）══════════════════════════════════════════════════════════
test('acv-waiver [AC-BJ5-5] note 含 acceptance-waiver:<非空理由> ⇒ 放行并回传理由（调用方落 EVT_ACCEPTANCE_WAIVER）', () => {
  const { gates } = mkGatesRoot('b-p9');
  const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '验收项一' }] };
  const v = gates.checkAcceptanceCoverage(SID, 'b-p9', syntheticBatch([t]), 'e1',
    '交付说明\nacceptance-waiver: 现场人工核过（附截图）\n', PRIMS);
  assert.equal(v.ok, true, 'waiver 是人工可推翻口 ⇒ 必须放行');
  assert.equal(v.waiver, '现场人工核过（附截图）', '理由原文须回传（供 EVT_ACCEPTANCE_WAIVER 留痕；finding R-3 起不再是 human.decision）');
  assert.equal(v.code, null);
});

test('acv-waiver-empty-reason [AC-BJ5-5 反例] waiver 理由为空 ⇒ **不构成**推翻，仍拒且显式登记', () => {
  const { gates } = mkGatesRoot('b-p10');
  const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '验收项一' }] };
  const v = gates.checkAcceptanceCoverage(SID, 'b-p10', syntheticBatch([t]), 'e1', 'acceptance-waiver:   \n', PRIMS);
  assert.equal(v.ok, false, '空理由的 waiver 不得放行（否则等于 always-pass 后门）');
  assert.equal(v.code, CODE);
  assert.equal(v.waiverRejected, 'empty-reason', '降级须显式标注（不静默按无 waiver 处理）');
  assert.equal(v.problems.some((p) => p.includes('理由为空')), true, 'problems 须点名该成因');
});

// ══ 纯函数面：corpus 双面（AC-BJ5-6）═══════════════════════════════════════════════════════════
test('acv-gap-list-corpus [AC-BJ5-6] 接住行只写在 audit/gap-list.md（note 无）⇒ 放行（corpus = note ∪ gap-list）', () => {
  const { gates } = mkGatesRoot('b-p11', {
    'audit/gap-list.md': '# gap-list\n\nacceptance-cover: s1 -> audit/probe-runs/01.log\n',
  });
  const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '验收项一' }] };
  const v = gates.checkAcceptanceCoverage(SID, 'b-p11', syntheticBatch([t]), 'e1', '交付 exec/e1.md（note 不含接住行）', PRIMS);
  assert.equal(v.ok, true, 'corpus 是 note ∪ gap-list，不得只看 note；实测=' + JSON.stringify(v.problems));
  assert.equal(v.covered.some((c) => c.id === 's1' && c.source === 'audit/gap-list.md'), true,
    '接住行来源须可核（audit/gap-list.md）；实测=' + JSON.stringify(v.covered));
});

test('acv-line-anchored-only [判据形态] 非行首 / 包含匹配形态不算接住（行首锚定，不做 includes）', () => {
  const { gates } = mkGatesRoot('b-p12');
  const t = { id: 'e1', layer: 'exec', subtasks: [{ id: 's1', target: 'exec/e1.md', acceptance: '验收项一' }] };
  const note = '说明：acceptance-cover: s1 -> probe#1 这句只是引用格式说明\n'
    + '  acceptance-cover: s1 -> probe#2\n';
  const v = gates.checkAcceptanceCoverage(SID, 'b-p12', syntheticBatch([t]), 'e1', note, PRIMS);
  assert.equal(v.ok, false, '缩进行与非行首出现都不得算接住（行族判据，不用 includes）');
  assert.deepEqual(v.uncovered, ['s1']);
});

// ══ 链路面：正反例成对（AC-BJ5-1 链上可达面）═══════════════════════════════════════════════════
test('chain-uncovered-reject [AC-BJ5-1①] 真门链：留痕齐但验收项未接住 ⇒ 拒本门码，lane 保持 review，恰 1 条拒码事件', async () => {
  const h = await mkHarness({ batchId: 'b-c1', tasks: tasksWithAcceptance() });
  await toReviewWithCheckpoints(h, 'b-c1');
  await assert.rejects(
    () => h.by.member_settle.execute({ batchId: 'b-c1', lane: 'e1', status: 'merged', note: '交付 exec/e1.md；最小自检 exit 0' }, EXEC),
    (e) => {
      assert.match(String(e.message), new RegExp('^' + CODE), '须以本门码拒 settle：' + e.message);
      return true;
    },
  );
  assert.equal(h.store.readBatch(SID, 'b-c1').lanes.e1, 'review', '拒后 lane 必须保持 review（不落 merged）');
  const evts = ofType(h.store, 'b-c1', EVT_ACV);
  assert.equal(evts.length, 1, '拒态须恰落 1 条 ' + EVT_ACV);
  assert.equal(evts[0].code, CODE);
  assert.deepEqual(evts[0].uncovered, ['s1', 's2'], '事件须点名全部未接住项（按声明序）');
  assert.equal(ofType(h.store, 'b-c1', EVT_CK).length, 0, '留痕齐 ⇒ checkpoint 门不得抢答');
});

test('chain-covered-pass [AC-BJ5-1②] 真门链：同构造 + note 补两条接住行 ⇒ merged（与上条只差 corpus）', async () => {
  const h = await mkHarness({ batchId: 'b-c2', tasks: tasksWithAcceptance() });
  await toReviewWithCheckpoints(h, 'b-c2');
  const note = '交付 exec/e1.md\n'
    + 'acceptance-cover: s1 -> node scripts/probe.mjs\n'
    + 'acceptance-cover: s2 -> node scripts/probe-negative.mjs\n';
  const r = await h.by.member_settle.execute({ batchId: 'b-c2', lane: 'e1', status: 'merged', note }, EXEC);
  assert.equal(r.status, 'merged', '两条验收项都被接住 ⇒ 链上必须放行');
  assert.equal(ofType(h.store, 'b-c2', EVT_ACV).length, 0, '放行路径不得落本门拒码');
});

// ══ 链路面：与 checkpoint 门正交并列（不合并）══════════════════════════════════════════════════
test('chain-order-checkpoints-before-acceptance [正交性] 留痕不齐 + 覆盖不足 ⇒ 必须报 GATE_CHECKPOINTS_INCOMPLETE（两门不混）', async () => {
  const h = await mkHarness({ batchId: 'b-c3', tasks: tasksWithAcceptance() });
  // 只留痕 s1（s2 未留痕）＋ note 无任何接住行 ⇒ 两道门同时不足
  await toReviewWithCheckpoints(h, 'b-c3', ['s1']);
  let seen = null;
  await assert.rejects(
    () => h.by.member_settle.execute({ batchId: 'b-c3', lane: 'e1', status: 'merged', note: '交付 exec/e1.md' }, EXEC),
    (e) => {
      seen = String(e.message);
      assert.match(seen, new RegExp('^GATE_CHECKPOINTS_INCOMPLETE'),
        '两道门同时不足时，checkpoint 门（在前）必须先报，不得被报成本门：' + seen);
      return true;
    },
  );
  assert.equal(ofType(h.store, 'b-c3', EVT_ACV).length, 0, '本门不得抢答 checkpoint 门（否则门序反了）');
  assert.equal(ofType(h.store, 'b-c3', EVT_CK).length, 1, 'checkpoint 拒码须恰 1 条');
  process.stdout.write('[acv] 正交性读数：留痕不齐 + 覆盖不足 ⇒ 首报码 = ' + String(seen).split(':')[0] + '\n');
});

// ══ 链路面：门序第三个区分构造（AC-ORDER-3）════════════════════════════════════════════════════
test('chain-order-acceptance-before-handoff [AC-ORDER-3] 覆盖不足 + 出边未交 + handoff 门开启 ⇒ 先报本门码', async () => {
  // 时序：先**关着** handoff 门把 lane 推到 review（否则入口门在派发面就会先报交接缺失），
  //   再开着门调 settle ⇒ 本用例量的正是「settle 门链里本门 vs handoff 门的先后」。
  const h = await mkHarness({ batchId: 'b-c4', tasks: tasksWithAcceptance() });
  await toReviewWithCheckpoints(h, 'b-c4');
  const h2 = await mkHarness({ batchId: 'b-c5', tasks: tasksWithAcceptance() });
  await toReviewWithCheckpoints(h2, 'b-c5');
  process.env.PSWARM_HANDOFF_GATE = '1';
  try {
    let seen = null;
    await assert.rejects(
      () => h.by.member_settle.execute({ batchId: 'b-c4', lane: 'e1', status: 'merged', note: '交付 exec/e1.md' }, EXEC),
      (e) => {
        seen = String(e.message);
        assert.match(seen, new RegExp('^' + CODE),
          'handoff 门已开启且出边未交 ⇒ 本门（在前）必须先报：' + seen);
        return true;
      },
    );
    assert.equal(ofType(h.store, 'b-c4', 'lane.handoff.gap').length, 0,
      '本门抢答时不得先落交接缺口事件（否则本门在 handoff 之后）');
    // 对照组：同一构造、同一 env，只把 corpus 补齐 ⇒ 交接门才接管（证明 handoff 门在该构造下确实生效）
    const coveredNote = '交付 exec/e1.md\n'
      + 'acceptance-cover: s1 -> node scripts/probe.mjs\n'
      + 'acceptance-cover: s2 -> node scripts/probe-negative.mjs\n';
    await assert.rejects(
      () => h2.by.member_settle.execute({ batchId: 'b-c5', lane: 'e1', status: 'merged', note: coveredNote }, EXEC),
      (e) => {
        assert.match(String(e.message), /^GATE_HANDOFF_MISSING/,
          '对照组（覆盖已齐）应由交接门接管 ⇒ 证明上一条的「不是 handoff」有信息量：' + e.message);
        return true;
      },
    );
    process.stdout.write('[acv] 门序③读数：覆盖不足 ⇒ ' + CODE + '；覆盖齐 ⇒ GATE_HANDOFF_MISSING\n');
  } finally {
    delete process.env.PSWARM_HANDOFF_GATE;
  }
});

// ══ 链路面：waiver / 两类豁免（各给一次读数）═══════════════════════════════════════════════════
test('chain-waiver [AC-BJ5-5 链路面] note 带 waiver ⇒ merged 且落 EVT_ACCEPTANCE_WAIVER（★不再记 human.decision）', async () => {
  const h = await mkHarness({ batchId: 'b-c6', tasks: tasksWithAcceptance() });
  await toReviewWithCheckpoints(h, 'b-c6');
  const note = '交付 exec/e1.md\nacceptance-waiver: 现场人工核过（附截图）\n';
  const r = await h.by.member_settle.execute({ batchId: 'b-c6', lane: 'e1', status: 'merged', note }, EXEC);
  assert.equal(r.status, 'merged', 'waiver 放行 ⇒ 链上 merged');
  assert.equal(ofType(h.store, 'b-c6', EVT_ACV).length, 0, 'waiver 路径不得落拒码');
  // finding R-3：豁免放行记**独立**事件类型，且 `note` 保留 `acceptance-waiver: ` 前缀 + 另给 `reason`。
  const wv = ofType(h.store, 'b-c6', 'acceptance.waiver');
  assert.equal(wv.length > 0, true, 'waiver 放行须落 acceptance.waiver 事件：'
    + JSON.stringify(ofType(h.store, 'b-c6', 'acceptance.waiver').map((e) => e.note)));
  assert.equal(wv.every((e) => String(e.note ?? '').startsWith('acceptance-waiver: ')), true,
    'note 须保留行首标签前缀（与 human: 族同纪律）：' + JSON.stringify(wv.map((e) => e.note)));
  assert.equal(wv.some((e) => e.reason === '现场人工核过（附截图）'), true, 'reason 须机械可读');
  // 反向判据（本 finding 的核心）：一行 AI 文本不得冒充真人裁决。
  const hd = ofType(h.store, 'b-c6', 'human.decision');
  assert.equal(hd.length, 0, '★豁免放行**不得**再记 human.decision（实得 ' + JSON.stringify(hd) + '）');
});

test('chain-smoke-exempt [AC-BJ5-4 链路面] smoke 批 + 两 subtask 零接住行 ⇒ merged 照常放行', async () => {
  const h = await mkHarness({ batchId: 'b-c7', tasks: tasksWithAcceptance(), smoke: true });
  await h.by.member_set_status.execute({ batchId: 'b-c7', lane: 'e1', status: 'running' }, EXEC);
  await h.by.member_set_status.execute({ batchId: 'b-c7', lane: 'e1', status: 'review' }, EXEC);
  const r = await h.by.member_settle.execute({ batchId: 'b-c7', lane: 'e1', status: 'merged', note: '冒烟批：无接住行' }, EXEC);
  assert.equal(r.status, 'merged', 'smoke 批整条豁免 ⇒ 零留痕 + 零接住行都不得被拦');
  assert.equal(ofType(h.store, 'b-c7', EVT_ACV).length, 0);
});

test('chain-audit-lane-exempt [AC-BJ5-4 链路面] audit 只读 lane ⇒ merged 放行（不判覆盖）', async () => {
  const h = await mkHarness({ batchId: 'b-c8', tasks: tasksWithAcceptance() });
  await h.by.member_set_status.execute({ batchId: 'b-c8', lane: 'a1', status: 'running' }, EXEC);
  await h.by.member_set_status.execute({ batchId: 'b-c8', lane: 'a1', status: 'review' }, EXEC);
  const r = await h.by.member_settle.execute({ batchId: 'b-c8', lane: 'a1', status: 'merged', note: '验收结论：pass（详见 audit/a1.md）' }, EXEC);
  assert.equal(r.status, 'merged', 'audit lane 是只读验收面 ⇒ 覆盖反查不适用');
  assert.equal(ofType(h.store, 'b-c8', EVT_ACV).length, 0);
});
