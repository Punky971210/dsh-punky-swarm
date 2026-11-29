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

// test/governance-assembly-mount.test.js —— 治理面装配完整性四档回归（AG-02 + AG-19）。
//
// 来源与判据源（禁在本文件另起一套判据）：
//   · 上游 gap-list `AG-02`（治理面可静默半装配且无读数出口）/ `AG-19`（四档对照未进测试链）。
//   · 规格 `punky-fix-ag-20261129/plan/fix-spec.md` §2.1（`installed` 收紧）/ §2.2（mount catch 保留 stack）
//     / §2.3（只读装配态出口三态）/ §2.4（本文件 = 四档行为断言），AC-6…AC-9。
//
// 四档构造（原样搬 `punky-audit-20261129/exec/probes/probe-half-mounted.mjs` 的四档，去掉探针的 PASS/FAIL 外壳）：
//   · ok      ：`ctx.on` 全通                      ⇒ 写路径三事件真挂 + hook 与 writePath 均 installed:true（对照组）
//   · partial ：仅 `fs/*` 抛「unknown event」      ⇒ 半装配：**不得自报 installed:true**（核心红侧，AC-6）
//   · throws  ：`ctx.on` 全抛，走**真实 mount 路径** ⇒ inert + reason 稳定 + stack 非空（AC-9）
//   · absent  ：`ctx.on` 缺失                      ⇒ wiring 前置判据命中 ⇒ inert + reason 含 ctx.on unavailable
//
// 纪律（规格 §约束 4）：**禁数量断言**。断言对象只有四个 —— `installed` 布尔、`missing` 事件名集、
//   `reason` 子串、`stack` 非空。事件覆盖面用**逐名成员断言**（不是 `length === 3`）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { installGovernanceHook } from '../lib/guard/wiring.js';
import { installWritePathGuard } from '../lib/guard/write-path-guard.js';
import { apply as guardRowApply } from '../lib/guard/index.js';
import { corePort, unregisterCorePort } from '../lib/core-ports.js';
import { createApi } from '../lib/panel/api.js';
import { createStore } from '../lib/state/store.js';

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-assembly-mount-'));
test.after(() => { try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch { /* 清理失败不影响判据 */ } });

/** 走路径护栏的挂载判据面（与 `write-path-guard.js` 的 `INTENT_EVENTS` 同源语义；此处逐名列出以便断言可读）。 */
const INTENT_EVENTS = ['fs/write-intent', 'fs/edit-intent', 'fs/delete-intent'];

const quiet = { warn() {}, info() {}, error() {}, debug() {} };

/** 生效配置：语义等同 `cordis.patch.yml` 静态段 `governance.hook.enabled: true`（其余走缺省）。 */
const STATIC_CFG = { governance: { hook: { enabled: true } } };

/**
 * 四档 ctx 构造器（四档差异**只在一根轴** = `ctx.on` 对 `fs/*` 的行为）。
 * `handlers` 收集成功挂上总线的事件名，供「事件覆盖面」成员断言。
 */
function ctxOf(mode) {
  const handlers = [];
  const ctx = { logger: quiet, get: () => undefined, handlers };
  const okOn = (name) => { handlers.push(String(name)); return () => {}; };
  if (mode === 'ok') {
    ctx.on = okOn;
  } else if (mode === 'partial') {
    // 真实形态：宿主/子插件对未提供服务的 intent 事件名报「unknown event」
    ctx.on = (name) => {
      if (String(name).startsWith('fs/')) throw new Error('unknown event: ' + name);
      return okOn(name);
    };
  } else if (mode === 'throws') {
    ctx.on = () => { throw new Error('substrate on() unavailable'); };
  } else if (mode === 'absent') {
    ctx.on = undefined;
  } else {
    throw new Error('未知档位: ' + mode);
  }
  return ctx;
}

/** 真实生产挂载路径：护栏行 `apply` 登记 `guard` 端口 → `port.mount()`（= core `mountGuard` 的同一入口）。 */
function mountViaPort(mode) {
  const ctx = ctxOf(mode);
  const disposeRow = guardRowApply(ctx);
  try {
    const port = corePort('guard');
    const handle = port.mount({ config: STATIC_CFG, root: ROOT, allowlistScope: null, onRefusal: null });
    const report = typeof port.assemblyReport === 'function' ? port.assemblyReport() : null;
    return { ctx, handle, report };
  } finally {
    try { disposeRow(); } catch { /* 行释放幂等 */ }
    unregisterCorePort('guard'); // 幂等兜底：行 disposer 已摘则此处无操作
  }
}

