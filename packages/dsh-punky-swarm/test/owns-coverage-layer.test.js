/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

// test/owns-coverage-layer.test.js —— finding `R-1` 的回归面：`owns[]` 索引的**层维度**。
// ─────────────────────────────────────────────────────────────────────────────
// 缺陷（修前实测量）：`ownsOfTasks` 只判 `Array.isArray(t.owns)`、全函数无 `layer` 字样
//   ⇒ plan / audit 层（只读层、不产代码）写一句 `owns: ['backend/x.py']` 就能进索引
//   ⇒ exec 派发门把「有人声称写了它」读成「有 lane 认领」⇒ `blocking` 清空 ⇒ **门放行**。
// 判据（本文件的唯一主张）：**认领 ≠ 生产** —— 只有 `layer === 'exec'` 的 `owns[]` 参与覆盖判定。
//
// 逐条对照（每条都写「修前/修后」两个读数，禁恒真）：
//   · L-1 反例：`{e1,exec}` + `{p1,plan,owns:[X]}` + 台账 ⇒ 修前 `blocking:[]`（门放行）、
//     修后 `blocking:[X]` 且门 `GATE_OWNS_ORPHAN`；
//   · L-2 对照组：把**同一条** `owns[]` 挪到 exec 层 lane ⇒ 修后变回 `blocking:[]` / 门 `ok:true`
//     —— 证明 L-1 的红来自「层」而非路径、台账或索引本身；
//   · L-3 audit 层同款（层维度对本文件的两种只读层一致）；
//   · L-4 generic 批（`layer` 缺省 / `null`）**同样不收**（取舍已显式登记在 `ownsOfTasks` 注释里），
//     对照：同一任务改成 `layer:'exec'` 立刻被收 —— 证明「不收」是按层判的、不是索引整体失效；
//   · L-5 批级量 `enabled` **不随收窄**：plan 层认领 + 无台账 ⇒ 仍 `enabled:true` 且门报
//     `GATE_OWNS_UNRECORDED`（fail-closed：不静默退化成「批级零感知」）。
//
// 纪律：不写条数统计型断言（本文件全部是集合成员关系与码名相等）。

import test from 'node:test';
import assert from 'node:assert/strict';

import { ownsOfTasks, scanOwnsCoverage } from '../lib/state/owns-coverage.js';
import { buildOwns } from '../lib/state/gates/owns.js';

const SHA_A = 'a'.repeat(64);
const OWNED = 'backend/x.py';

/** 最小台账（`OwnsLedger` 形态；缺省字段补齐）。`requiredCreated` 恒为被测路径。 */
function ledgerOf(overrides = {}) {
  return {
    source: { specPath: 'plan/spec.yaml', sha256: SHA_A, recordedAt: '2026-11-27T00:00:00.000Z', recordedBy: 'tester' },
    requiredCreated: [OWNED],
    waivedCreated: [],
    reportOnlyModified: [],
    noRequirementReason: null,
    ...overrides,
  };
}

/** 批对象：`{owns: 台账, wavePlan: [[...tasks]]}`（门的入参形态）。 */
function batchOf(tasks, ledger = ledgerOf()) {
  return { batchId: 'b-owns-layer', owns: ledger, wavePlan: [{ tasks }] };
}

/** 走真门（`gates/owns.js` 的唯一入口），返回门结论。 */
function gateOf(tasks, ledger = ledgerOf(), lane = 'e1') {
  const { checkOwnsDispatchGate } = buildOwns();
  return checkOwnsDispatchGate('sess-owns-layer', 'b-owns-layer', batchOf(tasks, ledger), lane, null);
}

// ── L-1 核心反例：plan 层认领不放行 exec 门 ──────────────────────────────────────────────
test('L-1: plan 层一句 owns[] 不得使 exec 派发门放行（索引只收 layer==="exec"）', () => {
  const tasks = [
    { id: 'e1', layer: 'exec' },                       // exec lane 自己**没有**认领
    { id: 'p1', layer: 'plan', owns: [OWNED] },        // plan 层替它「认领」
  ];

  // 索引面：修前该 key 在索引里（`lanes:['p1']`），修后整条不进索引。
  const idx = ownsOfTasks(tasks);
  assert.equal(idx.has('repo:' + OWNED), false,
    '★核心：plan 层的 owns[] 不得进索引（修前在这里能读到 repo:' + OWNED + '）');
  assert.deepEqual([...idx.keys()], [], '本构造里没有任何 exec 层认领 ⇒ 索引必须为空');

  // 报告面：修前 `blocking:[]` / `covered:[OWNED]`（假绿），修后必报 blocking。
  const report = scanOwnsCoverage({ tasks, ledger: ledgerOf(), currentSpecSha: null });
  assert.deepEqual(report.blocking, [OWNED], 'plan 层认领后该路径仍必须报 blocking（无 lane 认领）');
  assert.deepEqual(report.covered, [], 'plan 层认领不得让路径进 covered');

  // 门面：修前 ok:true（放行 exec 派发），修后必拒。
  const gate = gateOf(tasks);
  assert.equal(gate.ok, false, '★门必须拒：plan 层认领不得让 exec 派发放行');
  assert.equal(gate.code, 'GATE_OWNS_ORPHAN', '拒码须为孤儿码（实得 ' + String(gate.code) + '）');
  assert.equal(gate.problems.some((p) => p.includes(OWNED)), true,
    'problems 须逐条点名未认领的路径：' + JSON.stringify(gate.problems));
});

