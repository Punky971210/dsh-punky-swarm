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

/**
 * 生效配置：语义等同 `cordis.patch.yml` 静态段 `governance.hook.enabled: true`（其余走缺省）。
 *
 * 【写路径护栏独立开关 · 批 punky-writegate-config-20261130 · **判据 B**】本文件四档（ok/partial/throws/absent）
 *   的差异轴是 `ctx.on`，而四档的**共同前提**一直是「写路径面在役」——`ok` 档的对照性正来自「三事件真挂上」
 *   + `writePath.installed===true`。开关缺省 `false` 后，这个共同前提消失 ⇒ ok 档会如实变成「关闭态」，
 *   对照档失效、partial 档也无从证明「缺的是写路径面」。⇒ 本配置**显式打开**开关，把四档原有语义钉住。
 *   关闭态（`disabled`）另用下面的 `DISABLED_CFG` 单列构造 —— 两种配置各管一档，不混用。
 */
const STATIC_CFG = { governance: { hook: { enabled: true, writePathGuard: { enabled: true } } } };

/**
 * 「写路径面有意关闭」态：`governance.hook.enabled` 仍为 `true`（**治理 hook 照装**），只是没写
 * `writePathGuard` 键 ⇒ 缺省 `false`。与 `STATIC_CFG` **只差开关这一个值**（唯一变量对照）。
 * 语义要点：这不是「装了一半」（`partial`），也不是「拒绝装配」（`inert`）。
 */
const DISABLED_CFG = { governance: { hook: { enabled: true } } };

/** 记录型 logger：关闭态必须「一条 info + 零 warn 级半装配」，这组读数只能从日志面取。 */
function recording() {
  const infos = [];
  const warns = [];
  return {
    infos,
    warns,
    logger: { info: (m) => infos.push(String(m)), warn: (m) => warns.push(String(m)), error() {}, debug() {} },
  };
}

/**
 * 四档 ctx 构造器（四档差异**只在一根轴** = `ctx.on` 对 `fs/*` 的行为）。
 * `handlers` 收集成功挂上总线的事件名，供「事件覆盖面」成员断言。
 */
