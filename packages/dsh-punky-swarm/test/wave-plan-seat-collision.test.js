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

// 【Wave 2a · B-2】第四轴「同一席位**跨层兼任**」的盘上判据：纯函数 + 建批工具层的通道分档。
//   判据源：`plan/spec-20261125-wave2a.yaml` 的 `API-SEAT-LAYER-COLLECT` / `API-WAVE-PLAN-COLLISION-GATE`
//   / `UC-WAVE2A-B2`（AC-B2-1..5）。实现自证 = `exec/e2-seat-collision.md`。
//
// 四轴**并存不合并**（各管一个面；合并任两者 ⇒ 读数不可分辨）：
//   · 词法 fail-closed 拒 `GATE_ROSTER_INVALID`（席位名写得对不对）——锁在 `roster-unknown` / `channel-roster`；
//   · 存在性告警 `WARN_ROSTER_UNKNOWN`（该名在不在内建职位表 ∪ 宿主 roster）——锁在 `roster-unknown`；
//   · 消费覆盖告警 `GATE_PAIRING_CARDINALITY_DRIFT`（audit 认领 exec 后有无消费其产物）——锁在 `wave-plan-pairing`；
//   · **本轴**：同一席位被排在**不同层**（本文件）。
//
// ⚠ 断言口径（判据源 §约束 4）：**禁数量断言** —— 断言写成「席位集合 / 码名 / 层集」的成员关系，
//   不写「期望 N 条实得 M 条」。每条失败消息点名「哪个码 / 哪个席位 / 哪条 lane」，便于直接定位。
// ⚠ dispatch 档的可达构造**只能靠「不传 channel」**：显式 `channel:'dispatch'` 且带 roster 会先被既有
//   `normalizeChannelDecl` 的 `GATE_CHANNEL_UNRESOLVED` 抢答 ⇒ 用那个构造证新码是**假绿**（SC-AC-B2-5 反锁）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { buildWavePlan, collectSeatLayerCollisions } from '../lib/wave-plan.js';
import { createStore } from '../lib/state/store.js';
import { createTools } from '../lib/tools/register.js';
import { assessC } from './helpers/gate-fixture.mjs';

const SESS_ID = 'sess-e2-seat-collision';
const SESS = { agent: { session: { id: SESS_ID } } };
const ASSEMBLY = { auditLane: 'a1', coordinatorLane: 'p1' };

/** 第四轴拒码（dispatch 档）/ 降级告警码（team·mixed 档）。 */
const COLLISION = 'GATE_ROLE_INSTANCE_COLLISION';
const COLLISION_WARN = 'WARN_SEAT_LAYER_COLLISION';
/** 既有兜底事件类型：未登进 `WARN_SILENT_CODES` 的新告警会以它误标落地（漏登记的唯一信号）。 */
const FALLBACK_EVT = 'gate.role_invalid';

/**
 * 三层合规批：plan 产物被 exec 与 audit **双重消费**、audit 亦消费 exec 产物
 * ⇒ 三条既有轴**零告警**，读数只显本轴（否则第三轴的漂移告警会污染「恰一条」的判读）。
 * 席位名一律取 `BUILTIN_ROLES` 内名字（避免 `WARN_ROSTER_UNKNOWN` 干扰）。
 */
function threeTier({ rosterOf = {}, execIds = ['e1'] } = {}) {
  const withRoster = (id, t) => (rosterOf[id] === undefined ? t : { ...t, roster: rosterOf[id] });
  const execs = execIds.map((id) => withRoster(id, {
    id, layer: 'exec', role: 'coder', consume: ['plan/spec.md'],
    outputs: ['exec/' + id + '.md'], deps: ['p1'], cmd: 'run',
  }));
  return [
    withRoster('p1', { id: 'p1', layer: 'plan', role: 'designer', produce: ['plan/spec.md'], cmd: 'plan-it' }),
    ...execs,
    withRoster('a1', {
      id: 'a1', layer: 'audit', role: 'reviewer',
      consume: ['plan/spec.md', ...execIds.map((id) => 'exec/' + id + '.md')],
      produce: ['audit/a1.md'], deps: [...execIds], cmd: 'review-it',
    }),
  ];
}

