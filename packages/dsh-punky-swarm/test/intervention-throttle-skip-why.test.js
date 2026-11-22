/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/intervention-throttle-skip-why.test.js —— 早退分支归因面（`skip` + `why`）的**行为判据**。
//
// 判据源：`plan/acceptance.md` §修复验收标准 · AC-FIX-06 / AC-FIX-07（本批 P0 判据面 AG-02 的正解）。
//
// ── 为什么要有这个文件（AG-02 的失效形态）────────────────────────────────────────────
//   旧判据 `AC-14③` 是**源码子串探针**：`Select-String -Pattern 'return null'`。本轮实测它命中 2 处 ——
//   一处是注释（`:196`）、一处属**另一个函数**（`lastObservedTsOf` 的 `:149`），两处都**不在**
//   `interventionDecision` 的早退分支段（`:202-217`，那里返回对象）⇒ 把早退分支全改回 `return null`，
//   探针**仍然命中、仍然绿**。判据与行为无因果关系，就不叫判据。
//
// ── 本文件的验收尺（三条，来自 AC-FIX-06/07）─────────────────────────────────────────
//   ① **可达集 ⊆ 已覆盖集**（AC-FIX-06）：每条**可达**早退分支都返回 `{verdict:'skip', why:<非空串>}`。
//      口径不是「凑够 N 条」—— 因此下面是一份**可达集枚举**（12 条，逐条构造使该分支真的被走到），
//      外加一份**词表闭合**（返回的 `why` 必须落在已登记词表内，任何新分支漏登记即红）。
//   ② **判据不吃源码文本**（AC-FIX-07①②）：本文件**零** `readFileSync`、零子串匹配，输入面只有
//      `interventionDecision(...)` / `laneOfTarget(...)` 的**返回对象**。可执行的反向证明在命令面：
//      叠加 `test/helpers/source-read-intercept.preload.mjs`（把读 `lib/**/*.js` 变成抛错）后本文件仍须全绿。
//   ③ **判别力自证**（AC-FIX-07③）：断言器必须能判红 —— 文件末节把两个退化对象
//      （`{verdict:'skip'}` 与 `{verdict:'skip', why:''}`）喂进**同一个**断言器，要求它抛。
//      这一条不过，「全绿」只证明断言器不会失败。
import test from 'node:test';
import assert from 'node:assert/strict';
import { interventionDecision, laneOfTarget } from '../lib/tools/intervention-throttle-guard.js';

const GUARDED = 'send_message';
const NOW = Date.parse('2026-11-22T12:00:00.000Z');

// ── 可达集枚举（真源 = `lib/tools/intervention-throttle-guard.js` 的早退分支）───────────────
//   来源：`audit/gap-list.md` AG-02 记的 7 条 + 本批复核补的 5 条（见
//   `e6b-fix-criteria/progress/01-recon.md` §三）。**这不是数量指标**：每一条都必须有可达性，
//   新增分支若漏登记，`assertSkipWhy` 的词表闭合检查会判红。
const REACHABLE_SKIP_WHY = [
  'not-guarded-tool',          // interventionDecision:202
  'observe-and-enforce-off',   // :205
  'target-name-missing',       // :210
  'dispatch-index-unavailable', // laneOfTarget:101
  'roster-query-failed',       // laneOfTarget:123 / :128
  'roster-name-miss',          // laneOfTarget:129
  'index-miss-after-roster',   // laneOfTarget:131
  'index-entry-incomplete',    // laneOfTarget:133
  'identity-miss',             // laneOfTarget:④（有身份表但没有这个人）
  'identity-hit-index-miss',   // laneOfTarget:④（身份命中但派发索引无条目；AG-07 新增词，只增不改）
  'roster-unavailable',        // laneOfTarget:④（无身份表）
  'store-unavailable',         // interventionDecision:215
  'batch-not-found',           // :217
];

