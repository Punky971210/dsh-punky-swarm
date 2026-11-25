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

// test/owns-dispatch-gate.test.js —— 批 `infra-guards` · lane `contract-tests`（C438–C452）
//
// 判据源：`plan/infra-speclang.yaml` 的 `api_specs[API-IG-OWNS-DISPATCH-GATE]`
//   ＋ `api_specs[API-IG-OWNS-TOOL]` ＋ `use_case_specs[UC-IG-OWNS-COVERAGE]` 的
//     BRANCH-OWNS-CLEAN / ORPHAN / WAIVED / UNRECORDED / STALE
//   ＋ AC-IG-13 / 14 / 15 / 16 / 17 / 21 / 27 / 28 / 31 / C-IG-21 / C-IG-23。
//
// ★ 口径订正（偏离登记 2，`decisions.md` §2）：任务包与摸底卡写「有孤儿**拒建批**」，
//   实际落点是**拒 exec 派发** —— 建批发生在规格存在之前，拒建结构上不可达。
//   故本文件 C437（另一个文件）断言「建批不拒」，C439 断言「派发被拒」。
//
// 反例如何能红（逐条可证伪，禁恒真）：
//   · 门写成「总是放行」⇒ C439 / C444 / C445 / C446 全红；
//   · 门写成「总是拒」⇒ C438 / C442 / C443 / C451 全红；
//   · 去掉判定树⓪（层谓词）⇒ C440 红（plan lane 会被 UNRECORDED 拦下，B-1 死锁复现）；
//   · 拒态顺手写状态（先置 running 再判）⇒ C448 四条全红；
//   · 把 `reportOnly` 计入 blocking ⇒ C438 / C451 红；
//   · 陈旧台账并进 `GATE_OWNS_UNRECORDED` 或混报 `GATE_OWNS_ORPHAN` ⇒ C446 红；
//   · `dryRun` 真写盘 ⇒ C450 的批文件 sha256 前后不等 ⇒ 红。
//
// 纪律：事实源一律读 `store.readBatch`（批次 JSON）；**不写条数统计型断言** ——
//   出现的计数都绑定具体承诺（「恰一条 blocked 事件」「problems 逐条 == blocking 逐条」）。
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { createGates } from '../lib/state/gates.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { scanOwnsCoverage } from '../lib/state/owns-coverage.js';
import { OWNS_REPAIR_ACTIONS } from '../lib/state/gates/owns.js';
import { threeTierTasks, seedArtifacts, assessC, tempRoot } from './helpers/gate-fixture.mjs';

const SID = 'sess-owns-gate';
const EXEC = { agent: { session: { id: SID } } };
const SHA_A = '1'.repeat(64);
const SHA_B = '2'.repeat(64);
const EVT_BLOCKED = 'gate.owns.blocked';
const EVT_DISPATCH = 'member.dispatch';
const CODE_ORPHAN = 'GATE_OWNS_ORPHAN';
const CODE_UNRECORDED = 'GATE_OWNS_UNRECORDED';
const CODE_STALE = 'GATE_OWNS_STALE_SOURCE';
const EXEC_PATH = 'backend/tools/ci_lock.py';
const ENGINE_PATH = 'engine:lib/state/gates/owns.js';

/** 工具面 ctx 桩：`subagents.start` 计数用于断言「拒态没拉起 worker」。 */
function mkCtx(onStart) {
  return {
    tools: { register: () => {}, guard: () => () => {} },
    logger: { warn: () => {}, info: () => {}, error: () => {} },
    subagents: {
      start: async () => {
        onStart?.();
        return { id: 'worker-stub', result: Promise.resolve({ output: [], stopReason: 'completed' }) };
      },
    },
  };
}

/** 建批 + 落产物 + 可选成员态（`member_set_status` 要求 C 档评估前置 ⇒ 必须先 `assessC`）。 */
function seed(root, batchId, tasks) {
  const store = createStore(root);
  assessC(store, SID, { rationale: 'fixture：守卫门用例的建批前置评估（三层 DAG 多依赖 ⇒ C 档）' });
  store.createBatch(SID, { batchId, wavePlan: buildWavePlan({ batchId, tasks }), phase: 'running' });
  seedArtifacts(root, SID, batchId, tasks.filter((t) => t.layer === 'exec').map((t) => t.id));
  return store;
}

