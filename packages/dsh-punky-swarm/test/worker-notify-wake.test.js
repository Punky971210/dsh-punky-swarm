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

// test/worker-notify-wake.test.js —— worker → Leader **唤醒**能力的常驻判据（测试锁）
//
// 判据源：`plan/notify-spec.md`（G-1…G-12）＋ `exec/notify-impl.md`（D-1…D-4 偏离登记）。
// 实现落点（只读依赖，本文件**不改** `lib/**`）：`lib/tools/core.js`
//   `:551-647` 唤醒区块（`WAKE_MIN_INTERVAL_MS` / `LEADER_WAKE_WINDOWS` / `wakeLeaderForReport`）、
//   `:1522` `swarm_report.output.schema` 的 `wake` 键、`:1543-1553` handler 接入点。
//
// 本文件承载的六组判据（编号 = 任务包「任务」面）：
//   ① GREEN     —— handler 被调（`type ∈ {blocked,settle-request}`）⇒ 唤醒路径被触发（可观测信号：
//                    `wake.woke=true` + `followup` 被调用）；
//   ② RED①      —— 不调 handler ⇒ 不唤醒（阴性基线）；触发集外（`progress`）⇒ 亦不唤醒；
//   ③ RED②      —— `ctx.get('agents')` 缺失（服务未挂 / `ctx` 无 `get`）⇒ **不抛**且 fail-safe 降级；
//   ④ 节流/合并 —— 同键窗内连发 N=10 条 ⇒ 唤醒次数 **= 1**（上限 ⌈跨度/W⌉+1，与 N 解耦）；跨窗累计 2 次，
//                    且被合并条数随下次唤醒**可见**；
//   ⑤ 防自激    —— `caller === leader` ⇒ `reason='self'`、零 `followup`；唤醒路径**零批面写**（不产生新
//                    `swarm.report` 事件 ⇒ 不自构成触发源）；
//   ⑥ 不回归    —— 既有 `swarm_report` 行为逐字不变：**留痕先于唤醒**（次序可观测）、唤醒失败不损留痕、
//                    同一窗内不产生第二条 wake `user/message`（id 唯一）。
//
// ⚠ 边界声明（如实）：
//   1. 原 ⑦「宿主分片端到端（真 Agent）」组已按用户裁决 **R-2 退役**（该组以 plain node 模拟宿主，
//      宿主核心包根不可解析 ⇒ 恒 skip、无法核实现状 ⇒ 无判别力）。退役后本文件**不再**取宿主级读数
//      （真 `Agent` 的 `status idle→running` / `turn/start` / `user/message`）；同口径的替代表达改为
//      「宿主进程内探针」，**本批不实现**（登记 followup）。**不得**把本文件的六组读作宿主级证据。
//   2. 本文件只读 `lib/**`、只写 `test/**`；不 `git commit`、不跑 `npm test`（build 相位会重写 `lib/*.js`）。
//   3. 节流组的 `now` 注入经**测试专属注入缝**（实现 D-2 明确导出 `wakeLeaderForReport` / `LEADER_WAKE_WINDOWS`
//      / `WAKE_MIN_INTERVAL_MS`）；工具面**无第二消费者**，生产路径不传 `now`。
//
// 跑法（**禁 `npm test`**）：
//   cd packages/dsh-punky-swarm
//   node --import ./test/helpers/isolated-home.preload.mjs --test test/worker-notify-wake.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  createCoreTools, WAKE_MIN_INTERVAL_MS, LEADER_WAKE_WINDOWS, wakeLeaderForReport,
} from '../lib/tools/core.js';
import { createStore } from '../lib/state/store.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { EVT_MEMBER_DISPATCH, EVT_SWARM_REPORT } from '../lib/state/event-types.js';

// ── 原始读数（供 audit 逐字引用；不走断言失败路径） ─────────────────────────────
function reading(tag, value) {
  console.log('[notify-wake] ' + tag + ' = ' + JSON.stringify(value));
}

// ── 夹具：批次 + `member.dispatch` 绑定（与 `lib/engine/dispatch.js#laneBindingOf` 同源） ──
const OWNER = 'sess-leader';
const WORKER = 'sess-worker';
const LANE = 'e1';

