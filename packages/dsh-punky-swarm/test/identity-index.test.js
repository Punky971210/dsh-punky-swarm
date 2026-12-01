/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/identity-index.test.js —— 引擎自持身份表（identityIndex）的行为锁。
//
// 判据源：`plan/spec.md`（批 `roster-selfhold-20261121`）§S1 / §S2 / §S3 与
//   AC-1（导出面）/ AC-2（写点与 `member.dispatch` 同点）/ AC-3（id 优先 + 反例）/ AC-4（title 回退 + 多行同名）
//   ＋ R-1 / R-3 / R-4 / R-7 / C-1 / C-5 / C-9。
//
// 纪律（仓内通行）：
//   · 断言**行为与身份**（命中哪一档、`via` 是什么、命中哪个键），不写裸计数断言；
//     唯一需要「次数」的是 AC-4 的 warn 落痕（**该条判据本身**就是「恰好一次」，故按语义写 `length === 1`）。
//   · 失败消息点名「期望的身份 / 实际到的档位」，不报「期望 N 实得 M」。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as identityModule from '../lib/bridge/identity-index.js';
import { createIdentityIndex, identityEntryOf, identityTitleOf, resolveIdentity } from '../lib/bridge/identity-index.js';
import { installDispatchRegistration } from '../lib/bridge/dispatch-register.js';
import { createStore } from '../lib/state/store.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { assemblyCtxHostFull, tempRoot } from './helpers/gate-fixture.mjs';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REGISTER_JS = path.join(PKG, 'lib', 'bridge', 'dispatch-register.js');

// ── 派发登记用例的床（与 `test/dispatch-register.test.js` 同形：真 store + 装配 ctx + post listener）──
const execOf = (name, args, sessionId) => ({
  name,
  arguments: args,
  callId: 'call-' + name + '-' + Math.random().toString(36).slice(2, 8),
  agent: { session: { id: sessionId } },
});

/** 结构化派发结果：`subagentId` 是会话 id，`name` 是宿主分配的可读名（title 的来源①）。 */
const subagentResult = (subagentId, title = null) => ({
  isError: false,
  value: { kind: 'continuable', subagentId, ...(title ? { name: title } : {}) },
});

function seedRunning(root, sessionId, batchId, lanes = ['l1']) {
  const aux = createStore(root);
  aux.createBatch(sessionId, {
    batchId,
    wavePlan: buildWavePlan({ batchId, tasks: lanes.map((id) => ({ id })) }),
    phase: 'running',
  });
  return aux;
}

async function dispatchPostAll(ctx, exec, result) {
  const posts = [...(ctx.listeners.get('tools/post-execute') ?? [])];
  for (const p of posts) await p(exec, result, () => 'NEXT');
}

// ══ AC-1 · 导出面在场（R-1：四件，全纯函数/工厂，零 I/O）══════════════════════════════════════
test('AC-1 导出面：createIdentityIndex / identityEntryOf / identityTitleOf / resolveIdentity 四件全在', () => {
  for (const name of ['createIdentityIndex', 'identityEntryOf', 'identityTitleOf', 'resolveIdentity']) {
    assert.equal(typeof identityModule[name], 'function', '导出面缺 ' + name + '（AC-1 要求四件齐备；实际导出='
      + JSON.stringify(Object.keys(identityModule).sort()) + '）');
  }
  // 非函数导出也允许（AC-1 是**包含**语义），但不得把内部可变状态挂成模块级单例（S5：单例由装配根建）。
  assert.deepEqual([...createIdentityIndex()], [], 'createIdentityIndex() 每次都建**空**表（禁模块级共享单例）');
});

