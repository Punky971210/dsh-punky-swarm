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

// longrun 长程豁免「授予面」单测（exec 层 e-exempt-core）——覆盖 plan/spec.md「验收标准」A/B/C 组 +
// 「关键设计取舍与反例」的对应条目（不改 lanes[lane] 字符串 / 未知 type 拒 / 无值不写键 / 撤销须显式调用）。
//
// 覆盖清单：
//   A1-A4 授予（pending→running / idle→running、档位倍率、显式覆盖、tierMultiplier 留痕）
//   A5    授予事件与迁移同一次写盘（同一批次 JSON 读取即见，无中间态）
//   A6    无 exempt 的既有派发：不含 laneExempt 键、无 lane.exempt.*、member.settled 载荷逐字段不变（回归）
//   B7-B8 非派发面带 exempt → GATE_EXEMPT_NOT_DISPATCH（review/pending/idle），零写入零事件
//   B9    member_settle 路径的参数位（store.setMember 第 6 参）带 exempt → GATE_EXEMPT_NOT_DISPATCH
//   B10   载荷结构非法 → GATE_EXEMPT_INVALID（5 类）
//   B11   未知 type → GATE_EXEMPT_TYPE_UNKNOWN（错误文本含合法值清单）
//   C12   显式撤销成功（条目消失、表空整键删除、恰一条 lane.exempt.revoked）
//   C13   无既有豁免撤销 → GATE_EXEMPT_REVOKE_REQUIRED
//   C14   revokeExempt 与 status 并用 → GATE_EXEMPT_NOT_DISPATCH（工具面）
//   C15   撤销不改成员状态（lanes 不变、无新增 member.settled）
//   J38/J39 工具面注册（总数面权威见 test/tools.test.js 冻结名单）；member_set_status 新参透传；member_settle 调用点仍 5 参
//   反例  工具层旧调用（不带 exempt/不带 status）仍可用；空表不留空对象键
//
// 纪律：本文件走隔离 home 预载运行（package.json test 脚本 / gate 命令均带 --import preload），
//   测试内只写系统临时根（mkdtempSync），不触真实 ~/.dsh。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/state/store.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { createTools } from '../lib/tools/register.js';
import { LANE_EXEMPT_TYPES, LANE_EXEMPT_TIERS, EXEMPT_GATE_CODES, tierMultiplierOf, validateExemptPayload, normalizeExemptPayload } from '../lib/state/lane-exempt.js';
import { EVT_LANE_EXEMPT_GRANTED, EVT_MEMBER_SETTLED } from '../lib/state/event-types.js';
// 【P1 · 2026-11-05】**去掉了 `EVT_LANE_EXEMPT_REVOKED` 的导入** —— 撤销面已整体移除（用户裁决「删掉 revokeExempt」）。
//   `EVT_LANE_EXEMPT_CLEARED` 保留（有独立读端：exemptClearedAtOf → longrun → state-surface）。
import { threeTierTasks, seedArtifacts, assessC } from './helpers/gate-fixture.mjs';

const S = 'sess-ex';

// 每个测试独立的临时根 + 真实 store（不共享状态，避免用例间顺序耦合）
function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-exempt-'));
  const store = createStore(root);
  return { root, store };
}

// 造一个 running 批次（lanes 全 pending；可指定 lane 集合）
function mkBatch(store, batchId, laneIds = ['l1']) {
  const plan = buildWavePlan({ batchId, tasks: laneIds.map((id) => ({ id, cmd: 'work' })) });
  store.createBatch(S, { batchId, wavePlan: plan, phase: 'running' });
  return plan;
}

function eventsOf(store, batchId, type) {
  return (store.readBatch(S, batchId)?.events ?? []).filter((e) => e.type === type);
}

// 工具面夹具（真实 createTools + 真实 store；EXEC_SESS 会话 = 批所在会话）
function toolsFixture(root, store, sessionId = 'sess-tools') {
  const registered = [];
  const ctx = { tools: { register: (t) => registered.push(t) }, logger: console };
  const { tools } = createTools(ctx, { store, root });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  // G1 前置（新门禁）：`member_set_status` 属 C 档动作 ⇒ 工具面夹具先把本会话评估为 C（同 assign_check 落盘函数）
  assessC(store, sessionId, { rationale: 'fixture：longrun 豁免套件工具面前置评估（成员面治理 ⇒ C 档）' });
  return { tools, registered, byName, EXEC_SESS: { agent: { session: { id: sessionId } } } };
}