function seedBatch(store, root, { ownerSession = OWNER, batchId, lane = LANE, workerSessionId = WORKER } = {}) {
  const artifactsRoot = path.join(root, 'sessions', ownerSession, 'artifacts', batchId);
  fs.mkdirSync(path.join(artifactsRoot, 'plan'), { recursive: true });
  fs.writeFileSync(path.join(artifactsRoot, 'plan', 'spec.md'), '# 规格夹具\n## 概述\n- x\n## 问题\n- x\n## 方案\n- x\n## 需求\n- x\n## 验收标准\n- 夹具\n', 'utf8');
  store.createBatch(ownerSession, {
    batchId,
    wavePlan: buildWavePlan({
      batchId,
      tasks: [
        { id: 'p1', cmd: 'plan 规格（夹具）', layer: 'plan', role: 'coordinator', produce: ['plan/spec.md'], outputs: ['plan/spec.md'] },
        { id: lane, cmd: '实现 X（夹具）', layer: 'exec', role: 'coder', deps: ['p1'], consume: ['plan/spec.md'], outputs: ['exec/' + lane + '/x.md'] },
        { id: 'a-' + lane, cmd: '按验收标准逐条核对（夹具）', layer: 'audit', role: 'supervisor', deps: [lane], consume: ['plan/spec.md'] },
      ],
    }),
    phase: 'running',
  });
  store.appendEvent(ownerSession, batchId, EVT_MEMBER_DISPATCH, { lane, workerSessionId });
  return artifactsRoot;
}

/** 桩分片：真 `createCoreTools` + 真 `store`，`agents` 服务由参数注入（可缺、可抛）。 */
function stubShard({ agents, batchId = 'b-stub', label = 'stub' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onto-notify-' + label + '-'));
  const store = createStore(root);
  const artifactsRoot = seedBatch(store, root, { batchId });
  const ctx = {
    on() { return () => {}; },
    tools: { register() {} },
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    get: (name) => (name === 'agents' ? agents : undefined),
  };
  const byName = Object.fromEntries(createCoreTools(ctx, { store, root, config: {} }).map((t) => [t.name, t]));
  assert.ok(byName.swarm_report, '夹具：createCoreTools 须暴露 swarm_report');
  return { root, store, ctx, report: byName.swarm_report, artifactsRoot, batchId, ownerSession: OWNER, workerSession: WORKER, lane: LANE };
}

/** 调用方 `exec`（`agent.session.id` = 调用方会话；可选 `header.parentSession`）。 */
const execOf = (sessionId, header) => ({ agent: { session: header ? { id: sessionId, header } : { id: sessionId } } });

/** 桩 Leader 句柄（记录 `followup` 入参；零宿主依赖）。 */
function stubLeader() {
  const messages = [];
  return { status: 'idle', messages, followup(msg) { messages.push(msg); this.status = 'running'; } };
}

const reportEventsOf = (store, sessionId, batchId) => (store.readBatch(sessionId, batchId)?.events ?? []).filter((e) => e.type === EVT_SWARM_REPORT);

// ══════════════════════════════════════════════════════════════════════════════
// ① GREEN：handler 被调 ⇒ 唤醒路径被触发（可观测信号 = followup 被调用 + 消息形态）
// ══════════════════════════════════════════════════════════════════════════════
test('① GREEN：swarm_report(blocked) ⇒ wake.woke=true 且 followup 被调用恰 1 次（消息只含元数据）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: (id) => (id === OWNER ? leader : undefined) }, batchId: 'b-green', label: 'green' });

  const before = reportEventsOf(s.store, OWNER, s.batchId).length;
  const r = await s.report.execute({ type: 'blocked', summary: '上游产物缺失', artifactPath: 'exec/e1/out.md', lane: LANE }, execOf(WORKER));
  reading('① GREEN 返回值', r);
  reading('① GREEN followup 次数', leader.messages.length);
  reading('① GREEN 唤醒消息', leader.messages[0] ?? null);

  assert.equal(r.wake.woke, true, '① GREEN：handler 被调 ⇒ 唤醒路径被触发');
  assert.equal(r.wake.attempted, true, '① GREEN：attempted=true（进入唤醒路径）');
  assert.equal(r.wake.reason, 'woke', '① GREEN：reason=woke');
  // P4 不可改造（Leader 裁定）：`leader.messages` 元素虽有 `.id`（:489/:491 已取值），但**id 与文案均由运行时生成**，无输入侧期望值 ⇒ 写死即硬编码运行时值；抽 id 做集合也只能数条数（`Set+length` = 伪装）。保留计数。
  // 保留计数（禁伪装）。
  assert.equal(leader.messages.length, 1, '① GREEN：唯一唤醒动作 followup 被调用恰 1 次');
  assert.equal(r.delivered, true, '① GREEN：既有投递语义不变');
  assert.equal(r.eventWritten, true, '① GREEN：既有留痕语义不变');

  const msg = leader.messages[0];
  assert.equal(msg.role, 'user', '① GREEN：唤醒消息为 user 消息（dsh-llm createUserMessage 形状）');
  // P4 不可改造（Leader 裁定）：复合 `assert.ok`（数组 + length + 类型）不是纯计数判据；拆开改变判据结构。保留原样。
  // 保留计数（禁伪装）。
  assert.ok(Array.isArray(msg.content) && msg.content.length === 1 && msg.content[0].type === 'text',
    '① GREEN：消息体 = 单条 text 块（零工具/推理块）');
  assert.equal(typeof msg.id, 'string', '① GREEN：id 必填（inbox pending 去重）');
  assert.equal(msg.source.kind, 'user', '① GREEN：source.kind=user');
  const text = msg.content[0].text;
  assert.ok(text.startsWith('[swarm] ' + s.batchId + '/' + LANE + ' blocked：'), '① GREEN：消息首行 = 元数据摘要前缀');
  assert.ok(text.includes('产物：exec/e1/out.md'), '① GREEN：artifactPath 在场时以「产物：」行追加');
  assert.equal(reportEventsOf(s.store, OWNER, s.batchId).length, before + 1, '① GREEN：批事件恰 +1（无自增）');
});