/**
 * 断言器 —— 本文件**唯一**的判据形态（AC-FIX-06/07 的验收尺）。
 *
 * 吃的是 `interventionDecision(...)` 的**返回对象**（不是源码、不是日志、不是计数）：
 *   · `verdict === 'skip'`
 *   · `why` 是**字符串**且 `trim()` 非空 —— 旧形态 `return null` 会让 `why` 为 `undefined`，此处判红
 *   · `why` 必须落在已登记词表内（禁静默新增分支）
 *   · 给了 `expectedWhy` 时逐字相等（证明**这一条**分支被走到，不是「某个 skip」）
 *
 * 判别力自证见文件末节：对 `{verdict:'skip'}` / `{verdict:'skip', why:''}` 必须抛。
 */
function assertSkipWhy(dec, expectedWhy, label) {
  const tag = label ? '[' + label + '] ' : '';
  assert.equal(dec?.verdict, 'skip', tag + 'verdict 必须为 skip；实际=' + JSON.stringify(dec));
  assert.equal(typeof dec.why, 'string',
    tag + 'skip 必须带**字符串** why（旧形态 `return null` ⇒ undefined，调用方零归因）；实际=' + JSON.stringify(dec.why));
  assert.ok(dec.why.trim().length > 0,
    tag + 'why 不得为空串 / 纯空白（「零命中」不可归因即判红）；实际=' + JSON.stringify(dec.why));
  if (expectedWhy !== undefined) {
    assert.equal(dec.why, expectedWhy, tag + 'why 必须点名该分支；实际=' + JSON.stringify(dec.why));
  }
  assert.ok(REACHABLE_SKIP_WHY.includes(dec.why),
    tag + 'why 必须落在已登记词表内（新增早退分支须同步登记，禁静默新增）；实际=' + JSON.stringify(dec.why));
  return dec.why;
}

// ── 床（最小、可读：只造「走到目标分支」所需的输入）────────────────────────────────────
const execOf = (name, args = {}) => ({ name, arguments: args, agent: { session: { id: 'leader-1' } } });
const sendExec = (args = { agent: 'w1', message: 'hi' }) => execOf(GUARDED, args);

/** 名册面在位：`w1` → `sess-w1`。 */
const rosterCtx = () => ({ agentTeams: { listMembers: () => [{ name: 'w1', id: 'sess-w1' }] } });
/** 名册面在位但查询抛错。 */
const rosterDownCtx = () => ({ agentTeams: { listMembers: () => { throw new Error('roster down'); } } });
/** 名册面**不在**（宿主未提供 `agentTeams` 服务）。 */
const noRosterCtx = () => ({});

const lane = { sessionId: 's1', batchId: 'b1', lane: 'L1' };
const indexOf = (entries = [['sess-w1', lane]]) => new Map(entries);
const batchStub = () => ({ lanes: { L1: 'running' }, events: [] });

/**
 * deps 构造器：**只给**本用例要验的那一面，其余留空 —— 分支可达性因此可读（少一个面就走到下一条早退）。
 * 缺省 `config` 不给 ⇒ `resolveThrottleConfig(undefined)` = `{observe:true, enforce:false}`，即
 * 「观察开、强制关」，保证不会在 `observe-and-enforce-off` 提前早退。
 */
const depsOf = ({ index = indexOf(), store, identityIndex, throttleCfg } = {}) => {
  const deps = { dispatchIndex: index };
  if (throttleCfg !== undefined) deps.config = { governance: { hook: { throttle: throttleCfg } } };
  if (store !== undefined) deps.store = store;
  if (identityIndex !== undefined) deps.identityIndex = identityIndex;
  return deps;
};
const storeWith = (batch) => ({ readBatch: () => batch });

