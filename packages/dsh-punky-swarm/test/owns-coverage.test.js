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

// test/owns-coverage.test.js —— 批 `infra-guards` · lane `contract-tests`（C429–C437）
//
// 判据源：`plan/infra-speclang.yaml` 的 `use_case_specs[UC-IG-OWNS-COVERAGE]`
//   ＋ `modularity_design.modules[owns_coverage]` / `[owns_declaration]`
//   ＋ `traceability_and_validation.acceptance_anchor_trace` 的 AC-IG-10 / 11 / 12 / 14 / 15 / 20 / 29。
//
// 本文件只测**纯函数面**（`owns-coverage.js` 的 `normalizeOwnsPath` / `scanOwnsCoverage`
//   + `wave-plan.js` 的 `normalizeOwns` / 落盘白名单）；门与写面在
//   `test/owns-dispatch-gate.test.js`（C438–C452）。分开的理由：纯函数面无 IO、可逐条构造，
//   门面要 batch/store，混在一起会让「构造成本」淹没判据。
//
// 反例如何能红（逐条可证伪，禁恒真）：
//   · 归一化写成「不校验」⇒ C429 / C430 的五形态与七反例全红；
//   · `scanOwnsCoverage` 把 `blocking` 算成 `requiredCreated − ∪owns`（漏掉 waived）⇒ C432/C434 红；
//   · 把 `reportOnly` 并进 `blocking`（只报不拦变只报就拦）⇒ C435 与其对照组同时红；
//   · `deadWaiver` 恒空 ⇒ C434 红；
//   · 把 `owns` 从 `buildWavePlan` 的 return 字面量里漏掉（B-8 原形态）⇒ C436 红，且它的
//     `subtasks` 对照组保持绿（证明探针不是坏了）。
//
// 纪律：**不写条数统计型断言**；数量只出现在「集合相等」「逐条 == 逐条」这类结构式里。
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildWavePlan, normalizeOwns } from '../lib/wave-plan.js';
import { normalizeOwnsPath, scanOwnsCoverage } from '../lib/state/owns-coverage.js';
import { threeTierTasks } from './helpers/gate-fixture.mjs';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

/** 台账构造器：`ledger` 的缺省字段按 `OwnsLedger` 形态补齐（避免用例里到处写四个空数组）。 */
function ledgerOf(overrides = {}) {
  return {
    source: { specPath: 'plan/infra-speclang.yaml', sha256: SHA_A, recordedAt: '2026-11-25T00:00:00.000Z', recordedBy: 'tester' },
    requiredCreated: [],
    waivedCreated: [],
    reportOnlyModified: [],
    noRequirementReason: null,
    ...overrides,
  };
}

function flatTasksOf(plan) {
  const waves = Array.isArray(plan?.wavePlan) ? plan.wavePlan : [];
  return waves.flatMap((w) => (Array.isArray(w?.tasks) ? w.tasks : []));
}

// ── A. 归一化：fail-closed 与双根词法（无 IO） ────────────────────────────────────────────────
test('C429: normalizeOwns 对五种非法形态各抛普通 Error（不是 GATE 码），合法形态去重保序且幂等', () => {
  // AC-IG-10｜判别力：把任一分支的 throw 改成 return，对应用例立刻红。
  const illegal = [
    { task: { id: 'a', owns: 'backend/tools/ci_lock.py' }, why: '不是数组' },
    { task: { id: 'b', owns: [] }, why: '空数组（未声明 ≠ 声明空）' },
    { task: { id: 'c', owns: [''] }, why: '元素空串' },
    { task: { id: 'd', owns: ['/abs/x.py'] }, why: '绝对路径（POSIX）' },
    { task: { id: 'e', owns: ['a/../b.py'] }, why: '含 .. 段' },
  ];
  for (const { task, why } of illegal) {
    let threw = null;
    try {
      normalizeOwns(task);
    }
    catch (err) {
      threw = err;
    }
    assert.ok(threw, `非法形态应抛：${why}（${JSON.stringify(task)}）`);
    // 形态错误一律普通 Error（C-IG-7）：造 GATE_ 码会让「调用参数写错」混进门禁码面。
    assert.equal(/^GATE_/.test(threw.message), false, `非法形态不得抛 GATE 码（${why}）：${threw.message}`);
  }

  // 合法形态：去重**保序**（不重排 ⇒ 幂等，IMM-2/IMM-3 才不会判「字段被改写」）。
  const once = normalizeOwns({ id: 'ok', owns: ['  b/x.py  ', 'a/y.py', 'b/x.py'] });
  assert.deepEqual(once, ['b/x.py', 'a/y.py'], '应 trim + 去重且保持首次出现顺序');
  assert.deepEqual(normalizeOwns({ id: 'ok', owns: once }), once, '二次归一必须逐字相等（幂等）');
  assert.equal(normalizeOwns({ id: 'absent' }), null, '缺省 ⇒ null（return 字面量据此不写该键）');
});

