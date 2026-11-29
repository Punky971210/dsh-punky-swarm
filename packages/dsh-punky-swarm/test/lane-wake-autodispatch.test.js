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

// test/lane-wake-autodispatch.test.js —— 批 `swarm-report-wake-autodispatch-20261009` / lane `e01-impl`
//   的**实现判据套件**（甲：完成类唤醒；乙：主路并行订阅取 Leader 句柄；D-3 甲：只建议不派发）。
//
// 判据源 = `plan/survey-and-options.md`「## 待裁点回填」（用户 2026-10-09 裁定 D-1..D-5）：
//   · D-5 **甲**：新增 `type='completed'` 并纳入 `WAKE_TYPES`；**不触发结算**（与 `settle-request` 解耦）；
//     ⚠ 须同步扩 input schema `enum`，并核 output schema（`additionalProperties:false` 的真实假失败先例）。
//   · D-2 **甲**（准）：允许在 `subagent/end` 面**并行新增一路订阅**，附三条件
//     ① 仅取 Leader 句柄（`ctx.get('agents')`），**不取子句柄**；② **不改**既有 `onSubagentEnd` 结算逻辑；
//     ③ 新增订阅**独立**且 `dispose` 可热切。
//   · D-3 **甲**：引擎按 `poolViewOf()` 算「deps 已满足 + `owner===null` + lane `pending`」候选，
//     唤醒 Leader **并附候选清单**；**禁止**调用 `dispatchLaneCore` 真派。
//   · D-4 **乙**：本期**不补** `dispatch.provider`（不做真派发）。
//
// 读法（本仓纪律）：本文件只读 `lib/**`、只写 `test/**`；跑法**禁 `npm test`**（build 相位会重写 lib/*.js）：
//   node --import ./test/helpers/isolated-home.preload.mjs \
//        --test test/lane-wake-autodispatch.test.js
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
import { WAKE_TYPES, LEADER_WAKE_WINDOWS, WAKE_MIN_INTERVAL_MS } from '../lib/tools/swarm-comms.js';
import { poolViewOf } from '../lib/tools/task-tools.js';
import { EVT_MEMBER_DISPATCH } from '../lib/state/event-types.js';
import { outputSchemaOf, schemaViolations } from './helpers/schema-conformance.mjs';
import { seedArtifactFile, SPEC_OK } from './helpers/gate-fixture.mjs';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(PKG, rel), 'utf8');
const reading = (tag, v) => console.log('[lane-wake] ' + tag + ' = ' + JSON.stringify(v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LEADER = 'sess-leader';
const WORKER = 'ws-e2';

// ── 夹具：三层批（p1 / e1 / e2 / a1），e2 = 本批「正在执行」的 lane ──────────────────────────
//   池判据（`poolViewOf`）落点：`e1`（无 deps + owner null + lane pending）⇒ **可派发候选**；
//   `e2`（owner 非空 ⇒ 出池）；`a1`（deps=['e2'] 未终态 + lane pending）⇒ 有 blocker ⇒ **非候选**。
function seedLaneBatch(store, root, { batchId, workerSessionId = WORKER, leaderSession = LEADER } = {}) {
  const plan = buildWavePlan({
    batchId,
    tasks: [
      { id: 'p1', layer: 'plan', role: 'coordinator', cmd: 'plan 规格', produce: ['plan/spec.md'], outputs: ['plan/spec.md'], owner: leaderSession },
      { id: 'e1', layer: 'exec', role: 'coder', cmd: '待派实现', consume: ['plan/spec.md'], outputs: ['exec/e1.md'] },
      { id: 'e2', layer: 'exec', role: 'tester', cmd: '在跑验证', consume: ['plan/spec.md'], outputs: ['exec/e2.md'], owner: leaderSession },
      { id: 'a1', layer: 'audit', role: 'supervisor', cmd: '审计', deps: ['e2'], consume: ['plan/spec.md', 'exec/e2.md'] },
    ],
  });
  store.createBatch(leaderSession, { batchId, wavePlan: plan, phase: 'running' });
  // 产物**先于**成员态迁移落盘：`setMember(lane,'running')`（= 派发/开跑）会过 **entry 门**
  //   （exec/audit 的 `consume` 声明的产物须全部在场，否则 `GATE_ENTRY_MISSING`）。
  // spec 用 `SPEC_OK`（六项裸标题齐备）——与 `threeTierTasks` / `seedArtifacts` 同口径。
  seedArtifactFile(root, leaderSession, batchId, 'plan/spec.md', SPEC_OK);
  seedArtifactFile(root, leaderSession, batchId, 'exec/e2.md');
  seedArtifactFile(root, leaderSession, batchId, 'audit/a1.md');
  store.setMember(leaderSession, batchId, 'p1', 'running');
  store.setMember(leaderSession, batchId, 'e2', 'running');
  store.appendEvent(leaderSession, batchId, EVT_MEMBER_DISPATCH, { lane: 'e2', workerSessionId });
  return leaderSession;
}

/** 装配级 fake ctx：形状对齐 `test/helpers/gate-fixture.mjs#assemblyCtxOpts` + `get('agents')` 非注入读面。 */
function assemblyCtxOf({ agents } = {}) {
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

const agentsOf = (leader) => ({ get: (id) => (id === LEADER ? leader : undefined) });

/** 主路回调调用面（同 `auto-settle.test.js:71-73`）：逐个 listener 调用，模拟宿主 `subagent/end` 广播。 */
async function emitSubagentEnd(ctx, info) {
  for (const { fn } of [...(ctx.listeners.get('subagent/end') ?? [])]) await fn(info);
}
const endInfoOf = (id, stopReason = 'completed') => ({ runId: 'run-' + id, provider: 'spawn', id, local: false, stopReason });

const batchEvents = (store, batchId) => (store.readBatch(LEADER, batchId)?.events ?? []);

/** 装配一个真 `apply()` 的批次夹具（真 store + 真插件装配，仅 ctx 为桩）。 */
async function mountAssembly({ batchId, agents, label }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-lanewake-' + label + '-'));
  const store = createStore(root);
  seedLaneBatch(store, root, { batchId });
  const ctx = assemblyCtxOf({ agents });
  const disposer = apply(ctx, { root });
  await sleep(60);
  return { root, store, ctx, disposer, batchId };
}

// ══════════════════════════════════════════════════════════════════════════════
// 甲（D-5 甲）：`type='completed'` 纳入唤醒集、**不触发结算**、schema 同步
// ══════════════════════════════════════════════════════════════════════════════
test('甲-1 (D-5甲)：`WAKE_TYPES` 含 `completed`；`swarm_report` input schema `enum` 同步扩（不改 progress 语义）', async () => {
  reading('甲-1 WAKE_TYPES', [...WAKE_TYPES]);
  assert.equal(WAKE_TYPES.has('completed'), true, 'D-5甲：完成类纳入唤醒触发集');
  assert.equal(WAKE_TYPES.has('progress'), false, 'Q-2 逐字不变：progress 保持「留痕不打扰」');
  assert.equal(WAKE_TYPES.has('blocked'), true, '既有成员不回归');
  assert.equal(WAKE_TYPES.has('settle-request'), true, '既有成员不回归');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-lanewake-schema-'));
  const store = createStore(root);
  const tools = createCoreTools(assemblyCtxOf({}), { store, root, config: {} });
  const rep = tools.find((t) => t.name === 'swarm_report');
  const enumVals = rep.parameters?.properties?.type?.enum ?? rep.parameters?.type?.enum ?? [];
  reading('甲-1 swarm_report type enum', enumVals);
  assert.deepEqual([...enumVals].sort(), ['blocked', 'completed', 'progress', 'settle-request'],
    'D-5甲：input schema `enum` 须同步扩（漏改即宿主侧参数面拒收）');
});

test('甲-2 (D-5甲)：`swarm_report(completed)` ⇒ 唤醒 + 留痕双写，**不结算**（与 settle-request 解耦）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-lanewake-done-'));
  const store = createStore(root);
  const batchId = 'b-done';
  seedLaneBatch(store, root, { batchId });
  const ctx = assemblyCtxOf({ agents: agentsOf(leader) });
  const rep = createCoreTools(ctx, { store, root, config: {} }).find((t) => t.name === 'swarm_report');

  const before = batchEvents(store, batchId).length;
  const out = await rep.execute({ type: 'completed', summary: 'lane e2 完成', lane: 'e2' }, { agent: { session: { id: WORKER } } });
  reading('甲-2 返回值', out);
  reading('甲-2 followup 次数', leader.messages.length);

  assert.equal(out.delivered, true, '留痕双写面不变：消息投递');
  assert.equal(out.eventWritten, true, '留痕双写面不变：批事件');
  assert.equal(out.wake.woke, true, 'D-5甲：completed ⇒ 唤醒路径被触发');
  assert.equal(out.wake.reason, 'woke');
  // P4-b 不可改造（Leader 裁定）：`leader.messages` 元素 id/文案**均由运行时生成**、期望值不可知（同源恒真，P4-b 来源③）；
  // 换一条条数不变 ⇒ 计数形态仍绿；map 出身份即原文/运行时值。保留计数。
  assert.equal(leader.messages.length, 1, '唤醒动作唯一 = followup 恰 1 次');
  assert.equal(out.settle, undefined, 'D-5甲：**不触发结算**（解耦；返回值无 settle 键）');
  assert.equal(store.readBatch(LEADER, batchId).lanes.e2, 'running', '不结算 ⇒ lane 状态不动（仍 running）');
  assert.equal(batchEvents(store, batchId).length, before + 1, '零自增：仅在既有 `swarm.report` 上 +1');
  assert.equal(batchEvents(store, batchId).filter((e) => String(e.type).startsWith('auto.settle')).length, 0,
    'D-5甲：completed 不产生任何 auto.settle.* 留痕');
});

