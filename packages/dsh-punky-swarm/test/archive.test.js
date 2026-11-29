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

// Archive（done→archive）验收测试
// A1 自动归档 / A2 单向 / A3 幂等 / A4 失败不阻断 / A5 行为不变 / A6 v2 存量迁移
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/state/store.js';
import { createArchive } from '../lib/state/archive.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { migrateV2toV3, chainsDefaults } from '../lib/state/schema-v3.js';
import { threeTierTasks, seedArtifacts } from './helpers/gate-fixture.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-arc-'));
const store = createStore(root);
const SID = 's-arc';
const specOk = '# Spec\n## 概述\n- x\n## 问题\n- x\n## 方案\n- x\n## 需求\n- x\n## 验收标准\n- done\n## 约束\n- none\n';

function makePlan(batchId, tasks, opts = {}) {
  const plan = buildWavePlan({ batchId, tasks, team: 'punky-preset', ...opts });
  store.createBatch(SID, { batchId, wavePlan: plan });
  return plan;
}
function art(batchId, rel, content = 'x') {
  const abs = path.join(root, 'sessions', SID, 'artifacts', batchId, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return abs;
}
function set(session, batchId, lane, to, note) {
  try { return store.setMember(session, batchId, lane, to, note); }
  catch (e) { return e; }
}
function runLaneOrError(batchId, lane) {
  const r1 = set(SID, batchId, lane, 'running');
  if (r1 instanceof Error) return r1;
  const r2 = set(SID, batchId, lane, 'review');
  if (r2 instanceof Error) return r2;
  return set(SID, batchId, lane, 'merged', '夹具 runLaneOrError：running→review→merged 合法链（归档用例的全终态前置）');
}
// 【r2 同步 · B4】a1 的 `standalone: true`（旧口径：audit 无上游 ⇒ 自声明即放行）改为真 `consume`
//   （B5：audit 必须锚到 plan 判据来源）——否则 entry 门以 `GATE_STANDALONE_UNJUSTIFIED` 拒派。
function tasks3() {
  return [
    { id: 'p1', layer: 'plan', role: 'designer', produce: ['plan/spec.md'], cmd: 'spec' },
    { id: 'e1', layer: 'exec', role: 'coder', consume: ['plan/spec.md'], outputs: ['exec/e1/main.py'], cmd: 'code', deps: ['p1'] },
    { id: 'a1', layer: 'audit', role: 'reviewer', consume: ['plan/spec.md'], produce: ['audit/review.md'], cmd: 'review', deps: ['e1'] },
  ];
}
// 三层批次完整流转 → complete（plan/exec/audit 各 lane merged，产物齐备）
function completeThreeLayer(batchId) {
  makePlan(batchId, tasks3());
  store.setPhase(SID, batchId, 'running');
  art(batchId, 'plan/spec.md', specOk);
  runLaneOrError(batchId, 'p1');
  art(batchId, 'exec/e1/main.py', 'print(1)');
  runLaneOrError(batchId, 'e1');
  art(batchId, 'audit/review.md', 'ok');
  runLaneOrError(batchId, 'a1');
  return store.setPhase(SID, batchId, 'complete');
}

test('A1：complete 后自动归档——快照逐文件一致 + manifest 可查', () => {
  const b = completeThreeLayer('b-a1');
  assert.equal(b.phase, 'complete');
  const arcDir = path.join(root, 'sessions', SID, 'archive', 'b-a1');
  assert.equal(fs.existsSync(path.join(arcDir, 'manifest.json')), true);
  // 快照 = artifacts/<bid>/ 逐文件一致；原产物保留（只复制不移动）
  for (const rel of ['plan/spec.md', 'exec/e1/main.py', 'audit/review.md']) {
    const src = path.join(root, 'sessions', SID, 'artifacts', 'b-a1', rel);
    const dst = path.join(arcDir, rel);
    assert.equal(fs.existsSync(src), true, 'source removed: ' + rel);
    assert.equal(fs.readFileSync(dst, 'utf8'), fs.readFileSync(src, 'utf8'), 'snapshot mismatch: ' + rel);
  }
  const m = store.archive.readManifest(SID, 'b-a1');
  assert.ok(m, 'manifest missing');
  assert.equal(m.batchId, 'b-a1');
  assert.equal(m.sessionId, SID);
  assert.ok(m.archivedAt);
  assert.equal(m.schema, 3);
  assert.equal(m.phase, 'complete');
  assert.equal(m.wavePlan.waves, store.readBatch(SID, 'b-a1').wavePlan.length); // wave 摘要 = 建批 wavePlan 波数
  assert.equal(m.wavePlan.lanes, 3);
  assert.deepEqual(m.lanes, { p1: 'merged', e1: 'merged', a1: 'merged' }); // lanes 终态快照
  assert.equal(m.eventCount, b.events.length); // 归档前事件数快照
  const paths = m.artifacts.map((a) => a.path).sort();
  // 【形态④ 显式登记】归档快照 = `artifacts/<bid>/` 的**逐文件全集**；L9 收口清单
  //   `memory-stale-recommended.json` 按设计正文落**批次产物根**（L9 §4.3 / AC-17）⇒ 必然入集。
  //   ⚠ 仍为**精确 deepEqual**（不放松）：下一条新产物面若未在此登记，本断言照旧转红。
  assert.deepEqual(paths, ['audit/review.md', 'exec/e1/main.py', 'memory-stale-recommended.json', 'plan/spec.md'].sort());
  for (const a of m.artifacts) {
    assert.equal(typeof a.size, 'number');
    assert.match(a.sha256, /^[0-9a-f]{64}$/);
  }
});

test('A2：单向——archived:true + archive.done + 无 unarchive 入口 + complete 终态拒写', () => {
  const bb = store.readBatch(SID, 'b-a1');
  assert.equal(bb.archived, true);
  assert.ok(bb.events.some((e) => e.type === 'archive.done' && e.archivedAt));
  // 无反向 API/工具：导出面仅 archiveBatch/readManifest/listArchived（grep 级验证见修改说明）
  assert.equal('unarchiveBatch' in store.archive, false);
  const REQUIRED_ARCHIVE_FACE = ['archiveBatch', 'listArchived', 'readManifest'];
  const missingStoreArchive = REQUIRED_ARCHIVE_FACE.filter((n) => !(n in store.archive));
  assert.deepEqual(missingStoreArchive, [], 'store.archive 必须仍提供三件归档面：缺 ' + JSON.stringify(missingStoreArchive));
  const standalone = createArchive(root);
  const missingStandalone = REQUIRED_ARCHIVE_FACE.filter((n) => !(n in standalone));
  assert.deepEqual(missingStandalone, [], 'createArchive(...) 实例面必须仍提供三件归档面：缺 ' + JSON.stringify(missingStandalone));
  // 两实例面须同形（同源门面；e4 GAP-TT-E4-1 的处置：把「两处各核一遍」升级为派生对勘）
  assert.deepEqual(
    Object.keys(store.archive).sort(),
    Object.keys(standalone).sort(),
    'store.archive 与 createArchive(...) 两实例面必须同形（同源门面不得分叉）'
  );
  // complete 终态拒写（batch_phase/setMember 既有语义，三重锁定之一）
  assert.throws(() => store.setPhase(SID, 'b-a1', 'paused'));
  assert.throws(() => store.setPhase(SID, 'b-a1', 'complete'));
  assert.throws(() => store.setMember(SID, 'b-a1', 'p1', 'running'));
});

test('A3：幂等——重复归档 no-op（不重复复制、不覆盖 manifest、无第二 archive.done）', () => {
  const m1 = store.archive.readManifest(SID, 'b-a1');
  const evCount = store.readBatch(SID, 'b-a1').events.length;
  const doneBefore = store.readBatch(SID, 'b-a1').events.filter((e) => e.type === 'archive.done').length; // 时点基线（M-2 授权的采样行）
  const r = store.archive.archiveBatch(SID, 'b-a1');
  assert.deepEqual(r, m1); // no-op 返回既有记录
  const b2 = store.readBatch(SID, 'b-a1');
  assert.equal(b2.events.filter((e) => e.type === 'archive.done').length - doneBefore, 0, '第二次 archive 为 no-op ⇒ archive.done **增量为 0**（不写死总数）');
  assert.equal(b2.events.length, evCount);
  assert.deepEqual(store.archive.readManifest(SID, 'b-a1'), m1); // manifest 未被覆盖
});

test('A4：归档失败不阻断 complete——archive.failed + complete 已置位；补齐产物后重试成功', () => {
  // 【r2 同步 · B2/B3/A1/B1】旧 fixture 为「无 layer 的 generic 单 lane 批」：新语义下零执行零验收
  //   不得 complete（`GATE_COMPLETE_NO_TIER`）⇒ 改**合规三层批**；「无产物目录」这一构造改由
  //   「成员结算后移除整个批次产物根」达成（complete 门只读 wavePlan/成员态、不读产物目录
  //   ⇒ 「归档失败不阻断 complete」的原意完整保留）。
  const p = buildWavePlan({ batchId: 'b-fail', tasks: threeTierTasks(['t1']) });
  store.createBatch(SID, { batchId: 'b-fail', wavePlan: p });
  store.setPhase(SID, 'b-fail', 'running');
  seedArtifacts(root, SID, 'b-fail', ['t1']);
  for (const lane of ['p1', 't1', 'a1']) {
    const e = runLaneOrError('b-fail', lane);
    if (e instanceof Error) throw e;
  }
  // 【形态⑦ 副作用面 · 构造前提重建】原构造「删掉本批产物根」已被新增写点撤销：收口点 L9 会
  //   `fs.mkdirSync(path.dirname(manifestPath), { recursive: true })`（member-gates.js:278）**重建**该目录
  //   ⇒ 归档的 `existsSync(srcDir)`（archive.js:139）为真 ⇒ 归档不再失败 ⇒ 命题「归档失败不阻断 complete」
  //   **失去被检对象**（这不是期望集合没同步，只有换构造才能保住断言原文）。
  //   改为把产物根的**父目录**替换成普通文件：L9 的 recursive mkdir 报 ENOTDIR（被其 catch 吞，如实记
  //   `manifestError`，**不回滚相位**），而归档 `existsSync(srcDir)` 仍为 false ⇒ **归档照旧失败**。
  //   额外覆盖增益：本构造同时验到 L9 自身契约「清单落盘失败不回滚相位」。
  const artifactsParent = path.join(root, 'sessions', SID, 'artifacts');
  fs.rmSync(artifactsParent, { recursive: true, force: true });
  fs.writeFileSync(artifactsParent, 'blocked\n');
  const r = store.setPhase(SID, 'b-fail', 'complete');
  assert.equal(r.phase, 'complete'); // 不被阻断
  const bf = store.readBatch(SID, 'b-fail');
  assert.ok(bf.events.some((e) => e.type === 'archive.failed' && /artifacts dir missing/.test(e.reason)));
  assert.equal(store.archive.readManifest(SID, 'b-fail'), null);
  // 补齐产物后重试归档成功（恢复流程语义）：先把被占用的产物根父目录恢复成目录
  fs.rmSync(artifactsParent, { force: true });
  fs.mkdirSync(artifactsParent, { recursive: true });
  art('b-fail', 'explore/findings.txt', 'found');
  const ret = store.archive.archiveBatch(SID, 'b-fail');
  assert.ok(ret === null || !(ret.ok === false), 'retry archive failed: ' + JSON.stringify(ret));
  const m = store.archive.readManifest(SID, 'b-fail');
  assert.ok(m, 'retry manifest missing');
  assert.deepEqual(m.artifacts.map((a) => a.path), ['explore/findings.txt']);
  const bf2 = store.readBatch(SID, 'b-fail');
  assert.equal(bf2.archived, true);
  assert.ok(bf2.events.some((e) => e.type === 'archive.done'));
});

test('A5：行为不变——非 complete 不归档；新建批次 archived 缺省 false；迁移兜底', () => {
  const p = buildWavePlan({ batchId: 'b-nc', tasks: [{ id: 'x', cmd: 'x' }] });
  store.createBatch(SID, { batchId: 'b-nc', wavePlan: p });
  assert.equal(store.readBatch(SID, 'b-nc').archived, false); // v3 新建批次缺省 false
  store.setPhase(SID, 'b-nc', 'running');
  runLaneOrError('b-nc', 'x');
  // phase 仍 running → 不触发归档
  assert.equal(fs.existsSync(path.join(root, 'sessions', SID, 'archive', 'b-nc')), false);
  const bn = store.readBatch(SID, 'b-nc');
  assert.equal(bn.events.some((e) => e.type === 'archive.done' || e.type === 'archive.failed'), false);
  // 迁移兜底：无 archived 字段 → false；chains 兜底逻辑不动
  const migrated = migrateV2toV3({ schema: 2 });
  assert.equal(migrated.archived, false);
  assert.deepEqual(migrated.chains, chainsDefaults());
  assert.equal(store.archive.readManifest(SID, 'b-nc'), null); // 未归档批次 manifest 为 null
});

test('A6：v2 存量批次 complete → 迁移兜底（schema 升 3 + chains + archived:false）→ 正常归档', () => {
  const v2 = {
    schema: 2,
    sessionId: SID,
    batchId: 'b-v2',
    phase: 'running',
    concurrency: 5,
    team: 'generic',
    wavePlan: [{ wave: 1, tasks: [{ id: 'a1', layer: 'audit', produce: ['audit/review.md'], cmd: 'r', standalone: true }] }],
    lanes: { a1: 'merged' },
    events: [{ ts: '2026-01-01T00:00:00.000Z', type: 'batch.created', batchId: 'b-v2', sessionId: SID }],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  fs.writeFileSync(path.join(root, 'sessions', SID, 'batches', 'b-v2.json'), JSON.stringify(v2, null, 2));
  art('b-v2', 'audit/review.md', 'legacy-review');
  const r = store.setPhase(SID, 'b-v2', 'complete');
  assert.equal(r.phase, 'complete');
  const b2 = store.readBatch(SID, 'b-v2');
  assert.equal(b2.schema, 3); // 迁移落盘：schema 升 3
  assert.deepEqual(b2.chains, chainsDefaults()); // chains 兜底
  assert.equal(b2.archived, true); // archived 标记
  const m = store.archive.readManifest(SID, 'b-v2');
  assert.ok(m, 'v2 manifest missing');
  assert.equal(m.schema, 3);
  // 【形态④ 显式登记】同 A1：L9 收口清单落批次产物根 ⇒ 入归档快照全集（**仍为精确 deepEqual**）
  assert.deepEqual(m.artifacts.map((a) => a.path), ['audit/review.md', 'memory-stale-recommended.json']);
  assert.equal(fs.readFileSync(path.join(root, 'sessions', SID, 'archive', 'b-v2', 'audit', 'review.md'), 'utf8'), 'legacy-review');
});

test('listArchived：只列已归档批次（manifest 存在），稳定排序', () => {
  const ids = store.archive.listArchived(SID);
  assert.deepEqual(ids, ['b-a1', 'b-fail', 'b-v2']);
  assert.ok(!ids.includes('b-nc')); // 未归档批次不出现
});