function makeHarness(tag) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-seat-collision-' + tag + '-'));
  const store = createStore(root);
  const logger = { info() {}, debug() {}, error() {}, warn() {} };
  const ctx = { tools: { register() {}, guard() {} }, logger };
  const { tools } = createTools(ctx, { store, root });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  // wave_plan 属 C 档动作 ⇒ 先落「已评估为 C」（否则被档位门抢答，拿不到被检面）
  assessC(store, SESS_ID, { rationale: 'Wave 2a · B-2 席位跨层兼任（建批期判据面）' });
  return { root, store, byName };
}

const batchFileOf = (root, batchId) => path.join(root, 'sessions', SESS_ID, 'batches', batchId + '.json');
const collisionWarningsOf = (out) => (out.warnings ?? []).filter((w) => w.code === COLLISION_WARN);
const seatsOf = (warnings) => warnings.map((w) => w.roster);

// ═══════════════════════════════════════════════════════════════════════════════
// 一 · 纯函数（不经工具层、零通道耦合）
// ═══════════════════════════════════════════════════════════════════════════════

test('SC-1 纯函数：三层同写一个席位 ⇒ 每席位**恰一条**记录（不按层对展开），layers 按 LAYERS 声明序', () => {
  const hits = collectSeatLayerCollisions([
    { id: 'p1', layer: 'plan', roster: 'coder' },
    { id: 'e1', layer: 'exec', roster: 'coder' },
    { id: 'a1', layer: 'audit', roster: 'coder' },
  ]);
  assert.deepEqual(hits.map((h) => h.seat), ['coder'],
    '三层同席位须收敛为**每席位一条**（按层对展开会让「恰一条」不可判）');
  assert.deepEqual(hits[0].layers, ['plan', 'exec', 'audit'], '层集须按 LAYERS 声明序');
  assert.deepEqual(hits[0].lanes, ['p1', 'e1', 'a1'], 'lanes 须按 tasks 声明序');
  assert.deepEqual(hits[0].pair, { a: 'p1', b: 'e1' }, 'pair = 层序最早层首个 lane × 次早层首个 lane');
  assert.equal(hits[0].code, COLLISION, 'pure 层码名恒为 ' + COLLISION);
});

test('SC-2 纯函数：exec 与 audit 同席位 ⇒ 一条，层集恰为 [exec, audit]', () => {
  const hits = collectSeatLayerCollisions([
    { id: 'p1', layer: 'plan', roster: 'designer' },
    { id: 'e1', layer: 'exec', roster: 'coder' },
    { id: 'a1', layer: 'audit', roster: 'coder' },
  ]);
  assert.deepEqual(hits.map((h) => h.seat), ['coder'], '只有 coder 跨层，且恰一条');
  assert.deepEqual(hits[0].layers, ['exec', 'audit'], '层集须为 [exec, audit]（plan 席不牵连）');
  assert.deepEqual(hits[0].pair, { a: 'e1', b: 'a1' }, '代表对应为 e1×a1');
});

test('SC-3 纯函数：同层同席位（合法复用）⇒ 零记录，不得误伤', () => {
  const hits = collectSeatLayerCollisions([
    { id: 'p1', layer: 'plan', roster: 'designer' },
    { id: 'e1', layer: 'exec', roster: 'coder' },
    { id: 'e2', layer: 'exec', roster: 'coder' },
    { id: 'a1', layer: 'audit', roster: 'supervisor' },
  ]);
  assert.deepEqual(hits, [], '同一席位的两条 exec lane 层集 = [exec] ⇒ 合法复用，零记录；实测='
    + JSON.stringify(hits));
});

test('SC-4 纯函数：无 roster / 空 tasks / 层值不在 LAYERS 内 ⇒ 零记录且**不 throw**', () => {
  const shapes = [
    [],
    [{ id: 'p1', layer: 'plan' }, { id: 'e1', layer: 'exec', roster: null }, { id: 'a1', layer: 'audit', roster: '   ' }],
    [{ id: 'x', layer: 'generic', roster: 'coder' }, { id: 'y', roster: 'coder' }],
    null,
  ];
  for (const shape of shapes) {
    assert.deepEqual(collectSeatLayerCollisions(shape), [],
      '零命中面须返回 []（纯函数不承载通道策略 ⇒ 任何形态都不得 throw）：' + JSON.stringify(shape));
  }
});