// ── 0. 档位表 / 载荷校验单点（lane-exempt.js）──

;

// ── A. 授予（派发面）──

test('EX-A1: pending→running 带 exempt{ai-render} → laneExempt 记录齐全（grantedFrom=pending，8×）', () => {
  const { store } = setup();
  mkBatch(store, 'b-a1');
  const b = store.setMember(S, 'b-a1', 'l1', 'running', null, { type: 'ai-render' });
  assert.equal(b.lanes.l1, 'running'); // lanes 仍是字符串（未被对象化）
  assert.equal(typeof b.lanes.l1, 'string');
  const g = b.laneExempt.l1;
  assert.equal(g.grantedFrom, 'pending');
  assert.equal(g.type, 'ai-render');
  assert.equal(g.multiplier, 8);
  assert.equal(g.tierMultiplier, 8);
  assert.equal(g.stalled, true); // 缺省 true
  assert.ok(!Number.isNaN(Date.parse(g.grantedAt)) && g.grantedAt.endsWith('Z'), 'grantedAt 须为 ISO：' + g.grantedAt);
});

test('EX-A2: idle→running 带 exempt{large-download} → grantedFrom=idle、multiplier=6', () => {
  const { root, store } = setup();
  // 【r2 同步 · B2/B3/A1】旧 fixture 的 lane 无 layer，`l1` 无法结算到 merged
  //   （exit 门拒 `GATE_LANE_LAYER_MISSING`）⇒ 改用合规三层批 + 声明产物在场。
  const plan = buildWavePlan({ batchId: 'b-a2', tasks: threeTierTasks(['l1']) });
  store.createBatch(S, { batchId: 'b-a2', wavePlan: plan, phase: 'running' });
  seedArtifacts(root, S, 'b-a2', ['l1']);
  store.setMember(S, 'b-a2', 'l1', 'running');
  store.setMember(S, 'b-a2', 'l1', 'review');
  store.setMember(S, 'b-a2', 'l1', 'merged', '夹具 EX-A2：先把 l1 推到终态，再经恢复路径落 idle 后重派验豁免继承');
  // 终态无后继 → 经恢复路径把成员落 idle 后重派（等价重启冷窗后的 idle→running 授予通道）
  const batch = store.readBatch(S, 'b-a2');
  batch.lanes.l1 = 'idle';
  fs.writeFileSync(store.batchFile(S, 'b-a2'), JSON.stringify(batch, null, 2));
  const b = store.setMember(S, 'b-a2', 'l1', 'running', null, { type: 'large-download' });
  assert.equal(b.laneExempt.l1.grantedFrom, 'idle');
  assert.equal(b.laneExempt.l1.multiplier, 6);
  assert.equal(b.laneExempt.l1.tierMultiplier, 6);
});

test('EX-A3: exempt{type:none} → 默认 4×（倍率 = 档位表 > 内置兜底）', () => {
  const { store } = setup();
  mkBatch(store, 'b-a3');
  const b = store.setMember(S, 'b-a3', 'l1', 'running', null, { type: 'none' });
  assert.equal(b.laneExempt.l1.multiplier, 4);
  assert.equal(b.laneExempt.l1.tierMultiplier, 4);
});

test('EX-A4: 显式 multiplier 覆盖档位，tierMultiplier 保留原档位留痕', () => {
  const { store } = setup();
  mkBatch(store, 'b-a4');
  const b = store.setMember(S, 'b-a4', 'l1', 'running', null, { type: 'ai-render', multiplier: 3 });
  assert.equal(b.laneExempt.l1.multiplier, 3);        // 生效 = 显式
  assert.equal(b.laneExempt.l1.tierMultiplier, 8);    // 档位原值留痕（可辨「用户显式覆盖」）
});