/** 直调路径（单测夹具形态）：不经端口，直接调 wiring 工厂。 */
function mountDirect(mode) {
  const ctx = ctxOf(mode);
  const handle = installGovernanceHook(ctx, { root: ROOT, config: STATIC_CFG, logger: quiet });
  return { ctx, handle };
}

// ══ 档位 ok（对照组：证明四档判据不是恒红 —— 无此档则其余三档的「坏」不可归因）══════════════
test('AC-8 ok 档（对照）：写路径三事件真挂上 + hook 与 writePath 均 installed:true', () => {
  const { ctx, handle } = mountDirect('ok');
  try {
    assert.equal(handle.installed, true, 'ok 档 hook.installed 必须为 true（否则对照组失效）');
    assert.equal(handle.inert, false, 'ok 档不得 inert');
    assert.equal(handle.writePath?.installed, true,
      'hook.writePath.installed 必须为 true —— 装配完整性须可由 hook 句柄自证（规格 §2.1 第 3 点）');
    assert.deepEqual(handle.writePath?.missing, [], 'ok 档 missing 必须为空集（三个事件全挂上）');
    for (const event of INTENT_EVENTS) {
      assert.ok(ctx.handlers.includes(event), 'ok 档 ' + event + ' 必须已挂到总线；实际挂上=' + JSON.stringify(ctx.handlers));
    }
  } finally { handle.dispose(); }
});

// ══ 档位 partial（核心红侧 = AC-6：半装配不得静默自报装好）══════════════════════════════════
test('AC-6 partial 档：写路径护栏半装配时 hook 不得自报 installed:true', () => {
  const { ctx, handle } = mountDirect('partial');
  try {
    // ① 写路径护栏自身：装不上就如实说装不上
    assert.equal(handle.writePath?.installed, false,
      'partial 档 writePath.installed 必须为 false（当前实现自报 installed:true 即本档要抓的缺陷）');
    // ② `missing` 必须是「挂失败的实事件名集」，不是布尔或计数
    const missing = handle.writePath?.missing;
    assert.ok(Array.isArray(missing), 'partial 档必须给出 missing 事件名集；实际=' + JSON.stringify(missing));
    assert.notDeepEqual(missing, [], 'partial 档 missing 不得为空集（空集 = 装配完整，与读到的 false 自相矛盾）');
    for (const event of INTENT_EVENTS) {
      assert.ok(missing.includes(event), 'missing 须含半装配事件 ' + event + '；实际=' + JSON.stringify(missing));
    }
    // ③ 半装配 ⇒ 治理面整体装配不完整，**不得自报 installed:true**（本档的核心判据）
    assert.equal(handle.installed, false,
      'partial 档 hook.installed 必须为 false —— 半装配静默自报 true 就是 AG-02 的缺陷本体');
    // ④ 非 inert：这是「装了一半」，不是「拒绝装配」—— 两者对外必须可区分
    assert.equal(handle.inert, false, 'partial 档不是 inert（inert 是装配拒绝态，两者不得混同）');
    // ⑤ 覆盖面佐证：fs/* 三事件确实一个都没挂上（与 missing 同源，互为对照）
    for (const event of INTENT_EVENTS) {
      assert.ok(!ctx.handlers.includes(event), 'partial 档 ' + event + ' 不应出现在总线上');
    }
  } finally { handle.dispose(); }
});

test('AC-6 partial 档（单件级）：installWritePathGuard 的 missing 契约在三种缺席形态上一致', () => {
  // 三形态对照：① 无 ctx.on ② fs/* 全抛 ③ 只在 fs/edit-intent 上抛（单点缺口也必须被点名）
  const noOn = installWritePathGuard({ ctx: { logger: quiet }, root: ROOT, log: quiet });
  try {
    assert.equal(noOn.installed, false);
    assert.deepEqual(noOn.missing, INTENT_EVENTS, '无 ctx.on ⇒ 三个事件全缺（不得因「一个都没试」而丢失明细）');
  } finally { noOn.dispose(); }

  const allThrow = installWritePathGuard({ ctx: ctxOf('partial'), root: ROOT, log: quiet });
  try {
    assert.equal(allThrow.installed, false);
    assert.deepEqual(allThrow.missing, INTENT_EVENTS);
  } finally { allThrow.dispose(); }

  const oneHole = installWritePathGuard({
    ctx: { logger: quiet, on: (name) => { if (name === 'fs/edit-intent') throw new Error('unknown event'); return () => {}; } },
    root: ROOT,
    log: quiet,
  });
  try {
    assert.equal(oneHole.installed, false, '单点缺口也算装配不完整（原实现 length>0 会误判为装好）');
    assert.deepEqual(oneHole.missing, ['fs/edit-intent'], 'missing 必须精确点到缺的那一个事件');
  } finally { oneHole.dispose(); }
});