// ══ S1 · 行构造单点（C-1）+ R-4 / C-9 不造假名 ═══════════════════════════════════════════════
// 【批 punky-wave2-fixes-b-20261126 · lane r1-roster-handle】形状锁同步登记 `handle`（第五字段）：
//   它是成员**对外**标识，单点派生自 `(batchId, lane)`（`labelOf`）；`title` 保留原语义（仅供内部反查）。
//   形状锁未同步会让 `identityEntryOf` 的任何字段级改动都无法被本用例发现 —— 故此处不是「放宽」，是**补记**。
test('S1 identityEntryOf 是行形状单点：name 缺省 = 键、title 抽不到 = null、handle 由 (batchId,lane) 派生', () => {
  assert.deepEqual(
    identityEntryOf('ws-1', { title: 'agent-1', batchId: 'b1', lane: 'l1' }),
    { name: 'ws-1', title: 'agent-1', batchId: 'b1', lane: 'l1', handle: 'punky-swarm:b1:l1' },
    '常规情形：name 与键同值（S1），四字段 + 对外句柄齐备',
  );
  assert.deepEqual(
    identityEntryOf('agent-2', { name: 'ws-2', title: 'agent-2' }),
    { name: 'ws-2', title: 'agent-2', batchId: null, lane: null, handle: null },
    '显式 name 必须保留：键被正则回填成名字时，name 仍记真身份（S1 键域漂移兜底）；缺批键 ⇒ handle 为 null（不造假句柄）',
  );
  assert.equal(identityEntryOf('ws-3', { title: '' }).title, null, '空串 title ⇒ null（不得以空串充数，R-4）');
  assert.equal(identityEntryOf('ws-4', { title: '   ' }).title, null, '纯空白 title ⇒ null（同上）');
  assert.equal(identityEntryOf('ws-5', {}).title, null, '未给 title ⇒ null（**不得**用 worker 会话 id 充数，C-9）');
  assert.equal(identityEntryOf('ws-6', { batchId: 'b1', lane: 'l1', handle: 'FORGED' }).handle,
    'punky-swarm:b1:l1', 'handle 不可外部注入：单源派生（R-5），fields 里的同名键必须被派生值覆盖');
});

test('R-4 identityTitleOf 三级回退：value.name → value.member.target → 结果文本正则；抽不到即 null', () => {
  assert.equal(identityTitleOf({ value: { name: 'agent-1' } }), 'agent-1', '① 结构化 value.name');
  assert.equal(identityTitleOf({ value: { name: 'agent-1', member: { target: 'agent-9' } } }), 'agent-1',
    '优先级：value.name 先于 member.target');
  assert.equal(identityTitleOf({ value: { member: { target: 'agent-2' } } }), 'agent-2', '② 旧 D 档形状 member.target');
  assert.equal(identityTitleOf({ isError: false, content: 'started subagent agent-3' }), 'agent-3', '③ 文本兜底（started 形态）');
  assert.equal(identityTitleOf({ content: [{ type: 'text', text: 'started agent agent-4' }] }), 'agent-4',
    '③ 文本兜底（content 分块形态）');
  assert.equal(identityTitleOf({ value: { kind: 'continuable', subagentId: 'ws-x' } }), null,
    '只有会话 id 没有可读名 ⇒ null（**不把 id 当 title**，R-4/C-9）');
  assert.equal(identityTitleOf(null), null, '无结果 ⇒ null（不抛）');
  assert.equal(identityTitleOf({ content: 'no name here' }), null, '文本无可读名 ⇒ null（不造假名）');
});

// ══ AC-3 · id 优先（含反例：title 不得抢占 name/id）══════════════════════════════════════════
test('AC-3 id 档：按 workerSessionId 命中即 via:id（键是权威身份）', () => {
  const index = createIdentityIndex();
  index.set('ws-a', identityEntryOf('ws-a', { title: 'agent-9', batchId: 'b1', lane: 'L1' }));
  const hit = resolveIdentity(index, 'ws-a');
  assert.equal(hit?.via, 'id', 'id 命中档位必须是 id；实际=' + JSON.stringify(hit));
  assert.equal(hit.workerSessionId, 'ws-a', '返回键即查入的那条身份');
  assert.equal(hit.lane, 'L1', 'lane 随行返回（只读投影）');
  assert.equal(hit.batchId, 'b1', 'batchId 随行返回（只读投影）');
});

test('AC-3 反例：A 行 title=agent-9、B 行 name=agent-9 ⇒ 必须 via:name 命中 B，不得被 A 的 title 抢占', () => {
  const index = createIdentityIndex();
  // 插入序按「A 先、B 后」放：即便 A 的 title 先被扫到，也不得抢占 name 档。
  index.set('ws-a', identityEntryOf('ws-a', { title: 'agent-9' }));
  index.set('ws-b', identityEntryOf('ws-b', { name: 'agent-9', title: 'agent-8' }));
  const hit = resolveIdentity(index, 'agent-9');
  assert.equal(hit?.via, 'name', 'name 档优先于 title 档（S2-②/③；实际 via=' + JSON.stringify(hit?.via) + '）');
  assert.equal(hit.workerSessionId, 'ws-b', '命中 B 行（名字是身份字段）；实际命中=' + JSON.stringify(hit?.workerSessionId));
});