test('① GREEN：命中「服务在但取不到 live 句柄」⇒ leader-not-live（不唤醒、不抛）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const s = stubShard({ agents: { get: () => undefined }, batchId: 'b-notlive', label: 'notlive' });
  const r = await s.report.execute({ type: 'blocked', summary: 'x', lane: LANE }, execOf(WORKER));
  reading('① 无 live 句柄', r.wake);
  assert.equal(r.wake.attempted, true, '服务可用 ⇒ attempted=true');
  assert.equal(r.wake.woke, false, '取不到句柄 ⇒ 不唤醒');
  assert.equal(r.wake.reason, 'leader-not-live', '降级码 = leader-not-live（与 service-unavailable 分开）');
});

// ══════════════════════════════════════════════════════════════════════════════
// ② RED①：不调 handler ⇒ 不唤醒；触发集外 ⇒ 亦不唤醒
// ══════════════════════════════════════════════════════════════════════════════
test('② RED①：不调 handler ⇒ 零 followup（阴性基线，证 GREEN 非空转）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: () => leader }, batchId: 'b-red1', label: 'red1' });
  await new Promise((res) => setTimeout(res, 300)); // 观测窗
  reading('② RED① 观测窗内', { followupCalls: leader.messages.length, leaderStatus: leader.status, events: reportEventsOf(s.store, OWNER, s.batchId).length });

  assert.deepEqual(leader.messages, [], '② RED①：不调 handler ⇒ 零唤醒（观测窗内 followup 未被调用）（空集契约：整数组逐项）');
  assert.equal(leader.status, 'idle', '② RED①：不调 handler ⇒ Leader 保持 idle');
  assert.equal(reportEventsOf(s.store, OWNER, s.batchId).length, 0, '② RED①：不调 handler ⇒ 零批事件（基线干净）');
});

test('② RED①（G-2）：触发集外 type=progress ⇒ 不唤醒，但留痕面不变', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: () => leader }, batchId: 'b-progress', label: 'progress' });
  const r = await s.report.execute({ type: 'progress', summary: '进度 50%', lane: LANE }, execOf(WORKER));
  reading('② RED① progress', r);
  assert.equal(r.wake.attempted, false, '② progress：未进入唤醒路径');
  assert.equal(r.wake.woke, false, '② progress：不唤醒');
  assert.equal(r.wake.reason, 'type-not-in-wake-set', '② progress：reason=type-not-in-wake-set（触发集 = {blocked,settle-request}）');
  assert.deepEqual(leader.messages, [], '② progress：零 followup（空集契约：整数组逐项）');
  assert.equal(r.delivered, true, '② progress：留痕面不变（progress 高频，保持「留痕不打扰」）');
  assert.equal(r.eventWritten, true, '② progress：事件照落');
});

