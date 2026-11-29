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

// test/swarm-wake-addressing.test.js —— 批 `lane-wake-mainpath-fix-20261010` / lane `e01-impl`
//   的**常驻进仓回归锁**（判据源 `plan/scope.md` §方案 W-5；验收项 L-AC-1..L-AC-16）。
//
// ── 为什么必须**新增**本文件（判据源 P-5 / R-4 / §约束 6）────────────────────────────────
//   既有 wake 夹具（`lane-wake-autodispatch` / `worker-notify-wake`；`s2-prime-wake-probe` 已按用户裁决
//   **R-2 退役**——一次性能力实验，非回归判据）
//   的**批 owner 会话本身就是 live 桩**（`agentsOf(leader)` 恰把批会话键映射到活句柄）
//   ⇒ 「批归属键 ≠ 活 agent 会话」（命名黑板批）这一形态**从未被建模**——这正是缺陷潜伏的根因。
//   本文件**自建**该形态：`store.createBatch(<黑板名>)` 且黑板名**不在**活表内、
//   真 agent 会话**在**活表内；**不修改**任何既有夹具（§约束 6 明令禁止改夹具迁就）。
//
// ── 读数口径 ────────────────────────────────────────────────────────────────────────────
//   · 「唤醒是否发生」= 桩 Leader 的 `followup` **入参条数**（`followup` 是唯一唤醒动作，约束 C-5）。
//   · 「寻址到哪个会话」= `agents` 桩记录的 **lookup 序列**（`ctx.get('agents').get(id)` 的实参）。
//     这是本文件**唯一**能直接观测寻址值的面：唤醒单点丢弃返回值（`lib/index.js` 只 `wakeLeaderForReport(...)`
//     不接返回值）⇒ `reason='woke'` 与「lookup 命中活句柄 ∧ followup 被调用」在 `wakeLeaderForReport`
//     内**等价**（见该函数 `:194-204`：唯一调用 `followup` 的分支即置 `woke:true, reason:'woke'`）。
//     需要逐字读 `reason` 的用例（T-5 / T-11）改为**直接调 `wakeLeaderForReport`** 取返回值。
//
// ── 读法（本仓纪律，见 `lane-wake-autodispatch.test.js:31-33`）─────────────────────────────
//   只读 `lib/**`、只写 `test/**`；**禁 `npm test`**（build 相位会重写 `lib/*.js`）。跑法：
//     node --import ./test/helpers/isolated-home.preload.mjs \
//          --test test/swarm-wake-addressing.test.js
//
// ── 判别力（L-AC-7）──────────────────────────────────────────────────────────────────────
//   T-1 在**改前 HEAD（dd1fbf0）床**上必须失败，且失败点 = **零 `followup`**
//   （改前：`lib/index.js:633` 传 `leaderSessionId: hit.sessionId` = 黑板名 ⇒ `agents.get(黑板名)` = undefined
//   ⇒ `leader-not-live`、静默）。判定力实证读数见 `exec/evidence/`。
//
// ── 新增符号的取用方式 ───────────────────────────────────────────────────────────────────
//   解析单点（`ownerSessionIdOf` / `ownerSessionIdOfExec` / `wakeAddressOf`）经**动态 import** 取用，
//   不用静态具名 import：改前床上这些导出尚不存在，静态具名 import 会让本文件**整体链接失败**
//   （＝环境/语法类失败，L-AC-7 明文不算判别力）⇒ 必须让改前床上的失败落在**断言**上。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { apply } from '../lib/index.js';
import { createStore } from '../lib/state/store.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { createCoreTools } from '../lib/tools/core.js';
import { WAKE_MIN_INTERVAL_MS, LEADER_WAKE_WINDOWS, reportTargetOf, wakeLeaderForReport } from '../lib/tools/swarm-comms.js';
import { poolViewOf } from '../lib/tools/task-tools.js';
import { installDispatchRegistration } from '../lib/bridge/dispatch-register.js';
import { __resetLaneHandles } from '../lib/bridge/lane-handle.js';
import { EVT_MEMBER_DISPATCH, EVT_SWARM_REPORT } from '../lib/state/event-types.js';
import { tempRoot, seedArtifacts } from './helpers/gate-fixture.mjs';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(PKG, rel), 'utf8');
const reading = (tag, v) => console.log('[wake-addr] ' + tag + ' = ' + JSON.stringify(v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── F11 口径单点：装配段 `GATE_*` 的「净增 0 = 不得铸造」判据 ──────────────────────────────
// 【口径统一（规格 §D2）】本文件原为**冻结侧**（逐字相等 `['GATE_ENABLED']`），
//   `lane-wake-autodispatch:248-273` 为**放宽侧**（相对全包码表净增 0）。同一性质判据一冻一松
//   ⇒ 两站点收敛到「**净增 0 + 子集演化需显式登记**」：
//     · 允许改名 / 删除（子集演化；新增码必须先在本包其它文件出现 = 显式登记点）；
//     · 禁止**铸造**本包别处不存在的码。
//   两个文件各自持有同一条判据函数（禁跨文件 import 测试件：会制造测试间耦合），构造相同、结论相同。
/** 收集 `lib/**`（**除** `lib/index.js` 自身）出现过的 `GATE_*` 码表。 */
function gateCodesElsewhereOf() {
  const codes = new Set();
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) { if (ent.name !== 'node_modules') walk(abs); continue; }
      if (!ent.name.endsWith('.js')) continue;
      if (path.resolve(abs) === path.resolve(PKG, 'lib', 'index.js')) continue; // 自身贡献不算「已存在」
      for (const t of fs.readFileSync(abs, 'utf8').match(/GATE_[A-Z0-9_]+/g) ?? []) codes.add(t);
    }
  };
  walk(path.join(PKG, 'lib'));
  return codes;
}
/** 判据单点：装配段里**本包别处不存在**的码（= 铸造）。`GATE_ENABLED` 是环境变量名，显式放行。 */
function mintedGateCodesOf(tokens, codesElsewhere) {
  return [...tokens].filter((t) => t !== 'GATE_ENABLED' && !codesElsewhere.has(t)).sort();
}

// ── 形态常量（命名黑板批 = 本批要建模的缺陷形态）──────────────────────────────────────────
const BOARD = 'punky-wake-board-20261010'; // 批归属键 = **黑板名**（引擎自派批的治理落点）
const LEADER = 'sess-wake-leader';         // **发起派发的 agent 会话**（真 live 桩挂此键）
const PARENT = 'sess-wake-parent';         // 甲路形态下的父会话（`session.header.parentSession`）
const LANE = 'e2';
const WORKER = 'ws-wake-1';

