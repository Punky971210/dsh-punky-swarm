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

// Wave 2a · B-1 回归面：交接断言守卫（写侧 fail-closed）＋「同一输入两路径结论相反」对照。
// ─────────────────────────────────────────────────────────────────────────────
// 判据源：批次 `punky-wave2a-gate-guards-20261125` 的 plan 层 spec §验收标准 A（AC-B1-1..AC-B1-4）。
//
// 三条设计口径（本文件遵守，改动前先读）：
//   ① **禁数量断言**：断言写成「集合成员关系 / 单条码名相等」，不写「恰 N 条」这类规模统计。
//   ② 阈值不写字面量：一律经 `readCapability({}, 'injectBudget')` 取（唯一取值源 = 装配能力位）。
//      唯一例外是 AC 规定的**构造尺寸**（如 4000 B 的假断言），它是构造不是阈值。
//   ③ **拒 ≠ 截断**：读侧（handoff_view）超限切段放行、产 omissions、不 throw；写侧（handoff_submit）
//      拒并抛码。同一份超长断言下两侧结论相反，是本判据「不是既有预算路径换皮」的唯一证据。
//
// 复跑：`node --import ./test/helpers/isolated-home.preload.mjs --test test/handoff-assert-guard.test.js`

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  assertionVerdictOf,
  ASSERTION_VERDICT,
  HANDOFF_ASSERTION_WARN_CODE,
} from '../lib/tools/handoff-assert-guard.js';
import { readCapability, CAPABILITY_REGISTRY } from '../lib/assembly/schema.js';
import { HANDOFF_ASSERTION_STRICT_SINCE } from '../lib/state/constants.js';
import { createTools } from '../lib/tools/register.js';
import { createStore } from '../lib/state/store.js';
import { assessC } from './helpers/gate-fixture.mjs';
import { writeSyntheticTeam, threeTierSyntheticTeam } from './helpers/team-fixture.mjs';
import { clearRoleCache } from '../lib/assembly/flows.js';
import * as EVT from '../lib/state/event-types.js';

/** 阈值唯一取值源（装配能力位缺省值；不内联数值）。 */
const THRESHOLDS = readCapability({}, 'injectBudget');
/** 代码围栏标记（避免本文件自身出现三反引号而干扰阅读）。 */
const FENCE = String.fromCharCode(96).repeat(3);
/** AC-B1-1 的构造尺寸：> perItemBytes 且 < perBlockBytes/3 ⇒ 只命中长度判据、不命中正文判据。 */
const SPEC_ASSERTION_BYTES = 4000;

const codesOf = (verdict) => [...new Set(verdict.problems.map((p) => p.code))].sort();

// ═════════════════════════════════════════════════════════════════════════════
// A. 纯函数判定面（API-ASSERT-VERDICT）
// ═════════════════════════════════════════════════════════════════════════════

test('G-1 正例：合规断言 ⇒ ok:true / code:null / problems 空（零新增行为）', () => {
  const v = assertionVerdictOf(['下游可直接消费产物 exec/e1.md', 'B-1 判据两条各有一个反例'], THRESHOLDS);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.code, null, '合规断言不得带码：' + JSON.stringify(v));
  assert.deepEqual(v.problems, [], '合规断言不得产 problems');
});

test('G-2 长度判据：单条 UTF-8 字节 > perItemBytes ⇒ TOO_LONG', () => {
  const v = assertionVerdictOf(['A'.repeat(SPEC_ASSERTION_BYTES)], THRESHOLDS);
  assert.equal(v.ok, false);
  assert.equal(v.code, ASSERTION_VERDICT.TOO_LONG.code, '超长须取长度码（实得 ' + v.code + '）');
  assert.equal(codesOf(v).includes(ASSERTION_VERDICT.EMBEDDED_BODY.code), false,
    '该构造（< perBlockBytes/3）不得同时命中正文判据：' + JSON.stringify(v.problems));
  const p = v.problems[0];
  assert.equal(p.index, 0, 'problems 须带条目下标');
  assert.equal(p.bytes, SPEC_ASSERTION_BYTES, 'problems 须带实测字节数（改前无此读数）');
  assert.equal(typeof p.reason, 'string', 'problems 须带命中理由');
});