test('② 触发集自证：settle-request 在唤醒集内（与 blocked 同集）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: () => leader }, batchId: 'b-settle-wake', label: 'settlewake' });
  const r = await s.report.execute({ type: 'settle-request', summary: '交付', lane: LANE }, execOf(WORKER));
  reading('② settle-request 唤醒读数', { wake: r.wake, settle: r.settle ?? null, followupCalls: leader.messages.length });
  assert.equal(r.wake.attempted, true, 'settle-request 属唤醒触发集（attempted=true）');
  assert.notEqual(r.wake.reason, 'type-not-in-wake-set', 'settle-request 不被触发集拦下');
  assert.equal(leader.messages.length >= 1, true, 'settle-request ⇒ 走唤醒路径（followup 被调用）');
});

// ══════════════════════════════════════════════════════════════════════════════
// ③ RED②：ctx.get('agents') 缺失 ⇒ 不抛 + fail-safe 降级
// ══════════════════════════════════════════════════════════════════════════════
test('③ RED②-a：服务未挂（ctx.get("agents") 返回 undefined）⇒ 不抛、reason=service-unavailable、留痕不变', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const s = stubShard({ agents: undefined, batchId: 'b-red2a', label: 'red2a' });
  const before = reportEventsOf(s.store, OWNER, s.batchId).length;
  let thrown = null;
  let r = null;
  try {
    r = await s.report.execute({ type: 'blocked', summary: '服务缺失构造', lane: LANE }, execOf(WORKER));
  } catch (e) { thrown = String(e?.message ?? e); }
  reading('③ RED②-a', { thrown, wake: r?.wake, delivered: r?.delivered, eventWritten: r?.eventWritten });

  assert.equal(thrown, null, '③ RED②：handler 不得抛（fail-safe 硬约束）');
  assert.equal(r.wake.attempted, true, '③ RED②：服务缺失发生在 attempted 之后（窗口/句柄判定序不变）');
  assert.equal(r.wake.woke, false, '③ RED②：服务缺失 ⇒ 不唤醒');
  assert.equal(r.wake.reason, 'service-unavailable', '③ RED②：降级码 = service-unavailable（实现 D-1，G-3 优先于规格骨架同码）');
  assert.equal(r.delivered, true, '③ RED②：既有投递不受影响（与改前逐字一致）');
  assert.equal(r.eventWritten, true, '③ RED②：既有留痕不受影响');
  assert.equal(reportEventsOf(s.store, OWNER, s.batchId).length, before + 1, '③ RED②：事件照落（唤醒失败不损留痕）');
});

test('③ RED②-b：ctx 连 get 方法都没有（宿主形态差异）⇒ 同样降级、不抛', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const s = stubShard({ agents: undefined, batchId: 'b-red2b', label: 'red2b' });
  s.ctx.get = undefined; // 非注入读前置判定：typeof ctx.get !== 'function' ⇒ svc=null
  let thrown = null;
  let r = null;
  try {
    r = await s.report.execute({ type: 'blocked', summary: 'ctx 无 get', lane: LANE }, execOf(WORKER));
  } catch (e) { thrown = String(e?.message ?? e); }
  reading('③ RED②-b', { thrown, wake: r?.wake });
  assert.equal(thrown, null, '③ RED②-b：ctx 无 get ⇒ 不得抛');
  assert.equal(r.wake.reason, 'service-unavailable', '③ RED②-b：同一降级码面');
  assert.equal(r.wake.woke, false, '③ RED②-b：不唤醒');
});

test('③ RED②-c：ctx.get("agents") 自身抛错 ⇒ 不抛（catch 收敛）、降级 service-unavailable', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const s = stubShard({ agents: undefined, batchId: 'b-red2c', label: 'red2c' });
  s.ctx.get = () => { throw new Error('BOOM-ctx-get'); };
  let thrown = null;
  let r = null;
  try {
    r = await s.report.execute({ type: 'blocked', summary: 'get 抛错', lane: LANE }, execOf(WORKER));
  } catch (e) { thrown = String(e?.message ?? e); }
  reading('③ RED②-c', { thrown, wake: r?.wake });
  assert.equal(thrown, null, '③ RED②-c：ctx.get 抛错须被 leaderAgentOf 吞掉（永不抛）');
  assert.equal(r.wake.reason, 'service-unavailable', '③ RED②-c：收敛为同一降级码');
});