test('C430: normalizeOwnsPath 是双根自描述的单参函数（length === 1，不接收仓库根）', () => {
  // AC-IG-11｜「不接收仓库根」是偏离登记 8：引擎跑在任意项目 workspace 里，「仓库根」是宿主概念。
  assert.equal(normalizeOwnsPath.length, 1, '函数必须只有一个形参（禁 repo 根入参）');
  assert.deepEqual(normalizeOwnsPath('backend/tools/ci_lock.py'), { root: 'repo', path: 'backend/tools/ci_lock.py' });
  assert.deepEqual(normalizeOwnsPath('engine:lib/state/owns-coverage.js'), { root: 'engine', path: 'lib/state/owns-coverage.js' });

  const illegal = ['/abs/x', 'D:/x', 'a/../b', '', 'engine:', 'a\\b', 'Engine:x'];
  for (const raw of illegal) {
    let threw = null;
    try {
      normalizeOwnsPath(raw);
    }
    catch (err) {
      threw = err;
    }
    assert.ok(threw, `应拒绝的路径形态却通过了：${JSON.stringify(raw)}`);
    assert.equal(/^GATE_/.test(threw.message), false, `词法错误不得抛 GATE 码：${threw.message}`);
  }
  // `engine:` 前缀后的绝对路径同样要拒（`engine:/x` 不得被读成包根相对）。
  assert.throws(() => normalizeOwnsPath('engine:/x'), /package-relative|absolute/i);
});

test('C431: 双根不混淆——裸工具路径不认领 backend 下的同名文件，engine: 与裸路径是两个对象', () => {
  // AC-IG-11 的判据面：错根不冒充（否则「有人认领」是假的）。
  const tasks = [
    { id: 'e1', layer: 'exec', owns: ['tools/x.py'] },
    { id: 'e2', layer: 'exec', owns: ['engine:lib/x.js'] },
  ];
  const report = scanOwnsCoverage({
    tasks,
    ledger: ledgerOf({ requiredCreated: ['backend/tools/x.py', 'lib/x.js'] }),
    currentSpecSha: SHA_A,
  });
  assert.deepEqual(
    report.blocking,
    ['backend/tools/x.py', 'lib/x.js'],
    '`tools/x.py` 不得认领 `backend/tools/x.py`；`engine:lib/x.js` 不得认领裸 `lib/x.js`',
  );
  assert.equal(report.covered.length, 0, '两条都没被认领 ⇒ covered 必须为空（不得按 basename 匹配）');

  // 对照组：把路径改对 ⇒ 两条都进 covered（证明上面的红来自「根不同」而非别的条件）。
  const fixed = scanOwnsCoverage({
    tasks: [{ id: 'e1', layer: 'exec', owns: ['backend/tools/x.py'] }, { id: 'e2', layer: 'exec', owns: ['engine:lib/x.js'] }],
    ledger: ledgerOf({ requiredCreated: ['backend/tools/x.py', 'engine:lib/x.js'] }),
    currentSpecSha: SHA_A,
  });
  assert.deepEqual(fixed.blocking, []);
  assert.deepEqual(fixed.covered, ['backend/tools/x.py', 'engine:lib/x.js']);
});