test('EX-A5: 授予事件与迁移同一次写盘；载荷字段齐备且 grantedFrom 可回溯', () => {
  const { store } = setup();
  mkBatch(store, 'b-a5');
  store.setMember(S, 'b-a5', 'l1', 'running', null, { type: 'dep-install', multiplier: 5, stalled: false });
  // 同一批次 JSON 读取即见（无中间态：不存在「lane 已 running 但 laneExempt 未落盘」的窗口）
  const onDisk = JSON.parse(fs.readFileSync(store.batchFile(S, 'b-a5'), 'utf8'));
  assert.equal(onDisk.lanes.l1, 'running');
  assert.equal(onDisk.laneExempt.l1.multiplier, 5);
  const gs = eventsOf(store, 'b-a5', EVT_LANE_EXEMPT_GRANTED);
  assert.equal(gs.length, 1, '每次成功授予恰一条 lane.exempt.granted');
  const g = gs[0];
  assert.equal(g.lane, 'l1');
  assert.equal(g.from, 'pending');
  assert.equal(g.to, 'running');
  assert.equal(g.grantedFrom, 'pending');
  // 事件名键 `type` 承载事件名（引擎读端按 e.type 过滤/呈现，不可被载荷占用）→ 豁免类型读 exemptType
  assert.equal(g.exemptType, 'dep-install');
  assert.equal(g.multiplier, 5);
  assert.equal(g.tierMultiplier, 4);
  assert.equal(g.stalled, false);
  // 事件顺序：授予在本次 member.settled 之前（同批落盘）
  const types = store.readBatch(S, 'b-a5').events.map((e) => e.type);
  assert.ok(types.indexOf(EVT_LANE_EXEMPT_GRANTED) < types.lastIndexOf(EVT_MEMBER_SETTLED));
});

test('EX-A5b: 重复/叠加授予以最后一次为准（不阻塞 idle→running 重派），事件逐次留痕', () => {
  const { store } = setup();
  mkBatch(store, 'b-a5b');
  store.setMember(S, 'b-a5b', 'l1', 'running', null, { type: 'none' });
  store.setMember(S, 'b-a5b', 'l1', 'review');
  // review → running 非法；走恢复落 idle 后重派（新 stint 授予覆盖旧记录）
  const batch = store.readBatch(S, 'b-a5b');
  batch.lanes.l1 = 'idle';
  fs.writeFileSync(store.batchFile(S, 'b-a5b'), JSON.stringify(batch, null, 2));
  const b = store.setMember(S, 'b-a5b', 'l1', 'running', null, { type: 'ai-render' });
  assert.equal(b.laneExempt.l1.type, 'ai-render');       // 覆盖为最新
  assert.equal(b.laneExempt.l1.multiplier, 8);
  assert.equal(b.laneExempt.l1.grantedFrom, 'idle');
  assert.equal(eventsOf(store, 'b-a5b', EVT_LANE_EXEMPT_GRANTED).length, 2); // 两次授予两次留痕
});

test('EX-A6: 无 exempt 的既有派发零变化（不含 laneExempt 键、无 lane.exempt.*、member.settled 载荷不变）', () => {
  const { store } = setup();
  mkBatch(store, 'b-a6');
  const b = store.setMember(S, 'b-a6', 'l1', 'running');
  assert.equal(Object.prototype.hasOwnProperty.call(b, 'laneExempt'), false, '无豁免 -> 不写 laneExempt 键');
  const raw = JSON.parse(fs.readFileSync(store.batchFile(S, 'b-a6'), 'utf8'));
  assert.equal(Object.prototype.hasOwnProperty.call(raw, 'laneExempt'), false);
  assert.equal(eventsOf(store, 'b-a6', EVT_LANE_EXEMPT_GRANTED).length, 0);
  assert.equal(eventsOf(store, 'b-a6', 'lane.exempt.revoked').length, 0);  // 撤销面已删（用字面量，不再引常量）
  const settled = eventsOf(store, 'b-a6', EVT_MEMBER_SETTLED);
  assert.equal(settled.length, 1);
  assert.deepEqual(settled[0], { ts: settled[0].ts, type: 'member.settled', lane: 'l1', from: 'pending', to: 'running', note: null });
});

test('EX-A6b: 多 lane 批次只给一个 lane 授予 → 表内只含该 lane（其余 lane 零噪音）', () => {
  const { store } = setup();
  mkBatch(store, 'b-a6b', ['l1', 'l2']);
  store.setMember(S, 'b-a6b', 'l1', 'running', null, { type: 'ai-render' });
  store.setMember(S, 'b-a6b', 'l2', 'running');
  const b = store.readBatch(S, 'b-a6b');
  assert.deepEqual(Object.keys(b.laneExempt), ['l1']);
});