// ══ AC-4 · title 回退 + 多行同名取插入序最后一条并落 warn 一次 ════════════════════════════════
test('AC-4 title 档：可读名回退命中，workerSessionId = 该行键；单行命中不落 warn', () => {
  const index = createIdentityIndex();
  index.set('ws-3', identityEntryOf('ws-3', { title: 'agent-3', batchId: 'b1', lane: 'L1' }));
  const warns = [];
  const hit = resolveIdentity(index, 'agent-3', (m) => warns.push(m));
  assert.equal(hit?.via, 'title', '可读名回退档；实际=' + JSON.stringify(hit));
  assert.equal(hit.workerSessionId, 'ws-3', '返回该行的键（不是 title 本身）');
  assert.deepEqual(warns, [], '单行命中不是歧义 ⇒ 不得落 warn（否则每次解析都刷留痕）');
});

test('AC-4 多行同名：取插入序最后一条（最近写入者）且 warn 恰一次（禁静默取任意一条）', () => {
  const index = createIdentityIndex();
  index.set('ws-old', identityEntryOf('ws-old', { title: 'agent-7', lane: 'L-old' }));
  index.set('ws-new', identityEntryOf('ws-new', { title: 'agent-7', lane: 'L-new' }));
  const warns = [];
  const hit = resolveIdentity(index, 'agent-7', (m) => warns.push(m));
  assert.equal(hit?.workerSessionId, 'ws-new', '取插入序最后一条（最近写入者）；实际=' + JSON.stringify(hit?.workerSessionId));
  assert.equal(hit.lane, 'L-new', '随行 lane 与命中的那条同源（不混行）');
  assert.equal(warns.length, 1, '歧义须落**恰好一条** warn（本轮判据即「一次」）；实际=' + JSON.stringify(warns));
  assert.ok(/agent-7/.test(warns[0]) && /ambiguous/.test(warns[0]),
    'warn 文案须点名目标名且自证「歧义」（可归因，不是静默）；实际=' + JSON.stringify(warns[0]));
});

// ══ S2-④ · miss 不猜（非 Map / 非字符串 / 未命中一律 null）════════════════════════════════════
test('S2 miss 不猜：非 Map / 空目标 / 未命中 ⇒ null（不抛、不回退成任意一条）', () => {
  const index = createIdentityIndex();
  index.set('ws-1', identityEntryOf('ws-1', { title: 'agent-1' }));
  assert.equal(resolveIdentity(index, 'nobody'), null, '未命中 ⇒ null（调用方据此 fail-open）');
  assert.equal(resolveIdentity(null, 'ws-1'), null, '无身份表 ⇒ null（向后兼容，C-5）');
  assert.equal(resolveIdentity('not-a-map', 'ws-1'), null, '非 Map ⇒ null（不抛）');
  for (const bad of ['', null, undefined, 42, {}]) {
    assert.equal(resolveIdentity(index, bad), null, '目标非「非空字符串」⇒ null（实际入参=' + JSON.stringify(bad) + '）');
  }
});

