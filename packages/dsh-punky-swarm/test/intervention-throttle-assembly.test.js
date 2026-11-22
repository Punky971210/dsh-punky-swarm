/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/intervention-throttle-assembly.test.js —— F-1：装配序两分支的**判别力**判据。
//
// 为什么必须单独一个文件：`apply()` 会登记 7 个 core 端口并起 watch 定时器，属**装配面**；
//   与 `test/intervention-throttle.test.js`（判据面，纯夹具）混在一个进程里，前者的全局端口
//   登记会污染后者的 `hasCorePort('hooks')` 前置。node --test 每个文件一个进程 ⇒ 分文件即隔离。
//
// 判据来源（a2b 验收 §6.3 裁定 + gap-list F-1）：
//   · 生产装配序 = `lib/index.js:1475`（installTools → createTools → installInterventionThrottle）
//     **早于** `:1575`（registerCorePort('hooks')）⇒ install 期 `hasCorePort('hooks') === false`；
//   · 而 `ensurePostExecute()` 在 install 期被**无条件**调用（同文件 :462），`registerPostExecute`
//     在端口缺席时直接落 `ctx.on`（:314-321）⇒ **生产首启走 fallback 分支，且订阅发生在 install 期**；
//   · 旧注释（:306-312）声称「端口缺席时不在 install 期订阅，改到首次放行再订阅」——与本文件第 2 例
//     直接冲突 ⇒ F-1 要求「生产实际走哪条就写哪条，不许两种说法并存」，该注释已按实测订正。
//
// 本文件三道判据（各自可单独转红，见产物 §判别力自证）：
//   ① 端口分支：端口在场且认领本 ctx ⇒ 订阅走端口（name/order/相位可读），**不**碰 ctx.on；
//   ② fallback 分支：端口缺席 ⇒ **install 期**即回落 ctx.on 一次（不双挂、不推迟）；
//   ③ 真装配序：真 `apply()` 下该订阅者**不在** hooks 端口表内（= 走了 fallback），
//      并测出两支的**语义差异**：端口分支有两道机检（同相位重名 / 数字 order），fallback 一道都没有。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { ToolRuntime } from '@deepseek-ai/dsh-tools';
import { apply as mountNativeExecutor } from '@deepseek-ai/dsh-tool-executor-native';
import { apply } from '../lib/index.js';
import { registerCorePort, unregisterCorePort, hasCorePort, corePort } from '../lib/core-ports.js';
import {
  GUARDED_TOOL, POST_EXECUTE_SUBSCRIBER, POST_EXECUTE_ORDER, installInterventionThrottle,
} from '../lib/tools/intervention-throttle-guard.js';

/** 守卫 install 面所需的最小 deps（本文件只验**订阅分支**，不驱动判定逻辑）。 */
const depsOf = () => ({
  store: { readBatch: () => null, appendEvent() {} },
  config: { governance: { hook: { throttle: { observe: true, enforce: true, windowMs: 60_000 } } } },
  dispatchIndex: new Map(),
});

/**
 * 桩 ctx：只提供守卫 install 期真正要用的三件面（`tools.guard` / `ctx.on` / `logger`），
 * 并把**每一次 `on` 调用原样记账** —— 判「订阅落在哪一面」靠这份台账，不靠计数推断。
 */
function stubCtxOf() {
  const onCalls = [];
  const guards = [];
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    tools: {
      guard(fn) { guards.push(fn); return () => {}; },
    },
    on(event, fn) {
      const rec = { event, fn };
      onCalls.push(rec);
      return () => {
        const at = onCalls.indexOf(rec);
        if (at >= 0) onCalls.splice(at, 1);
      };
    },
  };
  const postOnCalls = () => onCalls.filter((c) => c.event === 'tools/post-execute');
  return { ctx, onCalls, postOnCalls, guards };
}

/**
 * 假 hooks 端口：只实现守卫会碰的三件面（`owns` / `postExecute` / `registered`），
 * 并把每次 `postExecute` 的 **(name, order, 相位)** 记账 —— 端口分支的观测量就是这条台账。
 * 刻意**不**实现 §X-3 三校验：本端口只用来判「有没有走端口」，真实 §X-3 在例 ③ 用真端口测。
 */