// ── B. 拒绝（派发面限制）──

test('EX-B7: exempt 出现在 to!=running → GATE_EXEMPT_NOT_DISPATCH，且状态与 JSON 零变化', () => {
  const { store } = setup();
  mkBatch(store, 'b-b7');
  store.setMember(S, 'b-b7', 'l1', 'running');
  const before = fs.readFileSync(store.batchFile(S, 'b-b7'), 'utf8');
  assert.throws(
    () => store.setMember(S, 'b-b7', 'l1', 'review', null, { type: 'none' }),
    /GATE_EXEMPT_NOT_DISPATCH/,
  );
  assert.equal(fs.readFileSync(store.batchFile(S, 'b-b7'), 'utf8'), before, '拒绝路径必须零写入');
  assert.equal(eventsOf(store, 'b-b7', EVT_LANE_EXEMPT_GRANTED).length, 0);
});

test('EX-B8: pending / idle 自身（非派发面）带 exempt → 同样 GATE_EXEMPT_NOT_DISPATCH', () => {
  const { store } = setup();
  mkBatch(store, 'b-b8');
  assert.throws(() => store.setMember(S, 'b-b8', 'l1', 'pending', null, { type: 'none' }), /GATE_EXEMPT_NOT_DISPATCH/);
  assert.throws(() => store.setMember(S, 'b-b8', 'l1', 'idle', null, { type: 'none' }), /GATE_EXEMPT_NOT_DISPATCH/);
  assert.equal(Object.prototype.hasOwnProperty.call(store.readBatch(S, 'b-b8'), 'laneExempt'), false);
});

test('EX-B9: member_settle 路径的参数位（第 6 参）带 exempt 亦拒（merged/failed/conflict 三态）', () => {
  const { store } = setup();
  // merged：经 5 参调用点不可传（工具面），此处直调 store 证明「内部路径传入亦拒」
  mkBatch(store, 'b-b9a');
  store.setMember(S, 'b-b9a', 'l1', 'running');
  store.setMember(S, 'b-b9a', 'l1', 'review');
  assert.throws(() => store.setMember(S, 'b-b9a', 'l1', 'review', null, { type: 'none' }), /GATE_EXEMPT_NOT_DISPATCH/);
  // failed / conflict：running → 终态的同族路径
  mkBatch(store, 'b-b9b');
  store.setMember(S, 'b-b9b', 'l1', 'running');
  assert.throws(() => store.setMember(S, 'b-b9b', 'l1', 'failed', 'boom', { type: 'none' }), /GATE_EXEMPT_NOT_DISPATCH/);
  mkBatch(store, 'b-b9c');
  store.setMember(S, 'b-b9c', 'l1', 'running');
  assert.throws(() => store.setMember(S, 'b-b9c', 'l1', 'conflict', 'rej', { type: 'none' }), /GATE_EXEMPT_NOT_DISPATCH/);
});

test('EX-B10: 载荷结构非法五类 → GATE_EXEMPT_INVALID', () => {
  const { store } = setup();
  mkBatch(store, 'b-b10');
  const bad = [
    'ai-render',                             // 字符串而非对象
    {},                                      // 缺 type
    { type: 'none', multiplier: 0 },         // 越下界（0 会收紧阈值）
    { type: 'none', multiplier: 101 },       // 越上界
    { type: 'none', stalled: 'yes' },        // stalled 非布尔
  ];
  for (const p of bad) {
    assert.throws(() => store.setMember(S, 'b-b10', 'l1', 'running', null, p), /GATE_EXEMPT_INVALID/, JSON.stringify(p));
  }
  // 非有限数亦拒（NaN / Infinity）
  assert.throws(() => store.setMember(S, 'b-b10', 'l1', 'running', null, { type: 'none', multiplier: NaN }), /GATE_EXEMPT_INVALID/);
  assert.throws(() => store.setMember(S, 'b-b10', 'l1', 'running', null, { type: 'none', multiplier: Infinity }), /GATE_EXEMPT_INVALID/);
  // 全部拒绝 → 零写入（既未建 laneExempt 键，也未被自动 skipped/派发）
  const b = store.readBatch(S, 'b-b10');
  assert.equal(b.lanes.l1, 'pending');
  assert.equal(Object.prototype.hasOwnProperty.call(b, 'laneExempt'), false);
  assert.equal(eventsOf(store, 'b-b10', EVT_LANE_EXEMPT_GRANTED).length, 0);
});

