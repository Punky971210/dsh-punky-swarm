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

// lib/tools/selfcheck.js —— 宿主内自检工具 `suite_selfcheck`（批 `punky-engine-pure-spec` · F-1 · plan §S-6）
//
// 为什么是**工具**而不是 CLI（plan §S-6 形态裁决）：进程外 CLI 永远拿不到宿主注册表与真实绑定态，
//   只能验证「装上了」，验证不了「注册面完整 / schema 能编译 / 唤醒通路在」。本工具在宿主进程内跑，
//   Leader / 审计可直接调用取读数。
//
// 四类检查项（各自可核、各自带读数，checks **恰 4 条**）：
//   ① binding        宿主 SDK 已绑 + 绑定坐标（peerDependencies 声明的宿主包 → 解析路径 / 版本）
//   ② registry       工具注册面完整（期望 = 本引擎产出的 spec 名集；present / absent / errored）
//   ③ schema-compile spec 的 DSL 能被宿主编译、且宿主 `validateArgs` 有牙（正/反两向 + 编译后 required 回显）
//   ④ wake-path      唤醒通路存在（只查存在性，**不真发消息**）
//
// 非零退出码约定（plan §S-6.4）——**工具层唯一产品面**，宿主机内**禁** `process.exit`（那会杀掉宿主）：
//   `exitCode = fail>0 ? 1 : ((unmeasurable+skipped)>0 ? 2 : 0)`；`ok = exitCode===0`。
//   `0` 是**唯一**可写「宿主内自检通过」的读数；`2` = 未测量（**不等于** pass）。
//
// 禁伪造绿（plan §S-6.3 三条硬规矩）：
//   1. 任何检查抛异常 ⇒ 该 check `status='fail'`，detail 带 `err.code ?? err.message`；**禁** catch 后标 skipped。
//   2. `skipped` 只有一种合法来源：调用方显式 `sample:[]` 主动缩减；且 skipped>0 ⇒ exitCode 至少 2。
//   3. `unmeasurable` 不等于 pass：抬 exitCode 到 2、`ok=false`。
//
// 写域边界（plan §S-6.5 / C-2 / C-3）：本文件是 F-1 的**独占新文件**，只读宿主、只读引擎面：
//   · 不写任何状态、不注册任何东西、不跑任何工具的 `execute`（`adapt` 只编译、不执行）。
//   · 不 import `provider-dsh/**`：新增强制依赖会打破 `test/deps-direction.test.js` 的棘轮
//     （白名单只许减不许增，plan C-3）⇒ 宿主适配面经 `tools/host-binding.js#hostAdapter` 取（既有单点），
//     宿主包名从**引擎自己的 `package.json#peerDependencies`** 运行时读取（不写字面量，plan C-2）。
//   · 不在构造期碰 ctx：工厂只产 spec，全部探测发生在 `execute`（与 R-3「无宿主可构造」一致）。

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { toolSpec } from './spec.js';
import { TEXT_OUTPUT } from './shared.js';
import { hostAdapter } from './host-binding.js';
import { RESIDENT_TOOL_NAMES } from '../engine/suite.js';
import { HOST_PROVIDED_TOOLS, CONDITIONAL_REGISTRATION } from '../governance/host-tools.js';
import { engineVersion } from '../aip/tool-descriptor.js';

// ── 常量面（全部单一来源，禁第二份名单）────────────────────────────────────────────

/** 四类检查项的**声明序**（`checks` 必须恰这 4 条，顺序固定）。 */
const CHECK_IDS = Object.freeze(['binding', 'registry', 'schema-compile', 'wake-path']);

/** 合法状态闭集（plan §S-6.2：`pass` / `fail` / `unmeasurable` / `skipped`；缺省之外的读数一律判 fail）。 */
const CHECK_STATUSES = Object.freeze(['pass', 'fail', 'unmeasurable', 'skipped']);

/**
 * 缺省抽样（plan §M-1/M-5/M-6/M-7/M-8 逐条点名的样本）：
 *   `lane_dispatch`（M-1：编译后 required = ['batchId','lane']）、`batch_status`（M-5：limit 正/反两向）、
 *   `assign_check`（M-6）、`member_set_status`（M-7）、`batch_control`（M-8：enum 闭集由宿主拒）。
 */