// ── L-2 对照组：同一条 owns[] 挪到 exec 层 ⇒ 立刻视为认领 ─────────────────────────────────
test('L-2: 对照组——同一条 owns[] 挪到 exec 层 lane 上即被收（证明 L-1 的红来自层而非路径/台账）', () => {
  const tasks = [
    { id: 'e1', layer: 'exec', owns: [OWNED] },        // 唯一差异：认领方从 plan 换成 exec
    { id: 'p1', layer: 'plan' },
  ];

  const report = scanOwnsCoverage({ tasks, ledger: ledgerOf(), currentSpecSha: null });
  assert.deepEqual(report.blocking, [], 'exec 层认领 ⇒ 零孤儿');
  assert.deepEqual(report.covered, [OWNED], 'exec 层认领 ⇒ 该路径必须进 covered');

  const gate = gateOf(tasks);
  assert.equal(gate.ok, true, '对照组必须放行（若此处也红，说明 L-1 的红来自别处而非层）');
  assert.equal(gate.code, null);
});

// ── L-3 audit 层同款（层维度覆盖两种只读层）────────────────────────────────────────────
test('L-3: audit 层认领同样不进索引、不放行 exec 门', () => {
  const tasks = [
    { id: 'e1', layer: 'exec' },
    { id: 'a1', layer: 'audit', owns: [OWNED] },
  ];
  assert.equal(ownsOfTasks(tasks).has('repo:' + OWNED), false, 'audit 层的 owns[] 不得进索引');
  assert.deepEqual(scanOwnsCoverage({ tasks, ledger: ledgerOf(), currentSpecSha: null }).blocking, [OWNED]);
  assert.equal(gateOf(tasks).code, 'GATE_OWNS_ORPHAN', 'audit 层认领 ⇒ 门仍须拒（孤儿码）');
});

// ── L-4 generic 批（无 layer）的取舍：同样不收，且是「按层判」而非索引失效 ─────────────────
test('L-4: 无 layer 的 generic lane 同样不收；对照组改成 exec 立刻被收（取舍显式、非索引失效）', () => {
  // `wave-plan.js` 的 return 白名单恒写 `layer: t.layer ?? null` ⇒ 「无 layer」在持久化后是 null。
  for (const layer of [null, undefined]) {
    const tasks = [{ id: 'g1', layer, owns: [OWNED] }, { id: 'e1', layer: 'exec' }];
    assert.equal(ownsOfTasks(tasks).has('repo:' + OWNED), false,
      '无 layer ⇒ 无法证明是 exec 层 ⇒ fail-closed 不收（layer=' + JSON.stringify(layer ?? null) + '）');
    assert.deepEqual(scanOwnsCoverage({ tasks, ledger: ledgerOf(), currentSpecSha: null }).blocking, [OWNED],
      'generic lane 认领不得让覆盖判定通过（layer=' + JSON.stringify(layer ?? null) + '）');
  }

  // 对照组：同一任务只把 layer 写成 'exec' ⇒ 立刻进索引（证明上面两条是「按层筛」而不是索引恒空）。
  const fixed = [{ id: 'g1', layer: 'exec', owns: [OWNED] }, { id: 'e1', layer: 'exec' }];
  assert.equal(ownsOfTasks(fixed).has('repo:' + OWNED), true, '对照组：同路径 layer:exec ⇒ 必须进索引');
  assert.deepEqual(scanOwnsCoverage({ tasks: fixed, ledger: ledgerOf(), currentSpecSha: null }).blocking, []);
});

// ── L-5 批级量 enabled 不随收窄（fail-closed，不静默退化）──────────────────────────────
test('L-5: plan 层认领 + 无台账 ⇒ 批级 enabled 仍为 true 且门报 GATE_OWNS_UNRECORDED（不静默变成零感知）', () => {
  const tasks = [
    { id: 'e1', layer: 'exec' },
    { id: 'p1', layer: 'plan', owns: [OWNED] },
  ];
  const report = scanOwnsCoverage({ tasks, ledger: null, currentSpecSha: null });
  assert.equal(report.enabled, true, '任一任务声明非空 owns[] ⇒ 批级 enabled 必须为 true（与门侧同口径）');

  const gate = gateOf(tasks, null);
  assert.equal(gate.enabled, true, '门不得把「只有 plan 层认领」读成批级零感知');
  assert.equal(gate.code, 'GATE_OWNS_UNRECORDED', '声明了 owns 却无台账 ⇒ 落未落账码（实得 ' + String(gate.code) + '）');

  // 对照：真·零感知（既无 owns 也无台账）⇒ enabled:false、门放行（收窄不得污染该态）。
  const quiet = [{ id: 'e1', layer: 'exec' }, { id: 'p1', layer: 'plan' }];
  const quietGate = gateOf(quiet, null);
  assert.equal(quietGate.enabled, false, '无 owns 无台账 ⇒ 仍是零感知态');
  assert.equal(quietGate.ok, true);
});