// ══════════════════════════════════════════════════════════════════════════════
// ④ 节流 / 合并：N 次连续 report ⇒ 唤醒次数 ≤ 上限（给数值与依据）
// ══════════════════════════════════════════════════════════════════════════════
test('④ 窗内连发 N=10 条 ⇒ 唤醒恰 1 次（上限 ⌈跨度/W⌉+1=1，与 N 解耦）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: (id) => (id === OWNER ? leader : undefined) }, batchId: 'b-throttle', label: 'throttle' });

  const N = 10;
  const wakes = [];
  for (let i = 0; i < N; i += 1) {
    // eslint-disable-next-line no-await-in-loop —— 连发须串行（同一窗内的真实时序）
    const r = await s.report.execute({ type: 'blocked', summary: '窗内 #' + i, lane: LANE }, execOf(WORKER));
    wakes.push(r.wake);
  }
  const wokeCount = wakes.filter((w) => w.woke).length;
  const throttled = wakes.filter((w) => w.reason === 'throttled');
  const spanMs = 0; // 真实时钟窗：N 条在 <W 内完成 ⇒ 上限 = ⌈0/W⌉+1 = 1
  reading('④ 窗内 N=10 唤醒读数', wakes);
  reading('④ 汇总', { N, wokeCount, throttledCount: throttled.length, followupCalls: leader.messages.length, spanMs, upperBound: 1 });

  assert.equal(wokeCount, 1, '④：N=10 次连续 report ⇒ 唤醒次数恰 1');
  // P4 不可改造（Leader 裁定）：同 :158（④ 总次数 = 1）：运行时 id/文案无可证期望值。
  // 保留计数（禁伪装）。
  assert.equal(leader.messages.length, 1, '④：followup 总调用次数 = 1（≠ N）');
  assert.equal(throttled.length, N - 1, '④：其余 ' + (N - 1) + ' 条 = throttled');
  assert.deepEqual(throttled.map((w) => w.merged), Array.from({ length: N - 1 }, (_, i) => i + 1),
    '④：合并计数逐条累加 1…' + (N - 1) + '（合并不丢信息，可核）');
  assert.ok(wokeCount <= Math.ceil(spanMs / WAKE_MIN_INTERVAL_MS) + 1, '④：唤醒次数 ≤ ⌈跨度/W⌉+1（上限与报告条数解耦）');
  assert.equal(WAKE_MIN_INTERVAL_MS, 30_000, '④：窗常量 = 30s（实现单点定义，禁第二套口径）');
});

test('④ 跨窗（now 注入）：累计 2 次唤醒 + 第 2 次消息携带合并计数（与 N 解耦）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const ctx = { get: () => ({ get: () => leader }) };
  const base = { callerSessionId: WORKER, leaderSessionId: OWNER, batchId: 'b-cross', lane: LANE, type: 'blocked', summary: 'S' };

  const seq = [
    { now: 0, expect: 'woke' },
    { now: 1_000, expect: 'throttled' },
    { now: 2_000, expect: 'throttled' },
    { now: WAKE_MIN_INTERVAL_MS + 1, expect: 'woke' },
  ];
  const out = seq.map(({ now }) => wakeLeaderForReport(ctx, { ...base, now }));
  reading('④ 跨窗序列读数', out);
  const wokeCount = out.filter((w) => w.woke).length;
  const spanMs = seq.at(-1).now;
  reading('④ 跨窗汇总', { wokeCount, spanMs, upperBound: Math.ceil(spanMs / WAKE_MIN_INTERVAL_MS) + 1, followupCalls: leader.messages.length });

  assert.deepEqual(out.map((w) => w.reason), seq.map((s) => s.expect), '④ 跨窗：woke/throttled 序列与 now 序列一致（leading-edge）');
  assert.equal(wokeCount, 2, '④ 跨窗：累计唤醒 = 2（4 条报告 ⇒ 2 次，仍与条数解耦）');
  assert.ok(wokeCount <= Math.ceil(spanMs / WAKE_MIN_INTERVAL_MS) + 1, '④ 跨窗：≤ 上限 2');
  // P4 不可改造（Leader 裁定）：同 :158（④ 跨窗总次数 = 2）。
  // 保留计数（禁伪装）。
  assert.equal(leader.messages.length, 2, '④ 跨窗：followup 总次数 = 2');
  assert.equal(out.at(-1).merged, 2, '④ 跨窗：第 2 次唤醒回显「另合并 2 条」');
  assert.ok(leader.messages.at(-1).content[0].text.includes('（另合并 2 条同类回报）'),
    '④ 跨窗：被合并条数随下次唤醒**可见**（消息文本含合并计数）');
  assert.notEqual(leader.messages[0].id, leader.messages[1].id, '④ 跨窗：两条唤醒消息 id 不同（inbox pending 去重前提）');
});