test('G-3 正文判据（围栏）：**短**断言含代码围栏 ⇒ EMBEDDED_BODY（不依赖长度判据）', () => {
  const short = 'x' + FENCE + 'y';
  assert.ok(Buffer.byteLength(short, 'utf8') < THRESHOLDS.perItemBytes, '构造前提：该断言短于单条上限');
  const v = assertionVerdictOf([short], THRESHOLDS);
  assert.equal(v.ok, false);
  assert.equal(v.code, ASSERTION_VERDICT.EMBEDDED_BODY.code,
    '短断言带围栏须取正文码（若取到长度码，说明两码被一个条件兜住 ⇒ 多码虚设）');
  assert.equal(codesOf(v).includes(ASSERTION_VERDICT.TOO_LONG.code), false, '该构造不得命中长度判据');
});

test('G-4 正文判据（换行）：换行个数达模块上限 ⇒ EMBEDDED_BODY', () => {
  const multiline = ['first line', 'second line', 'third line', 'fourth line'].join('\n');
  assert.ok(Buffer.byteLength(multiline, 'utf8') < THRESHOLDS.perItemBytes, '构造前提：短于单条上限');
  const v = assertionVerdictOf([multiline], THRESHOLDS);
  assert.equal(v.code, ASSERTION_VERDICT.EMBEDDED_BODY.code, '多行断言视为疑似搬正文：' + JSON.stringify(v.problems));
});

test('G-5 正文判据（块占比）：字节 > perBlockBytes/3 ⇒ EMBEDDED_BODY（抬高 perItemBytes 后可达）', () => {
  // 理由：缺省阈值下 perItemBytes < perBlockBytes/3 ⇒ 第三条子判据被长度判据遮蔽；抬高单条上限才可达。
  const raised = { ...THRESHOLDS, perItemBytes: THRESHOLDS.perItemBytes * 3 };
  const overShare = 'A'.repeat(Math.floor(THRESHOLDS.perBlockBytes / 3) + 1);
  assert.ok(Buffer.byteLength(overShare, 'utf8') <= raised.perItemBytes, '构造前提：未超抬高后的单条上限');
  const v = assertionVerdictOf([overShare], raised);
  assert.equal(v.code, ASSERTION_VERDICT.EMBEDDED_BODY.code, '超块占比须取正文码：' + JSON.stringify(v.problems));
  assert.equal(codesOf(v).includes(ASSERTION_VERDICT.TOO_LONG.code), false, '该构造不得命中长度判据');
});

test('G-6 多码并存：code 按固定优先序取 TOO_LONG，problems 仍逐条留全', () => {
  // 构造：既超 perItemBytes、又超 perBlockBytes/3 ⇒ 两条码同时命中。
  const both = 'A'.repeat(THRESHOLDS.perItemBytes + Math.floor(THRESHOLDS.perBlockBytes / 3) + 1);
  const v = assertionVerdictOf([both], THRESHOLDS);
  assert.equal(v.code, ASSERTION_VERDICT.TOO_LONG.code, '优先序：TOO_LONG 先于 EMBEDDED_BODY（读数确定）');
  assert.deepEqual(codesOf(v), [ASSERTION_VERDICT.TOO_LONG.code, ASSERTION_VERDICT.EMBEDDED_BODY.code].sort(),
    'problems 须逐条留全（两条码都在），不得只报首条：' + JSON.stringify(v.problems));
});

test('G-7 no-op：空数组 / 非数组 ⇒ 放行（不抢答「assertions 必填」既有判据）', () => {
  for (const input of [[], null, undefined, 'not-an-array']) {
    const v = assertionVerdictOf(input, THRESHOLDS);
    assert.equal(v.ok, true, '非数组/空数组须放行（实得 ' + JSON.stringify(input) + '）');
    assert.equal(v.code, null);
    assert.deepEqual(v.problems, []);
  }
});

test('G-8 阈值非法 ⇒ GATE_* 码（不静默放行；且不得再是裸 TypeError —— finding R-2 ② 的对外契约）', () => {
  for (const bad of [{}, { perItemBytes: 0, perBlockBytes: 12288 },
    { perItemBytes: 3072, perBlockBytes: Number.POSITIVE_INFINITY },
    { perItemBytes: '3072', perBlockBytes: 12288 }, null]) {
    assert.throws(() => assertionVerdictOf(['ok'], bad),
      (err) => /^GATE_/.test(String(err && err.message)) && !(err instanceof TypeError),
      '阈值非法须抛 GATE_* 码（修前是裸 TypeError；实得 ' + JSON.stringify(bad) + '）');
  }
});