const DEFAULT_SAMPLE = Object.freeze(['lane_dispatch', 'batch_status', 'assign_check', 'member_set_status', 'batch_control']);

/** 唤醒通路的三件存在性探针（**只查存在，不发消息**；名字取 `lib/governance/host-tools.js` 的同一族）。 */
const WAKE_PATH_TOOLS = Object.freeze(['subagent', 'list_agents', 'send_message']);

/** 引擎包自身（读 `peerDependencies` 作宿主 specifier 来源，不写字面量）。 */
const REQUIRE_FROM_HERE = createRequire(import.meta.url);

/** 编译探针 spec（**不注册、不执行**）：只用来证明「宿主 `defineTool` 真的可调用」。 */
const ADAPT_PROBE_SPEC = Object.freeze({
  name: 'suite_selfcheck_probe',
  description: '宿主 defineTool 可调性探针（不注册、不执行，仅编译）',
  parameters: {},
  output: { schema: { type: 'object', additionalProperties: true }, render: () => [] },
  execute: () => ({}),
});

// ── 小工具 ───────────────────────────────────────────────────────────────────

/** 错误短码（业务侧按 code 判，禁按 message 全文判；同 host-sdk.js 口径）。 */
function codeOf(error) {
  if (error === null || error === undefined) return 'unknown-error';
  return String(error.code ?? error.message ?? error);
}

/**
 * 宿主服务取值（直取 → `ctx.get(name)` 两段式）。
 *
 * 为什么不复用 `provider-dsh/tools-http.js#serviceOf`：`lib/**` 新增对 `provider-dsh/**` 的静态 import
 *   会打破 deps-direction 棘轮（plan C-3 净增 ≤ 1 且须是同一个文件）。本文件只**只读**两个服务
 *   （`tools` / `subagents`），就地两段式取值的成本低于一条新增依赖边
 *   （同形实现见 `lib/guard/write-path-guard.js`）。
 */
function serviceOf(ctx, name) {
  try {
    const direct = ctx?.[name];
    if (direct !== undefined && direct !== null) return direct;
  } catch { /* ctx 属性求值抛错 ⇒ 走 ctx.get 面 */ }
  try {
    return typeof ctx?.get === 'function' ? (ctx.get(name) ?? null) : null;
  } catch { return null; }
}

/** 引擎包 `package.json`（相对路径读取，**没有**宿主包名字面量）。 */
function enginePackage() {
  try {
    return REQUIRE_FROM_HERE('../../package.json');
  } catch { return null; }
}

/** 宿主 specifier 集：取 `peerDependencies` 的键（宿主契约的诚实声明面；plan §S-7「保留不动」）。 */
function hostSpecifiers() {
  const peers = enginePackage()?.peerDependencies;
  if (!peers || typeof peers !== 'object') return [];
  return Object.keys(peers);
}