test('EX-B11: 未知 type → GATE_EXEMPT_TYPE_UNKNOWN，错误文本含合法值清单（不静默取 4×）', () => {
  const { store } = setup();
  mkBatch(store, 'b-b11');
  let err = null;
  try {
    store.setMember(S, 'b-b11', 'l1', 'running', null, { type: 'gpu-train' });
  } catch (e) { err = e; }
  assert.ok(err, '未知 type 必须拒（不静默降级）');
  assert.match(err.message, /GATE_EXEMPT_TYPE_UNKNOWN/);
  for (const t of LANE_EXEMPT_TYPES) assert.ok(err.message.includes(t), '错误文本须含合法值 ' + t);
  assert.equal(store.readBatch(S, 'b-b11').lanes.l1, 'pending');
});

// ── C. 撤销（显式调用）──

test('EX-J38: member_set_status 参数表按冻结清单扩两键，既有 4 键与顺序不变（总数面权威见 test/tools.test.js 冻结名单）', () => {
  const { store, root } = setup();
  const { byName } = toolsFixture(root, store);
  // 【R-1/T-10 · 2026-10-09 批 `engine-techdebt-cleanup-r2-20261008`】原「工具总数断言 + 旧计数叙事」
  //   原「工具总数断言（length 字面量）」已删：缺省注册集总数面的**唯一权威** = `test/tools.test.js` 的
  //   `TOOL_NAMES` 精确集合断言；本用例**被检面** = `member_set_status` 参数表，与总数无关（防双权威漂移）。
  const ms = byName.member_set_status;
  // 【批 `punky-engine-pure-spec` · plan M-4 改写】`parameters` 现为**作者面 DSL**（键 → 属性规格的平铺
  //   映射）；必填不再由宿主编译成同级 `required:[]` 数组，而由 per-property `required:true` 旗标表达
  //   ⇒ 读面从 `parameters.properties` 改为 `parameters`，必填判据从 `required.includes(k)` 改为
  //   `parameters[k].required === true`。**断言意图（冻结 6 键 / 顺序不变 / status 必填 / exempt 非必填）
  //   逐字保留**；编译后形态（`required===['…','status']`）由 F-1 `suite_selfcheck` 承接。
  assert.deepEqual(Object.keys(ms.parameters),
    ['sourceRunId', 'batchId', 'lane', 'status', 'session', 'exempt'],
    'member_set_status 参数表 = 冻结 6 键（顺序不变）＋ S3 的 sourceRunId（归一化后居首）；revokeExempt 已删');
  assert.equal(ms.parameters.exempt.type, 'object');
  assert.deepEqual(ms.parameters.exempt.properties.type.enum, LANE_EXEMPT_TYPES);
  // 【P2 · 2026-11-05】用户裁决「status 进 required」已落地：`status` 现在是参数表必填。
  //   撤销面已删 ⇒ 「status 可选」的依据消失 ⇒ 断言翻转为必填。
  assert.equal(ms.parameters.status?.required, true, 'P2：status 已进必填（撤销面删除后唯一路径就是状态迁移）');
  assert.equal(Boolean(ms.parameters.exempt?.required), false, 'exempt 仍非必填（不设 required 旗标）');
  // member_settle 调用点仍 5 参（`lib/tools/core.js` 未改）：参数面无 exempt 键
  assert.equal(Object.prototype.hasOwnProperty.call(byName.member_settle.parameters, 'exempt'), false);
});