// ── 12 条可达 skip 分支的构造表（每行 = 一条分支 + 一段「为什么这些输入会走到它」）──────────────
const SKIP_CASES = [
  {
    why: 'not-guarded-tool',
    label: '非 send_message 的工具一律不适用',
    // 分支在最前：`execution.name !== 'send_message'` ⇒ 连配置都不读
    run: () => interventionDecision(execOf('batch_status', { batchId: 'b1' }), noRosterCtx(), depsOf(), NOW),
  },
  {
    why: 'observe-and-enforce-off',
    label: '观察关且强制关 ⇒ 守卫整体不适用',
    // 两开关同时关：`!observe && !enforce`。注意这与 `enforce:false, observe:true` 不同（后者仍观察）
    run: () => interventionDecision(sendExec(), noRosterCtx(), depsOf({ throttleCfg: { observe: false, enforce: false } }), NOW),
  },
  {
    why: 'target-name-missing',
    label: '目标名缺失 / 空串 ⇒ 不猜',
    // `a.agent ?? a.agent_id ?? a.subagent_id` 全空 or 空串 ⇒ 非非空串
    run: () => interventionDecision(sendExec({ message: 'hi' }), noRosterCtx(), depsOf(), NOW),
  },
  {
    why: 'dispatch-index-unavailable',
    label: '派发索引不是 Map ⇒ fail-open（最前置的寻址面不在）',
    // `deps.dispatchIndex` 非 Map ⇒ laneOfTarget 第一行即返
    run: () => interventionDecision(sendExec(), rosterCtx(), depsOf({ index: null }), NOW),
  },
  {
    why: 'roster-query-failed',
    label: '名册查询抛错 ⇒ 不猜、不冒充「名不在名册」',
    // 索引空 ⇒ ① ② 都 miss；名册面在但 `sessionOf` 抛错 ⇒ ③ 的 catch
    run: () => interventionDecision(sendExec({ agent: 'w1' }), rosterDownCtx(), depsOf({ index: new Map() }), NOW),
  },
  {
    why: 'roster-name-miss',
    label: '名册面在但查不到该名 ⇒ 专门归因（不与「面不在」混）',
    // 索引空 + 名册只有 `w1`，目标 `ghost` ⇒ `sessionOf('ghost')` 返非非空串
    run: () => interventionDecision(sendExec({ agent: 'ghost' }), rosterCtx(), depsOf({ index: new Map() }), NOW),
  },
  {
    why: 'index-miss-after-roster',
    label: '名册认得出 id，但派发索引无该键',
    // `sessionOf('w1')` = 'sess-w1'，而索引空 ⇒ `!hit`
    run: () => interventionDecision(sendExec(), rosterCtx(), depsOf({ index: new Map() }), NOW),
  },
  {
    why: 'index-entry-incomplete',
    label: '索引行缺 batchId/lane ⇒ 形状不足（不冒充命中）',
    // 索引有该键但值缺 batchId ⇒ `laneShapeOf` 返 null
    run: () => interventionDecision(sendExec(), rosterCtx(), depsOf({ index: indexOf([['sess-w1', { sessionId: 's1' }]]) }), NOW),
  },
  {
    why: 'identity-miss',
    label: '有身份表但无该人、名册面不在 ⇒ identity-miss（可辨于面不在）',
    // identityIndex 是 Map（有位）但解析不出 `ghost`；名册面不在 ⇒ ④ 走 identityIndex 分支
    run: () => interventionDecision(sendExec({ agent: 'ghost' }), noRosterCtx(),
      depsOf({ index: new Map(), identityIndex: new Map([['ws-9', { name: 'ws-9', title: 'agent-9', batchId: 'b1', lane: 'L1' }]]) }), NOW),
  },
  {
    why: 'identity-hit-index-miss',
    label: '身份表认得这个人、但派发索引无该键 ⇒ 独立归因（AG-07：不与「表里没这个人」混）',
    // identityIndex 有 `title='agent-9'` 的行 ⇒ ① 档命中；索引空 ⇒ ①/② 都拿不到批归属；
    // 名册面不在 ⇒ ③ 不适用 ⇒ ④ 落到「身份命中但索引无条目」这一支
    run: () => interventionDecision(sendExec({ agent: 'agent-9' }), noRosterCtx(),
      depsOf({ index: new Map(), identityIndex: new Map([['ws-9', { name: 'ws-9', title: 'agent-9', batchId: 'b1', lane: 'L1' }]]) }), NOW),
  },
  {
    why: 'roster-unavailable',
    label: '无身份表且名册面不在 ⇒ roster-unavailable（与 identity-miss 可辨）',
    // 同上但**不给** identityIndex
    run: () => interventionDecision(sendExec({ agent: 'ghost' }), noRosterCtx(), depsOf({ index: new Map() }), NOW),
  },
  {
    why: 'store-unavailable',
    label: 'lane 解析成功但 store 缺席/无 readBatch ⇒ 不猜批状态',
    // 索引直命中（键即名）⇒ lane 解析成功；`deps.store` 缺席 ⇒ `!store`
    run: () => interventionDecision(sendExec({ agent: 'agent-2' }), noRosterCtx(),
      depsOf({ index: indexOf([['agent-2', lane]]) }), NOW),
  },
  {
    why: 'batch-not-found',
    label: 'store 在位但读不到该批 ⇒ 不猜（含 readBatch 抛错）',
    // lane 解析成功 + store 有 readBatch 但返 null
    run: () => interventionDecision(sendExec({ agent: 'agent-2' }), noRosterCtx(),
      depsOf({ index: indexOf([['agent-2', lane]]), store: storeWith(null) }), NOW),
  },
];

