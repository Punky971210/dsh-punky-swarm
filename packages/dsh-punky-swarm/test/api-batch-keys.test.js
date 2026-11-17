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

// G-2（2026-09-18 清理波 · TD-21 / N-13 回归锁）：`/batch` 响应键面 + `lanesGate` 批级读收敛。
//   · P-1 面板读端**七新键在场**（`danglingLanes` / `handoffs` / `assembly` / `teamAsset` / `chain` /
//     `lanesGate` / `aipSession`；证据面 `lib/api.js:129-140`）。**条件键** `manager`（`api.js:131`）/
//     `smoke`（`api.js:135`）按条件缺省属**正确**（无值不写键），本用例按负向断言锁死「不写空占位键」。
//   · P-2 批级视图（`store.gateStatusMapOfBatch`）逐 lane 与**逐 lane 兼容外壳**（`store.gateStatus`）
//     `deepStrictEqual` **全等**（TD-21 保留面：外壳签名/形状/语义逐字不变）。
//   · P-3 **读计数**（AC-07 双口径）：`lanesGate` 投影段对批次 JSON 的 `fs.readFileSync` 次数 = **1**，
//     且**不随 lane 数增长**；`lib/api.js:96` 的 handler 自身 `store.readBatch` 那 1 次**不可消除**，
//     故按「整请求读数 − handler 基线读数」计（字面「=1」只对**投影段**成立，不得按整请求字面值判）。
// 纪律：夹具一律走真实写入口（`buildWavePlan` + `store.createBatch`），禁手写裸 JSON 绕过校验；
//   本文件零写项目盘（夹具落在 `os.tmpdir()`，退出时清理）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApi } from '../lib/panel/api.js';
import { createStore } from '../lib/state/store.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import * as aipFormat from '../lib/comms/aip-format.js';
// 【L1 拆分后】判据三纯函数装配态走 `corePort('store').project`；本夹具直调 `createApi`（无装配）⇒
//   显式注入**同一函数引用**（与 `lib/index.js#createStorePort` 的 `project` 组同源，非复制实现）。
import { danglingLanesOf } from '../lib/state/dangling.js';
import { smokeOf } from '../lib/state/gates.js';
import { poolViewOf } from '../lib/tools/task-tools.js';
// S1 改写用：settled 事件类型必须来自真源常量（不写字面量），与 api.js 的消费方式同源。
import * as EVT from '../lib/state/event-types.js';
// 产物落盘走**共享 helper**（`gate-fixture.mjs#seedArtifacts`），不另起本地同名实现 ——
//   `fixture-helper-ledger.test.js` F4-1 会拦「本地 function 名 与 共享导出名 相交」。
import { seedArtifacts } from './helpers/gate-fixture.mjs';

const project = { danglingLanesOf, smokeOf, poolViewOf };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-api-batch-keys-'));
const store = createStore(root);
const S = 'sess-batch-keys';

/** 合规三层批（plan → N×exec → audit）。`team` 显式声明 `software-team`（其资产含顶层 `chain`
 *  ⇒ `/batch` 的 `chain` 回显键在场），并显式声明 `assembly`（⇒ `assembly` 键在场）。 */
function makeBatch(batchId, laneIds) {
  const tasks = [
    { id: 'p1', layer: 'plan', produce: ['plan/spec.md'], cmd: 'spec' },
    ...laneIds.map((id) => ({
      id, layer: 'exec', consume: ['plan/spec.md'], outputs: ['exec/' + id + '.md'], cmd: 'run', deps: ['p1'],
    })),
    {
      id: 'a1', layer: 'audit',
      consume: ['plan/spec.md', ...laneIds.map((i) => 'exec/' + i + '.md')],
      produce: ['audit/a1.md'], cmd: 'review', deps: laneIds,
    },
  ];
  const plan = buildWavePlan({ batchId, team: 'software-team', tasks });
  store.createBatch(S, { batchId, wavePlan: plan, assembly: { auditLane: 'a1' } });
  return store.readBatch(S, batchId);
}

const FIVE = ['e1', 'e2', 'e3', 'e4', 'e5'];
const batchFive = makeBatch('b-five', FIVE);
// N=1 批的 lane 声明（单一真源：夹具构造与身份断言共用，避免 'e1' 写两处而漂移）
const BATCH_ONE_LANES = ['e1'];
const batchOne = makeBatch('b-one', BATCH_ONE_LANES);

