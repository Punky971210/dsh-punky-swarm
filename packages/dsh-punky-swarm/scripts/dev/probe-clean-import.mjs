#!/usr/bin/env node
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

// ─────────────────────────────────────────────────────────────────────────────
// scripts/dev/probe-clean-import.mjs —— 判据 B 的**空环境 import 探针**
//   （批 `punky-provider-facade` · lane `e3-guard`）
//
// 判据源：`plan/00-provider-facade.md` **AC-4**（判据 B）——
//   「`node_modules` 空、无回退钩子时 `import('./lib/index.js')` **exit 0**，
//     `typeof apply === 'function'`，且 stderr **零** `ERR_MODULE_NOT_FOUND`」。
//
// 为什么做成「父进程 → 子进程」两层（而不是自己直接 import 一遍）：
//   本探针**天然**会在两种污染环境下被调用，而这两种污染都只对**子进程**可控：
//     ① `node --test` 收集执行时，`test/helpers/host-dep-fallback.mjs` 已被 `--import` 预载
//        ⇒ 宿主包会被**解析钩子**兜到 vendor 闭包上，「干净环境」根本不存在（假绿）；
//     ② `scripts/dev/test-chain.mjs` 的 evidence-guard 段把同一份 preload 经 `NODE_OPTIONS` 注入。
//   父进程只做两件事：**洗环境**（删 `PSWARM_*` / `NODE_OPTIONS` / `NODE_PATH` / `NODE_TEST_CONTEXT`）
//   与**不带任何 `--import`** 起子进程；真正的 import 全在子进程里做 ⇒ 「无钩子」是**结构保证**，不是自述。
//
// 子进程侧的**前提自检**（前提不成立就不许判绿，也不许判红）：
//   · `PSWARM_*` 键数 = 0（父洗过；也防「人工直调 `--child` 时带着污染环境」）；
//   · `NODE_OPTIONS` / `NODE_PATH` 缺席，且 `process.execArgv` 里零 `--import`
//     （CLI 钩子不残留在 argv 里）；`NODE_TEST_CONTEXT` 缺席（否则子进程会被当测试子进程，污染 stdout）；
//   · 宿主两包**确实解析不到**（`createRequire(...).resolve()` 全 miss）——
//     这是「本机 `node_modules` 空」的机核形态；若本机装了宿主包 ⇒ 前提不成立 ⇒ exit **2**（未测量）。
//   反向自证：宿主**不可解析**而 `lib/index.js` 照样 import 成功 ⇒ 成功不可能是宿主/回退钩子贡献的。
//
// 探针断言面（判据 B 的可机核部分，全部**真跑**）：
//   ① `lib/index.js` import 成功，且 `typeof apply === 'function'`；
//   ② 至少 3 个工具模块 import 成功（`core` / `task-tools` / `wave-plan-tools`），各自关键导出在场；
//   ③ 门面未绑定态**必抛** `code === 'HOST_SDK_UNBOUND'`（禁静默降级成空对象/默认实现 —— plan C-5）；
//   ④ 子进程 stderr **零** `ERR_MODULE_NOT_FOUND`（AC-4 原文）。
//
// 用法（两条都独立可重跑；已接进 `test/provider-facade-guard.test.js` ⇒ 随 `npm test` 的 tests 段自动跑）：
//   node scripts/dev/probe-clean-import.mjs            # 默认：人读汇总 + 末行 JSON 读数
//   node scripts/dev/probe-clean-import.mjs --json     # 只打末行 JSON 读数（脚本消费）
//   node scripts/dev/probe-clean-import.mjs --child    # 子模式（父派生；人工直调亦可，会自检环境）
//   node scripts/dev/probe-clean-import.mjs -h         # 用法
// 退出码（承本仓三值口径，见 `scripts/evidence-guard.mjs` / `scripts/dev/link-host-deps.mjs`）：
//   0 = 空环境前提**成立** 且 上述 ①–④ 全过
//   1 = 判红：import 失败 / 关键导出缺席 / stderr 出现 `ERR_MODULE_NOT_FOUND`（真回归：静态加载面又长回宿主包）
//   2 = **未测量**：前提不成立（宿主包本机可解析、或环境带 `PSWARM_*` / `NODE_OPTIONS` / `--import` 钩子）
//       —— 禁把 2 折算成 0（前提不成立的「通过」毫无信息量），也禁折算成 1（那是环境问题，不是代码坏了）。
//
// 纪律：本件零写入（不落盘、不改仓、不写真实主目录 —— 0w），只读 `lib/**` 与 `package.json` 位置。
// ─────────────────────────────────────────────────────────────────────────────

import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TAG = '[probe-clean-import]';
const SELF = fileURLToPath(import.meta.url);
/** 包根：本文件位于 `<包根>/scripts/dev/` ⇒ 上溯两级（**禁**依赖 `process.cwd()`）。 */
const PKG_ROOT = path.resolve(path.dirname(SELF), '..', '..');

