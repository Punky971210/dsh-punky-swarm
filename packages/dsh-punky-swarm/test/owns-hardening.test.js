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

// test/owns-hardening.test.js —— 批 `infra-guards` 的 **Lead 硬化补件**（H-1 / H-2）
//
// 来源：提交前由 Leader 独立复算（非成员自述、非批内单测重跑）发现的两处缺口，两处都不是
//   「实现写错」，而是**判据面漏了一格**：
//   · H-1 `.` 段未归一 ⇒ 同一文件两种写法落在两个比对键上，守卫会**假报孤儿**（误拒方向，不是假绿）。
//     实测量（改前）：lane 声明 `./a/b.js`、台账写 `a/b.js` ⇒ `blocking:["a/b.js"]`、`covered:[]`。
//   · H-2 只给 `currentSpecSha` 落账（台账 `source.specPath = null`）⇒ 派发门的「台账陈旧」判据
//     永久失效，且原先是**静默**的。修复取向刻意为「不改落账契约、只让失效可见」——
//     `currentSpecSha` 仍是合法入参（批内 C450/C452 都这么用），只是返回体必须点名后果。
//
// 反例如何能红（逐条可证伪，禁恒真）：
//   · 把 `canonicalOf` 的 `.` 段剔除删掉 ⇒ H-1 正向三条全红（回到假孤儿）；
//   · 剔除写成「连 `..` 也剔」⇒ H-1 负向对照②红（词法 fail-closed 被放宽）；
//   · 剔除写成「连前缀/大小写一起归一」⇒ H-1 负向对照③红（`engine:` 与裸路径混同）；
//   · 删掉 `staleInertWarning` ⇒ H-2 的 match 两条红；
//   · 把告警做成恒真（无条件拼进 note）⇒ H-2 的两条 doesNotMatch 对照组红（告警变噪声）。
//
// 纪律：不写条数统计型断言；事实源一律读 `store.readBatch`（批次 JSON）。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { normalizeOwnsPath, scanOwnsCoverage } from '../lib/state/owns-coverage.js';
import { threeTierTasks, seedArtifacts, assessC, tempRoot } from './helpers/gate-fixture.mjs';

const SID = 'sess-owns-hardening';
const EXEC = { agent: { session: { id: SID } } };
const SHA_A = '1'.repeat(64);
const OWNED = 'backend/tools/ci_lock.py';

/** 最小台账（`OwnsLedger` 形态，缺省字段补齐）。 */
function ledgerOf(overrides = {}) {
  return {
    source: { specPath: 'plan/infra-speclang.yaml', sha256: SHA_A, recordedAt: '2026-11-25T00:00:00.000Z', recordedBy: 'tester' },
    requiredCreated: [OWNED],
    waivedCreated: [],
    reportOnlyModified: [],
    noRequirementReason: null,
    ...overrides,
  };
}

function scanWith(declared, ledger = ledgerOf()) {
  return scanOwnsCoverage({ tasks: [{ id: 'e1', layer: 'exec', owns: [declared] }], ledger, currentSpecSha: null });
}

// ── H-1 同一文件两种写法必须落在同一个比对键上 ──────────────────────────────────
test('H-1: `.` 段不改变所指文件——`./a` / `a/./b` 与裸路径等价（防假孤儿误拒），且不放宽其它 fail-closed 面', () => {
  // 正向：三种等价写法都必须算「已覆盖」（改前 `./` 那两种判孤儿）。
  for (const declared of ['./' + OWNED, OWNED.replace('/', '/./'), OWNED]) {
    const rep = scanWith(declared);
    assert.deepEqual(rep.blocking, [], `声明 ${declared} 时不得判孤儿（. 段不改变所指文件）`);
    assert.deepEqual(rep.covered, [OWNED], `声明 ${declared} 时必须计入 covered`);
  }
  // `engine:` 前缀内的 `.` 段同样归一。
  const engineDecl = 'engine:./lib/state/owns.js';
  const engineRep = scanOwnsCoverage({
    tasks: [{ id: 'e1', layer: 'exec', owns: [engineDecl] }],
    ledger: ledgerOf({ requiredCreated: ['engine:lib/state/owns.js'] }),
    currentSpecSha: null,
  });
  assert.deepEqual(engineRep.blocking, [], 'engine: 前缀内的 . 段也不得造成假孤儿');

  // 负向对照①：真正不同的路径仍判孤儿（归一化不能被写成「什么都算覆盖」）。
  assert.deepEqual(scanWith('backend/tools/other.py').blocking, [OWNED], '不同路径必须仍判孤儿');

  // 负向对照②：词法 fail-closed **未被这次归一放宽**。
  assert.throws(() => normalizeOwnsPath('../' + OWNED), /\.\./, '`..` 段仍须抛');
  assert.throws(() => normalizeOwnsPath('C:/abs.py'), /absolute/, '绝对路径仍须抛');
  assert.throws(() => normalizeOwnsPath('a\\b.py'), /separators/, '反斜杠仍须抛');

  // 负向对照③：双根语义不变——`engine:` 与裸路径**不得**混同（否则归属判错根）。
  assert.deepEqual(scanWith('engine:' + OWNED).blocking, [OWNED], 'engine: 前缀路径不得与裸仓相对路径等同');
});