const routes = [];
const ctx = { webServer: { register: (r) => { routes.push(r); return () => {}; } } };
const api = createApi(ctx, { store, root, aipFormat, project });
const batchRoute = routes.find((x) => x.path === '/api/dsh-punky-swarm/batch');

function invokeBatch(batchId) {
  let status = 0;
  let body = null;
  const res = { writeHead(s) { status = s; }, end(b) { body = JSON.parse(b); } };
  batchRoute.handler({ url: '/api/dsh-punky-swarm/batch?batchId=' + batchId + '&session=' + S }, res);
  return { status, body };
}

/** `fs.readFileSync` 计数桩：只统计**指定批次 JSON** 路径的调用（其余路径一律透传，判据不外溢）。
 *  有效前提：`lib/state/{gates,store}.js` 均以 `import fs from 'node:fs'`（default 绑定，同一对象）
 *  ⇒ 打桩可见；桩有效性由 P-3 的 ① 步（逐 lane 外壳读数 = lane 数）自证。 */
function instrumentBatchReads(files) {
  const original = fs.readFileSync;
  const hits = new Map(files.map((f) => [path.resolve(f), 0]));
  fs.readFileSync = function countedReadFileSync(file, ...rest) {
    if (typeof file === 'string') {
      const key = path.resolve(file);
      if (hits.has(key)) hits.set(key, hits.get(key) + 1);
    }
    return original.apply(this, [file, ...rest]);
  };
  return {
    hits: (f) => hits.get(path.resolve(f)),
    reset: () => { for (const k of hits.keys()) hits.set(k, 0); },
    restore: () => { fs.readFileSync = original; },
  };
}

test.after(() => {
  api.dispose();
  fs.rmSync(root, { recursive: true, force: true });
});

// ── P-1：面板读端键在场（`chain` / `teamAsset` 两键**已随退役删净**，D-4 + T-7）──────────
test('P-1 键在场：danglingLanes / handoffs / assembly / lanesGate / aipSession（`chain`·`teamAsset` 条件键已删净）', () => {
  const r = invokeBatch('b-five');
  assert.equal(r.status, 200);
  // 【2026-09-27 批 3 · T-15/D-6 等值反转（面仍在：`batch_status` 键集判定）】沿革：
  //   ① 原 `chain` 为**必在场键**；② 2026-09-26 资产瘦身后降为**条件键**（无 chain 段 ⇒ 不写键）；
  //   ③ 本批 Leader 裁决 **D-4 = 链回显面删净**（`core.js` 侧 `batch_status.chain` 删除，A-8）
  //     + **T-7** 资产回显面删除（`batch_status.teamAsset` 键删除，`exec/consumers.md` §二.6）
  //   ⇒ 真值反转为：两键**恒不在场**（而非「条件在场」）。断言强度不减：原为 `!('chain' in body)`
  //     的负向锁，现并列保留并**新增** `teamAsset` 的同形负向锁（严格 `in` 判定，非 `== null` 放宽）。
  assert.ok(!('chain' in r.body), '链回显面已删净（D-4）⇒ 不得写 chain 键');
  assert.ok(!('teamAsset' in r.body), '资产回显面已删净（T-7）⇒ 不得写 teamAsset 键');
  for (const key of ['danglingLanes', 'handoffs', 'assembly', 'lanesGate', 'aipSession']) {
    assert.ok(Object.prototype.hasOwnProperty.call(r.body, key), '缺键: ' + key);
  }
  // 条件键缺省（未登记 Manager、非冒烟批）⇒ **不写键**（不是 `null` 之类的空占位）
  assert.ok(!('manager' in r.body), 'manager 未登记时不得写键');
  assert.ok(!('smoke' in r.body), '非冒烟批不得写 smoke 键');
  // lanesGate 键面 = lanes 键面（逐 lane 视图齐备，键序与批次 lanes 同源）
  assert.deepEqual(Object.keys(r.body.lanesGate), Object.keys(r.body.lanes));
  assert.deepEqual(Object.keys(r.body.lanes), ['p1', ...FIVE, 'a1']);
  // 读端增量不得改动既有键语义（抽样：lanes / phase / eventCount 保持在场）
  assert.equal(r.body.phase, 'planning');
  assert.ok(Array.isArray(r.body.recentEvents) && r.body.recentEvents.length > 0);
});

