/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/roster-identity-fallback.test.js —— `createRosterPort` 的「能力位拆分 + 身份回退」行为锁。
//
// 判据源：`plan/spec.md`（批 `roster-selfhold-20261121`）§S3 与
//   AC-5（回退三态）/ R-5 / C-3（`read()` 语义冻结）/ C-5（两参调用逐字不变）。
//
// 为什么 AC-5 必须三态全绿（P2 的后果链）：
//   宿主 `agentTeams` 已撤销 `listMembers` ⇒ `available` 恒 false ⇒ `sessionOf` 恒 null ⇒
//   `spawn_teammate` 反查 / N-2 寻址 / `push_execute(D)` 的确认腿全部死掉。
//   ① 证「有身份表就不再恒 false」；② 证「能力在 ≠ 行在」（空表不得回落成不可用）；③ 证两参调用零漂移。
//
// 纪律：不写裸计数断言；下面出现 `length === 0` 的两处是 AC-5② 的**判据原文**（「行为 0 行」而非「实现调了几次」）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRosterPort, ROSTER_QUERY_FAILED } from '../lib/provider-dsh/roster.js';
import { createIdentityIndex, identityEntryOf } from '../lib/bridge/identity-index.js';

/** 无宿主服务（模拟撤销后的运行时：`ctx` 上根本没有 `agentTeams`）。 */
const noServiceCtx = () => ({});
/** 服务在场但**没有** `listMembers`（宿主新形态：`isEnabled`/`createTask`/`listTasks`… 无身份 API）。 */
const noListMembersCtx = () => ({ agentTeams: { isEnabled: () => true, listTasks: () => [] } });
/** 服务在场且 `listMembers` 可用（既有形态；G5 / RU-7 等既有夹具的形态）。 */
const hostCtxOf = (rows) => ({ agentTeams: { listMembers: () => rows } });

/** 一张两行的身份表：`agent-1` / `agent-2`。 */
const seededIdentity = () => {
  const index = createIdentityIndex();
  index.set('ws-1', identityEntryOf('ws-1', { title: 'agent-1', batchId: 'b1', lane: 'l1' }));
  index.set('ws-2', identityEntryOf('ws-2', { name: 'agent-2-alias', title: 'agent-2', batchId: 'b1', lane: 'l2' }));
  return index;
};

// ══ AC-5 ① · 无 `listMembers` + 有行 ⇒ available=true 且 sessionOf('<title>') 返回 id ════════════
test('AC-5① 身份回退：无 listMembers + 有行 ⇒ available===true，sessionOf(title) 命中 worker 会话 id', () => {
  const identityIndex = seededIdentity();
  for (const [label, ctx] of [['无服务', noServiceCtx()], ['服务无 listMembers', noListMembersCtx()]]) {
    const port = createRosterPort(ctx, null, { identityIndex });
    assert.equal(port.available, true, label + '：有身份表 ⇒ 能力位为真（不再以宿主 listMembers 为唯一判据）');
    assert.equal(port.sessionOf('agent-1'), 'ws-1', label + '：title → 键（id 档/title 档回退）');
    assert.equal(port.sessionOf('ws-1'), 'ws-1', label + '：id 直接命中');
    assert.equal(port.sessionOf('agent-2-alias'), 'ws-2', label + '：name 档（键域漂移兜底）');
    assert.equal(port.sessionOf('nobody'), null, label + '：名不在身份表 ⇒ null（**正常态，不抛**）');
  }
});