// ══ AC-FIX-06 · 逐条可达性（每条一个 test ⇒ 失败时点名是哪条分支）════════════════════════════
for (const c of SKIP_CASES) {
  test('AC-FIX-06 · ' + c.why + ' — ' + c.label, () => {
    assertSkipWhy(c.run(), c.why, c.why);
  });
}

// ══ AC-FIX-06 · 词表闭合（可达集 ⊆ 已覆盖集；反向也不许凭空造词）══════════════════════════════
test('AC-FIX-06 · 词表闭合：每个已登记可达 why 都有行为用例，且用例产出的 why 全在词表内', () => {
  const constructed = new Set(SKIP_CASES.map((c) => c.why));
  //   方向一：词表里登记的每条都必须有构造 ⇒ 缺一条即「未覆盖」（禁「未命中就算过」）
  for (const why of REACHABLE_SKIP_WHY) {
    assert.ok(constructed.has(why), '可达 why `' + why + '` 缺行为用例（覆盖集必须 ⊇ 可达集）');
  }
  //   方向二：构造的每条都必须在词表内 ⇒ 防「用例在测一个源码里不存在的归因」
  for (const why of constructed) {
    assert.ok(REACHABLE_SKIP_WHY.includes(why), '用例构造了词表外的 why `' + why + '`（词表须同步更新）');
  }
  //   方向三：每条构造**真跑**一次并复核断言器通过（闭合不是靠表对表，而是靠行为）
  for (const c of SKIP_CASES) assertSkipWhy(c.run(), c.why, '闭合复核 ' + c.why);
});

// ══ AC-FIX-06 · 反面对照：skip 之外的两档**不得**带 skip 形状 ═══════════════════════════════
//   为什么要有：若哪天 `interventionDecision` 把所有裁决都改成 `{verdict:'skip', why:...}`，
//   上面 12 条会全绿（「每条早退都带 why」恒真）—— 那才是把判据做成恒真式。这里锁住 allow 面。
test('AC-FIX-06 反面对照：allow 档不是 skip 形状（防「全改成 skip」的恒真退化）', () => {
  const dec = interventionDecision(sendExec(), rosterCtx(), depsOf({ store: storeWith(batchStub()) }), NOW);
  assert.equal(dec.verdict, 'allow', '首次干预（无基线）必须放行；实际=' + JSON.stringify(dec.verdict));
  assert.equal(dec.why, undefined, 'allow 档不得携带 skip 的 why（否则「早退带 why」会变成对全部裁决恒真）；实际=' + JSON.stringify(dec.why));
});