test('甲-3 (D-5甲 · 回归锁)：`progress` 仍不唤醒；返回值过自身 output.schema（additionalProperties:false 面）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-lanewake-prog-'));
  const store = createStore(root);
  const batchId = 'b-prog';
  seedLaneBatch(store, root, { batchId });
  const ctx = assemblyCtxOf({ agents: agentsOf(leader) });
  const rep = createCoreTools(ctx, { store, root, config: {} }).find((t) => t.name === 'swarm_report');

  const prog = await rep.execute({ type: 'progress', summary: '进度 50%', lane: 'e2' }, { agent: { session: { id: WORKER } } });
  reading('甲-3 progress', prog.wake);
  assert.equal(prog.wake.reason, 'type-not-in-wake-set', 'progress 仍不打扰（Q-2 逐字不变）');
  assert.equal(leader.messages.length, 0, '零 followup');
  assert.deepEqual(schemaViolations(prog, outputSchemaOf(rep)), [],
    '返回值须满足自身 output.schema（宿主 `invalid output` 假失败面）');

  const done = await rep.execute({ type: 'completed', summary: '完成', lane: 'e2' }, { agent: { session: { id: WORKER } } });
  assert.deepEqual(schemaViolations(done, outputSchemaOf(rep)), [],
    'completed 形态同样须过 output.schema（本仓 `additionalProperties:false` 真实先例）');
});