/** 0 = 通过 / 1 = 判红（跑过且坏）/ 2 = 未测量（前提不成立）。 */
const EXIT_OK = 0;
const EXIT_RED = 1;
const EXIT_UNMEASURED = 2;

/** 探针目标：引擎入口 + 3 个工具模块（判据 B 的「至少 3 个工具模块」）。`symbols` 为必要导出（函数型）。 */
const TARGETS = Object.freeze([
  { rel: 'lib/index.js', kind: 'engine-entry', symbols: ['apply'] },
  { rel: 'lib/tools/core.js', kind: 'tool-module', symbols: ['createCoreTools'] },
  { rel: 'lib/tools/task-tools.js', kind: 'tool-module', symbols: ['buildTaskTools'] },
  { rel: 'lib/tools/wave-plan-tools.js', kind: 'tool-module', symbols: ['buildWavePlanTools'] },
]);

/** 门面（唯一允许承载宿主 specifier 的文件；子进程从它读 specifier 真源，**不另立第二份包名表**）。 */
const FACADE_REL = 'lib/provider-dsh/host-sdk.js';
/** 未绑定拒码（业务侧按 `code` 判）。 */
const HOST_SDK_UNBOUND = 'HOST_SDK_UNBOUND';

/** 需要从子进程环境里**删掉**的键（前缀 / 精确名两类）；含义见文件头「前提自检」。 */
const ENV_DROP_PREFIXES = Object.freeze(['PSWARM_']);
const ENV_DROP_EXACT = Object.freeze(['NODE_OPTIONS', 'NODE_PATH', 'NODE_TEST_CONTEXT', 'NODE_UNIQUE_ID']);

const absOf = (rel) => path.join(PKG_ROOT, rel);

// ─────────────────────────────────────────────────────────────────────────────
// 父模式：洗环境 + 起干净子进程 + 汇总
// ─────────────────────────────────────────────────────────────────────────────

/** 干净子进程环境：删 `PSWARM_*` / `NODE_OPTIONS` / `NODE_PATH` / 测试子进程标记，其余原样保留。 */
function scrubbedEnv() {
  const env = { ...process.env };
  const dropped = [];
  for (const key of Object.keys(env)) {
    const drop = ENV_DROP_EXACT.includes(key) || ENV_DROP_PREFIXES.some((prefix) => key.startsWith(prefix));
    if (drop) {
      delete env[key];
      dropped.push(key);
    }
  }
  return { env, dropped };
}

/** 从子进程 stdout 里取最后一条 `[probe-clean-import] readout: {…}` 读数。 */
function readoutOf(stdout) {
  const marker = TAG + ' readout: ';
  const lines = String(stdout ?? '').split(/\r?\n/).filter((line) => line.startsWith(marker));
  if (lines.length === 0) return null;
  try {
    return JSON.parse(lines[lines.length - 1].slice(marker.length));
  } catch {
    return null;
  }
}