// ══════════════════════════════════════════════════════════════════════════════════════════
// 夹具（**本文件自建**；既有三套夹具一字未改）
// ══════════════════════════════════════════════════════════════════════════════════════════

/** 三层批任务表：p1（plan，owner=真 agent）/ e1（exec，出池候选）/ e2=LANE（exec，在跑，owner=真 agent）/ a1（audit，deps=[e2]）。 */
function boardTasksOf(owner = LEADER) {
  return [
    { id: 'p1', layer: 'plan', role: 'coordinator', cmd: '定规格', produce: ['plan/spec.md'], outputs: ['plan/spec.md'], owner },
    { id: 'e1', layer: 'exec', role: 'coder', cmd: '待派实现', consume: ['plan/spec.md'], outputs: ['exec/e1.md'] },
    { id: LANE, layer: 'exec', role: 'tester', cmd: '在跑验证', consume: ['plan/spec.md'], outputs: ['exec/e2.md'], owner },
    { id: 'a1', layer: 'audit', role: 'supervisor', cmd: '审计', deps: [LANE], consume: ['plan/spec.md', 'exec/e2.md'] },
  ];
}

/** 三层批 + `LANE` 置 running（结算主路要求非终态；唤醒路不读成员态）。产物先于成员态迁移落盘（entry 门）。 */
function seedBoardBatch(store, root, { batchKey, batchId, owner = LEADER }) {
  const plan = buildWavePlan({ batchId, tasks: boardTasksOf(owner) });
  store.createBatch(batchKey, { batchId, wavePlan: plan, phase: 'running' });
  seedArtifacts(root, batchKey, batchId, [LANE]);
  store.setMember(batchKey, batchId, LANE, 'running');
  return plan;
}

/** `member.dispatch` 登记（`hasOwner:false` ⇒ **不写** `ownerSessionId` 键 = 既有登记形态）。 */
function registerDispatch(store, batchKey, batchId, { workerSessionId = WORKER, hasOwner = true, owner = LEADER } = {}) {
  const payload = hasOwner ? { lane: LANE, workerSessionId, ownerSessionId: owner } : { lane: LANE, workerSessionId };
  store.appendEvent(batchKey, batchId, EVT_MEMBER_DISPATCH, payload);
  return payload;
}

/** 装配级 fake ctx（形状对齐既有 wake 套件；`get('agents')` 为**非注入读**面）。 */
function assemblyCtxOf({ agents }) {
  const listeners = new Map();
  const calls = { info: [], warn: [], error: [] };
  const logger = {
    info: (...a) => calls.info.push(a.join(' ')),
    warn: (...a) => calls.warn.push(a.join(' ')),
    error: (...a) => calls.error.push(a.join(' ')),
  };
  return {
    listeners, calls, logger,
    tools: { register() {}, guard: () => () => {} },
    webServer: { register: () => () => {} },
    subagents: { start: async () => ({ id: 'w-stub', result: Promise.resolve({ output: [], stopReason: 'completed' }) }) },
    emit() {},
    get: (name) => (name === 'agents' ? agents : undefined),
    on(event, fn, opts) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add({ fn, opts });
      return () => { for (const e of listeners.get(event) ?? []) if (e.fn === fn) listeners.get(event).delete(e); };
    },
  };
}

/** 桩 Leader 句柄（记录 `followup` 入参；零宿主依赖）。 */
function stubLeader() {
  const messages = [];
  return { status: 'idle', messages, followup(msg) { messages.push(msg); this.status = 'running'; } };
}

/** `agents` 服务桩：记录**寻址查询序列**（唯一可观测的寻址值面）。 */
function agentsStubOf(live) {
  const lookups = [];
  return {
    live, lookups,
    get(id) { lookups.push(id); return Object.prototype.hasOwnProperty.call(live, id) ? live[id] : undefined; },
  };
}

/** 装配一个真 `apply()` 的批次床（真 store + 真插件装配，仅 ctx 为桩）。 */
async function mountOf({ batchId, batchKey = BOARD, agents, label, dispatches = [{ workerSessionId: WORKER }] }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-wakeaddr-' + label + '-'));
  const store = createStore(root);
  seedBoardBatch(store, root, { batchKey, batchId });
  for (const d of dispatches) registerDispatch(store, batchKey, batchId, d);
  const ctx = assemblyCtxOf({ agents });
  const disposer = apply(ctx, { root });
  await sleep(60);
  return { root, store, ctx, disposer, batchId, batchKey };
}