test('④ 窗键隔离：同 Leader 不同 batchId 各自独立成窗（键 = leader\\0batch）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const ctx = { get: () => ({ get: () => leader }) };
  const common = { callerSessionId: WORKER, leaderSessionId: OWNER, lane: LANE, type: 'blocked', summary: 'S' };
  const a = wakeLeaderForReport(ctx, { ...common, batchId: 'b-A', now: 0 });
  const b = wakeLeaderForReport(ctx, { ...common, batchId: 'b-B', now: 1_000 });
  const a2 = wakeLeaderForReport(ctx, { ...common, batchId: 'b-A', now: 2_000 });
  reading('④ 窗键隔离', { a, b, a2, followupCalls: leader.messages.length });
  assert.equal(a.woke, true, '④ 窗键：A 批首报唤醒');
  assert.equal(b.woke, true, '④ 窗键：B 批同刻**不受 A 窗抑制**（键含 batchId）');
  assert.equal(a2.reason, 'throttled', '④ 窗键：A 批第 2 条仍被自己的窗节流');
});

test('④ 失败不重置窗（实现 D-3）：唤起失败既不开新窗、也不清零已累计的合并计数', async () => {
  const leader = stubLeader();
  const okCtx = { get: () => ({ get: () => leader }) };
  const badCtx = { get: () => undefined };
  const common = { callerSessionId: WORKER, leaderSessionId: OWNER, batchId: 'b-fail-win', lane: LANE, type: 'blocked', summary: 'S' };

  // (a) 无窗时失败 ⇒ 不得「开一个窗」把随后 30s 内的成功唤醒压掉
  LEADER_WAKE_WINDOWS.clear();
  const fail1 = wakeLeaderForReport(badCtx, { ...common, now: 0 });
  const windowsAfterFail = [...LEADER_WAKE_WINDOWS.entries()]; // ⚠ 须在 ok1 之前读：ok1 成功会自己开窗
  const ok1 = wakeLeaderForReport(okCtx, { ...common, now: 1_000 });
  reading('④ D-3(a) 失败不开窗', { fail1, windowsAfterFail, ok1, windowsAfterOk: [...LEADER_WAKE_WINDOWS.entries()] });
  assert.equal(fail1.reason, 'service-unavailable', '④ D-3(a)：服务缺失 ⇒ 失败读数');
  assert.deepEqual(windowsAfterFail, [], '④ D-3(a)：失败不写窗（失败后窗集合仍为空）');
  assert.equal(ok1.woke, true, '④ D-3(a)：失败未开窗 ⇒ 随后的成功唤醒不被抑制（无 30s 级静默）');

  // (b) 窗过期后失败 ⇒ 不得清零已累计的 merged（合并不丢信息）
  LEADER_WAKE_WINDOWS.clear();
  const t0 = wakeLeaderForReport(okCtx, { ...common, now: 0 });
  const t1 = wakeLeaderForReport(okCtx, { ...common, now: 1_000 });
  const t2 = wakeLeaderForReport(okCtx, { ...common, now: 2_000 });
  const fail2 = wakeLeaderForReport(badCtx, { ...common, now: WAKE_MIN_INTERVAL_MS + 1 });
  const ok2 = wakeLeaderForReport(okCtx, { ...common, now: WAKE_MIN_INTERVAL_MS + 2 });
  reading('④ D-3(b) 失败不清零计数', { t0, t1, t2, fail2, ok2 });
  assert.deepEqual([t0.reason, t1.reason, t2.reason], ['woke', 'throttled', 'throttled'], '④ D-3(b) 前置：1 唤醒 + 2 合并');
  assert.equal(fail2.reason, 'service-unavailable', '④ D-3(b)：窗过期后的失败读数（此调用不写窗）');
  assert.equal(ok2.woke, true, '④ D-3(b)：随后的成功唤醒生效');
  assert.equal(ok2.merged, 2, '④ D-3(b)：失败未清零 merged ⇒ 第 2 次唤醒仍如实回显「另合并 2 条」');
});