// ── B. 覆盖判定：零孤儿 / 有孤儿 / 豁免 / 只报不拦 ───────────────────────────────────────────────
test('C432: 零孤儿 ⇒ blocking 为空且 covered ∪ blocking ∪ waived == requiredCreated', () => {
  // AC-IG-12｜三条断言互为校验：只看 blocking 空会被「covered 算错」骗过。
  const required = ['backend/tools/ci_lock.py', 'engine:lib/state/owns-coverage.js'];
  const report = scanOwnsCoverage({
    tasks: [
      { id: 'e1', layer: 'exec', owns: ['backend/tools/ci_lock.py'] },
      { id: 'e2', layer: 'exec', owns: ['engine:lib/state/owns-coverage.js'] },
    ],
    ledger: ledgerOf({ requiredCreated: required }),
    currentSpecSha: SHA_A,
  });
  assert.deepEqual(report.blocking, []);
  assert.deepEqual(report.covered, required);
  assert.equal(report.stats.covered, report.stats.required, '零孤儿时 covered 必须等于 required');
  assert.deepEqual([...report.covered, ...report.blocking, ...report.waived].sort(), [...required].sort());
  assert.equal(report.enabled, true);
  assert.equal(report.staleSource, false, 'sha 相等时不得判陈旧');
});

test('C433: 有孤儿 ⇒ blocking 逐条列举（不汇总），且 stats 与逐条读数一致', () => {
  // AC-IG-13 的报告面｜「汇总成 N 条无人认领」会让修复无从下手。
  const orphans = ['backend/tools/soft_delete_original_products.py', 'engine:lib/state/gates/owns.js'];
  const report = scanOwnsCoverage({
    tasks: [{ id: 'e1', layer: 'exec', owns: ['backend/tools/ci_lock.py'] }],
    ledger: ledgerOf({ requiredCreated: ['backend/tools/ci_lock.py', ...orphans] }),
    currentSpecSha: SHA_A,
  });
  assert.deepEqual(report.blocking, orphans, 'blocking 必须逐条给出原值');
  assert.equal(report.stats.blocking, report.blocking.length);
  assert.equal(report.stats.covered, report.stats.required - report.blocking.length);
});

test('C434: 豁免留痕——waived 列出该路径、blocking 为空；豁免了未被要求的路径必须报 deadWaiver', () => {
  // AC-IG-14｜两个方向都断言：豁免「能生效」与豁免「不能凭空吃掉一条路径」。
  const waivedHit = scanOwnsCoverage({
    tasks: [],
    ledger: ledgerOf({ requiredCreated: ['a.py'], waivedCreated: ['a.py'] }),
    currentSpecSha: SHA_A,
  });
  assert.deepEqual(waivedHit.blocking, [], '被豁免的路径不得进 blocking');
  assert.deepEqual(waivedHit.waived, ['a.py'], '豁免必须留痕（进 waived）');
  assert.deepEqual(waivedHit.deadWaiver, []);

  const dead = scanOwnsCoverage({
    tasks: [],
    ledger: ledgerOf({ requiredCreated: ['a.py'], waivedCreated: ['a.py', 'zzz.py'] }),
    currentSpecSha: SHA_A,
  });
  assert.deepEqual(dead.deadWaiver, ['zzz.py'], '豁免未在 required/modified 里的路径 ⇒ deadWaiver（不得静默通过）');
  assert.deepEqual(dead.blocking, [], '死豁免不影响 blocking 判定（它是留痕面，不是放水面）');
});