const endHooksOf = (ctx) => [...(ctx.listeners.get('subagent/end') ?? [])];
/** 唤醒路 = `hooks[1]`（`hooks[0]` = 结算主路；注册序 `lib/index.js:576` → `:662`，既有套件 `乙-1/乙-2` 同口径）。 */
function wakeHookOf(ctx) {
  const hooks = endHooksOf(ctx);
  // P4-b 不可改造（Leader 裁定）：`hooks` 元素是**订阅函数本体**，无身份字段可映射（P4-b 来源②）；
  // 换一条条数不变 ⇒ 计数形态仍绿；map 出身份即原文/运行时值。保留计数。
  assert.equal(hooks.length, 2, '前置：`subagent/end` 面须为两路订阅（结算路 + 唤醒路）');
  return hooks[1];
}
/** 逐个投递（模拟宿主广播；调用面同既有套件 `emitSubagentEnd`）。 */
async function emitAll(ctx, info) {
  for (const { fn } of endHooksOf(ctx)) await fn(info);
}
const endInfoOf = (id, stopReason = 'completed') => ({ runId: 'run-' + id, provider: 'spawn', id, local: false, stopReason });
const eventsOf = (m) => (m.store.readBatch(m.batchKey, m.batchId)?.events ?? []);
const batchFileOf = (root, sessionKey, batchId) => path.join(root, 'sessions', sessionKey, 'batches', batchId + '.json');
/** 「唤醒读数」四项（L-AC-8 的量词面）：woke / followup 次数 / 目标会话 id 序列 / 窗键。 */
const wakeReadingOf = (leader, agentSvc, key) => ({
  woke: leader.messages.length > 0,
  followups: leader.messages.length,
  targets: [...agentSvc.lookups],
  window: LEADER_WAKE_WINDOWS.has(key) ? key : null,
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-1 【L-AC-3 主判据】：命名黑板批 + worker **不主动回报** ⇒ 主路定向到**发起派发的 agent**
//   判据链与生产同源（本件零自造判据）：`dispatchIndexEntryOf(..., ownerSessionIdOf(ev))`（写侧，
//   同 `lib/index.js:929`）→ `wakeAddressOf(hit)`（寻址侧，同 `lib/index.js:1003`）→ 唯一唤醒动作 `followup`。
//   形态：批归属键 = 黑板名（**不在**活表内）＋ 发起派发的 agent 会话（**在**活表内）。
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-1 【L-AC-3 主判据】命名黑板批 + worker 不回报 ⇒ 唤醒定向到**发起派发的 agent**（不是黑板名）', async () => {
  const { dispatchIndexEntryOf, ownerSessionIdOf, wakeAddressOf } = await import('../lib/engine/dispatch.js');
  const root = tempRoot('punky-wakeaddr-t1-');
  const store = createStore(root);
  seedBoardBatch(store, root, { batchKey: BOARD, batchId: 'b-t1' });
  const dispatch = registerDispatch(store, BOARD, 'b-t1', { workerSessionId: WORKER, hasOwner: true, owner: LEADER });

  const hit = dispatchIndexEntryOf(BOARD, 'b-t1', LANE, ownerSessionIdOf(dispatch));
  const address = wakeAddressOf(hit);
  assert.equal(address, LEADER, 'L-AC-3：唤醒地址 = 发起派发的 agent 会话（实际 ' + String(address) + '）');
  assert.notEqual(address, BOARD, 'L-AC-3 阴性：**不得**回落到批归属键（黑板名不可唤醒）');

  // 黑板名也挂活桩 ⇒ 「回落到黑板名」不会被误判成成功：定向错的样本必须读得出来。
  const leader = stubLeader();
  const boardStub = stubLeader();
  const agentSvc = agentsStubOf({ [LEADER]: leader, [BOARD]: boardStub });
  const out = wakeLeaderForReport({ get: () => agentSvc }, {
    callerSessionId: WORKER, leaderSessionId: address, batchId: 'b-t1', lane: LANE, type: 'completed', summary: 'x',
  });
  reading('T-1 唤醒读数', { out, lookups: agentSvc.lookups, leaderMsgs: leader.messages.length, boardMsgs: boardStub.messages.length });
  assert.equal(out.woke, true, 'L-AC-3：主路必须真的唤醒（reason=' + out.reason + '）');
  assert.deepEqual(agentSvc.lookups, [LEADER], 'L-AC-3 定向：寻址查询**恰一次**且指向发起派发的 agent');
  assert.equal(leader.messages.length, 1, 'L-AC-3：发起派发的 agent 收到恰 1 条 followup');
  assert.equal(boardStub.messages.length, 0, 'L-AC-3 阴性：黑板名**零** followup（否则是回落缺陷）');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-1b 【L-AC-3 阴性侧】：目标不可解 ⇒ 零 followup，且**不得**改试别的候选（查询恰 1 次）
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-1b 【L-AC-3 阴性侧】目标不可解 ⇒ 零 followup 且**不得**改试别的候选（寻址查询恰 1 次）', async () => {
  const { dispatchIndexEntryOf, ownerSessionIdOf, wakeAddressOf } = await import('../lib/engine/dispatch.js');
  const root = tempRoot('punky-wakeaddr-t1b-');
  const store = createStore(root);
  seedBoardBatch(store, root, { batchKey: BOARD, batchId: 'b-t1b' });
  // 既有登记形态（`hasOwner:false` = 不带 ownerSessionId 键）⇒ 走回退语义
  const dispatch = registerDispatch(store, BOARD, 'b-t1b', { workerSessionId: WORKER, hasOwner: false });
  const hit = dispatchIndexEntryOf(BOARD, 'b-t1b', LANE, ownerSessionIdOf(dispatch));
  const address = wakeAddressOf(hit);
  assert.equal(address, BOARD, '回退语义前置：无 owner ⇒ 寻址值 = hit.sessionId（实际 ' + String(address) + '）');

  const agentSvc = agentsStubOf({}); // 黑板名不可解（不在活表内）
  const out = wakeLeaderForReport({ get: () => agentSvc }, {
    callerSessionId: WORKER, leaderSessionId: address, batchId: 'b-t1b', lane: LANE, type: 'completed', summary: 'x',
  });
  reading('T-1b 阴性读数', { out, lookups: agentSvc.lookups });
  assert.equal(out.woke, false, 'L-AC-3 阴性：目标不可解 ⇒ 不得报 woke');
  assert.equal(out.reason, 'leader-not-live', 'reason 逐字 `leader-not-live`（实际 ' + out.reason + '）');
  assert.deepEqual(agentSvc.lookups, [BOARD], '阴性侧：寻址查询恰 1 次，**不得**改试别的候选');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-2 【L-AC-8】：冷索引（惰性重建路径）与热索引读数**逐字相同**
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-2 【L-AC-8】冷索引（空表 + 惰性重建）与热索引（已回填）读数逐字相同', async () => {
  const { batchSessionIdOfWorker, batchSessionIdOfWorkerResolved } = await import('../lib/engine/dispatch.js');
  const root = tempRoot('punky-wakeaddr-t2-');
  const store = createStore(root);
  seedBoardBatch(store, root, { batchKey: BOARD, batchId: 'b-t2' });
  registerDispatch(store, BOARD, 'b-t2', { workerSessionId: WORKER, hasOwner: true, owner: LEADER });
  const exec = { agent: { session: { id: WORKER } } };

  const coldIndex = new Map(); // 冷：进程内空表
  const cold = batchSessionIdOfWorkerResolved(store, coldIndex, exec, undefined); // 惰性重建并回填
  const hot = batchSessionIdOfWorker(coldIndex, exec); // 热：直接命中已回填的表
  const hotAgain = batchSessionIdOfWorkerResolved(store, coldIndex, exec, undefined); // 热形态再求值
  reading('T-2 冷/热读数', { cold, hot, hotAgain, indexKeys: [...coldIndex.keys()] });
  assert.equal(cold, BOARD, '冷索引：惰性重建须解析到批归属键（实际 ' + String(cold) + '）');
  assert.equal(hot, cold, 'L-AC-8：热索引读数必须与冷索引**逐字相同**（实际 ' + String(hot) + ' vs ' + String(cold) + '）');
  assert.equal(hotAgain, cold, 'L-AC-8：热形态再求值同样逐字相同（实际 ' + String(hotAgain) + '）');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-3 【L-AC-4】：真会话批既有行为**逐字不变**（有/无 `ownerSessionId` 两种登记形态同读数）
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-3 【L-AC-4】真会话批：有/无 `ownerSessionId` 两种登记形态 ⇒ 寻址读数逐字相同', async () => {
  const { laneBindingOf, wakeAddressOf } = await import('../lib/engine/dispatch.js');
  const root = tempRoot('punky-wakeaddr-t3-');
  const store = createStore(root);
  // 真会话批：批归属键 = 活会话本身（既有形态，区别于命名黑板批）
  seedBoardBatch(store, root, { batchKey: LEADER, batchId: 'b-t3a' });
  registerDispatch(store, LEADER, 'b-t3a', { workerSessionId: WORKER, hasOwner: false });
  const withOut = wakeAddressOf(laneBindingOf(store, WORKER));

  seedBoardBatch(store, root, { batchKey: LEADER, batchId: 'b-t3b' });
  registerDispatch(store, LEADER, 'b-t3b', { workerSessionId: WORKER, hasOwner: true, owner: LEADER });
  const withOwner = wakeAddressOf(laneBindingOf(store, WORKER));
  reading('T-3 两形态读数', { withOut, withOwner });
  assert.equal(withOut, LEADER, '真会话批（无 owner）⇒ 寻址值 = 批归属键（既有行为，实际 ' + String(withOut) + '）');
  assert.equal(withOwner, withOut, 'L-AC-4：真会话批两形态读数**逐字相同**（实际 ' + String(withOwner) + ' vs ' + String(withOut) + '）');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-4 【约束 C-3 回退语义】：缺失 / 空串 / 非字符串 ⇒ 寻址值**恰等于** `hit.sessionId`
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-4 【约束 C-3】`ownerSessionId` 缺失 / 空串 / 非字符串 ⇒ 寻址值恰等于 `hit.sessionId`', async () => {
  const { dispatchIndexEntryOf, ownerSessionIdOf, wakeAddressOf } = await import('../lib/engine/dispatch.js');
  const CASES = [
    ['缺失', { lane: 'e2' }],
    ['空串', { lane: 'e2', ownerSessionId: '' }],
    ['非字符串（数字）', { lane: 'e2', ownerSessionId: 12345 }],
    ['非字符串（null）', { lane: 'e2', ownerSessionId: null }],
    ['非字符串（对象）', { lane: 'e2', ownerSessionId: { id: 'x' } }],
  ];
  for (const [label, ev] of CASES) {
    const owner = ownerSessionIdOf(ev);
    const hit = dispatchIndexEntryOf(BOARD, 'b-t4', LANE, owner);
    const address = wakeAddressOf(hit);
    assert.equal(owner, null, 'C-3 [' + label + ']：ownerSessionId 取值为空（实际 ' + String(owner) + '）');
    assert.equal(address, BOARD, 'C-3 [' + label + ']：寻址值须**恰等于** hit.sessionId（实际 ' + String(address) + '）');
  }
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-5 【L-AC-9】：`self` 防自激闸**先于**任何寻址取值
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-5 【L-AC-9】`self` 闸先于寻址：caller === leader ⇒ reason=`self`、attempted=false、零 lookup', () => {
  const agentSvc = agentsStubOf({ [BOARD]: stubLeader() }); // 活桩在场：若闸后置则会产生 lookup
  const out = wakeLeaderForReport({ get: () => agentSvc }, {
    callerSessionId: BOARD, leaderSessionId: BOARD, batchId: 'b-t5', lane: LANE, type: 'completed', summary: 'x',
  });
  reading('T-5 自激闸读数', { out, lookups: agentSvc.lookups });
  assert.equal(out.reason, 'self', 'L-AC-9：自激形态 reason 逐字 `self`（实际 ' + out.reason + '）');
  assert.equal(out.attempted, false, 'L-AC-9：`attempted` 必须 false（寻址在闸之后才发生）');
  assert.deepEqual(agentSvc.lookups, [], 'L-AC-9：闸先于寻址 ⇒ **零** lookup（防自激面不消耗寻址）');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-6 【L-AC-5】：治理落点零改动（批文件 / 事件流 / 结算入参三面取同一值）
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-6 【L-AC-5】治理落点零改动：唤醒动作不写批文件、不追加事件；落点三值取既有登记值', () => {
  const root = tempRoot('punky-wakeaddr-t6-');
  const store = createStore(root);
  seedBoardBatch(store, root, { batchKey: BOARD, batchId: 'b-t6' });
  registerDispatch(store, BOARD, 'b-t6', { workerSessionId: WORKER, hasOwner: true, owner: LEADER });
  const file = batchFileOf(root, BOARD, 'b-t6');
  const bytesBefore = fs.readFileSync(file);
  const eventsBefore = eventsOf({ store, batchKey: BOARD, batchId: 'b-t6' }).map((e) => e.type);

  const tgt = reportTargetOf(store, { agent: { session: { id: WORKER } } }, {});
  const leader = stubLeader();
  const agentSvc = agentsStubOf({ [LEADER]: leader });
  const out = wakeLeaderForReport({ get: () => agentSvc }, {
    callerSessionId: WORKER, leaderSessionId: tgt.wakeSessionId ?? tgt.sessionId, batchId: 'b-t6', lane: LANE, type: 'completed', summary: 'x',
  });
  reading('T-6 治理落点读数', { tgt, out });

  assert.equal(tgt.sessionId, BOARD, 'L-AC-5：治理落点（结算入参/事件落点）= 批归属键（实际 ' + String(tgt.sessionId) + '）');
  assert.equal(tgt.batchId, 'b-t6', 'L-AC-5：批次键不变');
  assert.equal(tgt.lane, LANE, 'L-AC-5：lane 不变');
  assert.ok(bytesBefore.equals(fs.readFileSync(file)), 'L-AC-5：唤醒路**不得**改写批文件（字节级）');
  assert.deepEqual(eventsOf({ store, batchKey: BOARD, batchId: 'b-t6' }).map((e) => e.type), eventsBefore,
    'L-AC-5：唤醒路**不得**追加批事件（零新写点）');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-7 【L-AC-10】：节流口径零变更（订阅结构面**未覆盖**，见下方 GAP-B-03）
//   ⚠ 订阅结构（`subagent/end` 恰 2 路 + `{global:true}`）判据位在 `lib/index.js#installLaneWake`，
//     驱动它必须 `apply()` ⇒ 本环境无宿主 SDK ⇒ **未覆盖**，缺口编号 **GAP-B-03**。
//     节流行为面（窗口 + 合并计数）可判，故本用例只落这一半，**不声称**整条 L-AC-10 已覆盖。
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-7 【L-AC-10 · 节流行为面】窗内第二次只合并不唤醒；越过 `WAKE_MIN_INTERVAL_MS` 后恢复投递', () => {
  const leader = stubLeader();
  const agentSvc = agentsStubOf({ [LEADER]: leader });
  const base = Date.now();
  const call = (now) => wakeLeaderForReport({ get: () => agentSvc }, {
    callerSessionId: WORKER, leaderSessionId: LEADER, batchId: 'b-t7', lane: LANE, type: 'completed', summary: 'x', now,
  });
  const first = call(base);
  assert.equal(first.woke, true, '首次投递须唤醒（实际 reason=' + first.reason + '）');
  assert.equal(leader.messages.length, 1, 'L-AC-10：首次投递后 followup 计数 = 1');
  const second = call(base + 1);
  const followupsAfterSecond = leader.messages.length;
  const third = call(base + WAKE_MIN_INTERVAL_MS + 1);
  reading('T-7 节流读数', { first, second, third, followupsAfterSecond, followups: leader.messages.length });
  assert.equal(second.reason, 'throttled', 'L-AC-10：窗内第二次须判 `throttled`（实际 ' + second.reason + '）');
  assert.equal(second.merged, 1, 'L-AC-10：被节流的回报须计入合并计数（实际 ' + second.merged + '）');
  assert.equal(followupsAfterSecond, 1, 'L-AC-10：窗内只投递一次（第二次后 followup 计数须仍为 1，实际 ' + followupsAfterSecond + '）');
  assert.equal(third.woke, true, 'L-AC-10：越过窗口后须恢复投递（实际 reason=' + third.reason + '）');
  assert.equal(third.merged, 1, 'L-AC-10：恢复投递时须带出合并计数（实际 ' + third.merged + '）');
  assert.equal(leader.messages.length, 2, 'L-AC-10：恢复后 followup 计数 = 2（实际 ' + leader.messages.length + '）');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-8 【L-AC-6】：甲路（批1 修的 `wakeSessionId`）不受本批影响
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-8 【L-AC-6】甲路逐字不动：`reportTargetOf` 仍按 agent 亲缘给 `wakeSessionId`，治理落点仍取批归属键', async () => {
  const commsSrc = read('lib/tools/swarm-comms.js');
  const toolsSrc = read('lib/tools/swarm-tools.js');
  assert.ok(commsSrc.includes("const wakeSessionId = (typeof parentSession === 'string' && parentSession.length > 0) ? parentSession : bind.sessionId;"),
    '甲路 `reportTargetOf` 的 `wakeSessionId` 判定式**一字未动**（批1 语义；本批未回退）');
  assert.ok(commsSrc.includes("exec?.agent?.session?.header?.parentSession"), '甲路的父会话取值式在场');
  assert.ok(toolsSrc.includes('leaderSessionId: tgt.wakeSessionId ?? tgt.sessionId'), '甲路唤醒目标取值式一字未动');
  assert.ok(toolsSrc.includes('sessionId: tgt.sessionId'), '甲路治理写入（结算入参）仍取治理落点 `tgt.sessionId`');

  // 运行期：命名黑板批 + worker 带 `parentSession` ⇒ sessionId 仍是黑板名、wakeSessionId 是父会话
  const root = tempRoot('punky-wakeaddr-t8-');
  const store = createStore(root);
  seedBoardBatch(store, root, { batchKey: BOARD, batchId: 'b-t8' });
  registerDispatch(store, BOARD, 'b-t8', { workerSessionId: WORKER, hasOwner: false });
  const tgt = reportTargetOf(store, { agent: { session: { id: WORKER, header: { parentSession: PARENT } } } }, {});
  reading('T-8 甲路读数', tgt);
  assert.equal(tgt.sessionId, BOARD, '治理落点 = 批归属键（黑板名）逐字不变');
  assert.equal(tgt.wakeSessionId, PARENT, '唤醒寻址 = agent 亲缘（父会话）—— 批1 语义');
  assert.equal(tgt.batchId, 'b-t8', '批次键不变');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-9 【L-AC-11/L-AC-15 + C-2】：载荷纯加法 + 两写点落值一致 + 唯一解析单点
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-9a 【L-AC-11】写点 B（装配层登记点）：载荷 = 既有 2 键 + `ownerSessionId`；`cli` 兜底**不入载荷**（R-7）', async () => {
  const root = tempRoot('punky-wakeaddr-t9b-');
  const aux = createStore(root);
  aux.createBatch(BOARD, { batchId: 'b-t9b', wavePlan: buildWavePlan({ batchId: 'b-t9b', tasks: boardTasksOf() }), phase: 'running' });
  const ctx = assemblyCtxOf({ agents: undefined });
  const index = new Map();
  const reg = installDispatchRegistration(ctx, {
    store: createStore(root), dispatchIndex: index, config: {}, logger: ctx.logger,
    resolveBatchContext: () => ({ sessionId: BOARD, batchId: 'b-t9b', lane: LANE }),
  });
  assert.equal(reg.installed, true);
  const postAll = async (exec, result) => { for (const { fn } of [...(ctx.listeners.get('tools/post-execute') ?? [])]) await fn(exec, result, () => 'NEXT'); };
  try {
    await postAll({ name: 'subagent', arguments: {}, agent: { session: { id: LEADER } } }, { isError: false, value: { kind: 'continuable', subagentId: 'ws-t9-1' } });
    const ev = aux.readBatch(BOARD, 'b-t9b').events.filter((e) => e.type === EVT_MEMBER_DISPATCH)[0];
    reading('T-9a 写点 B 载荷', ev);
    assert.deepEqual(Object.keys(ev).filter((k) => !['ts', 'type'].includes(k)).sort(), ['lane', 'ownerSessionId', 'workerSessionId'], '载荷 = 既有 2 键 + 恰 1 新键');
    assert.equal(ev.ownerSessionId, LEADER, '写点 B 的记录值 = 发起派发的 agent 会话 id');
    assert.equal(index.get('ws-t9-1').ownerSessionId, LEADER, '索引值同步携带该字段（热路径即时生效）');

    // R-7：取不到 `exec.agent` ⇒ `caller` 兜底 `'cli'` **不得**进载荷（否则「cli」成为永不可能 live 的唤醒目标）
    await postAll({ name: 'subagent', arguments: {} }, { isError: false, value: { kind: 'continuable', subagentId: 'ws-t9-2' } });
    const ev2 = aux.readBatch(BOARD, 'b-t9b').events.filter((e) => e.type === EVT_MEMBER_DISPATCH).find((e) => e.workerSessionId === 'ws-t9-2');
    reading('T-9a 无 agent 形态载荷', ev2);
    assert.equal('ownerSessionId' in ev2, false, '取不到会话 ⇒ **不写**该键（走 C-3 回退），不得写入 `cli`');
  } finally { reg.dispose?.(); }
});