test('EX-J39: 工具面透传 —— member_set_status(exempt) 授予 / 旧调用零变化 / 非派发面拒', async () => {
  const { store, root } = setup();
  mkBatch(store, 'b-j39', ['l1', 'l2', 'l3']);
  const { byName, EXEC_SESS } = toolsFixture(root, store, S);

  // ① 授予：status=running + exempt
  const r1 = await byName.member_set_status.execute({ batchId: 'b-j39', lane: 'l1', status: 'running', exempt: { type: 'ai-render' } }, EXEC_SESS);
  assert.equal(r1.status, 'running');
  assert.equal(store.readBatch(S, 'b-j39').laneExempt.l1.multiplier, 8);

  // 【P1 · 2026-11-05】**原 ② 撤销子段已删** —— `revokeExempt` 随撤销面整体移除（用户裁决「删掉 revokeExempt」）。
  //   授予面（①）与旧调用面（③）保留，豁免的「授予 → 迁移」语义不受影响。

  // ③ 旧调用（不带 exempt）：与今日行为一致
  const r3 = await byName.member_set_status.execute({ batchId: 'b-j39', lane: 'l2', status: 'running' }, EXEC_SESS);
  assert.equal(r3.status, 'running');
  // 【P1 修正 · 2026-11-05】原断言「整个 laneExempt 不存在」依赖已被删的 ② 撤销子段（它把 l1 的豁免删了）。
  //   撤销面移除后 l1 的豁免仍在 ⇒ 改为断言**本 lane（l2）未被写入豁免**，语义更准且不依赖撤销。
  assert.equal(Object.prototype.hasOwnProperty.call(store.readBatch(S, 'b-j39').laneExempt ?? {}, 'l2'), false);

  // ④ 非派发面带 exempt（工具面）→ 拒
  await assert.rejects(
    () => byName.member_set_status.execute({ batchId: 'b-j39', lane: 'l2', status: 'review', exempt: { type: 'none' } }, EXEC_SESS),
    /GATE_EXEMPT_NOT_DISPATCH/,
  );

  // 【P1 · 2026-11-05】**原 ⑤（revokeExempt 与 status 并用 → 拒）与 ⑥（无既有豁免撤销 → REVOKE_REQUIRED）已删**
  //   —— `revokeExempt` 参数本身不存在了，这两个分支在工具面不可达。

  // ⑦ 缺 status → 拒（P2 · 2026-11-05：`status` 已进必填）
  //   【批 `punky-engine-pure-spec` · plan M-7 改写】层在本批分开：
  //     · 注册面（生产路径）：宿主按 `status:{required:true}` 编出的 schema 以
  //       `ToolArgsError: invalid arguments: missing required property "status"` 前置拒
  //       ⇒ 由 F-1 `suite_selfcheck` 的 `schema-compile` 承接（`member_set_status` 抽样：
  //       抽掉必填 `status` ⇒ `validateArgs` 返非空违例）。
  //     · 本源直调纯 spec 的**裸处理器** ⇒ 宿主门不前置，缺值落到引擎侧状态机兜底
  //       （`lib/schema.js#assertMemberState` ⇒ `unknown member state: undefined`）。
  //   本处保留「引擎侧兜底」的等价断言：**必须抛错、不得静默放行、且零写入**（成员态与豁免表都不动）。
  const laneStateBefore = store.readBatch(S, 'b-j39').lanes.l3;
  await assert.rejects(
    () => byName.member_set_status.execute({ batchId: 'b-j39', lane: 'l3' }, EXEC_SESS),
    /unknown member state/,
    '缺 status 必须被拒（引擎侧兜底：状态机不认 undefined）',
  );
  assert.equal(store.readBatch(S, 'b-j39').lanes.l3, laneStateBefore, '被拒后 lane 状态不动（零写入）');
  assert.equal(Object.prototype.hasOwnProperty.call(store.readBatch(S, 'b-j39').laneExempt ?? {}, 'l3'), false,
    '被拒后未写入豁免（零写入）');

  // ⑧ 授予后仍有 member.settled（派发语义未被豁免破坏）+ 撤销后成员态可继续正常迁移
  await byName.member_set_status.execute({ batchId: 'b-j39', lane: 'l3', status: 'running', exempt: { type: 'dep-install' } }, EXEC_SESS);
  assert.equal(store.readBatch(S, 'b-j39').laneExempt.l3.multiplier, 4);
  const settled = eventsOf(store, 'b-j39', EVT_MEMBER_SETTLED).filter((e) => e.lane === 'l3');
  assert.equal(settled.length, 1);
});