test('C435: modified[] 只报不拦；对照组——同一批把 modified 挪进 requiredCreated 立刻拒', () => {
  // AC-IG-15｜「只报不拦」这句话只有配上对照组才是可证伪的。
  const tasks = [{ id: 'e1', layer: 'exec', owns: ['x.py'] }];
  const soft = scanOwnsCoverage({
    tasks,
    ledger: ledgerOf({ requiredCreated: ['x.py'], reportOnlyModified: ['y.py', 'z.py'] }),
    currentSpecSha: SHA_A,
  });
  assert.deepEqual(soft.blocking, [], 'modified 里未被认领的路径**不得**进 blocking');
  assert.deepEqual(soft.reportOnly, ['y.py', 'z.py'], '它们必须进 reportOnly（可见但不拦）');

  const hard = scanOwnsCoverage({
    tasks,
    ledger: ledgerOf({ requiredCreated: ['x.py', 'y.py', 'z.py'] }),
    currentSpecSha: SHA_A,
  });
  assert.deepEqual(hard.blocking, ['y.py', 'z.py'], '同一批挪进 requiredCreated ⇒ 立刻变 blocking（两条通道确实分开）');
});

// ── C. 落盘与建批（`owns` 真的进了任务对象） ────────────────────────────────────────────────────
test('C436: owns 真落盘——buildWavePlan 的任务对象里带 owns 键，subtasks 作对照组，归一化幂等', () => {
  // AC-IG-29 的机核面（B-8）：只算不落盘的形态下，本用例红而 subtasks 对照组绿。
  const tasks = threeTierTasks(['e1', 'e2']).map((t) => (t.id === 'e1'
    ? { ...t, owns: ['backend/tools/ci_lock.py', 'engine:lib/x.js'] }
    : { ...t, subtasks: [{ id: 's1', target: 'exec/e2.md', acceptance: '对照组：与 owns 同款白名单机制' }] }));
  const plan = buildWavePlan({ batchId: 'owns-persist', tasks });
  const flat = flatTasksOf(plan);
  const e1 = flat.find((t) => t.id === 'e1');
  const e2 = flat.find((t) => t.id === 'e2');

  assert.equal('owns' in e1, true, '★核心：声明了 owns 的任务必须**真的**带该键（B-8 的原缺陷就在这里）');
  assert.deepEqual(e1.owns, ['backend/tools/ci_lock.py', 'engine:lib/x.js']);
  // 对照组：`subtasks` 走同一条 return 白名单且早已落盘 ⇒ 它 true 才证明探针读得到落盘事实。
  assert.equal('subtasks' in e2, true, '对照组：subtasks 必须同样落盘（否则 owns 的 false 可能只是探针坏了）');
  // 零感知：没声明的任务上该键**不存在**（不是 null）。
  const p1 = flat.find((t) => t.id === 'p1');
  assert.equal('owns' in p1, false, '未声明 owns 的存量形态任务不得被写入该键');

  // 幂等：把落盘结果回灌（`batch_tasks_add` / `task_update` 的重归一化路径）。
  assert.deepEqual(normalizeOwns({ id: 'e1', owns: e1.owns }), e1.owns);
});

test('C437: 带 owns 的构造批不拒建批；把 owns 写成绝对路径则抛普通 Error 而非 GATE 码', () => {
  // AC-IG-20｜「拒建 → 拒派」是偏离登记 2：建批发生在规格存在之前，拒建结构上不可达。
  const okTasks = threeTierTasks(['e1']).map((t) => (t.id === 'e1' ? { ...t, owns: ['backend/tools/ci_lock.py'] } : t));
  assert.doesNotThrow(() => buildWavePlan({ batchId: 'owns-build-ok', tasks: okTasks }), '带 owns 的合法批必须能建');

  const badTasks = threeTierTasks(['e1']).map((t) => (t.id === 'e1' ? { ...t, owns: ['D:/abs/x.py'] } : t));
  let threw = null;
  try {
    buildWavePlan({ batchId: 'owns-build-bad', tasks: badTasks });
  }
  catch (err) {
    threw = err;
  }
  assert.ok(threw, '绝对路径的 owns 必须在建批期就被拒（fail-closed）');
  assert.equal(/^GATE_/.test(threw.message), false, `形态错误是普通 Error，不是门禁码：${threw.message}`);
});
