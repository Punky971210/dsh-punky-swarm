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

// test/handoff-assert-capability.test.js —— finding `R-2` ⊕ `§七 F3` 的回归面：
// **同一个能力位（`capabilities.injectBudget`）的两头**（写侧拒态判据 / 读侧降级读数）。
// ─────────────────────────────────────────────────────────────────────────────
// 缺陷（修前实测量）：
//   ① 写侧 `assertionVerdictOf` 只读两个字节阈值、**不读 `enabled`** ⇒ 关掉能力位后读侧已停降级，
//      写侧仍按缺省阈值照拒（「关不掉的半截开关」）；
//   ② 阈值非法抛**裸 `TypeError`**（违背「失败必带 `GATE_*` 码」的对外契约）；
//   ③ `handoff_view` 内 `const deps = laneTask.deps` 遮蔽了闭包里的宿主 `deps` ⇒ 下方
//      `readLiveConfig(deps)` 拿到的是 **lane id 数组** ⇒ 读侧预算是**恒缺省值**（runtime 覆盖读不到）。
//
// 判据（本文件的唯一主张）：`enabled` 这一个开关位必须被**两侧**读到；非法阈值必须带码；
//   读侧行级读数必须来自**活配置**而非装配期冻结值。
//
// 逐条对照（每条都给「反例 / 对照组」两个读数，禁恒真）：
//   · C-1 `enabled:false` + 超长断言 ⇒ `skipped:'capability-disabled'`；对照组 `enabled:true`
//     同断言 ⇒ `GATE_HANDOFF_ASSERTION_TOO_LONG`（证明 skipped 来自开关而非断言尺寸）；
//   · C-2 块不完整（裸 `{enabled:false}`）⇒ `GATE_ASSEMBLY_INVALID`，**既不是** `skipped`、**也不是**
//     `TypeError`（证明阈值校验排在开关之前 = fail-closed：不完整的关法不得静默摘判据）；
//   · C-3 写侧接线（端到端）：活配置关掉能力位 ⇒ `handoff_submit` 放行超长断言（严格批龄）；
//     对照组同构造 `enabled:true` ⇒ 该边被拒（`GATE_HANDOFF_ASSERTION_TOO_LONG`）；
//   · C-4 读侧接线（`§七 F3`）：注入 `readConfig`（小预算）⇒ `handoff_view` 行级断言被截断 + 产
//     `omissions`；对照组不注入 ⇒ 同一断言原样不截断（证明读数来自活配置，不是缺省值兜底）。
//
// 纪律：不写条数统计型断言；阈值一律经 `readCapability` 取，测试内只出现**构造尺寸**。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { assertionVerdictOf, ASSERTION_VERDICT } from '../lib/tools/handoff-assert-guard.js';
import { readCapability } from '../lib/assembly/schema.js';
import { createTools } from '../lib/tools/register.js';
import { createStore } from '../lib/state/store.js';
import { clearRoleCache } from '../lib/assembly/flows.js';
import { assessC } from './helpers/gate-fixture.mjs';
import { writeSyntheticTeam, threeTierSyntheticTeam } from './helpers/team-fixture.mjs';
import * as EVT from '../lib/state/event-types.js';

/** 阈值缺省读数（唯一取值源 = 装配能力位；本文件不内联阈值）。 */
const DEFAULTS = readCapability({}, 'injectBudget');
/** 构造尺寸：略超缺省 `perItemBytes`（构造，不是阈值）。 */
const OVER_LIMIT = 'x'.repeat(DEFAULTS.perItemBytes + 1);
/** 小预算块（构造：只为让 200 B 的短断言也超限，便于在活配置面上观察两侧读数）。
 *  取值说明：`perItemBytes` 必须**容得下省略标记**（`…[omitted NB @ surface]` 约 38 B）——
 *  标记放不下时 `applyInjectionBudget` 宁可不截断也不产空壳（`inject-budget.js:121`），故不能取得过小。 */