function fakeHooksPortOf(ownerCtx) {
  const calls = [];
  return {
    calls,
    owns(target) { return target === ownerCtx; },
    preExecute() { throw new Error('本夹具不应收到 preExecute（守卫生成的是 post 订阅）'); },
    postExecute(name, fn, opts = {}) {
      const rec = { phase: 'post', name, fn, order: opts.order };
      calls.push(rec);
      return () => {
        const at = calls.indexOf(rec);
        if (at >= 0) calls.splice(at, 1);
      };
    },
    registered() { return calls.map(({ fn, ...rest }) => rest); },
  };
}

// ── ① 端口分支 ────────────────────────────────────────────────────────────────────────
//   变异对照：`PORT-force-fallback`（`const port = null;`，= 永不用端口）⇒ 本例如**唯一**转红项。
test('F-1① 端口分支：hooks 端口在场且认领本 ctx ⇒ 订阅走端口（name/order/相位可读），不碰 ctx.on', (t) => {
  unregisterCorePort('hooks'); // 前置：确保干净（幂等）
  const { ctx, postOnCalls } = stubCtxOf();
  const port = fakeHooksPortOf(ctx);
  registerCorePort('hooks', port);
  t.after(() => unregisterCorePort('hooks'));
  assert.equal(hasCorePort('hooks'), true, '前置：端口必须在位（否则本验的是 fallback 支）');
  assert.equal(port.owns(ctx), true, '前置：端口必须认领本 ctx（生产热重挂 / 已登记消费方 ctx 的形态）');

  const installed = installInterventionThrottle(ctx, depsOf());
  assert.equal(installed, true, '守卫必须装上（否则「走哪一支」无从判定）');

  assert.equal(port.calls.length, 1,
    '端口分支：必须在端口上登记**恰好一次** post 订阅；实际=' + JSON.stringify(port.registered()));
  assert.equal(port.calls[0].phase, 'post', '基线落盘挂的是 post 相位');
  assert.equal(port.calls[0].name, POST_EXECUTE_SUBSCRIBER, '订阅者名 = documented 值（端口按它做重名检测与诊断）');
  assert.equal(port.calls[0].order, POST_EXECUTE_ORDER, 'order 是契约：必须显式传 40（端口对数字 order 强制）');
  assert.deepEqual(postOnCalls(), [],
    '端口分支下**不得**再往 ctx.on 叠一份：双挂会让同一次工具调用落两遍账（本读数即「未双挂」的机检）');
});

// ── ② fallback 分支 ──────────────────────────────────────────────────────────────────
//   这是**生产首启**真实走的那一支（见文件头装配序事实）。
//   变异对照：`PORT-disable-fallback`（把 `ctx.on` 回落整段删掉）⇒ 本例如转红。
test('F-1② fallback 分支：端口缺席 ⇒ install 期即回落 ctx.on（恰一次，不推迟到首次放行）', (t) => {
  unregisterCorePort('hooks');
  t.after(() => unregisterCorePort('hooks'));
  const { ctx, postOnCalls } = stubCtxOf();
  assert.equal(hasCorePort('hooks'), false, '前置：端口缺席（= 生产 install 期的真实状态，index.js:1475 < :1575）');

  const installed = installInterventionThrottle(ctx, depsOf());
  assert.equal(installed, true, '守卫必须装上');

  // 「install 期就订阅」是本例的核心断言：本文件**从未**发起任何工具调用，
  //   因此这 1 条监听只可能来自 install 期（旧注释声称此处应为 0 条、留到首次放行）。
  const posts = postOnCalls();
  assert.equal(posts.length, 1,
    'fallback 分支必须在 install 期订阅一次（旧注释「端口缺席时不在 install 期订阅」与本读数冲突 ⇒ 已订正）；实际='
    + posts.length);
  assert.equal(posts[0].event, 'tools/post-execute', '订阅的事件名必须是宿主后执行钩子');

  // 幂等：同 ctx 重复 install 不得双挂（WeakSet 语义；否则每次热调用都会多一条）
  assert.equal(installInterventionThrottle(ctx, depsOf()), false, '重复 install 必须返回 false');
  assert.equal(postOnCalls().length, 1, '重复 install 不得叠加监听（否则同一次调用落两遍账）');

  // disposer 形状：注册返回值被当作 disposer 保存（undefined 会被折成 true，仍是「已订阅」态）
  assert.equal(typeof posts[0].fn, 'function', '登记的必须是可调用 listener（宿主 waterfall 的 next 链依赖它）');
});