// ── P-2：批级视图逐 lane 与兼容外壳深比较全等 ────────────────────────────────
test('P-2 gateStatusMapOfBatch 与逐 lane gateStatus 深比较全等（兼容外壳保留）', () => {
  // 兼容外壳仍在场（TD-21 保留面）：三个入口同面导出
  assert.equal(typeof store.gateStatus, 'function');
  assert.equal(typeof store.gateStatusOfBatch, 'function');
  assert.equal(typeof store.gateStatusMapOfBatch, 'function');

  const map = store.gateStatusMapOfBatch(S, 'b-five');
  const lanesOfBatch = Object.keys(batchFive.lanes);
  assert.deepEqual(Object.keys(map), lanesOfBatch);
  for (const lane of lanesOfBatch) {
    assert.deepEqual(map[lane], store.gateStatus(S, 'b-five', lane), 'lane 视图与逐 lane 外壳不等: ' + lane);
  }
  // 批级入口与对外稳定名同源（同一次读批、同形状）
  assert.deepEqual(store.gateStatusOfBatch(S, 'b-five'), map);
  // 视图取值抽样（层归属 / 缺失清单面仍在）
  assert.equal(map.e2.layer, 'exec');
  assert.deepEqual(map.e2.produceMissing, []);
  assert.deepEqual(map.p1.produceMissing, ['plan/spec.md']);
  // 【2026-09-27 运行时回调指引】`contractProblems` 现 = 判据项 + 1 条「【怎么做】」指引项
  //   ⇒ 断言**按语义拆分**：判据项仍 1 条；指引项在场（用户裁「用回调锁行为」的落地证据）
  const p1Problems = map.p1.contractProblems;
  assert.equal(p1Problems.filter((x) => !String(x).startsWith('【怎么做】')).length, 1);
  assert.ok(p1Problems.some((x) => String(x).startsWith('【怎么做】')), '拒态须带运行时指引：' + JSON.stringify(p1Problems));
});

// ── P-3：读计数（AC-07 双口径）───────────────────────────────────────────────
test('P-3 lanesGate 投影段读批 = 1 次，且不随 lane 数增长', () => {
  const fileFive = store.batchFile(S, 'b-five');
  const fileOne = store.batchFile(S, 'b-one');
  const laneCountFive = Object.keys(batchFive.lanes).length;
  const stub = instrumentBatchReads([fileFive, fileOne]);
  try {
    // ① 桩有效性自证 + 逐 lane 外壳的读数形态（= 改前 `api.js:138` 的逐 lane 展开：N 次）
    stub.reset();
    for (const lane of Object.keys(batchFive.lanes)) store.gateStatus(S, 'b-five', lane);
    assert.equal(stub.hits(fileFive), laneCountFive, '逐 lane 外壳读数应 = lane 数（桩有效性自证）');

    // ② handler 自身读的可见基线（`lib/api.js:96` 的 `store.readBatch`，AC-07 明示不可消除）
    stub.reset();
    store.readBatch(S, 'b-five');
    const handlerBaseline = stub.hits(fileFive);
    assert.equal(handlerBaseline, 1);

    // ③ 整请求读数 ⇒ 投影段读数 = 总读数 − handler 基线（严格口径：= 1）
    stub.reset();
    const rFive = invokeBatch('b-five');
    assert.equal(rFive.status, 200);
    const totalFive = stub.hits(fileFive);
    assert.equal(totalFive - handlerBaseline, 1, 'lanesGate 投影段读批数应为 1（改前 = lane 数）');

    // ④ 整体口径（防误判）：N=1 批的总读数与 N=6 批相等 ⇒ 不随 lane 数增长
    stub.reset();
    store.readBatch(S, 'b-one');
    const baselineOne = stub.hits(fileOne);
    stub.reset();
    const rOne = invokeBatch('b-one');
    assert.equal(rOne.status, 200);
    const totalOne = stub.hits(fileOne);
    assert.equal(totalOne - baselineOne, 1, 'N=1 批的投影段读批数同样为 1');
    assert.equal(totalOne, totalFive, '总读数不得随 lane 数增长');
    // 身份数组（替代 `Object.keys(batchOne.lanes).length === 3`）：
    // 3 = plan p1 + exec e1 + audit a1（见 `makeBatch` :46-56 的三段构造）。
    // 计数形态只能报「期望 3 实得 2」，证不出**缺的是哪条 lane**；身份数组直接点名。
    const laneKeys = Object.keys(batchOne.lanes).sort();
    const expectLanes = ['p1', ...BATCH_ONE_LANES, 'a1'].sort();
    const laneMissing = expectLanes.filter((k) => !laneKeys.includes(k));
    const laneExtra = laneKeys.filter((k) => !expectLanes.includes(k));
    assert.deepEqual([laneMissing, laneExtra], [[], []],
      'b-one 的 lane 集合须与夹具声明身份相等：缺 [' + laneMissing.join(', ') + '] 多 [' + laneExtra.join(', ') + ']');
  } finally {
    stub.restore();
  }
});