test('G-9 确定性：同一输入两次调用结论逐字相同（无时间 / 无随机 / 无环境依赖）', () => {
  const input = ['A'.repeat(SPEC_ASSERTION_BYTES), 'x' + FENCE + 'y', '合规断言'];
  const a = assertionVerdictOf(input, THRESHOLDS);
  const b = assertionVerdictOf([...input], { ...THRESHOLDS });
  assert.deepEqual(a, b, '纯函数：同输入须恒返回同一结论');
  assert.equal(HANDOFF_ASSERTION_WARN_CODE.startsWith('WARN_'), true, '首期告警码须为 WARN_ 前缀（不进词表）');
});

// ═════════════════════════════════════════════════════════════════════════════
// B. 写侧接线面（API-HANDOFF-SUBMIT-GUARD）：拒 / 告警两态 + 读侧对照
// ═════════════════════════════════════════════════════════════════════════════

const SESSION = 'sess-assert-guard';
const SESS = { agent: { session: { id: SESSION } } };
const TEAM = 'assert-guard-team';

/** 三层 DAG（p1 → e1 → a1）：p1→e1 是交接提交的被检边。 */
function tasks() {
  return [
    { id: 'p1', layer: 'plan', role: 'designer', produce: ['plan/spec.md'], cmd: 'plan-it' },
    { id: 'e1', layer: 'exec', role: 'coder', consume: ['plan/spec.md'], outputs: ['exec/e1.md'], deps: ['p1'], cmd: 'build-it' },
    { id: 'a1', layer: 'audit', role: 'reviewer', consume: ['plan/spec.md', 'exec/e1.md'], produce: ['audit/a1.md'], deps: ['e1'], cmd: 'verify-it' },
  ];
}

function makeHarness() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-assert-guard-'));
  const teamsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-assert-guard-teams-'));
  // F2：合成团队资产（最小三层）⇒ 走单点写入，不手搓目录结构。
  writeSyntheticTeam(teamsRoot, TEAM, threeTierSyntheticTeam(TEAM));
  const store = createStore(root);
  const ctx = { tools: { register: () => {} }, logger: { info() {}, warn() {}, error() {} } };
  const { tools } = createTools(ctx, { store, root, config: {} });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  assessC(store, SESSION, { rationale: 'fixture：交接断言守卫用例的建批前置评估（三层 DAG 多依赖 ⇒ C 档）' });
  clearRoleCache();
  return { root, store, byName, teamsRoot };
}

const batchFileOf = (root, batchId) => path.join(root, 'sessions', SESSION, 'batches', batchId + '.json');
const eventsOf = (h, batchId) => (h.store.readBatch(SESSION, batchId)?.events ?? []);
const gapEventsOf = (h, batchId) => eventsOf(h, batchId).filter((e) => e.type === EVT.EVT_LANE_HANDOFF_GAP);

async function mkBatch(h, batchId) {
  await h.byName.wave_plan.execute({
    batchId, team: TEAM, teamsRoot: h.teamsRoot, tasks: tasks(), assembly: { auditLane: 'a1' },
  }, SESS);
  await h.byName.batch_phase.execute({ batchId, phase: 'running' }, SESS);
}

/** 人造批龄：把 `createdAt` 挪到切线另一侧（不依赖系统时钟，「早于/晚于切点」两分支才可判）。 */
function ageBatchTo(h, batchId, createdAt) {
  const f = batchFileOf(h.root, batchId);
  const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.createdAt = createdAt;
  fs.writeFileSync(f, JSON.stringify(b, null, 2), 'utf8');
}

/** 在批次产物根落一件产物（交接提交的在场判据面）。 */
function seedArtifact(h, batchId, rel, body = 'out') {
  const abs = path.join(h.root, 'sessions', SESSION, 'artifacts', batchId, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body, 'utf8');
}

const submit = (h, batchId, assertions) => h.byName.handoff_submit.execute({
  batchId, from: 'p1', to: 'e1', artifacts: ['exec/e1.md'], assertions,
}, SESS);