function runParent({ jsonOnly }) {
  const { env, dropped } = scrubbedEnv();
  // 子进程 argv **只**有本文件 + `--child`：零 `--import`、零 `--test`、零其它钩子入口。
  const childArgs = [SELF, '--child'];
  const child = spawnSync(process.execPath, childArgs, {
    cwd: PKG_ROOT,
    env,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  const readout = readoutOf(child.stdout);
  const childStderr = String(child.stderr ?? '');
  const summary = {
    mode: 'parent',
    childArgv: childArgs.map((arg) => (arg === SELF ? '<self>' : arg)),
    droppedEnvKeys: dropped,
    childStatus: child.status,
    childSpawnError: child.error ? String(child.error.message ?? child.error) : null,
    readout,
    stderrMissingModule: (childStderr.match(/ERR_MODULE_NOT_FOUND/g) ?? []).length,
  };

  const childOk = child.status === EXIT_OK;
  const premiseClean = childOk && readout !== null && readout.premiseClean === true;
  let code;
  if (!childOk) {
    // 子进程非零：它自己已按 1/2 语义分好档 ⇒ 原样承继（spawn 失败按「未测量」处置）。
    code = child.status === EXIT_RED || child.status === EXIT_UNMEASURED ? child.status : EXIT_UNMEASURED;
  } else if (!premiseClean) {
    code = EXIT_UNMEASURED;
  } else if (summary.stderrMissingModule > 0) {
    // AC-4 原文：stderr **零** `ERR_MODULE_NOT_FOUND`。子进程「import 成功但 stderr 在喊找不到包」
    //   只可能是某条兜底路径被吞掉 ⇒ 一律按判红处置（不因 exit 0 放过）。
    code = EXIT_RED;
  } else {
    code = readout.ok === true ? EXIT_OK : EXIT_RED;
  }

  if (jsonOnly) {
    process.stdout.write(TAG + ' readout: ' + JSON.stringify(summary) + '\n');
    return code;
  }

  process.stdout.write(TAG + ' mode=parent child=node ' + childArgs.slice(1).join(' ')
    + ' droppedEnv=' + JSON.stringify(dropped) + '\n');
  if (readout) {
    process.stdout.write(TAG + ' premiseClean=' + String(readout.premiseClean)
      + ' hostResolvable=' + String(readout.premise?.hostResolvable) + '\n');
    for (const row of readout.imports ?? []) {
      process.stdout.write(TAG + '   ' + (row.ok ? 'import OK ' : 'import FAIL ') + row.rel
        + (row.ok ? '  exports=' + JSON.stringify(row.symbols) : '  ' + String(row.error)) + '\n');
    }
    if (readout.facade) {
      process.stdout.write(TAG + '   facade unbound=' + String(readout.facade.unbound) + '\n');
    }
    for (const reason of readout.reasons ?? []) process.stdout.write(TAG + '   reason: ' + reason + '\n');
  } else {
    process.stdout.write(TAG + '   (子进程未产出读数)\n');
  }
  if (childStderr.trim().length > 0) {
    process.stdout.write(TAG + '   child stderr:\n' + childStderr.split(/\r?\n/).map((l) => '     ' + l).join('\n') + '\n');
  }
  process.stdout.write(TAG + ' readout: ' + JSON.stringify(summary) + '\n');
  process.stdout.write(TAG + ' exit=' + code + ' '
    + (code === EXIT_OK ? '(空环境 import OK：引擎入口 + 3 个工具模块；前提成立)'
      : code === EXIT_RED ? '(判红：静态加载面回归宿主包 / 关键导出缺席)'
        : '(未测量：前提不成立 —— 宿主包可解析或环境带钩子/PSWARM_*)') + '\n');
  return code;
}

// ─────────────────────────────────────────────────────────────────────────────
// 子模式：前提自检 + 真 import（本进程即「干净环境」）
// ─────────────────────────────────────────────────────────────────────────────

/** 前提自检：环境是否真的干净（任一不满足 ⇒ 未测量）。 */
function premiseOf() {
  const reasons = [];
  const pswarmKeys = Object.keys(process.env).filter((key) => ENV_DROP_PREFIXES.some((prefix) => key.startsWith(prefix)));
  if (pswarmKeys.length > 0) reasons.push('env-leak:' + JSON.stringify(pswarmKeys));
  for (const key of ENV_DROP_EXACT) {
    if (typeof process.env[key] === 'string' && process.env[key].length > 0) reasons.push('env-leak:' + key);
  }
  const importHooks = process.execArgv.filter((arg) => arg === '--import' || arg.startsWith('--import='));
  if (importHooks.length > 0) reasons.push('hook-in-exec-argv:' + JSON.stringify(importHooks));

  // 宿主包**确实解析不到**（本机 node_modules 空）——用门面自己的 specifier 真源，不立第二份包名表。
  const requireFromRoot = createRequire(pathToFileURL(path.join(PKG_ROOT, '__probe_anchor__.js')));
  const host = [];
  for (const spec of HOST_SPECIFIERS_CACHE ?? []) {
    try {
      host.push({ spec, resolved: requireFromRoot.resolve(spec) });
    } catch (error) {
      host.push({ spec, resolved: null, code: String(error?.code ?? error?.message ?? error) });
    }
  }
  const hostResolvable = host.some((row) => row.resolved !== null);
  if (hostResolvable) reasons.push('host-resolvable:' + JSON.stringify(host.filter((row) => row.resolved !== null)));
  return {
    premiseClean: reasons.length === 0,
    reasons,
    pswarmKeys,
    nodeOptions: process.env.NODE_OPTIONS ?? null,
    nodePath: process.env.NODE_PATH ?? null,
    execArgv: [...process.execArgv],
    hostResolvable,
    host,
  };
}

/** 宿主 specifier 真源（取自门面导出；门面 import 失败则留空并把原因交给 import 行）。 */
let HOST_SPECIFIERS_CACHE = null;

async function runChild({ jsonOnly }) {
  const imports = [];
  const reasons = [];

  // ① 先取 specifier 真源（门面是**唯一**允许承载宿主包名的文件）。
  let facade = null;
  try {
    facade = await import(pathToFileURL(absOf(FACADE_REL)).href);
    HOST_SPECIFIERS_CACHE = [...(facade.HOST_SDK_SPECIFIERS ?? [])];
  } catch (error) {
    reasons.push('facade-import-failed:' + String(error?.code ?? error?.message ?? error));
  }
  HOST_SPECIFIERS_CACHE = HOST_SPECIFIERS_CACHE ?? [];

  const premise = premiseOf();
  for (const reason of premise.reasons) reasons.push(reason);

  // ② 判据 B 的正身：引擎入口 + 3 个工具模块，空环境下逐个 import。
  for (const target of TARGETS) {
    const row = { rel: target.rel, kind: target.kind, ok: false, symbols: [], error: null };
    try {
      const ns = await import(pathToFileURL(absOf(target.rel)).href);
      row.symbols = target.symbols.filter((name) => name in ns);
      const missing = target.symbols.filter((name) => typeof ns[name] !== 'function');
      if (missing.length > 0) row.error = 'missing-function-export:' + JSON.stringify(missing);
      else row.ok = true;
    } catch (error) {
      row.error = String(error?.code ?? '') + ' ' + String(error?.message ?? error);
    }
    if (!row.ok) reasons.push('import-failed:' + target.rel);
    imports.push(row);
  }

  // ③ 未绑定态 fail-fast：门面**必抛** `HOST_SDK_UNBOUND`（禁静默降级 —— plan C-5）。
  //   判据口径只落在 `hostSdk()`（AC-5：未绑定态**必抛**且 `err.code === 'HOST_SDK_UNBOUND'`）。
  //   `loadHostSdk()` 的 reject code 只作**读数**（同步快路径失败后异步兜底抛的是底层
  //   `ERR_MODULE_NOT_FOUND`，与 AC-5 不是同一条判据）⇒ 记录但不据此判红，避免把实现细节当契约。
  const facadeRow = { unbound: false, bound: false, loadRejectCode: null, error: null };
  if (facade && premise.premiseClean) {
    try {
      const bound = await facade.loadHostSdk();
      facadeRow.bound = true;
      facadeRow.error = 'unexpected-bind:' + String(bound?.defineTool ? 'defineTool' : 'unknown');
      reasons.push('facade-bound-in-clean-env');
    } catch (error) {
      facadeRow.loadRejectCode = String(error?.code ?? '');
    }
    if (!facadeRow.bound) {
      try {
        facade.hostSdk();
        facadeRow.error = 'hostSdk-returned-without-binding';
        reasons.push('facade-silent-degrade');
      } catch (inner) {
        facadeRow.unbound = String(inner?.code ?? '') === HOST_SDK_UNBOUND;
        if (!facadeRow.unbound) {
          facadeRow.error = 'unexpected-code:' + String(inner?.code ?? '');
          reasons.push('facade-unbound-code-mismatch');
        }
      }
    }
  } else if (facade && !premise.premiseClean) {
    facadeRow.error = 'skipped:premise-not-clean';
  }

  const redReasons = reasons.filter((reason) => reason.startsWith('import-failed:')
    || reason.startsWith('missing-function-export:')
    || reason === 'facade-silent-degrade'
    || reason === 'facade-unbound-code-mismatch'
    || reason.startsWith('facade-import-failed:'));
  const premiseReasons = reasons.filter((reason) => !redReasons.includes(reason));

  const readout = {
    ok: redReasons.length === 0,
    premiseClean: premise.premiseClean,
    premise,
    imports,
    facade: facadeRow,
    redReasons,
    premiseReasons,
    reasons,
  };

  if (jsonOnly) {
    process.stdout.write(TAG + ' readout: ' + JSON.stringify(readout) + '\n');
  } else {
    for (const row of imports) {
      process.stdout.write(TAG + ' ' + (row.ok ? 'import OK ' : 'import FAIL ') + row.rel + '\n');
    }
    process.stdout.write(TAG + ' premiseClean=' + String(premise.premiseClean) + '\n');
    process.stdout.write(TAG + ' readout: ' + JSON.stringify(readout) + '\n');
  }

  if (premiseReasons.length > 0) return EXIT_UNMEASURED;
  return redReasons.length > 0 ? EXIT_RED : EXIT_OK;
}

// ─────────────────────────────────────────────────────────────────────────────
// 入口
// ─────────────────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
if (argv.includes('-h') || argv.includes('--help')) {
  process.stdout.write([
    '用法: node scripts/dev/probe-clean-import.mjs [--json] [--child]',
    '  (无参)   父模式：洗环境起干净子进程，人读汇总 + 末行 JSON 读数',
    '  --json   只打末行 JSON 读数',
    '  --child  子模式：本进程即干净环境，真做 import（父派生；人工直调会自检环境）',
    '退出码: 0 通过 / 1 判红（真回归）/ 2 未测量（前提不成立：宿主可解析或环境带钩子）',
  ].join('\n') + '\n');
  process.exit(EXIT_OK);
}

const options = { jsonOnly: argv.includes('--json') };
const code = argv.includes('--child') ? await runChild(options) : runParent(options);
process.exit(code);