test('T-9b 【L-AC-11/L-AC-15】写点 A（引擎自派唯一写路径）：载荷同样 = 既有 2 键 + `ownerSessionId`', async () => {
  __resetLaneHandles();
  const SESSION = 'sess-t9c';
  const root = tempRoot('punky-wakeaddr-t9a-');
  const store = createStore(root);
  fs.mkdirSync(path.join(root, 'sessions', SESSION, 'artifacts', 'b-t9c', 'plan'), { recursive: true });
  fs.writeFileSync(path.join(root, 'sessions', SESSION, 'artifacts', 'b-t9c', 'plan', 'spec.md'), '# 规格夹具\n', 'utf8');
  store.createBatch(SESSION, {
    batchId: 'b-t9c',
    wavePlan: buildWavePlan({
      batchId: 'b-t9c',
      tasks: [
        { id: 'p1', layer: 'plan', role: 'coordinator', cmd: '定规格', produce: ['plan/spec.md'], outputs: ['plan/spec.md'] },
        { id: 'l1', layer: 'exec', role: 'coder', cmd: '实现 X', deps: ['p1'], consume: ['plan/spec.md'], outputs: ['exec/l1/x.md'] },
        { id: 'a1', layer: 'audit', role: 'supervisor', cmd: '审计', deps: ['l1'], consume: ['plan/spec.md'] },
      ],
    }),
    phase: 'running',
  });
  store.writeGovernance(SESSION, {
    lastAssign: { difficulty: 'C', form: 'C', scope: 'full', rationale: 'fixture：引擎自派前置评估（三层批 ⇒ C）', reasons: [], at: new Date().toISOString(), execCallsSince: 0 },
  });
  const ctx = assemblyCtxOf({ agents: undefined });
  ctx.subagents = { start: async () => ({ id: 'ws-t9c', result: Promise.resolve({ output: [], stopReason: 'completed' }) }) };
  const tools = createCoreTools(ctx, { store, root, config: { dispatch: { provider: 'spawn-in-process' } } });
  const ld = tools.find((t) => t.name === 'lane_dispatch');
  try {
    const r = await ld.execute({ batchId: 'b-t9c', lane: 'l1', prompt: '要点：夹具' }, { agent: { session: { id: SESSION } } });
    assert.equal(r.spawned, true, '前置：引擎自派成功');
    const ev = store.readBatch(SESSION, 'b-t9c').events.filter((e) => e.type === EVT_MEMBER_DISPATCH)[0];
    reading('T-9b 写点 A 载荷', ev);
    assert.deepEqual(Object.keys(ev).filter((k) => !['ts', 'type'].includes(k)).sort(), ['lane', 'ownerSessionId', 'workerSessionId'], '载荷 = 既有 2 键 + 恰 1 新键');
    assert.equal(ev.ownerSessionId, SESSION, '写点 A 的记录值 = 发起派发的 agent 会话 id');
    assert.equal(ev.workerSessionId, 'ws-t9c', '既有键 `workerSessionId` 逐字不变');
    assert.equal(ev.lane, 'l1', '既有键 `lane` 逐字不变');
  } finally { __resetLaneHandles(); }
});