// ══════════════════════════════════════════════════════════════════════════════
// ⑤ 防自激：self 闸 + 零回环 + 唤醒路径零批面写
// ══════════════════════════════════════════════════════════════════════════════
test('⑤ 防自激-a（可达构造）：caller === leader（session.header 无 parentSession）⇒ reason=self、零 followup', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: (id) => (id === OWNER ? leader : undefined) }, batchId: 'b-self', label: 'self' });

  // 可达构造（规格 §4.1）：无 `member.dispatch` 绑定 + `session.header` 无 `parentSession`
  //   ⇒ `reportTargetOf` 的 `sessionId = header.parentSession ?? caller` 恰等于 caller 自身。
  const r = await s.report.execute({ type: 'blocked', summary: '自激构造', lane: LANE }, execOf(OWNER));
  reading('⑤ self 闸', { wake: r.wake, followupCalls: leader.messages.length, leaderStatus: leader.status });

  assert.equal(r.unbound, true, '⑤ 可达构造成立：无绑定 ⇒ 走未绑定分支');
  assert.equal(r.wake.attempted, false, '⑤ self 闸在 attempted 之前生效（不进入唤醒路径）');
  assert.equal(r.wake.woke, false, '⑤ caller===leader ⇒ 不唤醒');
  assert.equal(r.wake.reason, 'self', '⑤ reason=self');
  assert.deepEqual(leader.messages, [], '⑤ 零 followup（唤醒自己的路径被闸拦）（空集契约：整数组逐项）');
  assert.equal(leader.status, 'idle', '⑤ Leader 保持 idle（无自激轮回）');
});

test('⑤ 零回环：连发 N=5 次 report ⇒ 批事件恰 = N（唤醒路径不自产生触发源）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: () => leader }, batchId: 'b-loop', label: 'loop' });
  const before = reportEventsOf(s.store, OWNER, s.batchId).length;
  const N = 5;
  for (let i = 0; i < N; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await s.report.execute({ type: 'blocked', summary: '回环探针 #' + i, lane: LANE }, execOf(WORKER));
  }
  const after = reportEventsOf(s.store, OWNER, s.batchId).length;
  reading('⑤ 零回环读数', { N, before, after, delta: after - before, followupCalls: leader.messages.length });

  assert.equal(after - before, N, '⑤：N 次 report ⇒ EVT_SWARM_REPORT 恰 +N（≠ N+K，无自增/回环）');
  // P4 不可改造（Leader 裁定）：同 :158（⑤ 同窗 ≤ 1）。
  // 保留计数（禁伪装）。
  assert.equal(leader.messages.length, 1, '⑤：同一窗内 followup ≤ 1（唤醒本身不放大报告量）');
});

test('⑤ 唤醒路径零批面写：直接调 wakeLeaderForReport ⇒ 批事件增量 = 0', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: () => leader }, batchId: 'b-zerowrite', label: 'zerowrite' });
  const before = (s.store.readBatch(OWNER, s.batchId)?.events ?? []).length;

  const w = wakeLeaderForReport(s.ctx, {
    callerSessionId: WORKER, leaderSessionId: OWNER, batchId: s.batchId, lane: LANE,
    type: 'blocked', summary: '零批面写构造',
  });
  const after = (s.store.readBatch(OWNER, s.batchId)?.events ?? []).length;
  reading('⑤ 零批面写读数', { wake: w, eventsBefore: before, eventsAfter: after, followupCalls: leader.messages.length });

  assert.equal(w.woke, true, '⑤ 前置：唤醒成功（确有 followup 发生）');
  assert.equal(after - before, 0, '⑤：唤醒路径零批面写（不调 appendEvent / 不调 swarm_report ⇒ 不构成新触发源）');
  // P4 不可改造（Leader 裁定）：同 :158（⑤ 唤醒动作只一处）。
  // 保留计数（禁伪装）。
  assert.equal(leader.messages.length, 1, '⑤：唤醒动作只有 followup 一处');
});

// ══════════════════════════════════════════════════════════════════════════════
// ⑥ 不回归：留痕先于唤醒 / 唤醒失败不损留痕 / 幂等
// ══════════════════════════════════════════════════════════════════════════════
test('⑥ 留痕先于唤醒：调用次序 = [appendEvent, followup]（次序可观测）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const order = [];
  const leader = { status: 'idle', followup() { order.push('wake'); } };

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onto-notify-order-'));
  const realStore = createStore(root);
  seedBatch(realStore, root, { batchId: 'b-order' });
  // 次序探针：包装真 store 的 appendEvent（不改变语义，只追加观测）
  const store = Object.create(realStore);
  store.appendEvent = (...args) => { order.push('event'); return realStore.appendEvent(...args); };

  const ctx = { on() { return () => {}; }, tools: { register() {} }, logger: { info() {}, warn() {}, error() {}, debug() {} }, get: () => ({ get: () => leader }) };
  const report = Object.fromEntries(createCoreTools(ctx, { store, root, config: {} }).map((t) => [t.name, t])).swarm_report;

  const r = await report.execute({ type: 'blocked', summary: '次序探针', lane: LANE }, execOf(WORKER));
  reading('⑥ 次序读数', { order, wake: r.wake, delivered: r.delivered, eventWritten: r.eventWritten });

  assert.deepEqual(order, ['event', 'wake'], '⑥：留痕（appendEvent）先于唤醒（followup）——次序逐字可核');
  assert.equal(r.eventWritten, true, '⑥：事件面成立');
  assert.equal(r.wake.woke, true, '⑥：唤醒面亦成立（两者在一次调用内并存）');
});