// ══ AC-5 ② · 无 `listMembers` + 空 Map ⇒ available=true ∧ read()=[] ∧ identityRows()=[] ═════════
test('AC-5② 能力位 vs 行：无 listMembers + 空表 ⇒ available===true，read() 与 identityRows() 皆 0 行', () => {
  const empty = createIdentityIndex();
  const port = createRosterPort(noListMembersCtx(), null, { identityIndex: empty });
  assert.equal(port.available, true, '能力在（身份表在位）⇒ available 必须为真；空表是新常态');
  assert.equal(port.read().length, 0, 'read() 只回宿主名册行 ⇒ 无宿主面即 0 行（AC-5② 原文判据）');
  assert.equal(port.identityRows().length, 0, '身份表为空 ⇒ identityRows() 0 行（AC-5② 原文判据）');
  assert.equal(port.sessionOf('anything'), null, '空表反查 ⇒ null（能力在 ≠ 行在）');
});

// ══ AC-5 ③ · 两参调用（不传 deps）+ 无 listMembers ⇒ 与改造前一致 ══════════════════════════════
test('AC-5③ 向后兼容：两参调用 + 无 listMembers ⇒ available===false、read()===[]、sessionOf()===null', () => {
  for (const ctx of [noServiceCtx(), noListMembersCtx()]) {
    const port = createRosterPort(ctx, null);
    assert.equal(port.available, false, '两参调用 ⇒ available 仍只看宿主 listMembers（C-5 逐字不变）');
    assert.deepEqual(port.read(), [], '两参调用 ⇒ read() 为 []');
    assert.deepEqual(port.identityRows(), [], '两参调用 ⇒ 无表可投影');
    assert.equal(port.sessionOf('agent-1'), null, '两参调用 ⇒ 反查为 null');
  }
  // 非 Map 的第三参等价于缺省（不得因误传数组/对象而改变语义）
  const bogus = createRosterPort(noServiceCtx(), null, { identityIndex: { ws: 'x' } });
  assert.equal(bogus.available, false, 'identityIndex 非 Map ⇒ 视为缺席（C-5）');
  assert.deepEqual(bogus.identityRows(), [], '非 Map ⇒ 投影为空（不抛）');
});

// ══ C-3 / P4 · `read()` 语义冻结：身份行**不得**混进名册读端 ══════════════════════════════════
test('C-3 read() 语义冻结：有身份行时 read() 仍只回宿主名册行（身份行走 identityRows）', () => {
  const identityIndex = seededIdentity();
  const port = createRosterPort(hostCtxOf([{ id: 'sess-a', name: 'manager' }]), null, { identityIndex });
  assert.deepEqual(port.read(), [{ name: 'manager', id: 'sess-a' }],
    '`read()` 的行集合必须与身份表无关（否则 wave_plan 对账会把身份行判成未知席位 ⇒ 每次刷 WARN_ROSTER_UNKNOWN）');
  assert.deepEqual(port.identityRows().map((r) => r.id), ['ws-1', 'ws-2'], '身份行只经 identityRows() 暴露');
});

test('C-3 无宿主面时 read() = []：身份行绝不顶替名册行（P4 的正面锁）', () => {
  const port = createRosterPort(noServiceCtx(), null, { identityIndex: seededIdentity() });
  assert.deepEqual(port.read(), [], '即便身份表有行，read() 也必须为空（无宿主面 ⇒ 无名册行）');
});

// ══ S3 · identityRows 投影形状 `[{name, id, handle?, title?, lane?, batchId?}]` ═══════════════
// 【批 punky-wave2-fixes-b-20261126 · lane r1-roster-handle】形状锁同步登记 `handle`：名册视图的
//   对外标识是句柄（`punky-swarm:<batchId>:<lane>`），`title`（`agent-N`）仅供内部反查。
test('S3 identityRows 投影：id = 键、name = 行内上游 id、handle 由批键带出、title/lane/batchId 可选带出', () => {
  const rows = createRosterPort(noServiceCtx(), null, { identityIndex: seededIdentity() }).identityRows();
  assert.deepEqual(rows[0], { name: 'ws-1', id: 'ws-1', handle: 'punky-swarm:b1:l1', title: 'agent-1', lane: 'l1', batchId: 'b1' },
    '常规行：name 与键同值（S1），对外句柄 + title/lane/batchId 原样带出');
  assert.equal(rows[1].name, 'agent-2-alias', 'name 档行：name 保留行内值（键域漂移兜底的可核面）');
  assert.equal(rows[1].id, 'ws-2', 'id 恒为键（权威身份）');
  assert.equal(rows[1].handle, 'punky-swarm:b1:l2', '句柄随各行自己的 (batchId,lane) 派生（不得串行）');
  // 缺省字段不得以 `undefined` 占位（投影只带在场可选字段）
  const sparse = createIdentityIndex();
  sparse.set('ws-x', {});
  assert.deepEqual(createRosterPort(noServiceCtx(), null, { identityIndex: sparse }).identityRows(),
    [{ name: 'ws-x', id: 'ws-x' }], '没有 handle/title/lane/batchId 的行 ⇒ 只投影 name/id（不留 undefined 键）');
});