function tasksWith(owns, { extraTasks = [] } = {}) {
  return [...threeTierTasks(['e1']).map((t) => (t.id === 'e1' ? { ...t, owns } : t)), ...extraTasks];
}

function toolset(store, root, onStart) {
  const { tools } = createTools(mkCtx(onStart), { store, root, config: { dispatch: { provider: 'spawn' } } });
  return Object.fromEntries(tools.map((t) => [t.name, t]));
}

const flatOf = (batch) => (batch.wavePlan ?? []).flatMap((w) => w.tasks ?? []);
const eventsOf = (batch, type) => (batch.events ?? []).filter((e) => e.type === type);
const batchFile = (root, batchId) => path.join(root, 'sessions', SID, 'batches', `${batchId}.json`);
const sha256Of = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// ── A. 纯判定面（门不写、不读、不改 batch） ──────────────────────────────────────────────────────
test('C438: 零孤儿 ⇒ ok:true / enabled:true / code:null，且门是**纯判定**（batch 对象逐字不变）', () => {
  // AC-IG-12 + C-IG-22｜两条一起断言：「放行」与「放行时什么都没动」。
  const root = tempRoot('punky-owns-gate-clean-');
  const store = seed(root, 'ownsclean', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownsclean');
  const snapshot = JSON.parse(JSON.stringify(batch));
  batch.owns = {
    source: { specPath: null, sha256: SHA_A }, requiredCreated: [EXEC_PATH],
    waivedCreated: [], reportOnlyModified: ['backend/tools/unrelated.py'], noRequirementReason: null,
  };
  const frozen = JSON.parse(JSON.stringify(batch));

  const verdict = createGates(root).checkOwnsDispatchGate(SID, 'ownsclean', batch, 'e1', SHA_A);

  assert.equal(verdict.ok, true);
  assert.equal(verdict.enabled, true);
  assert.equal(verdict.code, null);
  assert.deepEqual(verdict.problems, []);
  // reportOnly 只报不拦：它在返回体里可见，但 blocking 不因此非空（放行的前提）。
  assert.deepEqual(verdict.reportOnly, ['backend/tools/unrelated.py']);
  assert.equal(verdict.stats.blocking, 0);
  // 纯判定：门不读文件、不写状态、不发事件 ⇒ batch 深比较逐字相等。
  assert.deepEqual(batch, frozen, '门不得改动 batch 对象（C-IG-22）');
  assert.deepEqual(store.readBatch(SID, 'ownsclean').events, snapshot.events, '门不得发事件');
});

test('C439: 有孤儿 ⇒ GATE_OWNS_ORPHAN，problems 逐条列出路径并给出两条修复动作', () => {
  // AC-IG-13｜条数断言在这里是**绑定语义**的：problems 未认领条数 + 修复动作条数。
  const root = tempRoot('punky-owns-gate-orphan-');
  const store = seed(root, 'ownsorphan', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownsorphan');
  batch.owns = {
    source: { specPath: null, sha256: SHA_A }, requiredCreated: [EXEC_PATH, ENGINE_PATH],
    waivedCreated: [], reportOnlyModified: [], noRequirementReason: null,
  };

  const verdict = createGates(root).checkOwnsDispatchGate(SID, 'ownsorphan', batch, 'e1', SHA_A);

  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, CODE_ORPHAN);
  assert.ok(verdict.problems.some((p) => p.includes(ENGINE_PATH)), '未认领路径必须逐条出现在 problems 里');
  // 「逐条不汇总」的机核口径：把 problems 里的未认领行剥出来，必须**逐条等于** blocking。
  const expectedBlocking = scanOwnsCoverage({
    tasks: flatOf(batch), ledger: batch.owns, currentSpecSha: SHA_A,
  }).blocking;
  const orphanLines = verdict.problems
    .filter((p) => p.endsWith('（无 lane 认领）'))
    .map((p) => p.slice(0, -'（无 lane 认领）'.length));
  assert.deepEqual(orphanLines, expectedBlocking, 'problems 的未认领条目必须与 blocking 逐条相等（禁止汇总成 N 条）');
  assert.equal(
    verdict.problems.length,
    orphanLines.length + OWNS_REPAIR_ACTIONS.length,
    'problems = 未认领逐条 + 两条修复动作（不得多也不得少）',
  );
  // 两条修复动作同源引用（门与工具面禁各写一份）。
  for (const action of OWNS_REPAIR_ACTIONS) {
    assert.ok(verdict.problems.some((p) => p.includes(action)), `problems 缺修复动作：${action}`);
  }
  assert.ok(verdict.problems.some((p) => p.includes('batch_tasks_add')));
  assert.ok(verdict.problems.some((p) => p.includes('created_waivers')));
  assert.equal(verdict.reportOnly.length, 0);
});

test('C440: 层谓词两侧同时成立——同一批里 plan lane 放行、exec lane 被拒', () => {
  // AC-IG-27 的核心：只测「exec 被拒」或只测「plan 放行」都不算（B-1 死锁的解法就在这条）。
  const root = tempRoot('punky-owns-gate-layer-');
  const store = seed(root, 'ownslayer', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownslayer');
  batch.owns = {
    source: { specPath: null, sha256: SHA_A }, requiredCreated: [EXEC_PATH, ENGINE_PATH],
    waivedCreated: [], reportOnlyModified: [], noRequirementReason: null,
  };
  const gates = createGates(root);
  const before = JSON.parse(JSON.stringify(batch));

  const planVerdict = gates.checkOwnsDispatchGate(SID, 'ownslayer', batch, 'p1', SHA_A);
  const execVerdict = gates.checkOwnsDispatchGate(SID, 'ownslayer', batch, 'e1', SHA_A);

  // 侧一：plan lane 零感知（不拿任何 GATE_OWNS_*）。
  assert.equal(planVerdict.ok, true, 'plan 层 lane 不得被拒');
  assert.equal(planVerdict.enabled, false);
  assert.equal(planVerdict.code, null);
  // 侧二：同一批的 exec lane 照台账现算 ⇒ 被拒（批级 enabled=true，门确实在工作）。
  assert.equal(execVerdict.ok, false);
  assert.equal(execVerdict.code, CODE_ORPHAN);
  // 两次调用都不动 batch。
  assert.deepEqual(batch, before);
});

test('C441: 层谓词对照组——把那条 plan lane 的 layer 改成 exec，同一构造立刻被拒', () => {
  // AC-IG-27③｜没有这个对照，「plan 放行」可能只是「门坏了」。
  const root = tempRoot('punky-owns-gate-layer-ctl-');
  const store = seed(root, 'ownsctl', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownsctl');
  batch.owns = {
    source: { specPath: null, sha256: SHA_A }, requiredCreated: [EXEC_PATH, ENGINE_PATH],
    waivedCreated: [], reportOnlyModified: [], noRequirementReason: null,
  };
  const gates = createGates(root);

  const asPlan = gates.checkOwnsDispatchGate(SID, 'ownsctl', batch, 'p1', SHA_A);
  assert.equal(asPlan.ok, true, '前提：layer=plan 时放行');

  // 只改一个变量（p1 的 layer），其余逐字不动。
  const mutated = JSON.parse(JSON.stringify(batch));
  for (const wave of mutated.wavePlan) {
    for (const task of wave.tasks ?? []) if (task.id === 'p1') task.layer = 'exec';
  }
  const asExec = gates.checkOwnsDispatchGate(SID, 'ownsctl', mutated, 'p1', SHA_A);

  assert.equal(asExec.ok, false, '★对照组：同一 lane 变成 exec 层后必须进门判定');
  assert.ok(String(asExec.code).startsWith('GATE_OWNS_'), `应拿 GATE_OWNS_* 码，实际 ${asExec.code}`);
});

test('C442: 存量形态零感知——无 owns 声明、无台账 ⇒ ok:true / enabled:false / code:null（零事件零写入）', () => {
  // AC-IG-17 的构造面｜判别力：把「enabled」写成恒 true，本用例即红（存量批会被误拦）。
  const root = tempRoot('punky-owns-gate-legacy-');
  const store = seed(root, 'ownslegacy', threeTierTasks(['e1']));
  const batch = store.readBatch(SID, 'ownslegacy');
  assert.equal('owns' in batch, false, '前提：构造批没有台账');

  const verdict = createGates(root).checkOwnsDispatchGate(SID, 'ownslegacy', batch, 'e1', null);
  assert.equal(verdict.ok, true);
  assert.equal(verdict.enabled, false);
  assert.equal(verdict.code, null);
  assert.deepEqual(verdict.problems, []);
  assert.deepEqual(verdict.reportOnly, []);
  assert.equal(verdict.staleSource, false);
  // 门不产事件：调用前后事件序列逐字相等。
  assert.deepEqual(store.readBatch(SID, 'ownslegacy').events, batch.events);
});

test('C443: 真实存量三批回归（p-b / p-c / p-d）：owns_decl=0、无台账、门 enabled:false', (t) => {
  // AC-IG-17 的真实数据面。批文件在**宿主用户目录**里（不是仓库资产）⇒ 找不到就跳过，
  // 不伪造：这条的价值恰恰是「真实那三批确实没声明」，用构造批替代会退回 C442。
  const base = path.join(os.homedir(), '.dsh', 'punky-preset', 'sessions');
  const wanted = ['p-b-commission', 'p-c-trade', 'p-d-payment'];
  const files = [];
  if (fs.existsSync(base)) {
    for (const dir of fs.readdirSync(base)) {
      const batchDir = path.join(base, dir, 'batches');
      if (!fs.existsSync(batchDir)) continue;
      for (const name of wanted) {
        const file = path.join(batchDir, `${name}.json`);
        if (fs.existsSync(file)) files.push(file);
      }
    }
  }
  if (files.length === 0) {
    t.skip('宿主用户目录下找不到 p-b/p-c/p-d 三批 ⇒ 本用例的前提不成立（不伪造读数）');
    return;
  }

  const root = tempRoot('punky-owns-gate-real-');
  const gates = createGates(root);
  for (const file of files) {
    const batch = JSON.parse(fs.readFileSync(file, 'utf8'));
    const flat = flatOf(batch);
    const declared = flat.filter((tk) => Array.isArray(tk.owns) && tk.owns.length > 0);
    assert.equal(declared.length, 0, `${batch.batchId}：存量批不得有 owns[] 声明`);
    assert.equal('owns' in batch, false, `${batch.batchId}：存量批不得有 batch.owns 台账`);

    const execLane = flat.find((tk) => tk.layer === 'exec');
    if (!execLane) continue; // 纯 plan 批不在本条判据面内
    const verdict = gates.checkOwnsDispatchGate(batch.sessionId, batch.batchId, batch, execLane.id, null);
    assert.equal(verdict.ok, true, `${batch.batchId}：存量批必须放行`);
    assert.equal(verdict.enabled, false, `${batch.batchId}：存量批必须零感知（enabled:false）`);
    assert.equal(verdict.code, null);
  }
});

// ── B. 三个拒态分支（unrecorded / stale / orphan）互不混报 ─────────────────────────────────────────
test('C444: 有 owns 声明但无台账 ⇒ GATE_OWNS_UNRECORDED（防「声明了但忘了算」）', () => {
  // AC-IG-16 分支一∣修复动作只有一条（跑 owns_coverage 落账）。
  const root = tempRoot('punky-owns-gate-unrec-');
  const store = seed(root, 'ownsunrec', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownsunrec');
  assert.equal('owns' in batch, false);

  const verdict = createGates(root).checkOwnsDispatchGate(SID, 'ownsunrec', batch, 'e1', null);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, CODE_UNRECORDED);
  assert.ok(verdict.problems.some((p) => p.includes('owns_coverage')), '修复动作必须点名 owns_coverage');
  assert.notEqual(verdict.code, CODE_ORPHAN, '不得混报孤儿码（修复动作不同）');
});

test('C445: 台账 requiredCreated 为空且无 noRequirementReason ⇒ GATE_OWNS_UNRECORDED（空集无由）', () => {
  // AC-IG-16 分支二 + F-6：**工具侧对该形态是拒写** ⇒ 只能手工构造批对象。
  const root = tempRoot('punky-owns-gate-empty-');
  const store = seed(root, 'ownsempty', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownsempty');
  batch.owns = {
    source: { specPath: null, sha256: SHA_A }, requiredCreated: [],
    waivedCreated: [], reportOnlyModified: [], noRequirementReason: null,
  };

  const verdict = createGates(root).checkOwnsDispatchGate(SID, 'ownsempty', batch, 'e1', SHA_A);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, CODE_UNRECORDED);
  assert.ok(verdict.problems.some((p) => p.includes('noRequirementReason')), '必须点名缺的理由字段');

  // 对照组：补上理由 ⇒ 空集是「本批无要求」，放行而不是拒。
  const waived = { ...batch, owns: { ...batch.owns, noRequirementReason: '本批无新建文件（纯改动）' } };
  const okVerdict = createGates(root).checkOwnsDispatchGate(SID, 'ownsempty', waived, 'e1', SHA_A);
  assert.equal(okVerdict.ok, true, '有 noRequirementReason 的空集必须放行');
  assert.equal(okVerdict.code, null);
});

test('C446: 陈旧台账 ⇒ GATE_OWNS_STALE_SOURCE（独立码、不得混报 ORPHAN；sha 相等/null 都不判陈旧）', () => {
  // AC-IG-28∣三条正向 + 两条反向，缺一条就可能把「规格改过」读成「有人没写」。
  const root = tempRoot('punky-owns-gate-stale-');
  const store = seed(root, 'ownsstale', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownsstale');
  batch.owns = {
    source: { specPath: 'plan/infra-speclang.yaml', sha256: SHA_A }, requiredCreated: [EXEC_PATH, ENGINE_PATH],
    waivedCreated: [], reportOnlyModified: [], noRequirementReason: null,
  };
  const gates = createGates(root);

  const stale = gates.checkOwnsDispatchGate(SID, 'ownsstale', batch, 'e1', SHA_B);
  assert.equal(stale.ok, false);
  assert.equal(stale.code, CODE_STALE, '规格改过而未重落账必须给独立码');
  assert.equal(stale.staleSource, true);
  assert.notEqual(stale.code, CODE_ORPHAN, '★陈旧态不得混报孤儿（旧台账的 blocking 不可作判据）');
  assert.notEqual(stale.code, CODE_UNRECORDED, '陈旧与「未落账」修复动作不同，不得合并');

  // 反向一：sha 相等 ⇒ 不判陈旧（会走 ⑤ 孤儿判定 —— 证明该码只由差异触发）。
  const same = gates.checkOwnsDispatchGate(SID, 'ownsstale', batch, 'e1', SHA_A);
  assert.notEqual(same.code, CODE_STALE);

  // 反向二：currentSpecSha = null（调用方读不到规格）⇒ 不判陈旧，按原判定树走。
  const noSha = gates.checkOwnsDispatchGate(SID, 'ownsstale', batch, 'e1', null);
  assert.notEqual(noSha.code, CODE_STALE);
  assert.equal(noSha.staleSource, false);
});

test('C447: 门不读文件——specPath 指向不存在的文件时，同参数仍能完成判定', () => {
  // C-IG-22：陈旧比对由**调用方**把 sha 传进来；门里读文件会让它不可单测。
  const root = tempRoot('punky-owns-gate-nofs-');
  const store = seed(root, 'ownsnofs', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownsnofs');
  batch.owns = {
    source: { specPath: 'plan/definitely-missing-spec.yaml', sha256: SHA_A },
    requiredCreated: [EXEC_PATH], waivedCreated: [], reportOnlyModified: [], noRequirementReason: null,
  };
  const verdict = createGates(root).checkOwnsDispatchGate(SID, 'ownsnofs', batch, 'e1', SHA_A);
  assert.equal(verdict.ok, true, 'specPath 不存在不得影响判定（门不读文件）');
  assert.equal(verdict.code, null);
});

// ── C. 链路面：拒态零写入 / 补 lane 后重试 / 写面工具 ────────────────────────────────────────────
test('C448: 拒态零写入四条——lane 仍 pending、phase 不变、无 member.dispatch、恰一条 blocked 事件', async () => {
  // AC-IG-21 / C-IG-21｜「拒了但 worker 已经拉起来」是最坏形态，故连 subagents.start 也计入。
  const root = tempRoot('punky-owns-gate-zerowrite-');
  const store = seed(root, 'ownszw', tasksWith([EXEC_PATH]));
  let starts = 0;
  const by = toolset(store, root, () => { starts += 1; });
  await by.owns_coverage.execute(
    { batchId: 'ownszw', requiredCreated: [EXEC_PATH, ENGINE_PATH], currentSpecSha: SHA_A },
    EXEC,
  );

  const before = store.readBatch(SID, 'ownszw');
  const lanesBefore = JSON.parse(JSON.stringify(before.lanes));
  const phaseBefore = before.phase;
  const startsBefore = starts;

  let thrown = null;
  try {
    await by.member_set_status.execute({ batchId: 'ownszw', lane: 'e1', status: 'running' }, EXEC);
  }
  catch (err) {
    thrown = err;
  }
  const after = store.readBatch(SID, 'ownszw');

  assert.ok(thrown, '有孤儿时派发必须抛');
  assert.ok(String(thrown.message).startsWith(CODE_ORPHAN), `消息应以码开头：${thrown.message}`);
  assert.ok(String(thrown.message).includes(ENGINE_PATH), '消息必须含未认领路径字面量');

  // ① lane 仍 pending（未被改成 running）
  assert.equal(after.lanes.e1, 'pending', '★拒态不得把 lane 置 running');
  assert.deepEqual(after.lanes, lanesBefore, '其余 lane 态也不得变动');
  // ② 批相位不变
  assert.equal(after.phase, phaseBefore, '★拒态不得改批相位');
  // ③ 无 member.dispatch
  assert.equal(eventsOf(after, EVT_DISPATCH).length, 0, '★拒态不得落 member.dispatch');
  // ④ 恰一条 gate.owns.blocked，且载荷带码
  const blocked = eventsOf(after, EVT_BLOCKED);
  assert.equal(blocked.length, 1, '★拒态恰一条 gate.owns.blocked（不得重复落）');
  assert.equal(blocked[0].code, CODE_ORPHAN);
  assert.ok(Array.isArray(blocked[0].problems) && blocked[0].problems.length > 0, '事件载荷须带 problems');
  // 附加：worker 未被拉起（最坏形态的机核）
  assert.equal(starts, startsBefore, '★拒态不得拉起 worker（subagents.start 零调用）');
});

test('C449: 补一条带 owns 的 exec lane 后，同一迁移成功（拒因是覆盖缺口而非其它）', async () => {
  // AC-IG-13 对照组 + BRANCH-OWNS-ORPHAN 的 post_condition「补 lane 后同一判据不变」。
  const root = tempRoot('punky-owns-gate-retry-');
  const store = seed(root, 'ownsretry', tasksWith([EXEC_PATH]));
  const by = toolset(store, root);
  await by.owns_coverage.execute(
    { batchId: 'ownsretry', requiredCreated: [EXEC_PATH, ENGINE_PATH], currentSpecSha: SHA_A },
    EXEC,
  );

  await assert.rejects(
    () => by.member_set_status.execute({ batchId: 'ownsretry', lane: 'e1', status: 'running' }, EXEC),
    (err) => String(err.message).startsWith(CODE_ORPHAN),
    '前提：先被孤儿码拒',
  );

  // 补一条认领该路径的 exec lane（`owns` 只能在任务出生时声明 ⇒ 必须走 batch_tasks_add）。
  await by.batch_tasks_add.execute({
    batchId: 'ownsretry',
    reason: 'contract-tests：补认领 engine:lib/state/gates/owns.js',
    tasks: [{
      id: 'e2', layer: 'exec', cmd: 'run', deps: ['p1'],
      consume: ['plan/spec.md'], outputs: ['exec/e2.md'], owns: [ENGINE_PATH],
    }],
  }, EXEC);
  seedArtifacts(root, SID, 'ownsretry', ['e2']);

  const added = store.readBatch(SID, 'ownsretry');
  const e2 = flatOf(added).find((tk) => tk.id === 'e2');
  assert.deepEqual(e2?.owns, [ENGINE_PATH], '新 lane 的 owns 必须真落盘（否则补认领是假的）');

  await by.member_set_status.execute({ batchId: 'ownsretry', lane: 'e1', status: 'running' }, EXEC);
  const after = store.readBatch(SID, 'ownsretry');
  assert.equal(after.lanes.e1, 'running', '★补 lane 后同一迁移必须成功');
  assert.equal(eventsOf(after, EVT_BLOCKED).length, 1, '成功那次不得再落 blocked 事件');
});

test('C450: 落账幂等 + sha256 绑定；dryRun 零写入（批文件 sha256 前后相同）', async () => {
  // AC-IG-21｜三条：① 二次落账 requiredCreated 深等；② 规格改过 ⇒ staleSource:true；③ dryRun 零写入。
  const root = tempRoot('punky-owns-gate-ledger-');
  const store = seed(root, 'ownsledger', tasksWith([EXEC_PATH]));
  const by = toolset(store, root);
  const specFile = path.join(root, 'spec-for-sha.yaml');
  fs.mkdirSync(path.dirname(specFile), { recursive: true });
  fs.writeFileSync(specFile, 'impacted_files:\n  created: [backend/tools/ci_lock.py]\n', 'utf8');

  const first = await by.owns_coverage.execute(
    { batchId: 'ownsledger', requiredCreated: [EXEC_PATH], specPath: specFile }, EXEC,
  );
  assert.equal(first.mode, 'record');
  assert.equal(first.wrote, true);
  const expectedSha = crypto.createHash('sha256').update(fs.readFileSync(specFile)).digest('hex');
  const afterFirst = store.readBatch(SID, 'ownsledger');
  assert.equal(afterFirst.owns.source.sha256, expectedSha, '台账 sha256 必须等于 specPath 内容的 sha256');
  assert.equal(afterFirst.owns.source.sha256.length, 64);
  assert.deepEqual(afterFirst.owns.requiredCreated, [EXEC_PATH]);

  const second = await by.owns_coverage.execute(
    { batchId: 'ownsledger', requiredCreated: [EXEC_PATH], specPath: specFile }, EXEC,
  );
  const afterSecond = store.readBatch(SID, 'ownsledger');
  assert.deepEqual(afterSecond.owns.requiredCreated, afterFirst.owns.requiredCreated, '二次落账结果必须深度相等（幂等）');
  assert.equal(second.wrote, true);
  assert.equal(eventsOf(afterSecond, 'owns.recorded').length, 2, '两次落账各留一条 owns.recorded');

  // ② 规格改一个字节 ⇒ 只读扫描判陈旧（门拿到 currentSpecSha 时会拒）。
  fs.writeFileSync(specFile, 'impacted_files:\n  created: [backend/tools/ci_lock.py] \n', 'utf8');
  const newSha = crypto.createHash('sha256').update(fs.readFileSync(specFile)).digest('hex');
  assert.notEqual(newSha, expectedSha, '前提：改一个字节后 sha 必须变');
  const scan = await by.owns_coverage.execute({ batchId: 'ownsledger', currentSpecSha: newSha }, EXEC);
  assert.equal(scan.staleSource, true, '规格改过而未重落账 ⇒ 只读扫描必须报陈旧');

  // ③ dryRun 零写入：批文件 sha256 前后相同（比「返回值说没写」更硬）。
  const before = sha256Of(batchFile(root, 'ownsledger'));
  const eventsBefore = store.readBatch(SID, 'ownsledger').events.length;
  const dry = await by.owns_coverage.execute({ batchId: 'ownsledger', dryRun: true, currentSpecSha: expectedSha }, EXEC);
  assert.equal(dry.wrote, false);
  assert.equal(sha256Of(batchFile(root, 'ownsledger')), before, '★dryRun 后批文件必须一字节未变');
  assert.equal(store.readBatch(SID, 'ownsledger').events.length, eventsBefore, 'dryRun 不得落事件');
});

test('C451: 豁免口——waivedCreated 让 blocking 清空且 waived 留痕；死豁免必须被报出（门面）', () => {
  // BRANCH-OWNS-WAIVED｜两个方向：豁免能放行、豁免不能凭空吃掉一条路径。
  const root = tempRoot('punky-owns-gate-waive-');
  const store = seed(root, 'ownswaive', tasksWith([EXEC_PATH]));
  const batch = store.readBatch(SID, 'ownswaive');
  const gates = createGates(root);

  batch.owns = {
    source: { specPath: null, sha256: SHA_A }, requiredCreated: [EXEC_PATH, ENGINE_PATH],
    waivedCreated: [ENGINE_PATH], reportOnlyModified: [], noRequirementReason: null,
  };
  const waivedVerdict = gates.checkOwnsDispatchGate(SID, 'ownswaive', batch, 'e1', SHA_A);
  assert.equal(waivedVerdict.ok, true, '被豁免的路径不得进 blocking');
  assert.deepEqual(waivedVerdict.waived, [ENGINE_PATH], '豁免必须留痕（返回体带 waived）');
  assert.deepEqual(waivedVerdict.deadWaiver, []);

  // 死豁免：豁免一条既不在 required 也不在 modified 里的路径 ⇒ 必须报出来。
  const dead = { ...batch, owns: { ...batch.owns, waivedCreated: [ENGINE_PATH, 'ghost/nonexistent.py'] } };
  const deadVerdict = gates.checkOwnsDispatchGate(SID, 'ownswaive', dead, 'e1', SHA_A);
  assert.deepEqual(deadVerdict.deadWaiver, ['ghost/nonexistent.py'], '★死豁免必须被报出（不得静默）');
  assert.equal(deadVerdict.ok, true, '死豁免是留痕面，不阻断（误报率优先于召回率）');
});

test('C452: clearOwns 是唯一停用口——清后批对象无 owns 键且回 enabled:false；与 requiredCreated 互斥', async () => {
  // AC-IG-31｜原稿「不声明 owns 即停用」在台账已落盘时为假（enabled 是 or）⇒ 这条补的就是回退面。
  const root = tempRoot('punky-owns-gate-clear-');
  const store = seed(root, 'ownsclear', tasksWith([EXEC_PATH]));
  const by = toolset(store, root);
  await by.owns_coverage.execute(
    { batchId: 'ownsclear', requiredCreated: [EXEC_PATH], currentSpecSha: SHA_A }, EXEC,
  );
  assert.equal('owns' in store.readBatch(SID, 'ownsclear'), true, '前提：台账已落盘');

  // dryRun 时清除不生效。
  const fileBefore = sha256Of(batchFile(root, 'ownsclear'));
  await by.owns_coverage.execute({ batchId: 'ownsclear', clearOwns: true, dryRun: true }, EXEC);
  assert.equal('owns' in store.readBatch(SID, 'ownsclear'), true, 'dryRun 的 clearOwns 不得真删');
  assert.equal(sha256Of(batchFile(root, 'ownsclear')), fileBefore);

  const cleared = await by.owns_coverage.execute({ batchId: 'ownsclear', clearOwns: true, reason: 'contract-tests：停用' }, EXEC);
  assert.equal(cleared.mode, 'clear');
  assert.equal(cleared.wrote, true);
  const afterClear = store.readBatch(SID, 'ownsclear');
  assert.equal('owns' in afterClear, false, '★清除后批对象必须**不含** owns 键');
  // 批内仍有非空 owns[] ⇒ enabled 仍为 true（这正是「不声明即停用」为假的原因）。
  const verdict = createGates(root).checkOwnsDispatchGate(SID, 'ownsclear', afterClear, 'e1', null);
  assert.equal(verdict.code, CODE_UNRECORDED, '台账删了但 owns[] 还在 ⇒ 有声明无台账（不是停用）');

  // 互斥：clearOwns 与 requiredCreated 同传必须拒，且批文件不变。
  const fileNow = sha256Of(batchFile(root, 'ownsclear'));
  await assert.rejects(
    () => by.owns_coverage.execute({ batchId: 'ownsclear', clearOwns: true, requiredCreated: [EXEC_PATH] }, EXEC),
    /互斥/,
    '两种写面（停用 / 落账）同传必须拒',
  );
  assert.equal(sha256Of(batchFile(root, 'ownsclear')), fileNow, '被拒的写入不得改动批文件');
});