test('⑥ 唤醒失败不损留痕：followup 抛错 ⇒ handler 不抛、delivered/eventWritten 仍为 true', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = { status: 'idle', followup() { throw new Error('BOOM-followup'); } };
  const s = stubShard({ agents: { get: () => leader }, batchId: 'b-wakefail', label: 'wakefail' });
  const before = reportEventsOf(s.store, OWNER, s.batchId).length;

  let thrown = null;
  let r = null;
  try {
    r = await s.report.execute({ type: 'blocked', summary: '唤醒抛错', lane: LANE }, execOf(WORKER));
  } catch (e) { thrown = String(e?.message ?? e); }
  reading('⑥ 唤醒抛错读数', { thrown, wake: r?.wake, delivered: r?.delivered, eventWritten: r?.eventWritten });

  assert.equal(thrown, null, '⑥：唤醒抛错不得外溢到 handler（fail-safe 硬约束）');
  assert.equal(r.wake.woke, false, '⑥：唤醒失败 ⇒ woke=false');
  assert.equal(r.wake.reason.startsWith('error: '), true, '⑥：reason 收敛为 error: （异常已隔离）');
  assert.equal(r.delivered, true, '⑥：消息投递事实不受损');
  assert.equal(r.eventWritten, true, '⑥：批次事件照落（留痕先于唤醒 + 失败不回溯）');
  assert.equal(reportEventsOf(s.store, OWNER, s.batchId).length, before + 1, '⑥：事件恰 +1');
});

test('⑥ 幂等：同一窗内第 2…N 条不产生第二条唤醒（followup 次数不随条数增长）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: () => leader }, batchId: 'b-idem', label: 'idem' });
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await s.report.execute({ type: 'blocked', summary: '幂等 #' + i, lane: LANE }, execOf(WORKER));
  }
  reading('⑥ 幂等读数', { followupCalls: leader.messages.length, ids: leader.messages.map((m) => m.id) });
  // P4 不可改造（Leader 裁定）：同 :158（⑥ 幂等恰 1 条）；邻近 :491 已单独断言 "id 互不相同"，本条不重复其职能。
  // 保留计数（禁伪装）。
  assert.equal(leader.messages.length, 1, '⑥：窗内 3 条 ⇒ 唤醒恰 1 条（幂等：同一事实不重复生效）');
  assert.equal(new Set(leader.messages.map((m) => m.id)).size, leader.messages.length, '⑥：唤醒消息 id 互不相同');
});

test('⑥ 不回归：未绑定且未自报 batchId ⇒ 仍 best-effort 放行（Q-G2 语义逐字不变）', async () => {
  LEADER_WAKE_WINDOWS.clear();
  const leader = stubLeader();
  const s = stubShard({ agents: { get: () => leader }, batchId: 'b-unbound', label: 'unbound' });
  const r = await s.report.execute({ type: 'blocked', summary: '孤儿会话', lane: LANE }, execOf('sess-orphan'));
  reading('⑥ 未绑定放行读数', r);
  assert.equal(r.delivered, true, '⑥：未绑定仍投递（不再因身份未绑定而拒）');
  assert.equal(r.unbound, true, '⑥：如实回显 unbound:true');
  assert.equal(r.eventWritten, false, '⑥：无批次可解析 ⇒ 事件未落（如实回显，不静默）');
  assert.equal(r.batchId, '(unbound)', '⑥：批次占位 (unbound) 可读');
  assert.equal(r.wake.woke, false, '⑥：无 Leader 会话可解析 ⇒ 不唤醒');
  // 结构事实（规格 §4.1 的可达构造在此亦成立）：未绑定且 `session.header` 无 `parentSession`
  //   ⇒ `tgt.sessionId` 退化为 caller 自身 ⇒ 被 `self` 闸拦下。此处是「孤儿会话」形态下的同一闸面。
  assert.equal(r.wake.reason, 'self', '⑥：未绑定 + 无 parentSession ⇒ sessionId 退化 = caller ⇒ self 闸生效（零误唤醒）');
});