const TINY_BLOCK = Object.freeze({ enabled: true, perItemBytes: 64, perBlockBytes: 128 });

const messageOf = (err) => String(err && err.message ? err.message : err);

// ═════════════════════════════════════════════════════════════════════════════
// A. 纯函数面：开关位与非法的块
// ═════════════════════════════════════════════════════════════════════════════

test('C-1 能力位关闭 ⇒ skipped:"capability-disabled"（不是拒、也不是「通过」）；对照组同断言 enabled:true ⇒ 拒', () => {
  const off = assertionVerdictOf([OVER_LIMIT], { ...DEFAULTS, enabled: false });
  assert.equal(off.ok, true, '关掉能力位 ⇒ 不得再拒：' + JSON.stringify(off));
  assert.equal(off.skipped, 'capability-disabled', '开关态须显式标注为「判据不适用」（实得 ' + JSON.stringify(off) + '）');
  assert.equal(off.code, null, '跳过不是「通过」：不得带拒码');
  assert.deepEqual(off.problems, [], '跳过时不得产 problems（否则调用方会误当半途失败）');

  // 对照组：唯一差异是开关 ⇒ 同一份超长断言必须被拒（证明 C-1 的 skipped 来自开关）。
  const on = assertionVerdictOf([OVER_LIMIT], { ...DEFAULTS, enabled: true });
  assert.equal(on.ok, false, 'enabled:true 时同断言必须拒');
  assert.equal(on.code, ASSERTION_VERDICT.TOO_LONG.code, '须取长度码：' + JSON.stringify(on));
});

test('C-2 块不完整（裸 {enabled:false}）⇒ GATE_* 码（既非 skipped 也非裸 TypeError）；对照组补全阈值即 skipped', () => {
  let thrown = null;
  try {
    assertionVerdictOf([OVER_LIMIT], { enabled: false });
  }
  catch (err) {
    thrown = err;
  }
  assert.ok(thrown, '不完整的块必须显式失败（不得因一句 enabled:false 就静默摘掉判据）');
  assert.match(messageOf(thrown), /^GATE_/, '非法阈值须带 GATE_* 码（修前是裸 TypeError）：' + messageOf(thrown));
  assert.equal(thrown instanceof TypeError, false, '不得再抛 TypeError（对外契约要求失败带码）：' + messageOf(thrown));

  // 对照组：同一开关 + 完整阈值 ⇒ 走 skipped（证明 C-2 的红来自「块不完整」，不来自 enabled:false）。
  const complete = assertionVerdictOf([OVER_LIMIT], { ...DEFAULTS, enabled: false });
  assert.equal(complete.skipped, 'capability-disabled', '块完整 + enabled:false ⇒ skipped（' + JSON.stringify(complete) + '）');
});