// ══ S3 · 反查三档仍可辨（身份优先不触宿主；查询失败仍抛 ROSTER_QUERY_FAILED）══════════════════
test('S3 sessionOf 身份优先：宿主 listMembers 抛错时，身份命中仍返回 id（不触宿主、不抛）', () => {
  const boom = { agentTeams: { listMembers: () => { throw new Error('roster down'); } } };
  const port = createRosterPort(boom, null, { identityIndex: seededIdentity() });
  assert.equal(port.sessionOf('agent-1'), 'ws-1', '身份优先档：命中即返回，不触宿主');
  assert.throws(() => port.sessionOf('not-in-identity'), (e) => String(e.message).startsWith(ROSTER_QUERY_FAILED),
    '身份未命中且宿主查询失败 ⇒ **抛**（「查不到」与「查询坏了」必须可分，三档语义不得退化）');
  assert.throws(() => port.read(), (e) => String(e.message).startsWith(ROSTER_QUERY_FAILED), 'read 查询失败同样抛');
});

test('S3 sessionOf 三档（有身份表在场时仍成立）：宿主命中 ⇒ id；名不在名册 ⇒ null', () => {
  const ctx = hostCtxOf([{ name: 'manager', id: 'sess-a' }]);
  const port = createRosterPort(ctx, null, { identityIndex: seededIdentity() });
  assert.equal(port.sessionOf('manager'), 'sess-a', '身份未命中 ⇒ 回落宿主反查（原语义保留）');
  assert.equal(port.sessionOf('nobody'), null, '两侧都不在 ⇒ null（正常态，不抛）');
  assert.equal(port.sessionOf(''), null, '空名 ⇒ null（不查宿主）');
});

// ══ C-5 · 既有两参行为逐字不变（宿主在场时的读数与改造前一致）══════════════════════════════════
// ══ AG-06（AC-P1-03 ②③④）· 同名多行必须经**生产入口**落一条留痕 ══════════════════════════════
//   缺口原文（旧批 `audit/gap-list.md` AG-06）：`resolveIdentity` 的 `warn` 参数在两处生产调用点
//   （本件的 `createRosterPort(...).sessionOf` 与 `interventionDecision(...)`）**都不传**
//   ⇒「同名多行落一条留痕」只在单测里跑过，生产里静默取一条。
//
//   为什么必须经生产入口而不是直调 `resolveIdentity`：直调只测到被调方，测不到「调用点漏传」本身
//   —— 而漏传才是缺口形态。另一处入口的用例在 `test/intervention-throttle-skip-why.test.js`（AG-06①）。
//
//   选行方向硬约定（`plan/acceptance-p1.md` R-1，与 `e1-ag03` 同向）：同名多行取**插入序最后写入**那一行。

/** 两行同 `title='agent-9'`（插入序：`ws-OLD` 先写、`ws-NEW` 后写 ⇒ 活行 = `ws-NEW`）。 */
const ambiguousIdentity = () => {
  const index = createIdentityIndex();
  index.set('ws-OLD', identityEntryOf('ws-OLD', { title: 'agent-9', batchId: 'b1', lane: 'l-old' }));
  index.set('ws-NEW', identityEntryOf('ws-NEW', { title: 'agent-9', batchId: 'b1', lane: 'l-new' }));
  return index;
};