test('T-9c 【约束 C-2】唯一解析单点：字段名只在派发模块组内解析（落在 dispatch-bind.js）；三读点共用该单点', async () => {
  const mod = await import('../lib/engine/dispatch.js');
  reading('T-9c 单点导出', {
    ownerSessionIdOf: typeof mod.ownerSessionIdOf,
    ownerSessionIdOfExec: typeof mod.ownerSessionIdOfExec,
    wakeAddressOf: typeof mod.wakeAddressOf,
    dispatchIndexEntryOf: typeof mod.dispatchIndexEntryOf,
  });
  assert.equal(typeof mod.ownerSessionIdOf, 'function', '读侧解析单点 `ownerSessionIdOf` 在场（事件/索引值 → 记录值）');
  assert.equal(typeof mod.ownerSessionIdOfExec, 'function', '写侧取值单点 `ownerSessionIdOfExec` 在场（exec → 发起派发的 agent 会话 id）');
  assert.equal(typeof mod.wakeAddressOf, 'function', '唤醒寻址单点 `wakeAddressOf` 在场（含回退语义，**不**在调用点写 `??`）');
  assert.equal(typeof mod.dispatchIndexEntryOf, 'function', '索引值构造单点 `dispatchIndexEntryOf` 在场（三写点共用同一形状）');

  // 回退语义单点自证（禁 `??` 放行空串）
  assert.equal(mod.wakeAddressOf({ sessionId: 's', ownerSessionId: '' }), 's', '空串 ⇒ 回退 `sessionId`（`??` 会放行空串 ⇒ 此断言即硬化面）');
  assert.equal(mod.wakeAddressOf({ sessionId: 's', ownerSessionId: 123 }), 's', '非字符串 ⇒ 回退');
  assert.equal(mod.wakeAddressOf({ sessionId: 's' }), 's', '缺失 ⇒ 回退');
  assert.equal(mod.wakeAddressOf({ sessionId: 's', ownerSessionId: 'o' }), 'o', '合法值 ⇒ 取该值（逐字）');
  assert.equal(mod.ownerSessionIdOfExec({ agent: { session: { id: 'a' } } }), 'a', '写侧取值 = `exec.agent.session.id`（与派发面 `parent: exec.agent` 同源）');
  assert.equal(mod.ownerSessionIdOfExec({ agent: {} }), null, '取不到 ⇒ null（**不**落 `cli` 兜底）');
  assert.equal(mod.ownerSessionIdOfExec(null), null, '无 exec ⇒ null（不抛）');

  // 三读点不得各自读字段名
  for (const rel of ['lib/index.js', 'lib/engine/auto-settle.js', 'lib/bridge/dispatch-register.js']) {
    const src = read(rel);
    const direct = src.match(/\.ownerSessionId\b/g) ?? [];
    assert.equal(direct.length, 0, rel + ' 不得直接读 `.ownerSessionId` 字段（唯一解析单点；实测命中 ' + direct.length + ' 处）');
  }
  assert.ok(read('lib/index.js').includes('ownerSessionIdOf(') && read('lib/index.js').includes('wakeAddressOf('),
    '`lib/index.js` 的两读点（重建 + 唤醒本体）经单点取值');
  assert.ok(read('lib/engine/auto-settle.js').includes('ownerSessionIdOf('), '`auto-settle.js` 的惰性重建经单点取值（W-4）');
  assert.ok(read('lib/bridge/dispatch-register.js').includes('ownerSessionIdOfExec('), '`dispatch-register.js` 的写点经写侧单点取值');
  // ⑤E：`dispatch.js` 拆为 7 模块后，身份/绑定层的取值单点住在 `dispatch-bind.js`。
  assert.ok(read('lib/engine/dispatch-bind.js').includes('ownerSessionIdOfExec('), '`dispatch-bind.js` 的写点经同一写侧单点取值');
  for (const rel of ['lib/index.js', 'lib/engine/auto-settle.js', 'lib/bridge/dispatch-register.js']) {
    assert.ok(read(rel).includes('dispatchIndexEntryOf('), rel + ' 的索引写入经**同一**值构造单点（形状与附加读数两处口径都不许分叉）');
  }
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-9d 【L-AC-11 形状冻结】：索引值既有 3 键形状逐字保持；附加读数**非枚举**（可见、可读、不改形状）
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-9d 【L-AC-11】索引值形状冻结：既有 3 键形状逐字不变，附加读数为非枚举自有属性（未遮蔽）', async () => {
  const mod = await import('../lib/engine/dispatch.js');
  const entry = mod.dispatchIndexEntryOf('s', 'b', 'l', 'owner-1');
  reading('T-9d 索引值三面', {
    keys: Object.keys(entry), ownNames: Object.getOwnPropertyNames(entry), json: JSON.stringify(entry), read: entry.ownerSessionId,
  });
  assert.deepEqual(Object.keys(entry).sort(), ['batchId', 'lane', 'sessionId'], '既有形状逐字不变（`test/dispatch-register.test.js` R2/R2b/R6/R10 的 `deepEqual` 形状锁）');
  assert.deepEqual({ ...entry }, { sessionId: 's', batchId: 'b', lane: 'l' }, '展开面同样只见既有 3 键');
  assert.equal(JSON.stringify(entry), '{"sessionId":"s","batchId":"b","lane":"l"}', 'JSON 序列化面形状不变（面板/回显/日志零漂移）');
  assert.ok(Object.getOwnPropertyNames(entry).includes('ownerSessionId'), '附加读数**未遮蔽**：`getOwnPropertyNames` 可见该字段');
  assert.equal(mod.ownerSessionIdOf(entry), 'owner-1', '取值面经唯一解析单点可达（三读点读数一致）');
  assert.equal(mod.wakeAddressOf(entry), 'owner-1', '寻址单点取到该值');
  const bare = mod.dispatchIndexEntryOf('s', 'b', 'l', null);
  assert.equal(Object.getOwnPropertyNames(bare).includes('ownerSessionId'), false, '未记录 ⇒ 不附加（「缺失」形态 ⇒ 走 C-3 回退）');
  assert.equal(mod.wakeAddressOf(bare), 's', '未记录 ⇒ 寻址回退 `sessionId`');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-10 【L-AC-14】：净增 0 与写域外冻结
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-10 【L-AC-14】导出面关键项必含（新增项登记）；事件常量 / `GATE_*` 码净增 0；写域外文件不被本批触碰', () => {
  const exportNamesOf = (src) => [...src.matchAll(/^export\s+(?:const|function|class|let)\s+([A-Za-z0-9_$]+)/gm)].map((m) => m[1]).sort();
  // 【放宽 · 批 `punky-guard-audit-20261117` / lane `e1-guards-a`（OVLOCKED 档 A）】
  //   原判据「导出面**逐字全集相等**」→「**关键项必含** + 新增项登记」。
  //   · 保留的杀伤力：删掉任一关键项 ⇒ 必含断言红（宿主/消费方随即崩，这是真破坏）。
  //   · 放掉的税：新增一个**合法**导出不再假红（原口径下每次新增都要手改本行字面量 —— 纯形状税，
  //     且红了之后没有对应的失效语义）。
  //   ⇒ 新增导出请在此登记（**仅登记、不作判据**）：当前无多余项。
  const indexExports = exportNamesOf(read('lib/index.js'));
  for (const name of ['apply', 'inject', 'name']) {
    assert.ok(indexExports.includes(name), '装配入口必含导出 ' + name + '（宿主契约三项，缺一即装配失败）');
  }
  // 【L2 注入预算 · 登记理由保留】`budgetSummaryForReport` 的来历：面 C（lane 回报）的**单点薄壳** ——
  //   读 `capabilities.injectBudget` 阈值 + 对回报摘要施加**层①单条目**（`wake.summary`），返回
  //   `{ injectBudget, summary, omissions }`。之所以新开一个导出（而非复用既有 8 项）：预算是批内新增能力，
  //   既有 8 项的语义/签名均被既有调用方与既有测试钉住（改签名 = 更大破坏面）；且该薄壳把
  //   「读阈值 + 施加层①」收成一个单点，避免工具层各自散落读配置（禁第二套口径）。
  //   ⇒ 新增导出请在此登记（**仅登记、不作判据**）：当前无多余项。
  const commsExports = exportNamesOf(read('lib/tools/swarm-comms.js'));
  for (const name of [
    'LEADER_WAKE_WINDOWS', 'UNBOUND_BATCH_KEY', 'WAKE_MIN_INTERVAL_MS', 'WAKE_TYPES',
    'appendSwarmEventOf', 'budgetSummaryForReport', 'deliverSwarmMessage', 'reportTargetOf', 'wakeLeaderForReport',
  ]) {
    assert.ok(commsExports.includes(name), '唤醒单点模块必含导出 ' + name + '（既有 8 项 + L2 注入预算薄壳）');
  }
  assert.ok(exportNamesOf(read('lib/tools/swarm-tools.js')).includes('buildSwarmTools'),
    '工具面必含 buildSwarmTools（新增导出请在此登记，**仅登记不作判据**）');
  assert.equal(read('lib/state/event-types.js').includes('swarm.wake'), false, '不新增唤醒类事件常量');
  // ── 装配段 `GATE_*` 码面（F11 · 与 `lane-wake-autodispatch` 乙-8 同一条规则）──────────────
  //   原判据把装配段 token 集**逐字冻结**为 `['GATE_ENABLED']`（冻结侧）；另一站点已放宽为
  //   「相对全包码表净增 0」（放宽侧）。规格 §D2 定方向 ⇒ 统一到「净增 0 + 子集演化需显式登记」：
  //   允许改名/删除，**禁止铸造**本包别处不存在的码。
  const gateTokens = [...new Set(read('lib/index.js').match(/GATE_[A-Z0-9_]+/g) ?? [])].sort();
  const codesElsewhere = gateCodesElsewhereOf();
  const minted = mintedGateCodesOf(gateTokens, codesElsewhere);
  assert.deepEqual(minted, [], '装配段不得**铸造**新 `GATE_*` 码（F11 统一口径：净增 0；'
    + '新增码须先在本包其它文件出现 = 显式登记）；铸造点=' + JSON.stringify(minted)
    + ' 现存码表抽样=' + JSON.stringify([...codesElsewhere].sort().slice(0, 12)));
  // 判别力自证（同一判据对构造输入必红）：本包别处不存在的码放进输入 ⇒ 必须被判为「铸造」。
  assert.deepEqual(mintedGateCodesOf(['GATE_MINTED_PROBE_ONLY_HERE'], codesElsewhere), ['GATE_MINTED_PROBE_ONLY_HERE'],
    '判据自证：本包别处不存在的 `GATE_*` 必被判为铸造（否则本断言不可证伪）');
  assert.deepEqual(mintedGateCodesOf(['GATE_ENABLED'], codesElsewhere), [],
    '判据自证反向：环境变量名 `GATE_ENABLED` 显式放行（不得误判为铸造）');
  // 治理面文件：本批**未触碰**（其内容仍在场，且未见本批的解析单点符号泄漏进去）
  for (const rel of ['lib/tools/swarm-comms.js', 'lib/tools/swarm-tools.js', 'lib/state/event-types.js']) {
    assert.equal(read(rel).includes('ownerSessionIdOf'), false, rel + ' 不在写域内（不得出现本批符号）');
  }
  assert.ok(EVT_SWARM_REPORT === 'swarm.report', '唤醒路不自构成触发源（`swarm.report` 仍只由成员回报产生）');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-11 【L-AC-13 / F-03】：纯空白 `parentSession` 不炸、不误唤醒（口径 = **不 trim**）
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-11 【L-AC-13】F-03：`parentSession === \'   \'` ⇒ 不抛、零 followup、reason=`leader-not-live`（**不 trim**）', async () => {
  const root = tempRoot('punky-wakeaddr-t11-');
  const store = createStore(root);
  seedBoardBatch(store, root, { batchKey: BOARD, batchId: 'b-t11' });
  registerDispatch(store, BOARD, 'b-t11', { workerSessionId: WORKER, hasOwner: false });
  const exec = { agent: { session: { id: WORKER, header: { parentSession: '   ' } } } };
  const tgt = reportTargetOf(store, exec, {});
  reading('T-11 甲路读数', tgt);
  assert.equal(tgt.wakeSessionId, '   ', '**不 trim**：非空字符串 ⇒ `wakeSessionId` 逐字等于 `parentSession`（批1 L-AC-1 量词）');

  // 黑板名**挂活桩** ⇒ 若发生 trim 或回退到治理落点，就会「误唤醒」——这是「不误唤醒」的判别面
  const boardStub = stubLeader();
  const agentSvc = agentsStubOf({ [BOARD]: boardStub });
  let out = null;
  let thrown = null;
  try {
    out = wakeLeaderForReport({ get: () => agentSvc }, {
      callerSessionId: WORKER, leaderSessionId: tgt.wakeSessionId ?? tgt.sessionId,
      batchId: 'b-t11', lane: LANE, type: 'completed', summary: 'x',
    });
  } catch (e) { thrown = String(e?.message ?? e); }
  reading('T-11 唤醒读数', { thrown, out, lookups: agentSvc.lookups, followups: boardStub.messages.length });
  assert.equal(thrown, null, '纯空白形态**不得**抛（不炸）');
  assert.equal(out.woke, false, '不得误唤醒');
  assert.equal(out.reason, 'leader-not-live', 'reason 逐字 = `leader-not-live`（地址不可解，且**未**回退到治理落点）');
  assert.equal(boardStub.messages.length, 0, '黑板名虽为活桩，仍**零** followup');
  assert.deepEqual(agentSvc.lookups, ['   '], '寻址查询用的是**原值** `\'   \'`（未 trim；不可达畸形输入，已登记边界）');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// T-12 【L-AC-12】：`auto-settle.js` 未被改造成唤醒路（批1 静态断言面续锁）
// ══════════════════════════════════════════════════════════════════════════════════════════
test('T-12 【L-AC-12】`auto-settle.js` 零唤醒符号；`lib/index.js` 不引用 `dispatchLaneCore`', () => {
  const settleSrc = read('lib/engine/auto-settle.js');
  for (const needle of ['wakeLeaderForReport', 'poolViewOf', 'leaderWake']) {
    assert.equal(settleSrc.includes(needle), false, '结算主路不得被改造成唤醒路（实测命中 ' + needle + '）');
  }
  assert.equal(read('lib/index.js').includes('dispatchLaneCore('), false, 'D-3 甲：引擎只建议不派发（禁真派）');
});

// ══ B2 追加（t1-test）：I-09 端到端上界 ＋ X0-B 未上报不伪造 ══════════════════════════════════

// ══ B2 复验补回（audit followup）：**多条目精确判别**维度 ═══════════════════════════════════