// ══ AC-2 ② · 行为级：派发登记后该 workerSessionId 有行且 title 非空 ════════════════════════════
test('AC-2 写点行为：member.dispatch 登记后 identityMapping() 含该 workerSessionId，且 title 非空', async () => {
  const root = tempRoot('punky-identity-write-');
  const aux = seedRunning(root, 'own-s', 'b-idwrite');
  const ctx = assemblyCtxHostFull();
  const index = new Map();
  const identityIndex = createIdentityIndex();
  const reg = installDispatchRegistration(ctx, {
    store: createStore(root), dispatchIndex: index, identityIndex, config: {}, logger: ctx.logger,
  });
  try {
    assert.equal(reg.installed, true, '前置：登记器须真装上（inert 手柄测不到写点）');
    await dispatchPostAll(ctx, execOf('member_set_status', { batchId: 'b-idwrite', lane: 'l1', status: 'running' }, 'own-s'),
      { isError: false, value: { batchId: 'b-idwrite', lane: 'l1', status: 'running' } });
    await dispatchPostAll(ctx, execOf('subagent', {}, 'own-s'), subagentResult('ws-idwrite', 'agent-1'));

    const map = reg.identityMapping();
    assert.deepEqual(Object.keys(map), ['ws-idwrite'],
      '身份表须恰含本次派发的 worker 会话 id；实际=' + JSON.stringify(Object.keys(map)));
    const row = map['ws-idwrite'];
    assert.equal(row.title, 'agent-1', 'title 须为宿主可读名且**非空**（AC-2 判据）；实际=' + JSON.stringify(row));
    assert.equal(row.name, 'ws-idwrite', 'name = worker 会话 id（常规情形与键同值）');
    assert.equal(row.lane, 'l1', 'lane = 本次派发车道');
    assert.equal(row.batchId, 'b-idwrite', 'batchId = 本次派发批次');
    // 与 member.dispatch 事件同点：两处须记同一个 workerSessionId 集合
    const dis = aux.readBatch('own-s', 'b-idwrite').events.filter((e) => e.type === 'member.dispatch');
    assert.deepEqual(dis.map((e) => e.workerSessionId), Object.keys(map),
      '身份表写入点必须与 member.dispatch 事件同点同键（R-3）');
    // 只读投影形态（R-7：`Object.fromEntries([...identityIndex])`）——每次调用都是**新的顶层对象**，
    //   键集合与身份表一致；行对象按 spec 公式为浅投影（不得据此断言深隔离）。
    assert.notEqual(reg.identityMapping(), map, '每次调用返回新的投影对象（不是把内部 Map 交出去）');
    assert.deepEqual(Object.keys(reg.identityMapping()), Object.keys(map), '重复调用的键集合稳定');
  } finally {
    reg.dispose();
  }
});

test('R-3 幂等守卫（同一守卫管两条写入）：已登记的 workerSessionId 不覆写既有身份行', async () => {
  const root = tempRoot('punky-identity-idem-');
  seedRunning(root, 'own-s', 'b-idem');
  const ctx = assemblyCtxHostFull();
  const index = new Map([['ws-idem', { sessionId: 'own-s', batchId: 'b-idem', lane: 'l1' }]]);
  // 预置身份行：模拟「重启重建后 dispatchIndex 已有该键」的路径
  const identityIndex = createIdentityIndex();
  identityIndex.set('ws-idem', identityEntryOf('ws-idem', { name: 'ws-idem', title: 'preserved-title', batchId: 'b-idem', lane: 'l1' }));
  const reg = installDispatchRegistration(ctx, {
    store: createStore(root), dispatchIndex: index, identityIndex, config: {}, logger: ctx.logger,
  });
  try {
    await dispatchPostAll(ctx, execOf('member_set_status', { batchId: 'b-idem', lane: 'l1', status: 'running' }, 'own-s'),
      { isError: false, value: {} });
    await dispatchPostAll(ctx, execOf('subagent', {}, 'own-s'), subagentResult('ws-idem', 'agent-new'));
    assert.equal(reg.identityMapping()['ws-idem'].title, 'preserved-title',
      '幂等守卫命中 ⇒ 既有身份行不得被覆写（R-3「已存在该 workerSessionId 时不覆写」）');
  } finally {
    reg.dispose();
  }
});