test('C-2b 其它非法块同样带码：缺字段 / 0 / Infinity / 字符串 / null ⇒ 一律 GATE_*（不静默放行）', () => {
  const bad = [{}, { perItemBytes: 0, perBlockBytes: 12288 },
    { perItemBytes: 3072, perBlockBytes: Number.POSITIVE_INFINITY },
    { perItemBytes: '3072', perBlockBytes: 12288 }, null];
  for (const thresholds of bad) {
    let thrown = null;
    try {
      assertionVerdictOf(['ok'], thresholds);
    }
    catch (err) {
      thrown = err;
    }
    assert.ok(thrown, '非法阈值不得静默放行：' + JSON.stringify(thresholds));
    assert.match(messageOf(thrown), /^GATE_/, '非法阈值须带 GATE_* 码（实得 ' + messageOf(thrown) + '）');
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// B. 接线面（端到端）：写侧拒态判据 / 读侧降级读数都必须吃同一个活配置
// ═════════════════════════════════════════════════════════════════════════════

const SESSION = 'sess-assert-capability';
const SESS = { agent: { session: { id: SESSION } } };
const TEAM = 'assert-capability-team';

/** 三层 DAG（p1 → e1 → a1）：p1→e1 是交接提交的被检边。 */
function tasks() {
  return [
    { id: 'p1', layer: 'plan', role: 'designer', produce: ['plan/spec.md'], cmd: 'plan-it' },
    { id: 'e1', layer: 'exec', role: 'coder', consume: ['plan/spec.md'], outputs: ['exec/e1.md'], deps: ['p1'], cmd: 'build-it' },
    { id: 'a1', layer: 'audit', role: 'reviewer', consume: ['plan/spec.md', 'exec/e1.md'], produce: ['audit/a1.md'], deps: ['e1'], cmd: 'verify-it' },
  ];
}

/**
 * 夹具：`liveBudget` 给了 ⇒ 注入 `deps.readConfig`（模拟 runtime 覆盖，**活配置**）；
 * 不给 ⇒ 不注入（`readLiveConfig` 退回 `deps.config` = `{}` ⇒ 缺省阈值）。
 */
function makeHarness(liveBudget = null) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-assert-cap-'));
  const teamsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-assert-cap-teams-'));
  writeSyntheticTeam(teamsRoot, TEAM, threeTierSyntheticTeam(TEAM));
  const store = createStore(root);
  const ctx = { tools: { register: () => {} }, logger: { info() {}, warn() {}, error() {} } };
  const deps = { store, root, config: {}, ...(liveBudget ? { readConfig: () => ({ capabilities: { injectBudget: liveBudget } }) } : {}) };
  const { tools } = createTools(ctx, deps);
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  assessC(store, SESSION, { rationale: 'fixture：交接断言能力位开关用例的建批前置评估（三层 DAG 多依赖 ⇒ C 档）' });
  clearRoleCache();
  return { root, store, byName, teamsRoot };
}

const batchFileOf = (root, batchId) => path.join(root, 'sessions', SESSION, 'batches', batchId + '.json');
const gapCodesOf = (h, batchId) => (h.store.readBatch(SESSION, batchId)?.events ?? [])
  .filter((e) => e.type === EVT.EVT_LANE_HANDOFF_GAP).map((e) => e.code);

async function mkBatch(h, batchId) {
  await h.byName.wave_plan.execute({
    batchId, team: TEAM, teamsRoot: h.teamsRoot, tasks: tasks(), assembly: { auditLane: 'a1' },
  }, SESS);
  await h.byName.batch_phase.execute({ batchId, phase: 'running' }, SESS);
}

/** 人造批龄：把 `createdAt` 挪到 `HANDOFF_ASSERTION_STRICT_SINCE` 另一侧（不依赖系统时钟）。 */
function ageBatchTo(h, batchId, createdAt) {
  const f = batchFileOf(h.root, batchId);
  const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.createdAt = createdAt;
  fs.writeFileSync(f, JSON.stringify(b, null, 2), 'utf8');
}

function seedArtifact(h, batchId, rel, body = 'out') {
  const abs = path.join(h.root, 'sessions', SESSION, 'artifacts', batchId, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body, 'utf8');
}

const submit = (h, batchId, assertions) => h.byName.handoff_submit.execute({
  batchId, from: 'p1', to: 'e1', artifacts: ['exec/e1.md'], assertions,
}, SESS);

const cleanup = (h) => {
  fs.rmSync(h.root, { recursive: true, force: true });
  fs.rmSync(h.teamsRoot, { recursive: true, force: true });
};

test('C-3 写侧接线：活配置关掉能力位 ⇒ 严格批龄下超长断言也放行；对照组 enabled:true 同构造被拒', async () => {
  // 反例面（修前）：关掉能力位后写侧仍按缺省阈值拒 ⇒ 本用例红。
  const off = makeHarness({ ...DEFAULTS, enabled: false });
  try {
    await mkBatch(off, 'cap-off');
    ageBatchTo(off, 'cap-off', '2099-01-01T00:00:00.000Z'); // 严格批龄：开关失灵就会被拒
    seedArtifact(off, 'cap-off', 'exec/e1.md');
    const out = await submit(off, 'cap-off', [OVER_LIMIT]);
    assert.equal(out.ok, true, '能力位关闭 ⇒ 写侧不得再拒（实得 ' + JSON.stringify(out).slice(0, 300) + '）');
    assert.deepEqual(out.assertions, [OVER_LIMIT], '关闭态须原样写入（不截断、不改写）');
    assert.equal(gapCodesOf(off, 'cap-off').length, 0, '关闭态不得落拒态缺口事件');
  } finally { cleanup(off); }

  // 对照组：同一批龄 + 同一断言，只把开关打开 ⇒ 必拒（证明 C-3 的放行来自开关）。
  const on = makeHarness({ ...DEFAULTS, enabled: true });
  try {
    await mkBatch(on, 'cap-on');
    ageBatchTo(on, 'cap-on', '2099-01-01T00:00:00.000Z');
    seedArtifact(on, 'cap-on', 'exec/e1.md');
    await assert.rejects(() => submit(on, 'cap-on', [OVER_LIMIT]),
      (e) => new RegExp('^' + ASSERTION_VERDICT.TOO_LONG.code).test(messageOf(e)),
      '对照组：enabled:true ⇒ 该边必须被拒');
    assert.equal(gapCodesOf(on, 'cap-on').includes(ASSERTION_VERDICT.TOO_LONG.code), true,
      '对照组拒态须落同码缺口事件（证明同一条判据仍在岗）');
  } finally { cleanup(on); }
});

test('C-4 读侧接线（§七 F3）：注入 readConfig ⇒ handoff_view 行级断言被截断 + 产 omissions；对照组不注入则不截断', async () => {
  const ASSERTION = 'y'.repeat(200); // 构造尺寸：超 TINY_BLOCK.perItemBytes(64)、远小于缺省 3072
  // 反例面（修前）：`const deps` 遮蔽闭包 ⇒ readLiveConfig 读到 lane id 数组 ⇒ 恒缺省阈值 ⇒ 不截断。
  const tiny = makeHarness(TINY_BLOCK);
  try {
    await mkBatch(tiny, 'view-tiny');
    ageBatchTo(tiny, 'view-tiny', '2020-01-01T00:00:00.000Z'); // 存量批：写侧只告警，断言原样落盘
    seedArtifact(tiny, 'view-tiny', 'exec/e1.md');
    await submit(tiny, 'view-tiny', [ASSERTION]);
    const view = await tiny.byName.handoff_view.execute({ batchId: 'view-tiny', lane: 'e1' }, SESS);
    const edge = view.edges.find((x) => x.from === 'p1');
    assert.ok(edge, '读侧须列出该入边');
    assert.equal(edge.assertions.some((a) => a.includes('…[omitted')), true,
      '★活配置的小预算必须生效（行级断言被截断）：' + JSON.stringify(edge.assertions));
    assert.equal((view.omissions ?? []).length > 0, true, '截断须产 omissions 读数（零静默）');
    assert.deepEqual(view.deps, ['p1'], '返回体的 `deps` 键仍是 lane 的上游 id 列表（F3 只改内部名，不改对外契约）');
  } finally { cleanup(tiny); }

  // 对照组：不注入 readConfig ⇒ 缺省阈值 ⇒ 同一断言原样不截断（证明 C-4 的截断来自活配置）。
  const plain = makeHarness(null);
  try {
    await mkBatch(plain, 'view-plain');
    ageBatchTo(plain, 'view-plain', '2020-01-01T00:00:00.000Z');
    seedArtifact(plain, 'view-plain', 'exec/e1.md');
    await submit(plain, 'view-plain', [ASSERTION]);
    const view = await plain.byName.handoff_view.execute({ batchId: 'view-plain', lane: 'e1' }, SESS);
    const edge = view.edges.find((x) => x.from === 'p1');
    assert.deepEqual(edge.assertions, [ASSERTION], '缺省预算下 200 B 断言不得被截断');
    assert.deepEqual(view.omissions ?? [], [], '未截断 ⇒ 无 omissions');
  } finally { cleanup(plain); }
});