// ══ AC-FIX-07③ · 判别力自证：断言器必须能判红 ═════════════════════════════════════════════
//   为什么必须写在文件内：一个「对任何输入都放行」的断言器也能让上面全绿。三条自证缺一不可：
//     ① 无 why（AG-02 的旧形态：早退 `return null`）；② why 为空串/纯空白（半修形态）；
//     ③ 值不在词表内（拼错 / 未登记）必须红；同时对**正例**不得误红（否则断言器是「对什么都抛」）。
const assertedRed = (dec, needle, label) => {
  assert.throws(() => assertSkipWhy(dec),
    (err) => err && err.code === 'ERR_ASSERTION' && new RegExp(needle).test(String(err.message)),
    label + '：断言器必须判红且报出 `' + needle + '`');
};

test('AC-FIX-07③ 判别力自证：{verdict:"skip"}（无 why，AG-02 旧形态）⇒ 断言器判红', () => {
  assertedRed({ verdict: 'skip' }, '字符串', '无 why');
});

test('AC-FIX-07③ 判别力自证：{verdict:"skip", why:""} / 纯空白 ⇒ 断言器判红', () => {
  assertedRed({ verdict: 'skip', why: '' }, '空串', 'why 空串');
  assertedRed({ verdict: 'skip', why: '   ' }, '空串', 'why 纯空白');
});

test('AC-FIX-07③ 判别力自证：词表外的 why ⇒ 断言器判红（禁静默新增分支）', () => {
  assertedRed({ verdict: 'skip', why: 'some-new-branch' }, '词表', '词表外');
});

test('AC-FIX-07③ 判别力自证正例：合规 skip 对象 ⇒ 断言器**不得**误红（防「对什么都抛」）', () => {
  assert.equal(assertSkipWhy({ verdict: 'skip', why: 'not-guarded-tool' }, 'not-guarded-tool', '正例'), 'not-guarded-tool');
});

// ══ AC-FIX-07①·② · 判据吃返回对象（结构性自证，非源码匹配）════════════════════════════════
//   「本文件不读源码」的**可执行**证明在命令面（读拦截 preload 仍须 exit 0）；
//   这里只做一件本文件能自证的事：判据结论完全由**入参对象**决定 —— 同一入参换 deps 面即换结论，
//   说明读数来自函数返回对象而不是环境里存在的字符串。
test('AC-FIX-07① 同一 send_message 入参、只换 deps 面 ⇒ 结论随返回对象变化（读数来自行为不是文本）', () => {
  const exec = sendExec({ agent: 'ghost' });
  const miss = interventionDecision(exec, noRosterCtx(), depsOf({ index: new Map() }), NOW);
  const hit = interventionDecision(exec, rosterCtx(), depsOf({ index: new Map() }), NOW);
  assert.equal(miss.why, 'roster-unavailable', '名册面不在 ⇒ roster-unavailable；实际=' + JSON.stringify(miss.why));
  assert.equal(hit.why, 'roster-name-miss', '名册面在但无名 ⇒ roster-name-miss；实际=' + JSON.stringify(hit.why));
  // 同一条 laneOfTarget 也直接在返回对象上给读数（判据不依赖上层封装）
  assert.equal(laneOfTarget(noRosterCtx(), depsOf({ index: new Map() }), null, 'ghost').why, 'roster-unavailable');
  assert.equal(laneOfTarget(rosterCtx(), depsOf({ index: new Map() }), null, 'ghost').why, 'roster-name-miss');
});