// ══════════════════════════════════════════════════════════════════════════════
// 乙（D-2 甲）：主路并行订阅 —— 独立、{global:true}、取 Leader 句柄、不改既有结算路
// ══════════════════════════════════════════════════════════════════════════════
test('乙-8 (验收② 净增 0)：导出面 / 事件常量 / `GATE_*` 码净增 = 0', () => {
  const exportNamesOf = (src) => [...src.matchAll(/^export\s+(?:const|function|class|let)\s+([A-Za-z0-9_$]+)/gm)].map((m) => m[1]).sort();
  reading('乙-8 导出面', {
    'lib/index.js': exportNamesOf(read('lib/index.js')),
    'lib/tools/swarm-comms.js': exportNamesOf(read('lib/tools/swarm-comms.js')),
    'lib/tools/swarm-tools.js': exportNamesOf(read('lib/tools/swarm-tools.js')),
  });
  // 【批 `punky-guard-audit-20261117` · 裁决一「必含 + 登记」】原为**逐字全集相等**（旧文案「导出面逐字不变」）。
  //   宿主只认 apply / inject / name 三项、且多一项不会坏 ⇒ 判据改为**必含**（⊇ 方向）：
  //   · 保留的杀伤力 = 登记清单里少一项即红（「不许悄悄少一个」的闸仍在）；
  //   · 放掉的杀伤力 = index 新增合法导出不再假红 ⇒ 新增项须写入下方登记清单（同批登记，禁静默新增）。
  const INDEX_EXPORT_REGISTER = ['apply', 'inject', 'name']; // 登记清单：新增导出须在此登记
  const indexExports = exportNamesOf(read('lib/index.js'));
  assert.deepEqual(INDEX_EXPORT_REGISTER.filter((n) => !indexExports.includes(n)), [],
    '装配入口必含导出缺失（缺项即红；新增导出须在 INDEX_EXPORT_REGISTER 登记）：' + JSON.stringify(indexExports));
  // 【跨批登记 · 批次 `d-override-fix-20261011` / lane `e3-tests`】导出面多出 `budgetSummaryForReport`：
  //   该薄壳由**前序批次** `punky-spec-adopt-l1l2-20261011`（注入预算面）加入 `lib/tools/swarm-comms.js`，
  //   并由 `lib/tools/swarm-tools.js:60` 真实消费（`swarm_report` 的 summary 预算）⇒ 属另一次已收口改造的
  //   合法新增；**本批零触碰该文件**（`git status` 的 M 项为前序 lane 遗留）。同符号已在该前序批次的
  //   `test/swarm-wake-addressing.test.js:609` 自己的冻结清单里登记 ⇒ 本处属**遗留未同步**。
  //   断言强度不降：仍为逐字 `deepEqual` 冻结（增删任一符号即红），只是把存量事实如实入册。
  // 【批 `punky-guard-audit-20261117` · 裁决一「必含 + 登记」】上句的「逐字冻结」改为**必含**（⊇ 方向）：
  //   登记清单内 9 名缺任一即红；新增合法导出不再假红，但须写入清单（新增项须在此登记）。
  const SWARM_COMMS_EXPORT_REGISTER = [
    'LEADER_WAKE_WINDOWS', 'UNBOUND_BATCH_KEY', 'WAKE_MIN_INTERVAL_MS', 'WAKE_TYPES',
    'appendSwarmEventOf', 'budgetSummaryForReport', 'deliverSwarmMessage', 'reportTargetOf', 'wakeLeaderForReport',
  ]; // 登记清单：新增导出须在此登记
  const commsExports = exportNamesOf(read('lib/tools/swarm-comms.js'));
  assert.deepEqual(SWARM_COMMS_EXPORT_REGISTER.filter((n) => !commsExports.includes(n)), [],
    '唤醒单点模块必含导出缺失（缺项即红；新增导出须在 SWARM_COMMS_EXPORT_REGISTER 登记）实际=' + JSON.stringify(commsExports));
  // 【裁决一 · 必含 + 登记】原为 `deepEqual(..., ['buildSwarmTools'])` 的逐字冻结 ⇒ 改为必含。
  const SWARM_TOOLS_EXPORT_REGISTER = ['buildSwarmTools']; // 登记清单：新增导出须在此登记
  const swarmToolsExports = exportNamesOf(read('lib/tools/swarm-tools.js'));
  assert.deepEqual(SWARM_TOOLS_EXPORT_REGISTER.filter((n) => !swarmToolsExports.includes(n)), [],
    '工具面必含导出 buildSwarmTools（新增导出须在 SWARM_TOOLS_EXPORT_REGISTER 登记）实际=' + JSON.stringify(swarmToolsExports));
  // 事件常量/门禁码：本改造**零新增**（唤醒路不落任何事件；completed 复用既有 `swarm.report`）
  const evtSrc = read('lib/state/event-types.js');
  assert.equal(evtSrc.includes('swarm.wake'), false, '不新增唤醒类事件常量');
  // ── 装配段 `GATE_*` 码面：**净增 0**（P0-3 解冻：原为逐字冻结 `['GATE_ENABLED']`）─────────
  //   原断言把 `lib/index.js` 的 `GATE_*` token 集**逐字冻结**为 `['GATE_ENABLED']`。
  //   但「码名批」（criteria-v4 M-5：`..._CAPABILITY_MISSING` → `..._CAPABILITY_UNAVAILABLE`）
  //   与 provider 拆分都会改写/搬走装配段里的 token ⇒ 逐字冻结会先把它们判红。
  //   语义等价改写：判据仍是「**净增 = 0**」，但改成**相对全包码表**判定 ——
  //   装配段出现的每个 token 必须在本包其余文件里已存在（⇒ 允许改名与删除，禁止**铸造新码**）；
  //   `GATE_ENABLED` 是环境变量名（非门禁码），显式放行。
  //   反向可控：在 `lib/index.js` 里写一个别处没有的 `GATE_XXX` ⇒ 本断言立即红（牙齿仍在）。
  //   【批 `punky-guard-audit-20261117`】本条已属「必含 + 登记」形态（登记面 = 全包既有码表），
  //   ⇒ 无需再改；判据：装配段 token ⊇ 已存在码表（增删不假红，禁止铸造新码）。
  const gateTokens = [...new Set(read('lib/index.js').match(/GATE_[A-Z0-9_]+/g) ?? [])].sort();
  const codesElsewhere = new Set();
  const walkLib = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) { if (ent.name !== 'node_modules') walkLib(abs); continue; }
      if (!ent.name.endsWith('.js')) continue;
      if (path.resolve(abs) === path.resolve(PKG, 'lib', 'index.js')) continue; // 自身贡献不算「已存在」
      for (const t of fs.readFileSync(abs, 'utf8').match(/GATE_[A-Z0-9_]+/g) ?? []) codesElsewhere.add(t);
    }
  };
  walkLib(path.join(PKG, 'lib'));
  const minted = gateTokens.filter((t) => t !== 'GATE_ENABLED' && !codesElsewhere.has(t));
  assert.deepEqual(minted, [],
    '装配段不得**铸造**新 `GATE_*` 码（净增 0；改名/删除不触红，新增须在本包其它文件先出现或登记）；'
    + '铸造点=' + JSON.stringify(minted) + ' 现存码表抽样=' + JSON.stringify([...codesElsewhere].sort().slice(0, 12)));
  // ── F11 口径统一 + 判别力自证（2026-11-29 · 规格 §D2）───────────────────────────────────
  //   本处（放宽侧）与 `test/swarm-wake-addressing.test.js`（原冻结侧，逐字 `['GATE_ENABLED']`）
  //   是**同一性质判据一冻一松**的两个站点 ⇒ 已收敛到同一条规则：「净增 0 + 子集演化需显式登记」。
  //   两侧构造相同、结论相同（同一构造下两文件同判）：
  //     · 铸造一个本包别处不存在的码 ⇒ 必红；
  //     · 改名 / 删除 / 复用既有码 ⇒ 不假红；
  //     · 环境变量名 `GATE_ENABLED` ⇒ 显式放行（不是门禁码）。
  //   本处把判据写成可复用的纯谓词并**自证有牙**，与另一站点逐字同源（禁跨文件 import 测试件）。
  const mintedOf = (tokens, elsewhere) => [...tokens].filter((t) => t !== 'GATE_ENABLED' && !elsewhere.has(t)).sort();
  assert.deepEqual(mintedOf(['GATE_MINTED_PROBE_ONLY_HERE'], codesElsewhere), ['GATE_MINTED_PROBE_ONLY_HERE'],
    'F11 判据自证：本包别处不存在的 `GATE_*` 必被判为铸造（否则本条不可证伪）');
  assert.deepEqual(mintedOf([...gateTokens, 'GATE_ENABLED'], codesElsewhere), [], 'F11 判据自证反向：环境变量名显式放行');
  assert.deepEqual(mintedOf(['GATE_ENABLED'], new Set(['GATE_RENAMED_ANY'])), [], 'F11 判据自证：改名/删除属子集演化，不假红');
});