/** 可观测 sink 的 ctx（`ctx.logger.warn` 收集 —— 生产写的也是这一条通道）。 */
const warnSinkCtx = () => {
  const warns = [];
  return { ctx: { logger: { warn: (m) => warns.push(String(m)) } }, warns };
};

test('AG-06② 生产入口留痕：同名多行 ⇒ createRosterPort(...).sessionOf 落一条 identity-title-ambiguous（含命中行数）', () => {
  const { ctx, warns } = warnSinkCtx();
  const port = createRosterPort(ctx, null, { identityIndex: ambiguousIdentity() });
  assert.equal(port.sessionOf('agent-9'), 'ws-NEW', '前置：同名多行取插入序最后一条（与 e1-ag03 侧同向）');
  const hits = warns.filter((m) => m.includes('identity-title-ambiguous'));
  assert.equal(hits.length, 1,
    '同名多行必须在**生产入口**落一条留痕（缺口形态 = 0 条）；实际 warn=' + JSON.stringify(warns));
  assert.ok(hits[0].includes('命中 2 行'),
    '留痕必须报出命中行数（否则「同名」不可归因）；实际=' + hits[0]);
});

test('AG-06③ 反面对照：单行 title 命中 ⇒ 留痕 0 条（防「永久 warn」蒙过 ②）', () => {
  const { ctx, warns } = warnSinkCtx();
  const port = createRosterPort(ctx, null, { identityIndex: seededIdentity() });
  assert.equal(port.sessionOf('agent-1'), 'ws-1', '前置：单行 title 命中确实成功');
  assert.equal(warns.filter((m) => m.includes('identity-title-ambiguous')).length, 0,
    '单行命中不得落「同名」留痕（否则留痕与缺陷无因果关系）；实际=' + JSON.stringify(warns));
});

test('AG-06④ 留痕不得改变裁决：warn 抛错 / 无 logger 时 sessionOf 读数与基线逐字相等', () => {
  const baseline = createRosterPort(warnSinkCtx().ctx, null, { identityIndex: ambiguousIdentity() }).sessionOf('agent-9');
  const throwing = createRosterPort({ logger: { warn: () => { throw new Error('log channel down'); } } }, null,
    { identityIndex: ambiguousIdentity() }).sessionOf('agent-9');
  const silent = createRosterPort({}, null, { identityIndex: ambiguousIdentity() }).sessionOf('agent-9');
  assert.equal(baseline, 'ws-NEW', '前置：基线读数');
  assert.equal(throwing, baseline, '留痕通道抛错**不得**改变反查结果（仓内纪律：留痕失败不得改变裁决）');
  assert.equal(silent, baseline, '无 logger 时同样不得改变裁决');
});

test('C-5 两参调用 + 宿主在场：read/sessionOf 读数与改造前逐字一致', () => {
  const rows = [
    { id: 'sess-a', name: 'manager', role: 'lead', status: 'running' },
    { target: 'coder-1', sessionId: 'sess-b' }, // 宿主字段名漂移：target/sessionId 双键容错
  ];
  const port = createRosterPort(hostCtxOf(rows), {});
  assert.equal(port.available, true);
  assert.deepEqual(port.read(), [
    { name: 'manager', id: 'sess-a', role: 'lead', status: 'running' },
    { name: 'coder-1', id: 'sess-b' },
  ], '归一为契约 RosterRow（宿主字段名差异不外泄）');
  assert.equal(port.sessionOf('manager'), 'sess-a');
  assert.equal(port.sessionOf('coder-1'), 'sess-b');
  assert.equal(port.sessionOf('nobody'), null);
  assert.deepEqual(port.identityRows(), [], '无身份表 ⇒ 新增方法为空投影（不是 undefined）');
});