const edgeStatusOf = (h, batchId) => {
  const rec = (h.store.readBatch(SESSION, batchId)?.handoffs?.e1 ?? []).find((r) => r && r.from === 'p1');
  return rec ? String(rec.status ?? 'pending') : 'undeclared';
};

test('W-1 新批拒态：4000 B 断言 ⇒ 抛 GATE_HANDOFF_ASSERTION_TOO_LONG + 零写入 + 先落一条 gap 事件', async () => {
  const h = makeHarness();
  try {
    await mkBatch(h, 'w1');
    ageBatchTo(h, 'w1', '2099-01-01T00:00:00.000Z'); // 批龄晚于切点 ⇒ error 态
    seedArtifact(h, 'w1', 'exec/e1.md');
    const thrown = await submit(h, 'w1', ['A'.repeat(SPEC_ASSERTION_BYTES)]).then(
      () => null, (e) => e,
    );
    assert.ok(thrown, '超长断言须被拒（fail-closed），实得「未抛」');
    assert.match(String(thrown.message), new RegExp('^' + ASSERTION_VERDICT.TOO_LONG.code),
      '拒态须抛长度码：' + String(thrown.message));
    assert.match(String(thrown.message), new RegExp('perItemBytes=' + THRESHOLDS.perItemBytes),
      '消息须带阈值读数（禁只给「断言太长」）');
    assert.notEqual(edgeStatusOf(h, 'w1'), 'submitted', '拒态零写入：该边不得变 submitted');
    const gaps = gapEventsOf(h, 'w1');
    assert.equal(gaps.some((e) => e.code === ASSERTION_VERDICT.TOO_LONG.code), true,
      '拒态须先落 lane.handoff.gap（code = 判据码，零静默）：' + JSON.stringify(gaps.map((e) => e.code)));
    assert.equal(eventsOf(h, 'w1').some((e) => e.type === EVT.EVT_LANE_HANDOFF), false,
      '拒态不得落 lane.handoff（零写入）；只留缺口事件');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

test('W-2 存量批告警态：同一份 4000 B 断言 ⇒ 提交成功（ok:true）+ 告警码 + 返回体键集不变', async () => {
  const h = makeHarness();
  try {
    await mkBatch(h, 'w2');
    ageBatchTo(h, 'w2', '2020-01-01T00:00:00.000Z'); // 批龄早于切点 ⇒ warn 态
    seedArtifact(h, 'w2', 'exec/e1.md');
    const out = await submit(h, 'w2', ['A'.repeat(SPEC_ASSERTION_BYTES)]);
    assert.equal(out.ok, true, '存量批不得被新判据打断（回放安全）：' + JSON.stringify(out));
    assert.equal(out.assertions[0], 'A'.repeat(SPEC_ASSERTION_BYTES), '告警态须原样写入（不截断）');
    const gaps = gapEventsOf(h, 'w2');
    assert.equal(gaps.some((e) => e.code === HANDOFF_ASSERTION_WARN_CODE), true,
      '告警态须落一条 WARN 码留痕：' + JSON.stringify(gaps.map((e) => e.code)));
    assert.equal(gaps.some((e) => e.code === ASSERTION_VERDICT.TOO_LONG.code), false,
      '告警态不得混入拒态码');
    // 返回体逐字不变：与合规断言提交的键集相同（output schema additionalProperties:false ⇒ 不得新增键）
    await mkBatch(h, 'w2-control');
    ageBatchTo(h, 'w2-control', '2020-01-01T00:00:00.000Z');
    seedArtifact(h, 'w2-control', 'exec/e1.md');
    const control = await submit(h, 'w2-control', ['合规断言一条']);
    assert.deepEqual(Object.keys(out).sort(), Object.keys(control).sort(),
      '告警态返回体键集须与改前逐字相同（实得 ' + JSON.stringify(Object.keys(out)) + '）');
    assert.equal(gapEventsOf(h, 'w2-control').length, 0, '合规断言 ⇒ 零新增事件（任意批龄）');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

test('W-3 对照读数：同一构造下读侧截断放行、写侧拒（两路径结论相反）', async () => {
  const h = makeHarness();
  try {
    const payload = 'A'.repeat(SPEC_ASSERTION_BYTES);
    // 读侧：存量批先写入（告警态），再由 handoff_view 取件面读数
    await mkBatch(h, 'w3-read');
    ageBatchTo(h, 'w3-read', '2020-01-01T00:00:00.000Z');
    seedArtifact(h, 'w3-read', 'exec/e1.md');
    await submit(h, 'w3-read', [payload]);
    const view = await h.byName.handoff_view.execute({ batchId: 'w3-read', lane: 'e1' }, SESS);
    const edge = view.edges.find((x) => x.from === 'p1');
    assert.ok(edge, '读侧须列出该入边');
    assert.equal(edge.assertions.some((a) => a.includes('…[omitted')), true,
      '读侧超限须**截断放行**并打省略标记（既有降级路径不得被改成拒）：' + JSON.stringify(edge.assertions));
    assert.equal((view.omissions ?? []).length > 0, true, '读侧须产 omissions 读数');
    // 写侧：同构造新批 ⇒ 拒
    await mkBatch(h, 'w3-write');
    ageBatchTo(h, 'w3-write', '2099-01-01T00:00:00.000Z');
    seedArtifact(h, 'w3-write', 'exec/e1.md');
    await assert.rejects(() => submit(h, 'w3-write', [payload]),
      (e) => new RegExp('^' + ASSERTION_VERDICT.TOO_LONG.code).test(String(e.message)),
      '同一份断言在写侧须拒（读侧放行 + 写侧拒 = 结论相反）');
    assert.notEqual(edgeStatusOf(h, 'w3-write'), 'submitted', '写侧拒后该边不得 submitted');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

test('W-4 正文判据（短围栏）：短断言含代码围栏 ⇒ 抛 EMBEDDED_BODY（不被长度码兜住）', async () => {
  const h = makeHarness();
  try {
    await mkBatch(h, 'w4');
    ageBatchTo(h, 'w4', '2099-01-01T00:00:00.000Z');
    seedArtifact(h, 'w4', 'exec/e1.md');
    const short = 'x' + FENCE + 'y';
    await assert.rejects(() => submit(h, 'w4', [short]), (e) => {
      assert.match(String(e.message), new RegExp('^' + ASSERTION_VERDICT.EMBEDDED_BODY.code),
        '短围栏断言须取正文码：' + String(e.message));
      assert.equal(new RegExp('^' + ASSERTION_VERDICT.TOO_LONG.code).test(String(e.message)), false,
        '不得被长度码兜住（否则两码虚设）');
      return true;
    });
    assert.notEqual(edgeStatusOf(h, 'w4'), 'submitted', '拒态零写入');
    assert.equal(gapEventsOf(h, 'w4').some((e) => e.code === ASSERTION_VERDICT.EMBEDDED_BODY.code), true,
      '正文拒态同样须落 gap 事件');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

test('W-5 合规断言 ⇒ 行为不变（ok:true、零新增 gap 事件、断言原样落盘）', async () => {
  const h = makeHarness();
  try {
    await mkBatch(h, 'w5');
    ageBatchTo(h, 'w5', '2099-01-01T00:00:00.000Z'); // 新批也不得误伤合规断言
    seedArtifact(h, 'w5', 'exec/e1.md');
    const out = await submit(h, 'w5', ['下游可直接消费 exec/e1.md']);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(out.assertions, ['下游可直接消费 exec/e1.md'], '断言须原样回显');
    assert.equal(gapEventsOf(h, 'w5').length, 0, '合规断言 ⇒ 零新增事件');
    assert.equal(edgeStatusOf(h, 'w5'), 'submitted', '合规断言 ⇒ 交接成立');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

test('W-6 语义冻结：产物不在场 + 超长断言 ⇒ 仍先抛 GATE_HANDOFF_ARTIFACT_MISSING（新判据排末位）', async () => {
  const h = makeHarness();
  try {
    await mkBatch(h, 'w6');
    ageBatchTo(h, 'w6', '2099-01-01T00:00:00.000Z');
    // 刻意不落产物 ⇒ 既有产物门先触发；若新判据抢在前，码名会变成断言码（顺序漂移）
    await assert.rejects(() => submit(h, 'w6', ['A'.repeat(SPEC_ASSERTION_BYTES)]),
      (e) => new RegExp('^GATE_HANDOFF_ARTIFACT_MISSING').test(String(e.message)),
      '既有三类拒态的先后不得被新判据改变');
    assert.equal(gapEventsOf(h, 'w6').some((e) => e.code === 'GATE_HANDOFF_ARTIFACT_MISSING'), true,
      '既有拒态的缺口事件码同样不变');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

// ═════════════════════════════════════════════════════════════════════════════
// C. 孤儿开关防线（API-INJECT-BUDGET-CONSUMERS）
// ═════════════════════════════════════════════════════════════════════════════

test('C-1 能力位表项：injectBudget.consumers 点名本件（否则判据成孤儿开关，关掉预算读端即静默失效）', () => {
  const entry = CAPABILITY_REGISTRY.find((e) => e.key === 'injectBudget');
  assert.ok(entry, 'injectBudget 表项须在场');
  assert.equal(String(entry.consumers.join(' + ')).includes('tools/handoff-assert-guard.js'), true,
    'consumers 须点名本件（实得 ' + JSON.stringify(entry.consumers) + '）');
  for (const field of ['perItemBytes', 'perBlockBytes']) {
    const v = readCapability({}, 'injectBudget')[field];
    assert.equal(typeof v === 'number' && Number.isFinite(v) && v > 0, true,
      '阈值字段 ' + field + ' 须为有限正数（判据的取值源）');
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// D. 结构化断言 `{claim, verify}`（批 `punky-handoff-hardening-20261204` · 方案 A）
// ─────────────────────────────────────────────────────────────────────────────
//   问题 P-1：判据原先全是**形态**判据，一条「已完成」在四条判据下全部放行。
//   本组四条测点对应 AC-A-1..AC-A-5，每条都带**负向对照**（把判据写歪即可复现红）。
//   ⚠ 可核性判据只作用于**对象形态**：存量字符串形态保持既有四判据（理由与三处依据见
//     `lib/tools/handoff-assert-guard.js` 的 `ASSERTION_VERDICT.UNVERIFIABLE` 处注释）。
// ═════════════════════════════════════════════════════════════════════════════

test('V-0 新码字面量：GATE_HANDOFF_ASSERTION_UNVERIFIABLE 挂在 code: 位上（词表机检可见的两种形态之一）', () => {
  assert.equal(ASSERTION_VERDICT.UNVERIFIABLE.code, 'GATE_HANDOFF_ASSERTION_UNVERIFIABLE',
    '新码字面量须可被 grep 到（禁裸常量拼接，见本文件头 :52-57 的纪律）');
});

test('V-1（AC-A-2）对象形态四构造两两可区分：缺 verify / 非锚点 ⇒ 不可核；文件:行 / 命令⇒读数 ⇒ 可核', () => {
  const unverifiable = [
    { claim: '已完成' },                                   // verify 缺失
    { claim: 'x', verify: '详见上文' },                     // verify 非空但不是锚点
  ];
  const verifiable = [
    { claim: 'x', verify: 'lib/lock.js:117' },             // 文件:行
    { claim: 'x', verify: 'node --test test/handoff-gate.test.js ⇒ 54 pass' }, // 命令 ⇒ 读数
  ];
  for (const item of unverifiable) {
    const v = assertionVerdictOf([item], THRESHOLDS);
    assert.equal(v.ok, false, '该构造判为可核 ⇒ 判据失效：' + JSON.stringify(item));
    assert.equal(v.code, ASSERTION_VERDICT.UNVERIFIABLE.code, '不可核须取新码：' + JSON.stringify(v));
    assert.equal(v.problems.some((p) => p.reason === 'unverifiable'), true,
      'problems 须带 reason=unverifiable：' + JSON.stringify(v.problems));
  }
  for (const item of verifiable) {
    const v = assertionVerdictOf([item], THRESHOLDS);
    assert.deepEqual({ ok: v.ok, code: v.code }, { ok: true, code: null },
      '可核构造须放行且不带码：' + JSON.stringify(item) + ' ⇒ ' + JSON.stringify(v));
  }
  // ── 负向对照（能红）────────────────────────────────────────────────────────
  // ① 把判据写成「verify 非空即通过」⇒ '详见上文' 会被判可核，下面立刻红
  assert.equal(assertionVerdictOf([{ claim: 'x', verify: '详见上文' }], THRESHOLDS).ok, false,
    '负向对照：非锚点不得因「非空」而放行');
  // ② 只认 `[^\s:]+:\d+` 而不核「冒号前须含路径分隔符或扩展名」⇒ `Step:3` 会被误判成锚点，红
  assert.equal(assertionVerdictOf([{ claim: 'x', verify: 'Step:3' }], THRESHOLDS).ok, false,
    '负向对照：`Step:3` 是普通文本，不得被当成「文件:行」锚点');
});

test('V-2（AC-A-3 strict 侧）新批不可核对象断言 ⇒ 抛新码 + 交接记录零变化 + 先落一条 gap 事件', async () => {
  const h = makeHarness();
  try {
    await mkBatch(h, 'v2');
    ageBatchTo(h, 'v2', '2099-01-01T00:00:00.000Z'); // 批龄晚于切点 ⇒ strict
    seedArtifact(h, 'v2', 'exec/e1.md');
    const before = JSON.stringify(h.store.readBatch(SESSION, 'v2').handoffs.e1);
    const thrown = await submit(h, 'v2', [{ claim: 'x', verify: '详见上文' }]).then(() => null, (e) => e);
    assert.ok(thrown, '不可核对象断言须被拒（fail-closed），实得「未抛」');
    assert.match(String(thrown.message), new RegExp('^' + ASSERTION_VERDICT.UNVERIFIABLE.code),
      '拒态须抛新码：' + String(thrown.message));
    assert.equal(edgeStatusOf(h, 'v2'), 'pending', '拒态零写入：该边不得变 submitted');
    assert.equal(JSON.stringify(h.store.readBatch(SESSION, 'v2').handoffs.e1), before,
      '拒态零写入：handoffs 记录逐字不变（只有事件面追加了 gap 留痕）');
    assert.equal(eventsOf(h, 'v2').some((e) => e.type === EVT.EVT_LANE_HANDOFF), false,
      '拒态不得落 lane.handoff（零写入）');
    const gaps = gapEventsOf(h, 'v2');
    assert.equal(gaps.some((e) => e.code === ASSERTION_VERDICT.UNVERIFIABLE.code), true,
      '拒态须**先**落 lane.handoff.gap（code = 新码，零静默）：' + JSON.stringify(gaps.map((e) => e.code)));
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

test('V-3（AC-A-3 warn 侧）存量批同一份不可核对象断言 ⇒ ok:true + WARN 码 + 返回体键集不变', async () => {
  const h = makeHarness();
  try {
    await mkBatch(h, 'v3');
    ageBatchTo(h, 'v3', '2020-01-01T00:00:00.000Z'); // 批龄早于切点 ⇒ warn
    seedArtifact(h, 'v3', 'exec/e1.md');
    const out = await submit(h, 'v3', [{ claim: 'x', verify: '详见上文' }]);
    assert.equal(out.ok, true, '存量批不得被新判据打断（回放安全）：' + JSON.stringify(out));
    const gaps = gapEventsOf(h, 'v3');
    assert.equal(gaps.some((e) => e.code === HANDOFF_ASSERTION_WARN_CODE), true,
      'warn 态须复用既有告警码（禁新造 WARN_ 码）：' + JSON.stringify(gaps.map((e) => e.code)));
    assert.equal(gaps.some((e) => e.code === ASSERTION_VERDICT.UNVERIFIABLE.code), false,
      'warn 态不得混入拒态码');
    // 返回体键集逐字不变：与合规**字符串**断言提交的键集相同（output schema additionalProperties:false）
    await mkBatch(h, 'v3-control');
    ageBatchTo(h, 'v3-control', '2020-01-01T00:00:00.000Z');
    seedArtifact(h, 'v3-control', 'exec/e1.md');
    const control = await submit(h, 'v3-control', ['合规断言一条']);
    assert.deepEqual(Object.keys(out).sort(), Object.keys(control).sort(),
      'warn 态返回体键集须与改前逐字相同（实得 ' + JSON.stringify(Object.keys(out)) + '）');
    // ── 负向对照（能红）────────────────────────────────────────────────────
    // 把 strict 判定改成「恒 strict」⇒ 本用例的 2020 批也会抛，下面一行立刻红
    assert.equal(gapEventsOf(h, 'v3-control').length, 0, '合规断言 ⇒ 零新增事件（任意批龄）');
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

test('V-4（AC-A-1 ＋ AC-A-4）对象断言端到端：真源 contract.assertions[0] 仍是对象、两键逐字保留，结算侧不判空', async () => {
  const h = makeHarness();
  try {
    await mkBatch(h, 'v4');
    ageBatchTo(h, 'v4', '2099-01-01T00:00:00.000Z');
    seedArtifact(h, 'v4', 'exec/e1.md');
    const payload = { claim: '下游开工前能拿到锁的完整返回形状', verify: 'lib/lock.js:117' };
    const out = await submit(h, 'v4', [payload]);
    assert.equal(out.ok, true, JSON.stringify(out));
    const rec = h.store.readBatch(SESSION, 'v4').handoffs.e1.find((r) => r.from === 'p1');
    assert.equal(typeof rec.contract.assertions[0], 'object', '真源须是对象（不得被转成字符串拼接）');
    assert.deepEqual(rec.contract.assertions[0], payload, 'claim / verify 两键须逐字保留、不得丢键');
    // 第三处过滤点（结算侧）：对象若被那里滤空 ⇒ 此处判「contract.assertions 为空」⇒ 入口/出口门误红
    const vr = h.store.handoffRecordVerdict(SESSION, 'v4', 'exec', rec, 'p1', 'e1');
    assert.deepEqual(vr.missing, [], '结算侧不得把对象断言判成空：' + JSON.stringify(vr.missing));
    // ── 负向对照（能红）────────────────────────────────────────────────────
    // 只改 guard 不改三处过滤点 ⇒ 真源写入抛「contract.assertions 必填」；上面 `out.ok` 与 rec 两读数即红。
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

test('V-5（AC-A-5）读侧归一：回显为可读串（零 [object Object]），超长**对象**断言仍产 omissions', async () => {
  const h = makeHarness();
  try {
    // 短对象：回显面
    await mkBatch(h, 'v5');
    ageBatchTo(h, 'v5', '2099-01-01T00:00:00.000Z');
    seedArtifact(h, 'v5', 'exec/e1.md');
    await submit(h, 'v5', [{ claim: 'claim-txt', verify: 'lib/lock.js:117' }]);
    const view = await h.byName.handoff_view.execute({ batchId: 'v5', lane: 'e1' }, SESS);
    const edge = view.edges.find((x) => x.from === 'p1');
    assert.ok(edge, '读侧须列出该入边');
    assert.equal(edge.assertions.some((a) => String(a).includes('[object Object]')), false,
      '回显不得退化成 [object Object]：' + JSON.stringify(edge.assertions));
    assert.equal(edge.assertions.some((a) => String(a).includes('lib/lock.js:117')), true,
      '回显须保留 verify 内容：' + JSON.stringify(edge.assertions));

    // 超长对象：预算路径（存量批放宽写侧，读侧仍须截断放行 + 产 omissions）
    await mkBatch(h, 'v5b');
    ageBatchTo(h, 'v5b', '2020-01-01T00:00:00.000Z');
    seedArtifact(h, 'v5b', 'exec/e1.md');
    await submit(h, 'v5b', [{ claim: 'A'.repeat(SPEC_ASSERTION_BYTES), verify: 'lib/lock.js:117' }]);
    const view2 = await h.byName.handoff_view.execute({ batchId: 'v5b', lane: 'e1' }, SESS);
    const edge2 = view2.edges.find((x) => x.from === 'p1');
    assert.equal((view2.omissions ?? []).length > 0, true,
      'AC-A-5：超长**对象**断言须仍在预算路径上被截断（不归一则 omissions 恒 0 ⇒ 静默失效）');
    assert.equal(edge2.assertions.some((a) => String(a).includes('…[omitted')), true,
      '读侧超限须**截断放行**并打省略标记：' + JSON.stringify(edge2.assertions));
    assert.equal(edge2.assertions.some((a) => String(a).includes('[object Object]')), false);
  } finally { fs.rmSync(h.root, { recursive: true, force: true }); fs.rmSync(h.teamsRoot, { recursive: true, force: true }); }
});