/** 从已解析的入口文件向上找最近的 `package.json`（读版本 / 包名；纯诊断面，失败不抛）。 */
function nearestPackageJsonOf(entryPath) {
  let dir = dirname(entryPath);
  for (let hop = 0; hop < 8; hop += 1) {
    const candidate = join(dir, 'package.json');
    try {
      const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* 该层没有可读 package.json ⇒ 继续上跳 */ }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * 宿主坐标（binding 读数的取源）。
 *
 * `packages[]` 每项 = 一个 **peerDependencies 声明**的宿主包：解析路径 + 版本 + 该模块的能力位。
 * `toolsPkg` = 其中**真的导出 `defineTool` 函数**的那一个（按能力识别，不按包名猜）⇒ `hostPath`/`hostVersion`。
 *
 * `load` 只在**已绑定**时调用：那时宿主模块必然已在进程内装载，`require` 命中缓存实例（零第二次求值副作用）。
 */
function hostCoordinates({ load }) {
  const specifiers = hostSpecifiers();
  const packages = [];
  let toolsPkg = null;
  let loggerKind = null;
  for (const specifier of specifiers) {
    const record = {
      specifier, path: null, name: null, version: null,
      defineTool: false, logger: null, error: null,
    };
    try {
      record.path = REQUIRE_FROM_HERE.resolve(specifier);
    } catch (e) {
      record.error = 'resolve:' + codeOf(e);
    }
    const pkgJson = record.path ? nearestPackageJsonOf(record.path) : null;
    if (pkgJson) {
      record.name = typeof pkgJson.name === 'string' ? pkgJson.name : null;
      record.version = typeof pkgJson.version === 'string' ? pkgJson.version : null;
    }
    if (record.path && load) {
      try {
        const mod = REQUIRE_FROM_HERE(specifier);
        record.defineTool = typeof mod?.defineTool === 'function';
        if (mod?.Logger) {
          record.logger = typeof mod.Logger.format === 'function' ? 'function' : 'object';
        }
      } catch (e) {
        record.error = (record.error ? record.error + '|' : '') + 'require:' + codeOf(e);
      }
    }
    packages.push(record);
    if (toolsPkg === null && record.defineTool) toolsPkg = record;
    if (loggerKind === null && record.logger !== null) loggerKind = record.logger;
  }
  return { specifiers, packages, toolsPkg, loggerKind };
}

/**
 * 注册表探针（**只读**）：优先 `tools.view(scope)`（能区分「已注册但被 restrict 掉」与「根本没注册」），
 * 否则回落 `tools.get(name, scope)` 逐名查询。
 *
 * 两个 scope 一起看（caller + global）：引擎的常驻 7 件注册在 global 层、治理面注册在 preset 行 scope 层，
 * 只看一层会把另一层读成「缺席」⇒ 假红。本检查判的是「**注册面完整**」，故取并集。
 */
function registryProbe(ctx, exec) {
  const tools = serviceOf(ctx, 'tools');
  if (!tools) return { available: false, reason: 'ctx.tools 端口不可用', method: null, has: () => false };
  const scopes = [exec?.agent, undefined];
  if (typeof tools.view === 'function') {
    const known = new Set();
    const errors = [];
    for (const scope of scopes) {
      try {
        const view = tools.view(scope);
        for (const name of (view?.knownNames ?? [])) known.add(name);
        for (const name of ((view?.visible ?? new Map()).keys())) known.add(name);
      } catch (e) { errors.push(codeOf(e)); }
    }
    if (errors.length === scopes.length) {
      return { available: false, reason: 'tools.view 两次查询全抛：' + errors.join('|'), method: 'view', has: () => false };
    }
    return { available: true, reason: null, method: 'view', errors, has: (name) => known.has(name) };
  }
  if (typeof tools.get === 'function') {
    return {
      available: true, reason: null, method: 'get', errors: [],
      has(name) {
        for (const scope of scopes) {
          try { if (tools.get(name, scope) != null) return true; } catch { /* 该 scope 查询抛错 ⇒ 试下一个 */ }
        }
        return false;
      },
    };
  }
  return { available: false, reason: 'ctx.tools 无 view/get 查询面', method: null, has: () => false };
}

// ── 抽样实参构造（只读作者面 DSL，不做任何 DSL→JSON Schema 编译；plan C-1/AC-9）──────────────

/** 按作者面 DSL 造一个「类型上合法」的样本值（enum 取首项；object 递归补必填子键）。 */
function sampleValueOf(property, depth = 0) {
  if (!property || typeof property !== 'object' || depth > 3) return 'probe';
  if (Array.isArray(property.enum) && property.enum.length > 0) return property.enum[0];
  if (Object.prototype.hasOwnProperty.call(property, 'const')) return property.const;
  switch (property.type) {
    case 'string': return 'probe';
    case 'number': case 'integer': return 1;
    case 'boolean': return true;
    case 'array': return [];
    case 'object': return minimalArgsOf(property.properties, depth + 1);
    case 'json': return {};
    case 'null': return null;
    default: return 'probe';   // `oneOf` 等未覆盖形态：值可能不合规，读数会如实报违例（不藏）
  }
}

/** 只填**作者面必填槽**（`properties[k].required === true`）的最小实参。 */
function minimalArgsOf(parameters, depth = 0) {
  const out = {};
  if (!parameters || typeof parameters !== 'object' || depth > 3) return out;
  for (const [key, property] of Object.entries(parameters)) {
    if (!property || property.required !== true) continue;
    out[key] = sampleValueOf(property, depth);
  }
  return out;
}

/** 作者面必填键序（`properties[k].required === true`）。 */
function requiredKeysOf(parameters) {
  if (!parameters || typeof parameters !== 'object') return [];
  return Object.entries(parameters).filter(([, p]) => p && p.required === true).map(([k]) => k);
}

/** 反向对照①：抽掉一个必填键（无必填 ⇒ null，判该样本的反向对照不可构造）。 */
function missingProbeOf(legalArgs, parameters) {
  const keys = requiredKeysOf(parameters);
  if (keys.length === 0) return null;
  const dropped = { ...legalArgs };
  delete dropped[keys[0]];
  return { args: dropped, dropped: keys[0] };
}

/**
 * 反向对照②：把一个键的值造错类型（**优先 `limit`** —— plan M-5 点名的样本读数）。
 * 无可用键 ⇒ null。
 */
function mismatchProbeOf(legalArgs, parameters) {
  if (!parameters || typeof parameters !== 'object') return null;
  const entries = Object.entries(parameters).filter(([, p]) => p && typeof p === 'object');
  const pick = entries.find(([k]) => k === 'limit') ?? entries[0];
  if (!pick) return null;
  const [key, property] = pick;
  if (Array.isArray(property.enum) && property.enum.length > 0) {
    const allowed = new Set(property.enum.map((v) => JSON.stringify(v)));
    let bad = '__not_in_enum__';
    for (let i = 0; i < 8 && allowed.has(JSON.stringify(bad)); i += 1) bad = bad + '_';
    return { args: { ...legalArgs, [key]: bad }, key, bad };
  }
  let bad;
  switch (property.type) {
    case 'integer': bad = 1.5; break;            // 小数必须被 integer 拒（M-5 的原样本）
    case 'number': bad = 'not-a-number'; break;
    case 'boolean': bad = 'not-a-boolean'; break;
    case 'array': bad = 'not-an-array'; break;
    case 'object': bad = 'not-an-object'; break;
    default: bad = 12345;                        // string / json / 未声明 ⇒ 用数字撞类型
  }
  return { args: { ...legalArgs, [key]: bad }, key, bad };
}

// ── 四类检查项 ───────────────────────────────────────────────────────────────

/**
 * ① binding：宿主 SDK 已绑 + 绑定坐标可点名 + `defineTool` **真的**可调用（编译探针）。
 *
 * 为什么是异步：`hostAdapter().adapt()` 内部走「先发起绑定、再取值」；绑定的快路径是同步 `require(esm)`，
 *   回退路径是变量形态 `import()`（异步）⇒ 只在回退路径上、首次 `adapt` 之后的一个 tick 才能读到已绑定态。
 *   ⇒ 探针失败后**等一个 tick 再重试一次**（不无限重试：真无宿主就必须落 `fail`，禁静默等待）。
 */
async function checkBinding() {
  let face = hostAdapter();
  let defineToolKind = 'unknown';
  let adaptProbe = null;
  const attemptAdapt = () => {
    try {
      const definition = face.adapt(ADAPT_PROBE_SPEC);
      const compiled = Boolean(definition) && typeof definition === 'object';
      defineToolKind = compiled ? 'function' : 'malformed';
      adaptProbe = compiled ? 'compiled' : 'returned-non-object';
      return true;
    } catch (e) {
      defineToolKind = 'threw';
      adaptProbe = codeOf(e);
      return false;
    }
  };
  let adaptOk = attemptAdapt();
  let bound = face.bound() === true;
  if (!adaptOk && adaptProbe === 'HOST_SDK_UNBOUND') {
    // 绑定可能正在异步回退路径上落定：给一个 tick 后只重试一次（真无宿主 ⇒ 落 fail，不无限等待）
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    face = hostAdapter();
    adaptOk = attemptAdapt();
    bound = face.bound() === true;
  }
  // `adapt` 成功即证明宿主在位（编译探针就是「宿主 defineTool 被真调用」）⇒ 绑定态取并集，避免
  //   「已能编译却自报未绑」的自相矛盾读数；反向不成立（bound 不回填 adaptOk）。
  bound = bound || adaptOk;
  const coordinates = hostCoordinates({ load: bound });

  const readout = {
    bound,
    specifiers: coordinates.specifiers,
    defineToolKind,
    loggerKind: coordinates.loggerKind,
    hostPath: coordinates.toolsPkg?.path ?? null,
    hostVersion: coordinates.toolsPkg?.version ?? null,
    hostName: coordinates.toolsPkg?.name ?? null,
    adaptProbe,
    hostPackages: coordinates.packages,
    readoutSource: 'package.json#peerDependencies + 模块能力探针（不复制宿主包名字面量，plan C-2）',
  };
  const status = (bound && defineToolKind === 'function') ? 'pass' : 'fail';
  const detail = status === 'pass'
    ? '宿主已绑且 defineTool 可编译（' + (readout.hostName ?? 'host') + '@' + (readout.hostVersion ?? 'unknown') + '）'
    : (bound
      ? '宿主已绑但 defineTool 编译探针失败：' + String(adaptProbe)
      : '宿主 SDK 未绑定（HOST_SDK_UNBOUND）⇒ 引擎产不出可执行工具');
  return { status, readout, detail };
}

/** ② registry：期望 = 本引擎产出的 spec 名集；present / absent / errored 三面。 */
function checkRegistry(probe, expectedNames) {
  if (!probe.available) {
    return {
      status: 'unmeasurable',
      readout: { available: false, reason: probe.reason, expected: expectedNames.length, method: probe.method },
      detail: '注册表端口不可用 ⇒ 未测量（不判绿）',
    };
  }
  const legitimateAbsent = new Set([
    ...RESIDENT_TOOL_NAMES,
    ...HOST_PROVIDED_TOOLS,
    ...CONDITIONAL_REGISTRATION,
  ]);
  const present = [];
  const absent = [];
  for (const name of expectedNames) {
    if (probe.has(name)) present.push(name);
    else absent.push(name);
  }
  const unexpectedAbsent = absent.filter((n) => !legitimateAbsent.has(n));
  const errored = Array.isArray(probe.errors) && probe.errors.length > 0 ? [...probe.errors] : [];
  const status = errored.length > 0 ? 'unmeasurable' : (unexpectedAbsent.length > 0 ? 'fail' : 'pass');
  const readout = {
    expected: expectedNames.length,
    present,
    absent,
    errored,
    unexpectedAbsent,
    legitimateAbsent: [...legitimateAbsent],
    method: probe.method,
    counts: { expected: expectedNames.length, present: present.length, absent: absent.length, errored: errored.length },
  };
  const detail = status === 'pass'
    ? '注册面完整：' + present.length + '/' + expectedNames.length + ' 件在册'
      + (absent.length > 0 ? '（合法缺席 ' + absent.length + ' 件：' + absent.join(',') + '）' : '')
    : (status === 'unmeasurable'
      ? '注册表查询抛错 ⇒ 未测量：' + errored.join('|')
      : '注册面缺件（非法缺席）：' + unexpectedAbsent.join(','));
  return { status, readout, detail };
}

/** ③ schema-compile：宿主 `validateArgs` 正/反两向 + 编译后 `required` 回显（**不跑 execute**）。 */
async function checkSchemaCompile({ face, specNames, specs, sample, probeArgs }) {
  const selected = Array.isArray(sample) ? sample : [...DEFAULT_SAMPLE];
  if (selected.length === 0) {
    return {
      status: 'skipped',
      readout: { sample: [], reason: 'sample:[]', knownSpecs: specNames.length },
      detail: '调用方显式 sample:[] ⇒ 主动缩减（skipped ⇒ exitCode≥2，不算绿）',
    };
  }
  const byName = new Map();
  for (const spec of specs) byName.set(spec.name, spec);
  const items = [];
  let unmeasurable = false;
  for (const name of selected) {
    const item = { name, violationsEmpty: null, violationsMissing: null, violationsTypeMismatch: null, compiledRequired: null, outputSchemaCompiled: false, reverseControl: 'none', status: 'fail', detail: '' };
    const spec = byName.get(name);
    if (!spec) {
      item.detail = '样本不在 spec 名集内（sample-not-found）⇒ 判 fail（不静默跳过）';
      items.push(item);
      continue;
    }
    try {
      const legal = { ...minimalArgsOf(spec.parameters), ...(probeArgs && typeof probeArgs === 'object' ? probeArgs : {}) };
      const legalViolations = face.validate(spec, legal);
      if (legalViolations === null) {
        unmeasurable = true;
        item.status = 'unmeasurable';
        item.detail = '宿主未导出 validateArgs ⇒ 未测量';
        items.push(item);
        continue;
      }
      item.violationsEmpty = legalViolations;
      const missing = missingProbeOf(legal, spec.parameters);
      if (missing) item.violationsMissing = face.validate(spec, missing.args);
      const mismatch = mismatchProbeOf(legal, spec.parameters);
      if (mismatch) item.violationsTypeMismatch = face.validate(spec, mismatch.args);
      // 编译（不执行）：parameters 与 output.schema 一起被宿主编译 ⇒ 两处可编译性一次取到
      const compiled = face.adapt(spec);
      item.outputSchemaCompiled = Boolean(compiled && compiled.output && compiled.output.schema);
      const compiledRequired = compiled?.parameters?.required;
      item.compiledRequired = Array.isArray(compiledRequired) ? [...compiledRequired] : [];
      const reverseOk = (Array.isArray(item.violationsMissing) && item.violationsMissing.length > 0)
        || (Array.isArray(item.violationsTypeMismatch) && item.violationsTypeMismatch.length > 0);
      item.reverseControl = (Array.isArray(item.violationsMissing) && item.violationsMissing.length > 0)
        ? 'missing-required'
        : ((Array.isArray(item.violationsTypeMismatch) && item.violationsTypeMismatch.length > 0) ? 'type-mismatch' : 'none');
      const legalOk = Array.isArray(item.violationsEmpty) && item.violationsEmpty.length === 0;
      item.status = (legalOk && reverseOk) ? 'pass' : 'fail';
      item.detail = item.status === 'pass'
        ? '合法实参零违例；反向对照命中（' + item.reverseControl + '）；编译后 required=' + JSON.stringify(item.compiledRequired)
        : (!legalOk
          ? '合法实参仍有违例：' + JSON.stringify(item.violationsEmpty)
          : '反向对照未命中（防恒真失败：抽键/错型都没被拒）');
    } catch (e) {
      item.status = 'fail';
      item.detail = '编译/校验抛异常：' + codeOf(e);
    }
    items.push(item);
  }
  const failed = items.filter((i) => i.status === 'fail');
  const status = failed.length > 0 ? 'fail' : (unmeasurable || items.some((i) => i.status === 'unmeasurable') ? 'unmeasurable' : 'pass');
  const readout = {
    sample: selected,
    probeArgs: probeArgs ?? null,
    validator: 'host.validateArgs',
    items,
    outputSchemaCompiledAll: items.every((i) => i.outputSchemaCompiled === true),
    counts: {
      sample: selected.length,
      pass: items.filter((i) => i.status === 'pass').length,
      fail: failed.length,
      unmeasurable: items.filter((i) => i.status === 'unmeasurable').length,
    },
  };
  const detail = status === 'pass'
    ? '抽样 ' + selected.length + ' 件：合法零违例 + 反向对照全命中 + 宿主编译成功'
    : (status === 'unmeasurable'
      ? '宿主未导出 validateArgs ⇒ 未测量（不判绿）'
      : '抽样失败：' + failed.map((i) => i.name + '(' + i.detail + ')').join('; '));
  return { status, readout, detail };
}

/** ④ wake-path：唤醒通路**存在性**（不真发消息）。 */
function checkWakePath(ctx, probe) {
  const subagents = Boolean(serviceOf(ctx, 'subagents'));
  if (!probe.available) {
    return {
      status: 'unmeasurable',
      readout: { subagents, present: [], absent: [...WAKE_PATH_TOOLS], reason: probe.reason },
      detail: '注册表端口不可用 ⇒ 唤醒面无法核对（未测量）',
    };
  }
  const present = WAKE_PATH_TOOLS.filter((n) => probe.has(n));
  const absent = WAKE_PATH_TOOLS.filter((n) => !probe.has(n));
  // 宿主整层未启用（服务不在 + 三件全缺席）⇒ 未测量，不是红：没有该层的宿主属合法形态。
  if (!subagents && absent.length === WAKE_PATH_TOOLS.length) {
    return {
      status: 'unmeasurable',
      readout: { subagents, present, absent, note: 'ctx.subagents 不在且三件全缺席 ⇒ 宿主未启用该层' },
      detail: '宿主未启用派发/席位层 ⇒ 未测量（不判绿，也不判红）',
    };
  }
  const requiredPresent = ['list_agents', 'send_message'].every((n) => present.includes(n));
  const status = (subagents && requiredPresent) ? 'pass' : 'fail';
  const readout = {
    subagents,
    present,
    absent,
    requiredPresent: { list_agents: present.includes('list_agents'), send_message: present.includes('send_message') },
    note: '仅存在性检查，未发送任何消息',
  };
  const detail = status === 'pass'
    ? 'ctx.subagents 在位，list_agents / send_message 均在注册表（未发消息）'
    : (subagents
      ? 'ctx.subagents 在位但唤醒件缺席：' + absent.join(',')
      : 'ctx.subagents 不在（派发面不可用）');
  return { status, readout, detail };
}

// ── 组合与退出码 ─────────────────────────────────────────────────────────────

/**
 * 逐项跑检查并**强制**读数非空（空读数 ⇒ 该 check 判 fail，plan §S-6.2）。
 *
 * 三条不可退让的形态：
 *   · 抛异常 ⇒ `status='fail'` + detail 带 `err.code ?? err.message`（禁 skipped）；
 *   · `checks` 恰 4 条、顺序固定 `CHECK_IDS`；
 *   · 缺读数（null / 空对象）⇒ fail（禁拿空读数当绿）。
 *
 * @param {object} args 已解析的入参（`sample` / `probeArgs`）
 * @param {object} exec 宿主执行上下文（只用来取调用方 agent scope）
 * @returns {Promise<{exitCode:number, ok:boolean, checks:object[], summary:string}>}
 */
async function runChecks(args, exec) {
  const face = hostAdapter();
  const specs = Array.isArray(args.specs) ? args.specs.filter((s) => s && typeof s.name === 'string') : [];
  const specNames = specs.map((s) => s.name);
  const probe = registryProbe(args.ctx, exec);

  const runners = {
    binding: () => checkBinding(),
    registry: () => checkRegistry(probe, specNames),
    'schema-compile': () => checkSchemaCompile({ face, specNames, specs, sample: args.sample, probeArgs: args.probeArgs }),
    'wake-path': () => checkWakePath(args.ctx, probe),
  };

  const checks = [];
  for (const id of CHECK_IDS) {
    let entry;
    try {
      entry = await runners[id]();
    } catch (e) {
      entry = { status: 'fail', readout: { error: codeOf(e) }, detail: '检查抛异常：' + codeOf(e) };
    }
    const readout = entry?.readout;
    const readoutEmpty = readout === null || readout === undefined
      || (typeof readout === 'object' && Object.keys(readout).length === 0);
    if (readoutEmpty) {
      checks.push({ id, status: 'fail', readout: { missing: true }, detail: '缺读数 ⇒ 判 fail（禁拿空读数当绿）' });
      continue;
    }
    if (!CHECK_STATUSES.includes(entry.status)) {
      checks.push({ id, status: 'fail', readout, detail: '非法 status=' + String(entry.status) + ' ⇒ 判 fail' });
      continue;
    }
    checks.push({ id, status: entry.status, readout, detail: entry.detail ?? '' });
  }

  const fail = checks.filter((c) => c.status === 'fail').length;
  const unmeasurable = checks.filter((c) => c.status === 'unmeasurable').length;
  const skipped = checks.filter((c) => c.status === 'skipped').length;
  const exitCode = fail > 0 ? 1 : ((unmeasurable + skipped) > 0 ? 2 : 0);
  return {
    exitCode,
    ok: exitCode === 0,
    checks,
    summary: checks.map((c) => c.id + '=' + c.status).join(' '),
  };
}

// ── 工具定义 ─────────────────────────────────────────────────────────────────

/**
 * 构造 `suite_selfcheck` 这一件纯 spec（R-1：工具文件只产 spec，编译/校验归宿主）。
 *
 * @param {{ctx?: object, deps?: object, specs?: (() => object[])}} options
 *   `ctx` = 装配上下文（**只在 execute 期读**，构造期不碰）；`specs` = 惰性取「本引擎产出的 spec 全集」
 *   （注册面期望面；由 `register.js` 传入 `() => tools`，故本件也能看到自己）。
 * @returns {object} 纯 spec（宿主 `defineTool` 的入参形态）
 */
export function buildSuiteSelfcheck(options = {}) {
  const { ctx = null, specs = () => [] } = options;

  return toolSpec({
    name: 'suite_selfcheck',
    description: '宿主内自检（工具面四类事实）：binding（宿主 SDK 绑定 + 坐标）/ registry（注册面完整）/ '
      + 'schema-compile（DSL 能被宿主编译 + validateArgs 有牙，不跑 execute）/ wake-path（subagent 唤醒面存在性，不发消息）。'
      + '返回机读 JSON：checks 恰 4 条、每条带 readout；exitCode 约定 0=全 pass（唯一可写「宿主内自检通过」的读数）、'
      + '1=有 fail、2=有 unmeasurable 或 skipped（未测量 ≠ 绿）。反向对照可用 sample:["batch_status"], probeArgs:{limit:1.5} 触发。',
    parameters: {
      sample: {
        type: 'array',
        items: { type: 'string' },
        description: 'schema-compile 的抽样工具名（缺省 = lane_dispatch/batch_status/assign_check/member_set_status/batch_control）；'
          + '传 [] 表示主动缩减 ⇒ 该 check=skipped 且 exitCode≥2。名字不在 spec 名集内 ⇒ 判 fail（不静默跳过）',
      },
      probeArgs: {
        type: 'json',
        description: '并入 schema-compile 合法实参的追加键（反向对照用，如 {limit: 1.5} ⇒ 期望非空违例）；缺省不加',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          exitCode: { type: 'integer', required: true },
          engineVersion: { type: 'string' },
          generatedAt: { type: 'string', required: true },
          specCount: { type: 'integer', required: true },
          checks: { type: 'array', required: true, items: { type: 'object', additionalProperties: true } },
          summary: { type: 'string', required: true },
          counts: { type: 'object', additionalProperties: true },
          notes: { type: 'array', items: { type: 'string' } },
        },
      },
      render: (_args, value) => TEXT_OUTPUT('suite_selfcheck exitCode=' + value.exitCode
        + (value.ok ? ' (宿主内自检通过)' : ' (未通过)')
        + '｜' + value.summary
        + '｜specs=' + value.specCount
        + '｜' + (value.notes ?? []).join(' / ')),
    },
    async execute(args, exec) {
      // 惰性取 spec 全集（构造期拿不到：本件自己也在那个数组里）
      let specList = [];
      try {
        specList = typeof specs === 'function' ? (specs() ?? []) : [];
      } catch { specList = []; }
      const outcome = await runChecks({
        ctx,
        specs: specList,
        sample: args?.sample,
        probeArgs: args?.probeArgs,
      }, exec);
      const counts = {
        pass: outcome.checks.filter((c) => c.status === 'pass').length,
        fail: outcome.checks.filter((c) => c.status === 'fail').length,
        unmeasurable: outcome.checks.filter((c) => c.status === 'unmeasurable').length,
        skipped: outcome.checks.filter((c) => c.status === 'skipped').length,
      };
      return {
        ok: outcome.ok,
        exitCode: outcome.exitCode,
        engineVersion: engineVersion(),
        generatedAt: new Date().toISOString(),
        specCount: specList.length,
        checks: outcome.checks,
        summary: outcome.summary,
        counts,
        notes: [
          'exitCode 三值口径：0=四类全 pass 且无 unmeasurable/skipped；1=至少一条 fail；2=未测量（≠ 绿）',
          'schema-compile 的 output-schema 面只覆盖「宿主编译成功」；工具真实返回值满足自身 output.schema 的一致性未覆盖（followup，plan M-9 注①）',
          'wake-path 只做存在性检查，未发送任何消息',
        ],
      };
    },
  });
}