// ══ R-7 / C-5 · 身份表缺席 ⇒ 零行为（既有 10 个调用点与全量夹具不红的根据）════════════════════
test('R-7/C-5 身份表缺席：identityMapping() 恒空、mapping() 与改造前同形、member.dispatch 照常', async () => {
  const root = tempRoot('punky-identity-absent-');
  const aux = seedRunning(root, 'own-s', 'b-noident');
  const ctx = assemblyCtxHostFull();
  const index = new Map();
  const reg = installDispatchRegistration(ctx, { store: createStore(root), dispatchIndex: index, config: {}, logger: ctx.logger });
  try {
    assert.deepEqual(reg.identityMapping(), {}, 'identityMap 缺席 ⇒ 只读投影为空对象（不是 null/抛）');
    await dispatchPostAll(ctx, execOf('member_set_status', { batchId: 'b-noident', lane: 'l1', status: 'running' }, 'own-s'),
      { isError: false, value: {} });
    await dispatchPostAll(ctx, execOf('subagent', {}, 'own-s'), subagentResult('ws-noident', 'agent-1'));
    assert.deepEqual(index.get('ws-noident'), { sessionId: 'own-s', batchId: 'b-noident', lane: 'l1' },
      'dispatchIndex 值形状逐字不变（改造前的 deepEqual 形状锁不得破）');
    assert.equal(aux.readBatch('own-s', 'b-noident').events.filter((e) => e.type === 'member.dispatch').length, 1,
      'member.dispatch 照常落一条（缺席身份表不影响既有写点）');
    assert.deepEqual(reg.identityMapping(), {}, '登记后仍为空（没有表可写，也不临时新建第二套）');
  } finally {
    reg.dispose();
  }
});

// ══ AC-03② · 建表工厂的**行为**断言（替代 `new Map()` 与 `identityIndex` 的共现探针）════════════
//   旧判据（作废）：`Select-String -Path lib/index.js -Pattern 'new Map\(\)' -Context 0,1`
//     ⇒ 「与 `identityIndex` 共现**恰 1 处**」。本轮实测共现 **0 处**：建表已收敛为工厂
//     `createIdentityIndex()`（`lib/index.js:1474`），故「共现恰 1 处」描述的是一个**不存在的现状**
//     —— 判据锚数字对不上实测（`audit/gap-list.md` §四 形态③），恒红或（若放宽成 ≥1）无从判定。
//   新判据：断言**工厂产物的行为** —— 默认为空 / 写后能读 / 实例是 Map / 每次调用互相独立。
//     这正是「建表」这件事的实质；`new Map()` 在不在源码里与它无关（是形态判据，不是行为判据）。
//     边界（如实声明）：本条只承接 AC-03②「建表形态」；AC-03①「装配根建一次 + 三处同一引用」与
//     AC-03③「批归属不读身份表」不在本 lane 范围（见产物未解决项）。
test('AC-03② createIdentityIndex 行为：默认为空、写后能读、实例是 Map、每次调用互相独立', () => {
  const a = createIdentityIndex();
  assert.ok(a instanceof Map,
    '建表产物必须是 Map（下游 `deps.identityIndex instanceof Map` 全线按此判定；实际类型='
    + Object.prototype.toString.call(a) + '）');
  assert.deepEqual([...a.entries()], [], '新表必须为空（默认为空 ⇒ miss 判定不会被幽灵行污染）');
  assert.equal(a.get('ws-x'), undefined, '空表对任意键的读都是 undefined（不是抛错、不是造行）');

  //   写端：按 C-1 的行构造单点写入，读端立刻可见 —— 「建表即两端可用」是这条判据的实质
  const row = identityEntryOf('ws-x', { title: 'agent-x', batchId: 'b1', lane: 'L1' });
  a.set('ws-x', row);
  assert.deepEqual(a.get('ws-x'), row, '写后必须能读回同一行（建表即写入端可用）');
  assert.equal(resolveIdentity(a, 'ws-x')?.via, 'id', '读端在同一张表上可用（id 档命中）');
  assert.equal(resolveIdentity(a, 'agent-x')?.via, 'title', '读端 title 档在同一张表上可用（回填后可寻址）');

  //   独立性：模块级共享单例会跨测试/跨批污染 —— S5 明确「单例由装配根建」，工厂每次给新表
  const b = createIdentityIndex();
  assert.notEqual(a, b, '两次调用必须返回**不同**的表实例');
  assert.deepEqual([...b.entries()], [], '第二张表不得看见第一张表的写入（禁模块级共享状态）');
  assert.equal(b.get('ws-x'), undefined, '第二张表对同一键读不到 A 的写入');
});