// ── P-4：`upgrades` 的**行为**判据（替代 `api-evt.test.js` 的源码文本断言 S1）──────────────
//   背景：`api-evt.test.js:31` 原断言「api.js 源码里出现 `EVT.EVT_MEMBER_SETTLED`」，属**实现绑定**
//   （断言源码长得像，不断言跑起来对不对）。按用户 2026-11-16 裁决 S1 = 「能写出等价行为断言 ⇒ 改写」，
//   此处用 P-1 已有的 handler 夹具驱动 `/api/dsh-punky-swarm/batch`，直接断言**可观察的响应键**。
//
//   判据（api.js:109-118 的三段逻辑）：
//     ① 事件 `type=member.settled` 且 `from=review` 且 `to=running` ⇒ 计入该 lane 的 attempts；
//     ② attempts ≥ 3 且该 lane 当前态 ∈ {review, failed} ⇒ `upgrades[lane] = true`；
//     ③ 其余情形一律 false。
//   ⚠ 带**对照组**：2 次必须 false（证明阈值真的在起作用，不是「有事件就 true」的恒真式），
//     且 `from` 非 review 的 3 次事件必须 false（证明判据真的按 from/to 过滤，不是只数条数）。
test('P-4 `upgrades` 行为面：3 次 review→running 的 settled 事件才越线（2 次 / 错 from 均为 false）', () => {
  const lane = 'e1';
  // ⚠ 只在**本条**的批上落产物：`makeBatch` 的既有夹具依赖「产物不在场」的读数（P-1/P-3 用它判 gates），
  //   全局 seed 会翻转那些断言。故 seed 收在本用例内。
  const makeUpgradeBatch = (batchId) => { makeBatch(batchId, [lane]); seedArtifacts(root, S, batchId, [lane], { spec: 'plan/spec.md' }); };
  const pushSettled = (batchId, from, to, times) => {
    for (let i = 0; i < times; i++) {
      store.appendEvent(S, batchId, EVT.EVT_MEMBER_SETTLED, { lane, from, to, reason: 'rework' });
    }
  };

  // 实验批：lane 停在 review（upgrades 的另一半条件是「当前态 ∈ {review, failed}」）
  const bPos = 'b-upg-pos';
  makeUpgradeBatch(bPos);
  store.setMember(S, bPos, lane, 'running');
  store.setMember(S, bPos, lane, 'review');
  pushSettled(bPos, 'review', 'running', 2);
  assert.equal(invokeBatch(bPos).body.upgrades[lane], false,
    '控制组：2 次未达阈值 ⇒ upgrades 必须 false（阈值真的在起作用）');
  pushSettled(bPos, 'review', 'running', 1);
  assert.equal(invokeBatch(bPos).body.upgrades[lane], true,
    '实验组：第 3 次达阈值 ⇒ upgrades 必须 true（S1 的行为等价面）');

  // 负向对照：3 次但 from 不是 review ⇒ 不计入（判据按 from/to 过滤，不是只数条数）
  const bNeg = 'b-upg-neg';
  makeUpgradeBatch(bNeg);
  store.setMember(S, bNeg, lane, 'running');
  store.setMember(S, bNeg, lane, 'review');
  pushSettled(bNeg, 'running', 'merged', 3);
  assert.equal(invokeBatch(bNeg).body.upgrades[lane], false,
    '负向对照：from≠review ⇒ 不得计入（否则判据退化成「数 settled 事件条数」）');

  // 负向对照②：3 次 review→running 但 lane 当前态是 pending ⇒ 不得 true
  const bState = 'b-upg-state';
  makeUpgradeBatch(bState);
  pushSettled(bState, 'review', 'running', 3);
  assert.equal(invokeBatch(bState).body.upgrades[lane], false,
    '负向对照：lane 当前态非 {review, failed} ⇒ 不得 true（另一半条件真的在起作用）');
});