// ══ AC-FIX-06 附 · 早退留痕面：skip 必须能在日志面被归因（AG-02 的原始诉求）════════════════
//   守卫体 `noteSkipOnce` 把 why 写进 warn；这里用真装配的最小 ctx 验「why 真被消费」。
//   注意：本用例验的是**消费端**（why 有没有被读走），不是日志文案匹配 —— 断言的是 why 值出现在留痕里。
test('AC-FIX-06 附 · skip 归因被留痕消费：why 进入守卫体的 warn（零命中不再不可归因）', async () => {
  const { installInterventionThrottle } = await import('../lib/tools/intervention-throttle-guard.js');
  const warns = [];
  let guardFn = null;
  // 最小工具面端口（`createToolsPort(ctx).installGuard(fn)` 只要求 `ctx.tools.guard` 存在）
  const ctx = {
    logger: { warn: (m) => warns.push(String(m)) },
    tools: { guard: (fn) => { guardFn = fn; } },
  };
  const installed = installInterventionThrottle(ctx, depsOf());
  assert.equal(installed, true, '前置：真装配必须注册成功（否则本用例的读数无意义）');
  assert.equal(typeof guardFn, 'function', '前置：守卫回调必须真的被装上');
  await guardFn(execOf('batch_status', {}));
  assert.ok(warns.some((m) => m.includes('not-guarded-tool')),
    'skip 的 why 必须进入留痕面（否则「零命中」不可归因）；实际 warn=' + JSON.stringify(warns));
});

// ══ AG-06①（AC-P1-03 ①③④）· 生产入口留痕：`interventionDecision` 这一处调用点 ═════════════════════
//   缺口原文（`audit/gap-list.md` AG-06）：`resolveIdentity` 的 `warn` 第三参在两处生产调用点都不传
//   ⇒ 同名多行**静默取一条**，只在单测里跑到过留痕。
//   本节的入口 = `interventionDecision(...)`（**生产入口**，不是直调 `resolveIdentity` —— 直调测不到
//   「调用点漏传」这个缺陷形态）。另一处入口（`createRosterPort(...).sessionOf`）在
//   `test/roster-identity-fallback.test.js` 的 AG-06②③④。
//
//   选行方向硬约定（`plan/acceptance-p1.md` R-1，与 `e1-ag03` 同向）：同名多行取**插入序最后写入**那一行。

/** 两行同 `title='agent-9'`（插入序：`ws-OLD` 先写、`ws-NEW` 后写 ⇒ 活行 = `ws-NEW`）。 */
const TITLE_AMBIGUOUS_IDENTITY = () => new Map([
  ['ws-OLD', { name: 'ws-OLD', title: 'agent-9', batchId: 'b1', lane: 'L-old' }],
  ['ws-NEW', { name: 'ws-NEW', title: 'agent-9', batchId: 'b1', lane: 'L1' }],
]);

/** 单行身份表（`agent-9` 只有一行）—— ③ 反面对照用。 */
const TITLE_UNIQUE_IDENTITY = () => new Map([
  ['ws-NEW', { name: 'ws-NEW', title: 'agent-9', batchId: 'b1', lane: 'L1' }],
]);

/** 可观测 sink 的 ctx（生产写的也是 `ctx.logger.warn` 这一条通道）。 */
const warnSinkCtxOf = () => {
  const warns = [];
  return { ctx: { logger: { warn: (m) => warns.push(String(m)) } }, warns };
};

test('AG-06① 生产入口留痕：同名多行 ⇒ interventionDecision 经 ctx.logger.warn 落一条 identity-title-ambiguous（含命中行数）', () => {
  const { ctx, warns } = warnSinkCtxOf();
  const dec = interventionDecision(sendExec({ agent: 'agent-9' }), ctx,
    depsOf({ index: new Map(), identityIndex: TITLE_AMBIGUOUS_IDENTITY() }), NOW);
  const hits = warns.filter((m) => m.includes('identity-title-ambiguous'));
  assert.equal(hits.length, 1,
    '同名多行必须在**生产入口**落一条留痕（缺口形态 = 0 条）；实际 warn=' + JSON.stringify(warns));
  assert.ok(hits[0].includes('命中 2 行'),
    '留痕必须报出命中行数（否则「同名」不可归因）；实际=' + hits[0]);
  assert.equal(dec.verdict, 'skip', '前置：派发索引无条目 ⇒ 仍 fail-open（留痕不改裁决）');
});