// ══ AC-2 ① · 源级：身份写入与 `member.dispatch` 写入在**同一个 register 函数体**内 ═══════════════
// 【批 sdflow-p1-fix-20261122 · lane e1-ag03】写侧单点化（AG-03）后，register 内的身份写入不再是裸
//   `identityIndex.set(`，而是唯一入口 `recordWorkerIdentity(identityIndex, …)`（它内部才 set）。
//   判据语义不变：**同一函数体、同一幂等守卫之后、只此一处**。本用例随之改锁该入口，
//   并反向锁死「不得再出现裸 set」——否则单点化会被下一次手改悄悄退回去。
/**
 * 取 `const <name> = (…) => { … }` 的**函数体**（花括号配对；跳过字符串/行注释内部的括号）。
 *
 * 结构定位，不依赖函数体内部的任何标记文本 —— 原形态用
 * `indexOf('const register = (')` + `indexOf('return true;', start)` 切片：
 *   · 前者逐字匹配，参数列表/空格一重排即「前置不成立」假红；
 *   · 后者把「函数体边界」建在**业务语句**（提前 return）的位置上，一旦 `return true;` 前移或被
 *     替换，切片会**静默截断**成一半函数体（断言仍绿但已不看真函数）。
 */
function functionBodyOf(src, name) {
  const head = new RegExp('(?:const|let|var)\\s+' + name + '\\s*=\\s*\\([^)]*\\)\\s*=>\\s*\\{').exec(src);
  if (!head) return null;
  const open = head.index + head[0].length - 1; // 指向函数体的 `{`
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"' || ch === '\'' || ch === '`') {
      for (i += 1; i < src.length; i += 1) {
        if (src[i] === '\\') { i += 1; continue; }
        if (src[i] === ch) break;
      }
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') { const nl = src.indexOf('\n', i); i = nl < 0 ? src.length : nl; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') { depth -= 1; if (depth === 0) return src.slice(open + 1, i); }
  }
  return null;
}

test('AC-2 ① 源级：身份写入（recordWorkerIdentity）与 dispatchIndex 索引写入同处 register 函数体（同点同守卫）', () => {
  const src = fs.readFileSync(REGISTER_JS, 'utf8');
  // 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:286`/`:288`】
  //   原形态 = 逐字 `indexOf('const register = (')` + `indexOf('return true;', start)` 两条文本切片锚。
  //   ⇒ 改为**结构定位**（空白容忍的函数头正则 + 花括号配对取体）：语义等价（取不到仍判红），
  //   形态无关（空格/参数换行/注释重排不再假红），且函数体边界不再建在业务语句位置上。
  //   残留静态面的理由（如实声明）：本条判据对象是「两个写点在同一函数体内且守序」——
  //   JS 无运行期手段观察「源码结构」，故保留源级；行为面（幂等 / 不覆写 / 可读回）由 AC-03② 与
  //   `installDispatchRegistration` 的链面用例承担。
  const head = /(?:const|let|var)\s+register\s*=\s*\(/.exec(src);
  assert.ok(head, '前置：`dispatch-register.js` 必须存在 `register` 写点函数（实测缺失）');
  const body = functionBodyOf(src, 'register');
  assert.ok(body !== null, '前置：register 函数体须能被花括号配对取出（实测不可解析）');
  assert.ok(/recordWorkerIdentity\(identityIndex/.test(body),
    '身份表写入必须落在 register 函数体内（AC-2 ① 的源级判据；AG-03 后经唯一入口 recordWorkerIdentity）；实际函数体=\n' + body);
  assert.ok(!/identityIndex\.set\(/.test(body),
    'register 内**不得**再有裸 `identityIndex.set(`：同 (batchId,lane) 唯一性只能由唯一写点保证，两处 set 必然漏一处。实际函数体=\n' + body);
  assert.ok(/indexMap\?\.set\(/.test(body), '同一函数体内须有 dispatchIndex 的索引写入（indexMap 是它的 Map 归一化形）');
  assert.ok(/EVT_MEMBER_DISPATCH/.test(body), '同一函数体内须有 `member.dispatch` 事件写入（真同点，不是邻近函数）');
  assert.ok(/if \(indexMap\?\.has\(workerSessionId\)\) return false;/.test(body),
    '幂等守卫必须在两条写入之前（同一守卫管住两者，R-3）');
  assert.ok(body.indexOf('if (indexMap?.has(workerSessionId)) return false;') < body.indexOf('recordWorkerIdentity(identityIndex'),
    '幂等守卫必须**先于**身份写入（顺序锁：守卫后移等于把幂等让位）');
});