// ══ 档位 throws（mount 级 · AG-19：走真实 `lib/guard/index.js#mount` 的 catch 面）══════════════
test('AC-9 throws 档（mount 级）：mount catch 返回 inert + reason 稳定 + stack 非空', () => {
  const { handle } = mountViaPort('throws');
  try {
    assert.equal(handle.installed, false, 'throws 档不得自报 installed:true');
    assert.equal(handle.inert, true, 'throws 档必须是 inert（可见故障，不是静默降级）');
    assert.ok(String(handle.reason).includes('mount-failed'),
      'reason 必须是稳定判据字段（前缀 mount-failed）；实际=' + JSON.stringify(handle.reason));
    // 判据分离（C-9）：reason 供机械比对 ⇒ **不得**夹带 stack，否则每轮判据漂移
    assert.ok(!/(^|\n)\s*at /.test(String(handle.reason)),
      'reason 不得含 stack 帧；实际=' + JSON.stringify(handle.reason));
    assert.ok(typeof handle.stack === 'string' && handle.stack.length > 0,
      'throws 档必须保留 stack（AG-02 的「故障不可诊断」缺口）；实际=' + JSON.stringify(handle.stack));
    assert.ok(/(^|\n)\s*at /.test(handle.stack), 'stack 须含调用帧（函数名/文件行），不是一句消息文本');
    assert.ok(handle.stack.includes('substrate on() unavailable'), 'stack 须保留原始错误消息以便归因');
  } finally { try { handle.dispose(); } catch { /* inert 句柄 dispose 幂等 */ } }
});

// ══ 档位 absent（wiring 前置判据：不属于 mount-throw 面，reason 必须可区分）══════════════════
test('AC-8 absent 档：ctx.on 缺失 ⇒ inert + reason 含 ctx.on unavailable', () => {
  const { handle } = mountDirect('absent');
  try {
    assert.equal(handle.installed, false, 'absent 档不得自报 installed:true');
    assert.equal(handle.inert, true, 'absent 档必须是 inert');
    assert.ok(String(handle.reason).includes('ctx.on unavailable'),
      'absent 档 reason 须含 ctx.on unavailable；实际=' + JSON.stringify(handle.reason));
  } finally { try { handle.dispose(); } catch { /* 幂等 */ } }

  // mount 级同档复核（与 throws 档同一入口，两者的 reason 必须**可区分**）
  const viaPort = mountViaPort('absent');
  try {
    assert.equal(viaPort.handle.inert, true);
    assert.ok(String(viaPort.handle.reason).includes('ctx.on unavailable'));
    assert.ok(!String(viaPort.handle.reason).includes('mount-failed'),
      'absent 与 throws 必须可区分：absent 不得被贴上 mount-failed 标签');
  } finally { try { viaPort.handle.dispose(); } catch { /* 幂等 */ } }
});

// ══ 只读装配态出口（§2.3 / AC-7）：三态可机械区分 ══════════════════════════════════════════
test('AC-7 装配态读出口：ok / partial / inert 三态各自由真实装配构造得出', () => {
  const cases = [
    { mode: 'ok', phase: 'ok' },
    { mode: 'partial', phase: 'partial' },
    { mode: 'absent', phase: 'inert' },
    { mode: 'throws', phase: 'inert' },
  ];
  for (const { mode, phase } of cases) {
    const { handle, report } = mountViaPort(mode);
    try {
      assert.ok(report !== null && typeof report === 'object',
        mode + ' 档：须有只读装配态读数出口（guard 端口的 assemblyReport）');
      assert.equal(report.phase, phase, mode + ' 档 phase 应为 ' + phase + '；实际=' + JSON.stringify(report.phase));
      // 四键契约（字段只增）：hook / writePath / phase / configSource
      for (const key of ['hook', 'writePath', 'phase', 'configSource']) {
        assert.ok(Object.hasOwn(report, key), '读数体缺键 ' + key + '；实际键集=' + JSON.stringify(Object.keys(report)));
      }
      assert.equal(typeof report.hook.installed, 'boolean', 'hook.installed 必须是布尔');
      assert.equal(typeof report.writePath.installed, 'boolean', 'writePath.installed 必须是布尔');
      assert.ok(Array.isArray(report.writePath.missing), 'writePath.missing 必须是事件名数组');
      // phase 与两路 installed 的三态表须自洽（禁出现「ok 却有一路没装」）
      if (report.phase === 'ok') {
        assert.equal(report.hook.installed, true);
        assert.equal(report.writePath.installed, true);
      }
      if (report.phase === 'partial') {
        assert.equal(report.hook.inert, false, 'partial 不是 inert');
        assert.ok(!(report.hook.installed === true && report.writePath.installed === true),
          'partial 不得同时两路齐全（否则应判 ok）');
      }
      if (report.phase === 'inert') assert.equal(report.hook.inert, true);
      // 读出口只读：不因调用而改变装配结果
      assert.equal(handle.installed === true, report.hook.installed === true, '读数须与句柄实值一致');
    } finally { try { handle.dispose(); } catch { /* 幂等 */ } }
  }
});