test('AG-06③ 反面对照：单行 title 命中 ⇒ 留痕 0 条（防「永久 warn」蒙过 ①）', () => {
  const { ctx, warns } = warnSinkCtxOf();
  const dec = interventionDecision(sendExec({ agent: 'agent-9' }), ctx,
    depsOf({ index: new Map(), identityIndex: TITLE_UNIQUE_IDENTITY() }), NOW);
  assert.equal(dec.verdict, 'skip', '前置：单行命中但索引无条目 ⇒ 同样 skip');
  assert.equal(warns.filter((m) => m.includes('identity-title-ambiguous')).length, 0,
    '单行命中不得落「同名」留痕（否则留痕与缺陷无因果关系）；实际=' + JSON.stringify(warns));
});

test('AG-06④ 留痕不得改变裁决：双行/单行 × 正常 sink/抛出 sink/无 logger 的 verdict+why 逐字段相等', () => {
  const pick = (d) => ({ verdict: d.verdict, why: d.why });
  const run = (ctx, identityIndex) => pick(interventionDecision(sendExec({ agent: 'agent-9' }), ctx,
    depsOf({ index: new Map(), identityIndex }), NOW));
  const baseline = run(warnSinkCtxOf().ctx, TITLE_UNIQUE_IDENTITY());
  assert.equal(baseline.verdict, 'skip', '前置：基线读数为 skip');
  const variants = {
    '双行 + 正常 sink': run(warnSinkCtxOf().ctx, TITLE_AMBIGUOUS_IDENTITY()),
    '双行 + sink 抛错': run({ logger: { warn: () => { throw new Error('log channel down'); } } }, TITLE_AMBIGUOUS_IDENTITY()),
    '双行 + 无 logger': run({}, TITLE_AMBIGUOUS_IDENTITY()),
  };
  for (const [label, got] of Object.entries(variants)) {
    assert.deepEqual(got, baseline,
      label + '：留痕不得改变裁决（本仓纪律：留痕失败不得改变裁决）；实际=' + JSON.stringify(got));
  }
});

// ══ AG-07（AC-P1-04 ①②③④）· 归因拆分：两性质不同的故障不得同词 ════════════════════════════════
//   缺口原文（`audit/gap-list.md` AG-07）：档①「身份命中但派发索引无条目」与「真全 miss」都返回
//   `identity-miss` ⇒ 事故时无法区分「引擎认识这人、只是派发索引里没有他的批」与「引擎根本不认识这人」。
//   纪律（C-4 / 仓内「词表只增不改」）：**新增** `identity-hit-index-miss`，`identity-miss` 原义保留不变。
test('AG-07①②③④ 归因拆分：S1（身份命中但索引无条目）与 S2（真全 miss）why 必须不同，且裁决都不变', () => {
  const identityHitOnly = () => new Map([['ws-9', { name: 'ws-9', title: 'agent-9', batchId: 'b1', lane: 'L1' }]]);
  // S1：身份表认得出 `agent-9`，但派发索引（空 Map）里没有 `ws-9` 的批条目
  const S1 = laneOfTarget(noRosterCtx(), depsOf({ index: new Map(), identityIndex: identityHitOnly() }), null, 'agent-9');
  // S2：身份表里根本没有 `ghost` 这个人
  const S2 = laneOfTarget(noRosterCtx(), depsOf({ index: new Map(), identityIndex: identityHitOnly() }), null, 'ghost');
  assert.notEqual(S1.why, S2.why,
    '① 两种性质不同的故障必须可分；实际 S1=' + JSON.stringify(S1.why) + ' S2=' + JSON.stringify(S2.why));
  assert.ok(S1.why.trim().length > 0 && S2.why.trim().length > 0, '② 两者 why 均非空串');
  assert.equal(S2.why, 'identity-miss',
    '③ 「表里没这个人」的既有语义**不得**被挪用给 S1；实际=' + JSON.stringify(S2.why));
  assert.equal(S1.why, 'identity-hit-index-miss',
    '新词须点名「身份命中但派发索引无条目」（旧词原义保留 = 词表只增不改）；实际=' + JSON.stringify(S1.why));
  assert.deepEqual([S1.lane, S2.lane], [null, null], '④ 归因变、裁决不得变');
});