// ── ③ 真装配序 + 两支语义差异 ────────────────────────────────────────────────────────
//   前两例验的是「分支选择逻辑」；本例验的是**生产装配序下实际选了哪一支**，以及两支能力差异。
test('F-1③ 真 apply() 装配序：该订阅者不在 hooks 端口表内（走 fallback），且 §X-3 只在端口分支生效', (t) => {
  unregisterCorePort('hooks');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-throttle-assembly-'));
  const app = new Context();
  app.systemPrompt = { tools() {}, section() {} };
  const rt = new ToolRuntime(app, { maxParallelSubCalls: 4 });
  mountNativeExecutor(app);

  // 认人装置：捕获 installGuard 收到的守卫本体 + warn 通道（节流守卫的 skip 留痕是它独有的指纹）。
  //   为什么必须这样认人：装配面上有三个守卫（difficulty / write-provenance / intervention-throttle），
  //   只数「tools.guard 被调用 3 次」无法证明本守卫在其中。
  const guards = [];
  const origGuard = app.tools.guard.bind(app.tools);
  app.tools.guard = (fn) => { guards.push(fn); return origGuard(fn); };
  const warns = [];
  const logger = app.logger ?? (app.logger = {});
  const origWarn = typeof logger.warn === 'function' ? logger.warn.bind(logger) : () => {};
  logger.warn = (...a) => { warns.push(a.map(String).join(' ')); try { origWarn(...a); } catch { /* 留痕失败不影响判据 */ } };

  const dispose = apply(app, { root, governance: { hook: { enabled: false } } });
  t.after(() => { try { dispose(); } catch { /* 幂等 */ } unregisterCorePort('hooks'); });

  const port = hasCorePort('hooks') ? corePort('hooks') : null;
  assert.ok(port && typeof port.registered === 'function', '真装配必须登记 hooks 端口（否则本判据无观测面）');

  // ① 守卫本体确实装上了：用它的 skip 留痕认人（唯一打 `intervention.observe skipped` 的那一支）
  const exec = { name: GUARDED_TOOL, arguments: { agent: 'probe-ghost' }, agent: { session: { id: 'probe-leader' } } };
  const identified = guards.some((g) => {
    warns.length = 0;
    try { g(exec); } catch { /* 守卫不得抛（抛了也由下面的 identified 断言宣告） */ }
    return warns.some((w) => w.includes('intervention.observe skipped'));
  });
  assert.equal(identified, true,
    '真装配必须装上节流守卫（否则「端口表里没有它」可能只是没装上）；tools.guard 次数=' + guards.length);

  // ② 生产首启它**不在**端口表里 ⇒ 唯一另一支 = ctx.on 回落
  const portNames = port.registered().map((e) => e.name);
  assert.equal(portNames.includes(POST_EXECUTE_SUBSCRIBER), false,
    '生产装配序（install 早于端口登记）下该订阅者必须不在端口表内 = 走 ctx.on fallback；端口表实际='
    + JSON.stringify(portNames));

  // ③ 两支**语义不等价**：端口分支多两道机检，fallback 一道都没有。
  //    (a) 同相位重名：端口拒绝（防热重挂双挂 ⇒ 同一次调用落两遍账）；ctx.on 静默叠加。
  const d1 = port.postExecute(POST_EXECUTE_SUBSCRIBER, () => {}, { order: POST_EXECUTE_ORDER });
  assert.throws(
    () => port.postExecute(POST_EXECUTE_SUBSCRIBER, () => {}, { order: POST_EXECUTE_ORDER }),
    { code: 'DUPLICATE_HOOK_SUBSCRIBER' },
    '端口分支：同相位同名第二次必须抛 DUPLICATE_HOOK_SUBSCRIBER（这是 fallback 完全不具备的防护）',
  );
  const added = port.registered().find((e) => e.name === POST_EXECUTE_SUBSCRIBER);
  assert.equal(added.order, POST_EXECUTE_ORDER, '端口接受了 order=40 ⇒ 端口对「非冻结名」只校数字 order，不校具体值');
  assert.equal(added.consumer, 'assembly', '归属可读（端口把订阅归属带回诊断面；fallback 无此面）');
  d1();

  //    (b) order 必填：端口强制显式数字 order；ctx.on 没有这个概念。
  assert.throws(() => port.postExecute('order-missing-probe', () => {}, {}), TypeError,
    '端口分支：缺 order 直接 TypeError（序是契约，禁省略）');
  assert.doesNotThrow(() => {
    app.on('tools/post-execute', () => {});
    app.on('tools/post-execute', () => {});
  }, 'fallback 分支：同名重复订阅静默接受、无需 order ⇒ 该面**没有**任何序表/重名机检（这就是 §X-3 被绕过的那部分）');
});