function ctxOf(mode) {
  const handlers = [];
  // 【批 punky-writegate-config-20261130】新增 `listeners` 映射：四态档只看「挂没挂上」（handlers），
  //   而「开真拦 / 关真放」这一对要看**拦不拦**，必须拿到监听函数本体才能真发一次事件。
  const listeners = new Map();
  const ctx = { logger: quiet, get: () => undefined, handlers, listeners };
  const okOn = (name, fn) => { handlers.push(String(name)); listeners.set(String(name), fn); return () => {}; };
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

/**
 * 真实生产挂载路径：护栏行 `apply` 登记 `guard` 端口 → `port.mount()`（= core `mountGuard` 的同一入口）。
 * `config` 缺省 `STATIC_CFG`（写路径面开）；`disabled` 档传 `DISABLED_CFG`。
 */
function mountViaPort(mode, config = STATIC_CFG) {
  const ctx = ctxOf(mode);
  const disposeRow = guardRowApply(ctx);
  try {
    const port = corePort('guard');
    const handle = port.mount({ config, root: ROOT, allowlistScope: null, onRefusal: null });
    const report = typeof port.assemblyReport === 'function' ? port.assemblyReport() : null;
    return { ctx, handle, report };
  } finally {
    try { disposeRow(); } catch { /* 行释放幂等 */ }
    unregisterCorePort('guard'); // 幂等兜底：行 disposer 已摘则此处无操作
  }
}

/** 直调路径（单测夹具形态）：不经端口，直接调 wiring 工厂。 */
function mountDirect(mode, config = STATIC_CFG, logger = quiet) {
  const ctx = ctxOf(mode);
  const handle = installGovernanceHook(ctx, { root: ROOT, config, logger });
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

// ══ 档位 disabled（写路径面**有意关闭** · 批 punky-writegate-config-20261130 新增）════════════
// 与上面三档的区别：坏的不是 `ctx.on`（本档用 `ok` 的 ctx，全通），而是**配置**——唯一变量是开关值。
// 这一档要同时钉住四件事，缺一件「关」就会被读成故障或读成假绿：
//   ① 关就要真关：`fs/{write,edit,delete}-intent` 一个都不挂（零监听零开销，不是「挂着但不判」）；
//   ② 不许谎报：`installed === false`（写路径面确实没装）而 `disabled === true`（且是**有意**的）；
//   ③ 不许报错：不 `inert`、`missing` 为空集（空集 = 无缺口，与「三事件全挂失败」的 partial 可区分）；
//   ④ 关闭可见：一条 info 说明「本来就没开」，且**零 warn 级**「半装配」（有意关闭不是故障）。
test('AC-WC-6/AC-WC-7 disabled 档：配置关 ⇒ phase=disabled、writePath.disabled=true、installed=false、零 fs 监听、零 warn', () => {
  const rec = recording();
  const { ctx, handle } = mountDirect('ok', DISABLED_CFG, rec.logger);
  try {
    // ① 零监听：一个 fs intent 都不许挂（关着还挂监听 = 假开关）
    for (const event of INTENT_EVENTS) {
      assert.ok(!ctx.handlers.includes(event),
        'disabled 档 ' + event + ' 不得挂到总线上（零监听零开销）；实际挂上=' + JSON.stringify(ctx.handlers));
    }
    // ② 不许谎报，且「有意关闭」必须可判
    assert.equal(handle.installed, false, 'disabled 档顶部 installed 必须为 false（写路径面确实没装，禁谎报 true）');
    assert.equal(handle.writePath?.installed, false, 'writePath.installed 必须为 false');
    assert.equal(handle.writePath?.disabled, true, 'writePath.disabled 必须为 true —— 这是「有意关闭」与「装配失败」的唯一分界');
    assert.equal(handle.writePath?.enabled, false, 'writePath.enabled 须如实反映配置开关值');
    // ③ 不许报错
    assert.equal(handle.inert, false, 'disabled 不是 inert（治理 hook 本身装着，L1/L2/L3/L5 照常在役）');
    assert.deepEqual(handle.writePath?.missing, [],
      'disabled 档 missing 必须为空集（空集 = 无缺口；与 partial 档「三事件全挂失败」的非空集可区分）');
    // ④ 关闭可见：一条 info + 零 warn 级「半装配」
    assert.ok(rec.infos.some((m) => /write path guard disabled by config/.test(m)),
      '关闭态必须留一条 info（关闭要可见，禁静默离线）；实际 info=' + JSON.stringify(rec.infos));
    assert.equal(rec.warns.some((m) => /半装配/.test(m)), false,
      '关闭态不得打「半装配」warn（有意关闭不是故障）；实际 warn=' + JSON.stringify(rec.warns));
  } finally { try { handle.dispose(); } catch { /* 关闭态 dispose 为空实现，幂等 */ } }
});

test('AC-WC-6 disabled 档（真实挂载路径）：经 port.mount 后 assemblyReport 报 disabled，且总线零 fs 监听', () => {
  const { ctx, handle, report } = mountViaPort('ok', DISABLED_CFG);
  try {
    assert.ok(report, 'disabled 档同样须有只读装配态读数出口');
    assert.equal(report.phase, 'disabled',
      '配置关 ⇒ phase 必须是 disabled；实际=' + JSON.stringify(report.phase)
      + '（若得到 partial，就是「关掉之后面板恒报降级」——本批要防的镜像事故）');
    assert.equal(report.writePath.disabled, true, '读数体 writePath.disabled 必须为 true');
    assert.equal(report.writePath.installed, false, '读数体 writePath.installed 必须为 false');
    assert.equal(report.hook.inert, false, '治理 hook 仍装着 ⇒ hooks.inert 必须为 false');
    // 反例三条同时钉死（关闭 ≠ partial / ≠ 假绿）
    assert.notEqual(report.phase, 'partial', 'disabled 不得落 partial');
    assert.notEqual(report.writePath.installed, true, 'disabled 不得自报 installed:true');
    for (const event of INTENT_EVENTS) {
      assert.ok(!ctx.handlers.includes(event), 'disabled 档 ' + event + ' 不得在总线上');
    }
  } finally { try { handle.dispose(); } catch { /* 幂等 */ } }
});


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

// ══ 只读装配态出口（§2.3 / AC-7）：**四态**可机械区分且互斥 ══════════════════════════════════
// 【批 punky-writegate-config-20261130】三态 → 四态：新增 `disabled`（写路径面有意关闭）。
// 判序契约 = `inert` → `disabled` → `ok` → `partial`；`disabled` 必须**不落** `partial`（否则面板恒报降级）。
test('AC-7 装配态读出口：ok / disabled / partial / inert 四态各自由真实装配构造得出', () => {
  const cases = [
    { mode: 'ok', phase: 'ok' },
    // 唯一变量 = 配置开关值（ctx 同为全通）：四种构造各唯一命中一档
    { mode: 'ok', phase: 'disabled', config: DISABLED_CFG },
    { mode: 'partial', phase: 'partial' },
    { mode: 'absent', phase: 'inert' },
    { mode: 'throws', phase: 'inert' },
  ];
  for (const { mode, phase, config } of cases) {
    const { handle, report } = mountViaPort(mode, config ?? STATIC_CFG);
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
      // 【四态新增档 · 批 punky-writegate-config-20261130】disabled 与 partial / inert 必须可机械区分：
      //   它不是「装了一半」（无缺口 ⇒ missing 空集），也不是「拒绝装配」（hook.inert 为 false）。
      if (report.phase === 'disabled') {
        assert.equal(report.hook.inert, false, 'disabled 不是 inert（故障优先于意图的判序只在 inert 为真时生效）');
        assert.equal(report.writePath.disabled, true, 'disabled 档 writePath.disabled 必须为 true');
        assert.equal(report.writePath.installed, false, 'disabled 档写路径面确实没装 ⇒ installed 为 false');
        assert.deepEqual(report.writePath.missing, [], 'disabled 档无装配缺口 ⇒ missing 必为空集（这是与 partial 的分界）');
      }
      // 读出口只读：不因调用而改变装配结果
      assert.equal(handle.installed === true, report.hook.installed === true, '读数须与句柄实值一致');
    } finally { try { handle.dispose(); } catch { /* 幂等 */ } }
  }
});

// ══ 开关本体：开真拦 / 关真放（**同一构造对跑，唯一变量 = 开关值**）══════════════════════════
test('AC-WC-3 / AC-WC-4 开真拦 · 关真放（fs 通道同一构造对跑）', () => {
  // 构造：同一个越界写 exec（相对路径 + 无 session cwd ⇒ 无放行依据）。判据源 AC-WC-3/4 的「同一路径、同一 exec」。
  const outOfDomain = 'other-domain/x.txt';
  const exec = { name: 'write', callId: 'assembly-pair', arguments: { path: outOfDomain }, agent: { session: { id: 'sess-assembly' } } };

  // ── 开态：三事件真挂上，且同一 exec 被真拒（抛 write-path-denied、next 未达）──
  const on = mountDirect('ok', STATIC_CFG);
  try {
    const listener = on.ctx.listeners.get('fs/write-intent');
    assert.equal(typeof listener, 'function', '开态 fs/write-intent 必须有监听者（否则「开」是空话）');
    let onNext = 0;
    assert.throws(
      () => listener({ displayPath: outOfDomain }, exec, () => { onNext += 1; }),
      /write-path-denied:/,
      '开态越界写必须真拒（拒串前缀 write-path-denied）；否则「开真拦」不成立',
    );
    assert.equal(onNext, 0, '拒态不得穿透 next()（拒必须真的短路）');
  } finally { try { on.handle.dispose(); } catch { /* 幂等 */ } }

  // ── 关态：同一 exec、同一路径，零 fs 监听 ⇒ 无拦截面（结构性放行，不是「拦了但没抛」）──
  const off = mountDirect('ok', DISABLED_CFG);
  try {
    for (const event of INTENT_EVENTS) {
      assert.equal(off.ctx.listeners.has(event), false,
        '关态 ' + event + ' 不得有监听者（零监听零开销）；有监听者 = 假开关');
    }
    // 对照组读数：开态被拒的同一 exec，在关态没有任何监听会去看它 ⇒ 不存在拦截路径。
    assert.equal([...off.ctx.listeners.keys()].filter((k) => k.startsWith('fs/')).length, 0,
      '关态总线上不得残留任何 fs/* 监听（判据源 C-7「关闭 = 零监听、零开销」）');
  } finally { try { off.handle.dispose(); } catch { /* 幂等 */ } }
});

// ══ panel 出口在关闭态：`disabled` 透传到 HTTP 面（AC-WC-8 ①）════════════════════════════════
test('AC-WC-8 ① panel GET 在关闭态透传 phase=disabled 与 writePath.disabled', () => {
  const ctx = ctxOf('ok');
  const disposeRow = guardRowApply(ctx);
  try {
    const port = corePort('guard');
    const handle = port.mount({ config: DISABLED_CFG, root: ROOT, allowlistScope: null, onRefusal: null });
    try {
      const routes = [];
      const apiCtx = { webServer: { register: (r) => { routes.push(r); return () => {}; } }, logger: quiet };
      createApi(apiCtx, {
        store: createStore(ROOT, { logger: quiet }),
        root: ROOT,
        governanceAssembly: () => port.assemblyReport(),
      });
      const route = routes.find((r) => r.path === '/api/dsh-punky-swarm/governance/assembly');
      assert.ok(route, '装配态路由须在场');
      let status = 0;
      let body = null;
      route.handler({ method: 'GET', url: '/api/dsh-punky-swarm/governance/assembly' },
        { writeHead(s) { status = s; }, end(b) { body = JSON.parse(b); } });
      assert.equal(status, 200);
      assert.equal(body.phase, 'disabled', 'panel 出口必须如实透传 disabled（面板不得把有意关闭读成降级）');
      assert.equal(body.writePath.disabled, true, 'panel 出口须带 writePath.disabled（字段只增，消费方可统一切换）');
      assert.equal(Object.hasOwn(body.writePath, 'disabled'), true,
        'writePath 键集须含 disabled（无快照形态同样有该键 ⇒ 键集同形）');
    } finally { try { handle.dispose(); } catch { /* 幂等 */ } }
  } finally {
    try { disposeRow(); } catch { /* 行释放幂等 */ }
    unregisterCorePort('guard');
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