// ── H-2 陈旧判据的失效面必须可见 ───────────────────────────────────────────────
function mkCtx() {
  return {
    tools: { register: () => {}, guard: () => () => {} },
    logger: { warn: () => {}, info: () => {}, error: () => {} },
    subagents: { start: async () => ({ id: 'worker-stub', result: Promise.resolve({ output: [], stopReason: 'completed' }) }) },
  };
}

function seedBatch(root, batchId, tasks) {
  const store = createStore(root);
  assessC(store, SID, { rationale: 'fixture：硬化补件的建批前置评估（三层 DAG 多依赖 ⇒ C 档）' });
  store.createBatch(SID, { batchId, wavePlan: buildWavePlan({ batchId, tasks }), phase: 'running' });
  seedArtifacts(root, SID, batchId, tasks.filter((t) => t.layer === 'exec').map((t) => t.id));
  return store;
}

test('H-2: 只给 currentSpecSha 落账 ⇒ 返回体点名「台账陈旧判据对本批不生效」（静默失效变可见）', async () => {
  const root = tempRoot('punky-owns-hardening-');
  const batchId = 'ownshard';
  const tasks = threeTierTasks(['e1']).map((t) => (t.id === 'e1' ? { ...t, owns: [OWNED] } : t));
  const store = seedBatch(root, batchId, tasks);
  const { tools } = createTools(mkCtx(), { store, root, config: { dispatch: { provider: 'spawn' } } });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

  // ① 只给 sha ⇒ 台账确实没有 specPath（前提），且返回体**必须**点名后果。
  const bare = await byName.owns_coverage.execute({ batchId, requiredCreated: [OWNED], currentSpecSha: SHA_A }, EXEC);
  assert.equal(bare.mode, 'record');
  assert.equal(store.readBatch(SID, batchId).owns.source.specPath, null, '前提：只给 sha ⇒ 台账无 source.specPath');
  assert.match(bare.note, /specPath/, '必须点名缺 specPath');
  assert.match(bare.note, /GATE_OWNS_STALE_SOURCE/, '必须点名失效的是哪条判据');
  assert.match(bare.note, /不会生效/, '必须明说「不生效」，不能只说「未带」');

  // ② 对照：带 specPath 落账 ⇒ 该告警**不得**出现（否则告警会退化成恒真噪声）。
  const specFile = path.join(root, 'spec-for-sha.yaml');
  fs.mkdirSync(path.dirname(specFile), { recursive: true });
  fs.writeFileSync(specFile, 'impacted_files:\n  created: [backend/tools/ci_lock.py]\n', 'utf8');
  const withPath = await byName.owns_coverage.execute({ batchId, requiredCreated: [OWNED], specPath: specFile }, EXEC);
  assert.equal(store.readBatch(SID, batchId).owns.source.specPath, specFile);
  assert.doesNotMatch(withPath.note, /不会生效/, '带 specPath 时不得再报失效（对照组）');

  // ③ 对照：只读扫描不带该告警（它是**落账**面的提示，不是扫描面的噪声）。
  const scan = await byName.owns_coverage.execute({ batchId }, EXEC);
  assert.equal(scan.mode, 'scan');
  assert.doesNotMatch(scan.note, /不会生效/, '扫描面不得带落账面告警（对照组）');
});
