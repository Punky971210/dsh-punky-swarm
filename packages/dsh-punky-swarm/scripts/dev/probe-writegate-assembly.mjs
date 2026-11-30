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

// scripts/dev/probe-writegate-assembly.mjs —— 写路径护栏开关的装配态可重跑探针（AC-WC-14）。
//
// 用途：在**缺省配置**（不写 `governance.hook.writePathGuard` 键）下走真实装配路径
//   （`guardRowApply` → `guard` 端口 `mount()`），读 `assemblyReport()` 的实际上报形状。
//
// 口径边界（必须如实读，勿夸大）：
//   · 本脚本是**另起进程**的装配，验的是「缺省配置下装配与上报的代码行为」，**不是**宿主进程当下的装配态。
//   · 宿主进程自身是否已走新代码，由「`write` 写仓内成功」这类**端到端**读数证（D12 若在役必拒）。
//   · 本脚本零副作用：root 用临时目录，跑完删；不改 runtime.json、不读真 runtime。
//
// 退出码：0 = 观测值全部符合预期；1 = 有偏离（逐项标红）；2 = 无法测量（装配抛错等）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { apply as guardRowApply } from '../../lib/guard/index.js';
import { corePort, unregisterCorePort } from '../../lib/core-ports.js';

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-probe-writegate-'));
const quiet = { info() {}, warn() {}, error() {}, debug() {} };
const INTENT_EVENTS = ['fs/write-intent', 'fs/edit-intent', 'fs/delete-intent'];

/** 记录型 logger：关闭态「一条 info + 零 warn」只能从日志面取。 */
function recording() {
  const infos = [];
  const warns = [];
  return { infos, warns, logger: { info: (m) => infos.push(String(m)), warn: (m) => warns.push(String(m)), error() {}, debug() {} } };
}

function ctxOf(logger) {
  const handlers = [];
  // ⚠ logger 必须挂在 `ctx.logger`：`lib/guard/index.js:58` 取 `ctx?.logger`，`:92` 用
  //   `{ ...params, logger: log }` **覆盖**调用方传入的 `logger` ⇒ 传 `mount({logger})` 会被静默丢弃
  //   （本探针 v1 即栽在此处，把「info 缺失」误读成产品缺陷）。
  const ctx = { logger, get: () => undefined, handlers };
  ctx.on = (name) => { handlers.push(String(name)); return () => {}; };
  return ctx;
}

function mountWith(config, logger) {
  const ctx = ctxOf(logger);
  const disposeRow = guardRowApply(ctx);
  try {
    const port = corePort('guard');
    const handle = port.mount({ config, root: ROOT, allowlistScope: null, onRefusal: null });
    const report = typeof port.assemblyReport === 'function' ? port.assemblyReport() : null;
    return { ctx, handle, report };
  } finally {
    try { disposeRow(); } catch { /* 行释放幂等 */ }
    unregisterCorePort('guard');
  }
}

/** 观测 + 判据（判据只判布尔/成员集，不判计数）。 */
function observe(label, config, logger) {
  let out;
  try {
    out = mountWith(config, logger);
  } catch (e) {
    return { label, thrown: String(e?.message ?? e) };
  }
  const { ctx, handle, report } = out;
  const mountedIntent = INTENT_EVENTS.filter((n) => ctx.handlers.includes(n));
  return {
    label,
    'handle.installed': handle?.installed,
    'handle.inert': handle?.inert,
    'handle.writePath.installed': handle?.writePath?.installed,
    'handle.writePath.disabled': handle?.writePath?.disabled,
    'handle.writePath.missing': handle?.writePath?.missing,
    'report.phase': report?.phase,
    'report.writePath.disabled': report?.writePath?.disabled,
    'report.writePath.installed': report?.writePath?.installed,
    'report.hook.installed': report?.hook?.installed,
    'report.configSource': report?.configSource,
    mountedIntent,
  };
}

const DEFAULT_CFG = { governance: { hook: { enabled: true } } }; // 缺省：无 writePathGuard 键
const ON_CFG = { governance: { hook: { enabled: true, writePathGuard: { enabled: true } } } }; // 对照：显式开

const checks = [];
let exitCode = 0;

try {
  // 档 A：缺省配置（本批交付的默认部署形态）
  const recA = recording();
  const a = observe('default(缺省关)', DEFAULT_CFG, recA.logger);
  checks.push({ id: 'AC-WC-14①', desc: '缺省配置 report.phase=disabled', got: a['report.phase'], want: 'disabled', ok: a['report.phase'] === 'disabled' });
  checks.push({ id: 'AC-WC-14②', desc: '缺省配置 report.writePath.disabled=true（有意关闭，不是故障）', got: a['report.writePath.disabled'], want: true, ok: a['report.writePath.disabled'] === true });
  checks.push({ id: 'AC-WC-14③', desc: '缺省配置三监听一个不挂', got: a.mountedIntent, want: [], ok: Array.isArray(a.mountedIntent) && a.mountedIntent.length === 0 });
  // 「hook 照装」的判据**不是** `handle.installed` —— `wiring.js:414/417` 明定
  //   `installed = writePathInstalled`（关闭态必 false，禁谎报），故此处改判「非 inert + phase=disabled」：
  //   `inert` 是装配拒绝态、`phase` 判序 inert → disabled → ok → partial，能落 disabled 即证明治理面已装。
  checks.push({
    id: 'AC-WC-14④',
    desc: '缺省配置 writePath.installed=false 且 installed 同值（关闭态禁谎报）+ inert=false（关闭≠拒绝装配）',
    got: `wp=${a['handle.writePath.installed']} installed=${a['handle.installed']} inert=${a['handle.inert']}`,
    want: 'wp=false installed=false inert=false',
    ok: a['handle.writePath.installed'] === false && a['handle.installed'] === false && a['handle.inert'] === false,
  });
  checks.push({ id: 'AC-WC-14⑤', desc: '缺省配置零 warn（关闭不是半装配）', got: recA.warns, want: [], ok: recA.warns.length === 0 });
  checks.push({ id: 'AC-WC-14⑥', desc: '缺省配置留一条 info（如实告知关闭）', got: recA.infos.length >= 1, want: true, ok: recA.infos.length >= 1 });

  // 档 B：显式打开（对照组 —— 证「disabled」不是恒真）
  const b = observe('explicit-on(显式开)', ON_CFG, quiet);
  checks.push({ id: 'CTL-1', desc: '对照：显式开 ⇒ 三监听真挂上', got: b.mountedIntent, want: INTENT_EVENTS, ok: Array.isArray(b.mountedIntent) && b.mountedIntent.length === INTENT_EVENTS.length });
  checks.push({ id: 'CTL-2', desc: '对照：显式开 ⇒ handle.writePath.installed=true 且 disabled=false', got: `${b['handle.writePath.installed']}/${b['handle.writePath.disabled']}`, want: 'true/false', ok: b['handle.writePath.installed'] === true && b['handle.writePath.disabled'] === false });

  console.log(JSON.stringify({ schemaVersion: 1, probe: 'writegate-assembly', readings: { defaultCfg: a, explicitOn: b }, checks }, null, 2));
  const failed = checks.filter((c) => !c.ok);
  exitCode = failed.length === 0 ? 0 : 1;
  console.log(failed.length === 0 ? 'PROBE: GREEN（全部判据通过）' : 'PROBE: RED（' + failed.map((c) => c.id).join(',') + '）');
} catch (e) {
  console.error('PROBE: UNMEASURABLE ' + String(e?.stack ?? e));
  exitCode = 2;
} finally {
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch { /* 清理失败不影响判据 */ }
}

process.exit(exitCode);