test('SC-5 纯函数：两席位各自跨层 ⇒ 每席位各一条（席位身份不合并）', () => {
  const hits = collectSeatLayerCollisions([
    { id: 'p1', layer: 'plan', roster: 'designer' },
    { id: 'e1', layer: 'exec', roster: 'coder' },
    { id: 'e2', layer: 'exec', roster: 'designer' },
    { id: 'a1', layer: 'audit', roster: 'coder' },
  ]);
  assert.deepEqual(hits.map((h) => h.seat), ['designer', 'coder'], '返回序 = 席位首次出现序');
  assert.equal(new Set(hits.map((h) => h.seat)).size, hits.length, '同一席位不得产两条（记录基数 = 每席位一条）');
  assert.deepEqual(hits[0].layers, ['plan', 'exec'], 'designer 的层集 = [plan, exec]');
  assert.deepEqual(hits[1].layers, ['exec', 'audit'], 'coder 的层集 = [exec, audit]');
});

test('SC-6 纯函数：roster 两侧空白须走既有 normalizeRoster 归一分组（禁自写第二份归一）', () => {
  const hits = collectSeatLayerCollisions([
    { id: 'e1', layer: 'exec', roster: '  coder  ' },
    { id: 'a1', layer: 'audit', roster: 'coder' },
  ]);
  assert.deepEqual(hits.map((h) => h.seat), ['coder'], 'trim 后同名 ⇒ 同一席位 ⇒ 一条');
});

// ═══════════════════════════════════════════════════════════════════════════════
// 二 · 工具层通道分档（四构造，AC-B2-1..4）
// ═══════════════════════════════════════════════════════════════════════════════