// ══ panel GET 出口（§2.3）：真实 HTTP 面可读，且**不读 runtime.json 冒充装配态**（C-7）══════════
test('AC-7 panel GET /governance/assembly：返回四键体，且配置态不等于装配态', () => {
  // 先在 root 下写一份「配置上治理面已启用」的 runtime.json —— 配置态 ≠ 装配态（C-7 的实证构造）
  fs.mkdirSync(path.join(ROOT, 'config'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'config', 'runtime.json'),
    JSON.stringify({ governance: { hook: { enabled: true } } }, null, 2), 'utf8');

  // 构造**半装配**装配态（写路径缺 ∈ 装配态事实），随后读出口必须报 partial 而不是「配置说启用 ⇒ ok」
  const ctx = ctxOf('partial');
  const disposeRow = guardRowApply(ctx);
  try {
    const port = corePort('guard');
    const handle = port.mount({ config: STATIC_CFG, root: ROOT, allowlistScope: null, onRefusal: null });
    try {
      const routes = [];
      const apiCtx = { webServer: { register: (r) => { routes.push(r); return () => {}; } }, logger: quiet };
      createApi(apiCtx, {
        store: createStore(ROOT, { logger: quiet }),
        root: ROOT,
        governanceAssembly: () => port.assemblyReport(),
      });

      const route = routes.find((r) => r.path === '/api/dsh-punky-swarm/governance/assembly');
      assert.ok(route, '缺只读装配态路由 GET /api/dsh-punky-swarm/governance/assembly（§2.3 落点）');
      assert.equal(route.method, 'GET', '装配态出口必须是只读 GET');
      assert.equal(route.kind, 'exact', '装配态出口按 exact 注册（与既有 /api 路由同款，不抢 prefix 回退）');

      let status = 0;
      let body = null;
      const res = { writeHead(s) { status = s; }, end(b) { body = JSON.parse(b); } };
      route.handler({ method: 'GET', url: '/api/dsh-punky-swarm/governance/assembly' }, res);

      assert.equal(status, 200, '装配态出口须 200；实际=' + status);
      for (const key of ['hook', 'writePath', 'phase', 'configSource']) {
        assert.ok(Object.hasOwn(body, key), '返回体缺键 ' + key + '；实际键集=' + JSON.stringify(Object.keys(body)));
      }
      // 核心判据：runtime.json 说「已启用」，但真实装配是半装配 ⇒ 必须报 partial，且不得自报 ok
      assert.equal(body.phase, 'partial',
        '出口须反映**装配态**而非配置态：runtime.json 写着 enabled:true，但半装配必须报 partial；实际='
        + JSON.stringify(body.phase));
      assert.equal(body.hook.installed, false, '半装配下 hook.installed 不得为 true');
      assert.equal(body.writePath.installed, false);
      assert.notDeepEqual(body.writePath.missing, [], '半装配必须有 missing 明细');
    } finally { try { handle.dispose(); } catch { /* 幂等 */ } }
  } finally {
    try { disposeRow(); } catch { /* 行释放幂等 */ }
    unregisterCorePort('guard');
  }
});

test('AC-7 panel GET 出口：guard 端口缺席时如实报「未装配」，不得伪报 ok', () => {
  const routes = [];
  const apiCtx = { webServer: { register: (r) => { routes.push(r); return () => {}; } }, logger: quiet };
  createApi(apiCtx, {
    store: createStore(ROOT, { logger: quiet }),
    root: ROOT,
    // 端口缺席的真实形态：读数面给出 null（无可读装配快照）
    governanceAssembly: () => null,
  });
  const route = routes.find((r) => r.path === '/api/dsh-punky-swarm/governance/assembly');
  assert.ok(route, '端口缺席时路由仍须在场（AC-7：「出口存在」不依赖 guard 行是否装配成功）');
  let status = 0;
  let body = null;
  const res = { writeHead(s) { status = s; }, end(b) { body = JSON.parse(b); } };
  route.handler({ method: 'GET', url: '/api/dsh-punky-swarm/governance/assembly' }, res);
  assert.equal(status, 200);
  assert.notEqual(body.phase, 'ok', '无装配快照时不得伪报 ok（否则出口本身成了新的静默降级）');
  assert.equal(body.hook.installed, false, '无装配快照 ⇒ hook.installed 必须为 false');
});