test('SC-AC-B2-1 team 正例：exec 与 audit 同席位 ⇒ 零 throw + 一条 ' + COLLISION_WARN
  + ' + 事件面**零新增**（静默集生效）', async () => {
  const { root, store, byName } = makeHarness('team-pos');
  try {
    const out = await byName.wave_plan.execute({
      batchId: 'sc-team-pos',
      tasks: threeTier({ rosterOf: { p1: 'designer', e1: 'coder', a1: 'coder' } }),
      channel: 'team',
      assembly: ASSEMBLY,
    }, SESS);

    const warns = collisionWarningsOf(out);
    assert.deepEqual(seatsOf(warns), ['coder'], '席位集须恰为 [coder]（第四轴唯一命中者）');
    assert.deepEqual(warns[0].layers, ['exec', 'audit'], '层集须为 [exec, audit]');
    assert.deepEqual(warns[0].lanes, ['e1', 'a1'], 'lanes 须为 [e1, a1]');
    assert.equal(fs.existsSync(batchFileOf(root, 'sc-team-pos')), true, 'team 档**不得**拒建批：批次 JSON 须在场');
    assert.deepEqual(Object.keys(out.lanes).sort(), ['a1', 'e1', 'p1'], '三条 lane 均入册');

    const evs = store.readBatch(SESS_ID, 'sc-team-pos')?.events ?? [];
    assert.deepEqual(evs.filter((e) => e && e.code === COLLISION_WARN), [],
      COLLISION_WARN + ' 已登进 WARN_SILENT_CODES ⇒ 必须**零事件**；实测='
      + JSON.stringify(evs.filter((e) => String(e?.code ?? '').includes('SEAT'))));
    assert.deepEqual(evs.filter((e) => e && e.type === FALLBACK_EVT), [],
      '漏登记会以 ' + FALLBACK_EVT + ' 兜底落地 ⇒ 必须零命中；实测='
      + JSON.stringify(evs.filter((e) => e && e.type === FALLBACK_EVT)));
    assert.equal(evs.length > 0, true, '对照：事件流须非空（否则「零命中」不具判别力）；实测类型集合='
      + JSON.stringify([...new Set(evs.map((e) => e?.type))]));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('SC-AC-B2-3 team 负控：同一席位的两条 lane 全在 exec 层 ⇒ 零告警、建批成功（合法复用不误伤）', async () => {
  const { root, byName } = makeHarness('team-neg');
  try {
    const out = await byName.wave_plan.execute({
      batchId: 'sc-team-neg',
      tasks: threeTier({
        rosterOf: { p1: 'designer', e1: 'coder', e2: 'coder', a1: 'supervisor' },
        execIds: ['e1', 'e2'],
      }),
      channel: 'team',
      assembly: ASSEMBLY,
    }, SESS);
    assert.deepEqual(collisionWarningsOf(out), [],
      '同层同席位 = 通道特征而非跨层兼任 ⇒ 零告警；实测=' + JSON.stringify(collisionWarningsOf(out)));
    assert.equal(fs.existsSync(batchFileOf(root, 'sc-team-neg')), true, '负控须建批成功');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('SC-AC-B2-2 dispatch 正例：同形跨层同席位但**不传 channel** ⇒ ' + COLLISION + ' 且零批次落盘', async () => {
  const { root, byName } = makeHarness('disp-pos');
  try {
    await assert.rejects(
      () => byName.wave_plan.execute({
        batchId: 'sc-disp-pos',
        tasks: threeTier({ rosterOf: { p1: 'designer', e1: 'coder', a1: 'coder' } }),
        assembly: ASSEMBLY,
        // 刻意**不传 channel**：缺省经 normalizeChannelDecl 早退为 {channel:'dispatch', declared:false}
      }, SESS),
      (e) => {
        assert.match(String(e.message), /^GATE_ROLE_INSTANCE_COLLISION/, '须命中**新码**（非既有 GATE_CHANNEL_UNRESOLVED）：' + e.message);
        assert.match(String(e.message), /coder/, '须回显席位名：' + e.message);
        assert.match(String(e.message), /exec\/audit/, '须回显层集：' + e.message);
        assert.match(String(e.message), /e1\/a1/, '须回显 lanes：' + e.message);
        assert.match(String(e.message), /team"\|"mixed/, '须给出两条正范式之一（通道降级面）：' + e.message);
        return true;
      },
      'dispatch 档跨层同席位须拒建批',
    );
    assert.equal(fs.existsSync(batchFileOf(root, 'sc-disp-pos')), false, '拒态须**零批次 JSON 落盘**');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('SC-AC-B2-4 dispatch 负控：同层同席位且不传 channel ⇒ 建批成功、零 throw（判据只咬跨层）', async () => {
  const { root, byName } = makeHarness('disp-neg');
  try {
    const out = await byName.wave_plan.execute({
      batchId: 'sc-disp-neg',
      tasks: threeTier({
        rosterOf: { p1: 'designer', e1: 'coder', e2: 'coder', a1: 'supervisor' },
        execIds: ['e1', 'e2'],
      }),
      assembly: ASSEMBLY,
    }, SESS);
    assert.deepEqual(collisionWarningsOf(out), [], 'dispatch 档同层同席位 ⇒ 零告警（不是被静默拒）');
    assert.equal(fs.existsSync(batchFileOf(root, 'sc-disp-neg')), true, 'dispatch 档负控须建批成功');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('SC-AC-B2-5 禁用构造反锁：显式 channel:"dispatch" + 有 roster ⇒ 被既有 GATE_CHANNEL_UNRESOLVED 抢答（不得代替 AC-B2-2）', async () => {
  const { root, byName } = makeHarness('forbidden');
  try {
    await assert.rejects(
      () => byName.wave_plan.execute({
        batchId: 'sc-forbidden',
        tasks: threeTier({ rosterOf: { p1: 'designer', e1: 'coder', a1: 'coder' } }),
        channel: 'dispatch',
        assembly: ASSEMBLY,
      }, SESS),
      (e) => {
        assert.match(String(e.message), /^GATE_CHANNEL_UNRESOLVED/,
          '该构造拿到的是**既有码**（通道一致性面）而非新码 ⇒ 用它证 AC-B2-2 即假绿：' + e.message);
        assert.equal(/GATE_ROLE_INSTANCE_COLLISION/.test(String(e.message)), false,
          '该构造**不得**出现新码（否则两门顺序被打乱）：' + e.message);
        return true;
      },
      '显式 dispatch + roster 必须被既有通道一致性判据先行拒绝',
    );
    assert.equal(fs.existsSync(batchFileOf(root, 'sc-forbidden')), false, '既有门拒态同样零批次落盘');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// ═══════════════════════════════════════════════════════════════════════════════
// 三 · 既有三轴零回归（同一批上，三轴的码与语义不得被本改动改写）
// ═══════════════════════════════════════════════════════════════════════════════

test('SC-REG-1 既有三轴并存：词法拒仍在 / 存在性告警仍在 / 消费覆盖告警仍在，且互不替代', async () => {
  // ① 词法面（fail-closed 拒）：非法席位名仍抛 GATE_ROSTER_INVALID，不得退化为任何新码/告警
  const lexical = makeHarness('reg-lex');
  try {
    assert.throws(
      () => buildWavePlan({ batchId: 'reg-lex', tasks: threeTier({ rosterOf: { e1: 'Coder One' } }) }),
      (e) => {
        assert.match(String(e.message), /^GATE_ROSTER_INVALID/, '词法面须仍为 fail-closed 拒：' + e.message);
        return true;
      },
      '词法非法席位名不得被新轴吞掉',
    );
    assert.equal(fs.existsSync(batchFileOf(lexical.root, 'reg-lex')), false, '词法拒态零批次落盘不变');
  } finally { fs.rmSync(lexical.root, { recursive: true, force: true }); }

  // ② 存在性面（告警不拒）：未知席位名仍产 WARN_ROSTER_UNKNOWN，且**不得**产本轴码
  const unknown = makeHarness('reg-unknown');
  try {
    const out = await unknown.byName.wave_plan.execute({
      batchId: 'reg-unknown',
      tasks: [{ id: 'a', cmd: 'x', roster: 'ghost-seat' }, { id: 'b', cmd: 'x', roster: 'coder' }],
      smoke: true,
    }, SESS);
    assert.deepEqual((out.warnings ?? []).filter((w) => /ROSTER/.test(String(w.code))).map((w) => w.roster),
      ['ghost-seat'], '存在性告警须逐字保留；实测=' + JSON.stringify(out.warnings));
    assert.deepEqual(collisionWarningsOf(out), [],
      '单层批不得被本轴误判（席位存在性 ≠ 跨层兼任）：' + JSON.stringify(out.warnings));
  } finally { fs.rmSync(unknown.root, { recursive: true, force: true }); }

  // ③ 消费覆盖面（告警不拒）：audit 认领 exec 却不消费其产物仍产 GATE_PAIRING_CARDINALITY_DRIFT
  const drift = makeHarness('reg-drift');
  try {
    const out = await drift.byName.wave_plan.execute({
      batchId: 'reg-drift',
      tasks: [
        { id: 'p1', layer: 'plan', role: 'designer', produce: ['plan/spec.md'], roster: 'designer', cmd: 'plan-it' },
        { id: 'e1', layer: 'exec', role: 'coder', consume: ['plan/spec.md'], outputs: ['exec/e1.md'], deps: ['p1'], roster: 'coder', cmd: 'run' },
        // consume 只锚 plan、不消费 exec/e1.md ⇒ 认领即未消费
        { id: 'a1', layer: 'audit', role: 'reviewer', consume: ['plan/spec.md'], produce: ['audit/a1.md'], deps: ['e1'], roster: 'supervisor', cmd: 'review-it' },
      ],
      assembly: ASSEMBLY,
    }, SESS);
    assert.deepEqual((out.warnings ?? []).filter((w) => w.code === 'GATE_PAIRING_CARDINALITY_DRIFT').map((w) => w.task),
      ['a1'], '配对基数漂移告警须逐字保留；实测=' + JSON.stringify(out.warnings));
    assert.deepEqual(collisionWarningsOf(out), [],
      '本构造无跨层同席位 ⇒ 新轴必须零命中（不抢答既有轴）：' + JSON.stringify(out.warnings));
  } finally { fs.rmSync(drift.root, { recursive: true, force: true }); }
});
