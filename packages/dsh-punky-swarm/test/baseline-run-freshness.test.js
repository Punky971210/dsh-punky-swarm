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

// 批次 `punky-run-baseline` · lane `e2-guard`（收口：`e3-decide`）：**新运行基线（run-baseline v1）守卫用例**。
//
// 规格 = `plan/00-run-baseline.md`（本文件的判据逐条引其 §六 B-1..B-8 / §验收标准 AC-1..AC-9）。
//
// 为什么需要它（问题陈述，全部来自规格 §问题）：
//   旧基线（`baselines/test-baseline.json`）数的是**源码词法调用点**（`countSource` 数 `test(` / `assert.`），
//   而门禁要看的是**运行器读数**（用例数 / 结局分布 / 失败名集）—— 两套数之间没有任何换算等式（坑① P-1）。
//   旧基线还不带坐标，于是「基线过期」与「代码退化」在结构上不可区分（坑② P-2），
//   且判定是三个单向下界，变好没有出口、过期也没有出口（坑③ P-3）。
//   旧基线最终按用户裁决 Q-B 全废删除，10 条旧守卫挂在 `known-red.json` 里等重冻 —— 就是本批要清掉的那 10 条。
//
// 本文件锁三件事：
//   ① **基线缺席 ⇒ 显式 RED 带指引**（`assert.fail`；**禁用 skip 语义**、禁用「缺则放行」）。
//      理由见规格 §问题 P-4：同一个「基线缺席」曾被 CLI 读成 2（未测量）、被测试读成 1（判红），
//      两处口径打架正是坑③的机制来源。新形态只准有一个口：**该用例红**，语义由它携带的 `exitCode=2` 表达。
//   ② **判定是**一个纯函数（`decideBaselineExitCode`，零 fs / 零 IO）—— 但**实现不在本文件**：
//      它在 `scripts/dev/baseline-decide.mjs`，本文件与采集器（`--check`）都只 import（audit `GAP-A1-02`）。
//      B-3/B-5/B-7 用夹具驱动，且 B-3 把**同一集夹具**同时打给纯函数面与 `--check` CLI 面。
//   ③ **不写数量断言**：全部断言是「集合相等 / 字段相等 / 期望 exitCode 相等」。
//      量值只出现在夹具里 —— 数量断言会造出假绿 / 假红并锚定实现（仓内既有纪律）。
//
// 观测面分工（**必须显式**，避免把「测不到」写成「测过了」）：
//   本文件跑在 `npm test` 内部，**不能实跑全量套件**（会成为自递归）。因此 `observed` 只收
//   **进程内可读**的三项：`engineVersion` / `registrySha256` / 登记名集。`track1.cases|pass|fail`
//   这类需要跑完整套件才有的读数**不在**守卫里观测 —— 它们由采集器（e1）在采集时冻结，
//   守卫只核基线文件**内部**的自洽等式与名集（`track1.failNames` ↔ `redRegistry.ids`），
//   这是「名集不计数」口径在守卫侧能落到真实树上的那一半。
//   `B-4` 显式断言「不可测量项必须被显式列出」，就是这条分工的机检形态。
//
// 自检/审计用的路径覆盖（不是常规入口）：`PSWARM_RUN_BASELINE_PATH=<path>` 可把「读哪份基线」
//   指向别的文件（缺省 = 本仓 `baselines/run-baseline.json`）。用途只有一个：在不触碰 `baselines/**`
//   （单写方 = Leader）的前提下，实测「良态绿 / 篡改红 / 复原绿」双向对照。`B-6` 的目录计数恒取**仓内**
//   `baselines/`，不受该变量影响 —— 否则这个变量就成了绕开单写者判据的后门。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// 名集匹配（prefix-boundary）与登记指纹**必须**import 同一实现点，禁在本文件重写：
//   两侧各写一份就会漂出两个「都合法」的指纹，随即产生第二套量纲（规格 §二 单一实现点 / R-3）。
import { registrySha256, validateRegistry, evaluateTap } from '../scripts/dev/test-chain.mjs';
import { engineVersion } from '../lib/aip/tool-descriptor.js';
// 判定与形态校验的**唯一实现点**（audit `GAP-A1-02` 的处置）：本文件原来自己实现了一份
//   `decideBaselineExitCode`，与采集器（`--check` 面）那份已分歧三处 ——
//   ① 一侧缺坐标 ⇒ 2（`COORD_UNMEASURED`）、另一侧跳过（判不出 2）；
//   ② 不可测量通道不同名（`unmeasurable[].level` 对象 vs `unmeasured[]` 字符串）；
//   ③ 等式校验面不同（一侧校两侧、一侧只校一侧）。
// 现在两侧都只 import `scripts/dev/baseline-decide.mjs`，**禁**在本文件重写判定 / 字段表 /
//   坐标键集 —— 两份实现会漂出「CLI 判 2、门禁判 0」这类两套都合法的静默错判。
import {
  NULLABLE_COORD_KEYS,
  decideBaselineExitCode,
  validateBaselineEvidence,
  validateBaselineShape,
} from '../scripts/dev/baseline-decide.mjs';
// 轨一码来源分类器（批 `punky-followup-pool-20261128` · lane `e2-f3` 的 F-3）：
//   它是 `--check` 打印「轨一码来源=CHAIN/DEGRADED/REUSED」的唯一依据，**必须** import 同一实现点。
//   `baseline-capture.mjs` 顶层有 `import.meta.url` 守卫（只有作为 CLI 直接执行才跑 `main()`），
//   故 import 本件不产生副作用。
import { trackOneSourceOf } from '../scripts/dev/baseline-capture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const BASELINE_DIR_REL = 'baselines';
const BASELINE_FILE_NAME = 'run-baseline.json';
const BASELINE_REL = path.join(BASELINE_DIR_REL, BASELINE_FILE_NAME);
const KNOWN_RED_REL = path.join('scripts', 'dev', 'known-red.json');
const SCANNED_DIRS = Object.freeze(['scripts', 'lib', 'test']);
const SCAN_EXTS = Object.freeze(['.js', '.mjs', '.cjs', '.ts']);

const EXIT_GREEN = 0;
const EXIT_RED = 1;
const EXIT_UNMEASURED = 2;

const KINDS = 'run-baseline';
const CHECK_ORDER = Object.freeze(['binding', 'registry', 'schema-compile', 'wake-path']);

/** 基线缺席的统一可归因消息（点名缺哪个文件 + 谁该重冻 + 禁 skip）。 */
const BASELINE_ABSENT_HINT =
  '新运行基线缺席（' + BASELINE_REL + '）：本批（punky-run-baseline）的新形态只认这一个文件，'
  + '旧基线 `baselines/test-baseline.json` 已按用户裁决 Q-B 全废删除、**不复活**（规格 C-6）。'
  + '落盘方**只有一个**：Leader 审阅采集器的 candidate JSON 后 `write` 落盘（`baselines/**` 单写方 = Leader，'
  + '规格 C-1）；采集器只准把 JSON 打到 stdout 或非 `baselines` 路径。'
  + '→ 修复出口：请 Leader 重冻基线（`meta.reason` 写事由）。**禁 skip、禁「缺则放行」**：'
  + '基线缺席一律显式 RED（规格 §问题 P-4）。';

/** 基线过期（坐标不符）的统一消息 —— **禁**表述为「代码退化」。 */
const BASELINE_STALE_HINT =
  '这是**基线过期**（坐标不符），不是代码退化 ⇒ 请 Leader 重冻基线。'
  + '禁把本读数表述成「代码退化」：那会把人引去改代码，正是旧形态坑③的死路（规格 §问题 P-3 / P-4）。';

/** 缺字段 / 形态不符的统一消息。 */
const REFREEZE_HINT =
  '修复出口：请 Leader 按规格 §字段表重冻/补全基线（`baselines/**` 单写方 = Leader）。'
  + '禁 skip、禁静默填默认值：字段缺失与「取到 null」在 JSON 里不可区分，填空默认值会把 P-4 的口径打架换个形态重演。';

// ---------------------------------------------------------------------------
// §字段表 / 坐标键集 —— **都不在本文件**
// ---------------------------------------------------------------------------
// 实现体在 `scripts/dev/baseline-decide.mjs`（`FIELD_TABLE` / `validateBaselineShape` /
//   `validateBaselineEvidence` / `COORD_KEYS` / `NULLABLE_COORD_KEYS` / `decideBaselineExitCode`）。
// 本文件原来自己维护了一份 `TYPE_CHECK` + `REQUIRED_KEYS` + `COORD_KEYS` 表：两份表会各自漂移，
//   于是「守卫认的形态」与「采集器拼出来 / `--check` 判的形态」可能同时成立却互不相容
//   （audit `GAP-A1-02` / `GAP-A1-11`）。现在统一 import —— 本文件的职责只剩**读盘与断言**。


/**
 * 旧词法量纲的键名（规格 B-8）。**带引号**搜索 —— 不带引号时 `lines` 会命中 `"baselines"` 这个值，
 * 那会把「文件名里带 lines」误报成「旧量纲被抄回来」，属假红。
 */
const FORBIDDEN_OLD_KEYS = Object.freeze([
  'asserts',
  'tautologies',
  'blankLines',
  'lines',
  'metricSemantics',
  'totals',
  'durMs',
]);

// ---------------------------------------------------------------------------
// 纯函数面的**适配层**：形态校验与判定都不在本文件（见上「§字段表 / 坐标键集」）
// ---------------------------------------------------------------------------

/**
 * 基线形态问题清单（AC-1 + AC-4 的形态面）—— 投影自单一实现点 `validateBaselineShape`，
 * 外加**准入面** `validateBaselineEvidence`：`evidence.reverseControl` 的 `expectExitCode` /
 *   `observedExitCode` 必须是整数。§字段表 30 行把该段标为「不参与常态比对」，故判定序不因它缺席判 2；
 *   但落盘基线必须证明「这道门有牙」，这条准入由本文件的 B-1 单独核（audit `GAP-A1-03` 的准入面）。
 * @param {object} baseline 已解析的基线对象
 * @returns {{code: string, detail: string}[]} 问题清单（空 = 通过）
 */
function collectShapeIssues(baseline) {
  const problems = [...validateBaselineShape(baseline).problems, ...validateBaselineEvidence(baseline)];
  return problems.map((detail) => ({ code: 'BASELINE_UNREADABLE', detail }));
}

// 判定入口：`decisionFor()` 见下「夹具」段（它只是 `decideBaselineExitCode` 的取名壳，
//   实现在 `scripts/dev/baseline-decide.mjs` —— 判定序、坐标可空面、`unmeasurable[].level` 语义
//   与等式校验面都在那一处，本文件**禁**重写）。


// ---------------------------------------------------------------------------
// 用例壳（fs 只在这一层出现）
// ---------------------------------------------------------------------------

/** 基线绝对路径（缺省 = 仓内真基线；`PSWARM_RUN_BASELINE_PATH` 仅用于自检/审计的落点覆盖）。 */
function resolveBaselineAbs() {
  const override = String(process.env.PSWARM_RUN_BASELINE_PATH ?? '').trim();
  return override.length > 0 ? path.resolve(override) : path.join(ROOT, BASELINE_REL);
}

/** 读基线正文：缺席 ⇒ `null`；在场 ⇒ 原始文本（交给纯函数 parse，保证「不可解析」也走同一条判定链）。 */
function readBaselineRaw() {
  const abs = resolveBaselineAbs();
  if (!fs.existsSync(abs)) return { abs, raw: null };
  return { abs, raw: fs.readFileSync(abs, 'utf8') };
}

/** 断言基线在场（缺席即显式 RED，**禁 skip**）。 */
function assertBaselinePresent(caller) {
  const abs = resolveBaselineAbs();
  if (!fs.existsSync(abs)) assert.fail(caller + '：' + BASELINE_ABSENT_HINT + '（缺：' + abs + '）');
  return abs;
}

/** 读登记集（缺 / 坏即显式 RED —— 登记集不可读时「新增红」判据失去对照面，不能默认空集放行）。 */
function readRegistryIds() {
  const abs = path.join(ROOT, KNOWN_RED_REL);
  assert.ok(fs.existsSync(abs), '登记集不可读：' + KNOWN_RED_REL + ' 缺席 ⇒ 名集对照面丢失（禁静默当空集）');
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (error) {
    assert.fail('登记集不可解析：' + KNOWN_RED_REL + '（' + String(error?.message ?? error) + '）');
  }
  const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
  return entries.map((entry) => String(entry?.id ?? '')).filter((id) => id.length > 0);
}

/** 进程内**可测**观测面（见文件头「观测面分工」）。 */
function observeInProcess() {
  const ids = readRegistryIds();
  return {
    coord: {
      engineVersion: engineVersion(),
      registrySha256: registrySha256(ids),
    },
    registeredIds: ids,
    // `track1` 的量值需要实跑全量套件 ⇒ 守卫进程内不可测；**不**在这里伪造，交给夹具（B-3/B-5/B-7）。
    // 不可测量通道 = `unmeasurable[]`（对象数组，与 §字段表 29 行同形）：本轮进程内**没有**阻断性未测量项，
    //   故给空数组。`coord` 的其余五项**故意缺席**（= 本轮未观测），判定序 3 因此不比对它们 ——
    //   「键不在场」与「观测到 null」是两种处置，这里走的是前者（见 baseline-decide.mjs 头 ①）。
    unmeasurable: [],
  };
}

/** 夹具基线（量值只出现在夹具里，不进断言 —— 规格 C-9）。 */
function makeFixtureBaseline(overrides = {}) {
  const ids = overrides.ids ?? ['fx-1'];
  const failNames = overrides.failNames ?? ids.map((id) => id + ' 夹具失败名');
  const pass = overrides.pass ?? 8;
  const skipped = overrides.skipped ?? 1;
  const todo = overrides.todo ?? 0;
  const base = {
    schemaVersion: 1,
    kind: KINDS,
    meta: {
      generatedAt: '2026-01-01T00:00:00.000Z',
      generator: 'scripts/dev/run-baseline-collect.mjs',
      reason: '夹具（非真基线，仅供纯函数面驱动）',
    },
    track1: {
      files: 3,
      cases: pass + failNames.length + skipped + todo,
      pass,
      fail: failNames.length,
      skipped,
      todo,
      exitCode: 0,
      failNames,
    },
    track2: {
      exitCode: 0,
      ok: true,
      checks: CHECK_ORDER.map((id) => ({ id, status: 'pass' })),
      specCount: 30,
      summary: 'binding=pass registry=pass schema-compile=pass wake-path=pass',
    },
    coord: {
      engineVersion: '0.0.0-fixture',
      registrySha256: registrySha256(ids),
      casesBase: pass + failNames.length + skipped + todo,
      hostKernel: 'fixture-kernel',
      hostSpecCount: 30,
      hostHostVersion: '0.0.0-fixture',
      hostScopeVersion: null,
    },
    coordSource: {
      engineVersion: 'package.json#version via engineVersion()',
      registrySha256: 'sha256(known-red.json#entries[].id)',
      casesBase: 'track1.cases',
      hostKernel: 'runtime.json#desktopVersion',
      hostSpecCount: 'track2.specCount',
      hostHostVersion: 'checks[binding].readout.hostVersion',
    },
    redRegistry: { ids: ids.slice(), count: ids.length },
    unmeasurable: [{ track: 'host', field: 'hostScopeVersion', reason: '夹具：引擎侧无机读面 ⇒ 只记 null + 原因' }],
    evidence: {
      reverseControl: {
        args: { sample: ['batch_status'], probeArgs: { limit: 1.5 } },
        call: 'suite_selfcheck',
        expectExitCode: 1,
        observedExitCode: 1,
      },
    },
  };
  const merged = { ...base, ...overrides };
  if (overrides.track1) merged.track1 = { ...base.track1, ...overrides.track1 };
  if (overrides.track2) merged.track2 = { ...base.track2, ...overrides.track2 };
  if (overrides.coord) merged.coord = { ...base.coord, ...overrides.coord };
  if (overrides.redRegistry) merged.redRegistry = { ...base.redRegistry, ...overrides.redRegistry };
  delete merged.ids;
  delete merged.failNames;
  delete merged.pass;
  delete merged.skipped;
  delete merged.todo;
  return merged;
}

/**
 * 夹具的观测面：**同形且同值**（坐标七项逐项镜像 + 轨读数镜像）。
 *
 * 为什么镜像**全套**坐标：判定序 3 对「observed.coord 里没有该键」（= 本轮未观测）与
 *   「观测到 null」（= 该项取不到）是两种处置。夹具若只给两项，坐标面就只剩两项被真正比对，
 *   于是 `COORD_UNMEASURED` 分支在夹具里**不可达** —— audit `GAP-A1-02` 的分歧 ① 正是这个死角。
 *   `hostScopeVersion` 两侧都是 `null`：可空项 ⇒ 记 `COORD_UNAVAILABLE`（不阻断），不判 2。
 */
function makeFixtureObserved(baseline, overrides = {}) {
  const ids = baseline.redRegistry.ids;
  return {
    coord: {
      ...baseline.coord,
      registrySha256: registrySha256(ids),
    },
    track1: { ...baseline.track1 },
    track2: { ...baseline.track2 },
    unmeasurable: [],
    ...overrides,
  };
}

function decisionFor(baseline, observed) {
  return decideBaselineExitCode({ baseline, observed });
}

// ---------------------------------------------------------------------------
// B-1 在场与形态
// ---------------------------------------------------------------------------

test('B-1 在场与形态：基线文件在场，schemaVersion/kind 正确，§字段表 30 个必填键逐个在场且类型正确', () => {
  const abs = assertBaselinePresent('B-1 在场与形态');
  const raw = fs.readFileSync(abs, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    assert.fail('B-1：基线正文不可解析（' + abs + '）：' + String(error?.message ?? error));
  }
  // 用**同一个**形态校验函数（纯函数面）判 —— 不在用例里重写一遍键表，否则两处会各自漂移。
  const issues = collectShapeIssues(parsed);
  assert.deepEqual(
    issues.map((issue) => issue.detail),
    [],
    'B-1：基线形态不符（每条都点名缺哪个键 / 类型差在哪）',
  );
  assert.equal(parsed.schemaVersion, 1, 'B-1：schemaVersion 必须 === 1');
  assert.equal(parsed.kind, KINDS, 'B-1：kind 必须 === "' + KINDS + '"');
  assert.ok(Array.isArray(parsed.unmeasurable), 'B-1：unmeasurable[] 必须是数组（空数组 = 全部可测）');
});

// ---------------------------------------------------------------------------
// B-2 坐标一致（进程内可测的两项 + 登记名集）
// ---------------------------------------------------------------------------

test('B-2 坐标一致：engineVersion / registrySha256 与实测相等，登记名集与基线冻结名集相等（不等 ⇒ 基线过期，禁表述为代码退化）', () => {
  const abs = assertBaselinePresent('B-2 坐标一致');
  const baseline = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const observed = observeInProcess();

  for (const key of ['engineVersion', 'registrySha256']) {
    const baselineValue = baseline.coord[key];
    // `null` = 该坐标无机读面（规格 C-7）：跳过比对不是「相符」，它必须同时被 `unmeasurable[]` 显式列出（B-4 核）。
    if (baselineValue === null) continue;
    assert.equal(
      observed.coord[key],
      baselineValue,
      'B-2：coord.' + key + ' 与实测不符（基线=' + JSON.stringify(baselineValue) + ' 实测=' + JSON.stringify(observed.coord[key]) + '）。'
        + BASELINE_STALE_HINT,
    );
  }

  // 名集（**不看条数**）：基线冻结的登记名集必须与当前 `known-red.json` 的名集逐字相等。
  // 条数相等但名字换了是「量纲悄悄换人」，比条数不等更隐蔽 —— 所以这条断言取集合相等。
  const baselineIds = baseline.redRegistry.ids.slice().sort();
  const observedIds = observed.registeredIds.slice().sort();
  assert.deepEqual(
    observedIds,
    baselineIds,
    'B-2：登记名集与基线冻结名集不符（基线=' + JSON.stringify(baselineIds) + ' 实测=' + JSON.stringify(observedIds) + '）。'
      + BASELINE_STALE_HINT,
  );
  assert.equal(baseline.redRegistry.count, baselineIds.length, 'B-2：redRegistry.count 必须 === ids.length（内部自洽）');

  // 真基线走一遍判定：坐标与名集都对，仍可能因 `track2.exitCode ≠ 0` 判 1（那是宿主面的事，不折算）。
  const decision = decisionFor(baseline, observed);
  assert.ok(
    decision.exitCode === EXIT_GREEN || decision.exitCode === EXIT_RED,
    'B-2：坐标相符时判定不得为 2（未测量）—— 实测 ' + decision.exitCode + '：' + decision.reasons.map((row) => row.detail).join(' / '),
  );
});

// ---------------------------------------------------------------------------
// B-3 分支判定（夹具驱动 · 纯函数面 + `--check` CLI 面，同一集 input）
// ---------------------------------------------------------------------------
//
// 存在理由（audit `GAP-A1-02`）：`--check` 的 **1 / 2** 分支原先**没有任何夹具覆盖** ——
//   B-3/B-5/B-7 全部只打守卫那份实现。判定收敛到 `scripts/dev/baseline-decide.mjs` 后，
//   同一集夹具必须**两条消费面各跑一遍**：纯函数面（守卫 import 的那份）与 CLI 面（`--check`），
//   逐条 input ⇒ 期望退出码 + 期望 reason 码。少任一侧，就可能出现「CLI 判 2、门禁判 0」的
//   静默错判没人发现 —— 这正是两份实现时代的事故形态。

/** 夹具渲染文本（轨二）：格式真源 = `lib/tools/selfcheck.js#buildSuiteSelfcheck` 的 `render`。 */
function makeFixtureTrack2Text(exitCode) {
  const verdictText = exitCode === 0 ? '(宿主内自检通过)' : '(未通过)';
  return 'suite_selfcheck exitCode=' + exitCode + ' ' + verdictText
    + '｜' + CHECK_ORDER.map((id) => id + '=pass').join(' ')
    + '｜specs=30';
}

/** `--check` CLI 面能取到的宿主外壳版本（夹造的唯一 `runtime.json#desktopVersion`）。 */
const CLI_KERNEL = '2.0.24-fixture-kernel';

/** `--check` 夹具基线（与 `makeFixtureBaseline` 同源同形；坐标换成 CLI 面真能取到的值）。 */
function makeCliBaseline() {
  const track1 = { files: 1, cases: 3, pass: 3, fail: 0, skipped: 0, todo: 0, exitCode: 0, failNames: [] };
  return {
    schemaVersion: 1,
    kind: KINDS,
    meta: {
      generatedAt: '2026-01-01T00:00:00.000Z',
      generator: 'scripts/dev/baseline-capture.mjs',
      reason: '夹具（`--check` CLI 面驱动，非真基线）',
    },
    track1: { ...track1 },
    track2: {
      exitCode: 0,
      ok: true,
      checks: CHECK_ORDER.map((id) => ({ id, status: 'pass' })),
      specCount: 30,
      summary: 'binding=pass registry=pass schema-compile=pass wake-path=pass',
    },
    coord: {
      engineVersion: engineVersion(),
      registrySha256: registrySha256([]),
      casesBase: track1.cases,
      hostKernel: CLI_KERNEL,
      hostSpecCount: 30,
      hostHostVersion: null,
      hostScopeVersion: null,
    },
    coordSource: {
      engineVersion: 'package.json#version via engineVersion()',
      registrySha256: 'sha256(known-red.json#entries[].id)',
      casesBase: 'track1.cases',
      hostKernel: 'dsh-runtimes/<runtime>/runtime.json#desktopVersion（夹具）',
      hostSpecCount: 'track2.specCount',
    },
    redRegistry: { ids: [], count: 0 },
    unmeasurable: [
      { track: 'track2', field: 'hostHostVersion', reason: '夹具：引擎侧无宿主包解析面 ⇒ 只记 null + 原因', level: 'advisory' },
      { track: 'track2', field: 'hostScopeVersion', reason: '夹具：引擎侧无机读面 ⇒ 只记 null + 原因', level: 'advisory' },
    ],
    evidence: {
      reverseControl: {
        args: { sample: ['batch_status'], probeArgs: { limit: 1.5 } },
        call: 'suite_selfcheck',
        expectExitCode: 1,
        observedExitCode: 1,
      },
    },
  };
}

/** 造一个只有唯一 runtime 的 dsh-home（`coord.hostKernel` 的唯一机读面）。 */
function makeCliDshHome(root) {
  const home = path.join(root, 'dsh-home');
  const runtimeDir = path.join(home, 'dsh-runtimes', 'dsh-primary-runtime');
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.writeFileSync(path.join(runtimeDir, 'runtime.json'), JSON.stringify({ desktopVersion: CLI_KERNEL }, null, 2), 'utf8');
  return home;
}

/**
 * 跑一次真实的 `node scripts/dev/baseline-capture.mjs --check …`（子进程，cwd = 仓根）。
 * 落点纪律（C-10 / 0w）：夹具一律落 OS 临时目录并自清，**禁**写真实主目录、禁往仓内落临时件。
 */
function runCheckCli(root, options = {}) {
  const baselinePath = path.join(root, 'baseline.json');
  const track1Path = path.join(root, 'track1.json');
  const track2Path = path.join(root, 'track2.txt');
  const registryPath = path.join(root, 'known-red.json');
  // 空登记集合法（P-6 / Q-2=A）⇒ 「任何红都是新增红」，于是 NEW_RED 分支可从夹具直接造出来。
  fs.writeFileSync(registryPath, JSON.stringify({ schemaVersion: 1, match: 'prefix-boundary', entries: [] }, null, 2), 'utf8');
  fs.writeFileSync(track1Path, JSON.stringify(options.track1, null, 2), 'utf8');
  fs.writeFileSync(track2Path, makeFixtureTrack2Text(options.track2ExitCode ?? 0), 'utf8');
  if (typeof options.baselineText === 'string') fs.writeFileSync(baselinePath, options.baselineText, 'utf8');
  const args = [
    path.join('scripts', 'dev', 'baseline-capture.mjs'),
    '--check',
    '--baseline=' + (options.omitBaseline === true ? path.join(root, 'no-such-baseline.json') : baselinePath),
    '--track1=' + track1Path,
    '--track2-text=' + track2Path,
    '--registry=' + registryPath,
    '--dsh-home=' + (options.dshHome ?? makeCliDshHome(root)),
  ];
  const result = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
  return { status: result.status, stdout: String(result.stdout ?? ''), stderr: String(result.stderr ?? '') };
}

test('B-3 分支判定（夹具）：八序逐条 input ⇒ 期望码（纯函数面 + `--check` CLI 面同一集）', () => {
  const clean = makeFixtureBaseline();
  const cleanObserved = makeFixtureObserved(clean);
  const newRedNames = ['fx-1 夹具失败名', 'fx-未登记 另一条失败'];
  const mismatchedNames = makeFixtureBaseline({
    failNames: ['fx-1 夹具失败名', 'fx-1 夹具失败名 之二'],
    track1: { fail: 1, cases: 10 },
  });
  const missingKey = JSON.parse(JSON.stringify(clean));
  delete missingKey.coord.hostKernel;

  const cases = [
    // 序 1 / 序 2
    { name: '基线缺失', baseline: null, observed: cleanObserved, expected: EXIT_UNMEASURED, code: 'BASELINE_ABSENT' },
    { name: '不可解析', baseline: '{ 这不是 JSON', observed: cleanObserved, expected: EXIT_UNMEASURED, code: 'BASELINE_UNREADABLE' },
    { name: 'schema 不认', baseline: { ...clean, schemaVersion: 2 }, observed: cleanObserved, expected: EXIT_UNMEASURED, code: 'BASELINE_UNREADABLE' },
    { name: '缺必填键', baseline: missingKey, observed: cleanObserved, expected: EXIT_UNMEASURED, code: 'BASELINE_UNREADABLE' },
    // 序 3：坐标（**先于**名集；可空项跳过不阻断）
    { name: '坐标不符', baseline: { ...clean, coord: { ...clean.coord, engineVersion: '0.0.0-别的坐标' } }, observed: cleanObserved, expected: EXIT_UNMEASURED, code: 'BASELINE_STALE' },
    { name: '非可空坐标缺侧', baseline: clean, observed: makeFixtureObserved(clean, { coord: { ...clean.coord, hostKernel: null } }), expected: EXIT_UNMEASURED, code: 'COORD_UNMEASURED' },
    { name: '可空坐标取不到（不阻断）', baseline: clean, observed: cleanObserved, expected: EXIT_GREEN, code: 'COORD_UNAVAILABLE' },
    // 序 4：未测量通道（`unmeasurable[].level`）与名集可归因
    {
      name: '阻断性未测量',
      baseline: clean,
      observed: makeFixtureObserved(clean, {
        unmeasurable: [{ track: 'track1', field: 'track1.cases', reason: '夹具：TAP 未产出', level: 'blocking' }],
      }),
      expected: EXIT_UNMEASURED,
      code: 'TRACK_UNMEASURED',
    },
    {
      name: 'advisory 未测量不阻断',
      baseline: clean,
      observed: makeFixtureObserved(clean, {
        unmeasurable: [{ track: 'track2', field: 'track2.checks[].readout', reason: '夹具：渲染面不含 readout', level: 'advisory' }],
      }),
      expected: EXIT_GREEN,
      code: 'UNMEASURABLE_ADVISORY',
    },
    { name: '名集与 #fail 不一致', baseline: mismatchedNames, observed: makeFixtureObserved(mismatchedNames), expected: EXIT_UNMEASURED, code: 'TRACK_UNMEASURED' },
    // 序 5：等式（**两侧都校**）
    {
      name: '等式破（实测侧）',
      baseline: clean,
      observed: makeFixtureObserved(clean, { track1: { ...clean.track1, cases: clean.track1.cases + 1 } }),
      expected: EXIT_UNMEASURED,
      code: 'TALLY_INCONSISTENT',
    },
    { name: '等式破（基线侧）', baseline: { ...clean, track1: { ...clean.track1, cases: clean.track1.cases + 1 } }, observed: cleanObserved, expected: EXIT_UNMEASURED, code: 'TALLY_INCONSISTENT' },
    // 序 6 / 序 7 / 序 8
    {
      name: '新增红',
      baseline: makeFixtureBaseline({ failNames: newRedNames }),
      observed: makeFixtureObserved(makeFixtureBaseline({ failNames: newRedNames })),
      expected: EXIT_RED,
      code: 'NEW_RED',
    },
    {
      name: '轨二非 0',
      baseline: clean,
      observed: makeFixtureObserved(clean, { track2: { ...clean.track2, exitCode: 1, ok: false } }),
      expected: EXIT_RED,
      code: 'HOST_SELFCHECK_FAIL',
    },
    { name: '全等', baseline: clean, observed: cleanObserved, expected: EXIT_GREEN, code: 'MATCHED' },
  ];

  for (const item of cases) {
    const decision = decisionFor(item.baseline, item.observed);
    assert.equal(
      decision.exitCode,
      item.expected,
      'B-3[' + item.name + ']：期望 exitCode=' + item.expected + '，实得 ' + decision.exitCode
        + '：' + decision.reasons.map((row) => row.code + ' ' + row.detail).join(' / '),
    );
    assert.ok(
      decision.reasons.some((row) => row.code === item.code),
      'B-3[' + item.name + ']：reasons 必须含 code=' + item.code + '（实得 ' + JSON.stringify(decision.reasons.map((row) => row.code)) + '）',
    );
  }

  // ---- CLI 面：`--check` 的 0 / 1 / 2 分支逐条实测（GAP-A1-02 的「1/2 无夹具」缺口）----
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'run-baseline-check-'));
  try {
    const base = makeCliBaseline();
    const greenTrack1 = { ...base.track1 };
    const redTrack1 = {
      files: 1,
      cases: 3,
      pass: 2,
      fail: 1,
      skipped: 0,
      todo: 0,
      exitCode: 1,
      failNames: ['fx-未登记 红'],
    };
    const cliCases = [
      { name: '全等', expected: EXIT_GREEN, code: 'MATCHED', baselineText: JSON.stringify(base), track1: greenTrack1 },
      { name: '新增红', expected: EXIT_RED, code: 'NEW_RED', baselineText: JSON.stringify(base), track1: redTrack1 },
      { name: '轨二非 0', expected: EXIT_RED, code: 'HOST_SELFCHECK_FAIL', baselineText: JSON.stringify(base), track1: greenTrack1, track2ExitCode: 1 },
      {
        name: '坐标不符',
        expected: EXIT_UNMEASURED,
        code: 'BASELINE_STALE',
        baselineText: JSON.stringify({ ...base, coord: { ...base.coord, engineVersion: '0.0.0-tampered' } }),
        track1: greenTrack1,
      },
      { name: '非可空坐标缺侧', expected: EXIT_UNMEASURED, code: 'COORD_UNMEASURED', baselineText: JSON.stringify(base), track1: greenTrack1, emptyDshHome: true },
      {
        name: '等式破',
        expected: EXIT_UNMEASURED,
        code: 'TALLY_INCONSISTENT',
        baselineText: JSON.stringify({ ...base, track1: { ...base.track1, cases: base.track1.cases + 1 } }),
        track1: greenTrack1,
      },
      { name: '不可解析', expected: EXIT_UNMEASURED, code: 'BASELINE_UNREADABLE', baselineText: '{ 这不是 JSON', track1: greenTrack1 },
      { name: '基线缺失', expected: EXIT_UNMEASURED, code: 'BASELINE_ABSENT', baselineText: null, omitBaseline: true, track1: greenTrack1 },
    ];

    for (const item of cliCases) {
      const emptyHome = item.emptyDshHome === true ? fs.mkdtempSync(path.join(tmp, 'empty-home-')) : null;
      const run = runCheckCli(tmp, { ...item, dshHome: emptyHome });
      assert.equal(
        run.status,
        item.expected,
        'B-3[CLI ' + item.name + ']：期望 exit=' + item.expected + '，实得 ' + run.status
          + '\nstdout: ' + run.stdout + '\nstderr: ' + run.stderr,
      );
      assert.ok(
        run.stdout.includes(item.code),
        'B-3[CLI ' + item.name + ']：`--check` 输出必须点名 ' + item.code + '（实得 stdout：' + run.stdout + '）',
      );
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// B-4 不可测量项显式（断言其**存在**，不断言它的值）
// ---------------------------------------------------------------------------

test('B-4 不可测量项显式：可空坐标项（NULLABLE_COORD_KEYS）取不到值时 unmeasurable[] 必须逐项带 track/field/reason', () => {
  const abs = assertBaselinePresent('B-4 不可测量项显式');
  const baseline = JSON.parse(fs.readFileSync(abs, 'utf8'));

  for (const row of baseline.unmeasurable) {
    assert.equal(typeof row.track, 'string', 'B-4：unmeasurable[] 每项必须带 track');
    assert.equal(typeof row.field, 'string', 'B-4：unmeasurable[] 每项必须带 field');
    assert.ok(
      typeof row.reason === 'string' && row.reason.trim().length > 0,
      'B-4：unmeasurable[] 每项的 reason 必须非空（禁「字段缺失」冒充不可测量，规格 §三.3）',
    );
  }

  // 可空坐标项的**名单**不在本文件维护（`NULLABLE_COORD_KEYS` 是判定面的词汇表）：
  //   取不到值（null）= 「没测到」而非「相符」⇒ 必须在 unmeasurable[] 里被逐条点名；
  //   取到真值 ⇒ 必须有溯源串（禁手抄常量，规格 C-7）。两分支都由这一个循环覆盖。
  for (const key of NULLABLE_COORD_KEYS) {
    if (baseline.coord[key] === null) {
      const row = baseline.unmeasurable.find((item) => item.field === key);
      assert.ok(
        row !== undefined,
        'B-4：coord.' + key + ' 为 null ⇒ unmeasurable[] 必须显式列它（null 不是「相符」，是「没测到」）。'
          + REFREEZE_HINT,
      );
      assert.ok(row.reason.trim().length > 0, 'B-4：coord.' + key + ' 的不可测原因必须非空');
      continue;
    }
    assert.ok(
      typeof baseline.coordSource[key] === 'string' && baseline.coordSource[key].trim().length > 0,
      'B-4：coord.' + key + ' 取到真值 ⇒ coordSource 必须写出取值来源串（禁手抄，规格 C-7）',
    );
  }
});

// ---------------------------------------------------------------------------
// B-5 有牙负例（+ 判定序证明 + 文件级双向对照）
// ---------------------------------------------------------------------------

test('B-5 有牙负例：+1 条新增红 ⇒ 1；改 1 个坐标 ⇒ 2 且不为 1；cases+1 使等式破 ⇒ 2', () => {
  const clean = makeFixtureBaseline();
  const cleanObserved = makeFixtureObserved(clean);
  assert.equal(decisionFor(clean, cleanObserved).exitCode, EXIT_GREEN, 'B-5 前提：良态夹具必须绿（否则下面的「判红」无法归因到注入）');

  // ① 塞 1 条新增红 ⇒ 1
  const withNewRed = makeFixtureBaseline({ failNames: ['fx-1 夹具失败名', 'fx-未登记 新增的一条红'] });
  const newRedDecision = decisionFor(withNewRed, makeFixtureObserved(withNewRed));
  assert.equal(newRedDecision.exitCode, EXIT_RED, 'B-5①：新增红必须判 1');
  assert.ok(
    newRedDecision.reasons.some((row) => row.code === 'NEW_RED' && row.detail.includes('fx-未登记 新增的一条红')),
    'B-5①：NEW_RED 必须点名那条新红（禁只报计数）',
  );

  // ② 改 1 个坐标 ⇒ 2 **且不为 1**（证明「坐标判定先于名集判定」这条结构性保证）
  const tampered = { ...clean, coord: { ...clean.coord, engineVersion: '0.0.0-tampered' } };
  const tamperedDecision = decisionFor(tampered, cleanObserved);
  assert.equal(tamperedDecision.exitCode, EXIT_UNMEASURED, 'B-5②：坐标被篡改必须判 2（基线过期）');
  assert.notEqual(tamperedDecision.exitCode, EXIT_RED, 'B-5②：**禁**把坐标不符折算成 1（代码退化的语义必须留给新增红）');

  // ②′ 短路证明：**同时**坐标不符 + 有新增红 ⇒ 仍是 2（不是 1）⇒ 后端不存在「拿过期基线的名集判代码退化」这条路径
  //     ⚠ 观测面必须取**良态**那一份（`cleanObserved`）：若从被篡改的基线上派生观测值，
  //     观测与基线会一起被改到同一个值上，坐标就「相符」了 —— 那样这条负例反而测不到判定序。
  const bothBroken = makeFixtureBaseline({ failNames: ['fx-1 夹具失败名', 'fx-未登记 新增的一条红'] });
  bothBroken.coord = { ...bothBroken.coord, engineVersion: '0.0.0-别的坐标' };
  const bothDecision = decisionFor(bothBroken, cleanObserved);
  assert.equal(bothDecision.exitCode, EXIT_UNMEASURED, 'B-5②′：坐标不符 ∧ 新增红 ⇒ 判定序短路后必须是 2，不得是 1');
  assert.ok(
    bothDecision.reasons.every((row) => row.code !== 'NEW_RED'),
    'B-5②′：坐标不符时 NEW_RED 根本不得被求值（实得 ' + JSON.stringify(bothDecision.reasons.map((row) => row.code)) + '）',
  );

  // ③ cases +1 ⇒ 等式破 ⇒ 2
  const brokenTally = { ...clean, track1: { ...clean.track1, cases: clean.track1.cases + 1 } };
  assert.equal(decisionFor(brokenTally, cleanObserved).exitCode, EXIT_UNMEASURED, 'B-5③：自洽等式破必须判 2（未测量）');
});

test('B-5b 文件级双向对照：落盘良态 ⇒ 绿；篡改文件里一个字段 ⇒ 判红；复原 ⇒ 复绿（同一读盘路径）', () => {
  // 夹具落 OS 临时目录并自清（规格 C-10：禁往仓内落临时件、禁碰 `baselines/**`）。
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'run-baseline-guard-'));
  try {
    const fixturePath = path.join(tmp, 'fixture-baseline.json');
    const clean = makeFixtureBaseline();
    const observed = makeFixtureObserved(clean);

    fs.writeFileSync(fixturePath, JSON.stringify(clean, null, 2) + '\n', 'utf8');
    const readFixture = () => fs.readFileSync(fixturePath, 'utf8');

    const greenDecision = decideBaselineExitCode({ baseline: readFixture(), observed });
    assert.equal(greenDecision.exitCode, EXIT_GREEN, 'B-5b①：落盘的良态基线必须判 0');

    // 篡改**落盘文件**里的一个坐标字段（走的是同一条「读盘 → parse → 判」路径，不是内存对象改字段）
    const tampered = JSON.parse(readFixture());
    tampered.coord.engineVersion = '0.0.0-tampered-on-disk';
    fs.writeFileSync(fixturePath, JSON.stringify(tampered, null, 2) + '\n', 'utf8');
    const redDecision = decideBaselineExitCode({ baseline: readFixture(), observed });
    assert.equal(redDecision.exitCode, EXIT_UNMEASURED, 'B-5b②：篡改基线字段必须判红（2）—— 这是守卫「有牙」的证据');
    assert.ok(
      redDecision.reasons.some((row) => row.detail.includes('coord.engineVersion')),
      'B-5b②：判红消息必须点名被篡改的坐标项',
    );

    // 复原 ⇒ 复绿（**双向**：只证明「能判红」不收口，还必须证明「红完能回绿」，否则可能只是一个恒红门）
    fs.writeFileSync(fixturePath, JSON.stringify(clean, null, 2) + '\n', 'utf8');
    const restored = decideBaselineExitCode({ baseline: readFixture(), observed });
    assert.equal(restored.exitCode, EXIT_GREEN, 'B-5b③：复原后必须复绿（双向对照收口）');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// B-6 单写者 + 单实现点 tripwire
// ---------------------------------------------------------------------------

function walkSourceFiles(dirAbs, sink) {
  if (!fs.existsSync(dirAbs)) return;
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const abs = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(abs, sink);
      continue;
    }
    if (SCAN_EXTS.includes(path.extname(entry.name))) sink.push(abs);
  }
}

test('B-6 单写者 tripwire：scripts/** + lib/** + test/** 对基线文件的写调用点命中数 = 0，且 baselines/ 下文件数 = 1', () => {
  const WRITE_API_RE = /\b(writeFileSync|writeFile|appendFileSync|appendFile|renameSync|rename|copyFileSync|copyFile|createWriteStream)\b/;
  const TARGET_RE = /run-baseline\.json/;
  const COMMENT_RE = /^\s*(\/\/|\*|\/\*)/;
  const hits = [];
  const scanned = [];

  for (const dirRel of SCANNED_DIRS) walkSourceFiles(path.join(ROOT, dirRel), scanned);

  for (const abs of scanned) {
    const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
    const lines = fs.readFileSync(abs, 'utf8').split('\n');
    lines.forEach((line, index) => {
      // 注释行不计 —— 本文件自己的说明文字会同时提到写 API 名与目标文件名，
      // 那是「记录判据」不是「真的写盘」。这处剪枝只提高精度，不放宽判据（非注释行照旧全扫）。
      if (COMMENT_RE.test(line)) return;
      if (WRITE_API_RE.test(line) && TARGET_RE.test(line)) {
        hits.push(rel + ':' + (index + 1) + ': ' + line.trim());
      }
    });
  }

  assert.deepEqual(
    hits,
    [],
    'B-6：发现对 `baselines/run-baseline.json` 的写调用点（`baselines/**` 单写方 = Leader，规格 C-1）。'
      + '采集器只准把 JSON 打到 stdout 或非 `baselines` 路径；守卫只读。命中：\n' + hits.join('\n'),
  );

  // 目录面（**恒取仓内路径**，不受 `PSWARM_RUN_BASELINE_PATH` 影响 —— 否则那个变量就成了绕开单写者的后门）：
  //   判据表达成「除基线本身外**没有**第二个文件」，与 AC-7 的「文件数 = 1」等价 ——
  //   因为紧跟其后的在场断言已保证基线本身在。这样写是因为「数错 0 个」与「混进一个 candidate」
  //   是两种完全不同的故障，分开表达才不会把「基线还没落盘」误读成「有人偷写了第二个文件」。
  const repoBaselineAbs = path.join(ROOT, BASELINE_REL);
  const baselineDirAbs = path.join(ROOT, BASELINE_DIR_REL);
  const dirFiles = fs.existsSync(baselineDirAbs)
    ? fs.readdirSync(baselineDirAbs, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name)
    : [];
  assert.deepEqual(
    dirFiles.filter((name) => name !== BASELINE_FILE_NAME),
    [],
    'B-6：`baselines/` 下出现了基线以外的文件（candidate 路径**不得**落在 `baselines/` 下 —— '
      + '否则 candidate 要么被本判据判红，要么更糟：被误认为基线）。实得：' + JSON.stringify(dirFiles),
  );

  if (!fs.existsSync(repoBaselineAbs)) {
    assert.fail('B-6 单写者 tripwire：' + BASELINE_ABSENT_HINT + '（缺：' + repoBaselineAbs + '）');
  }
  assert.deepEqual(
    dirFiles,
    [BASELINE_FILE_NAME],
    'B-6：`baselines/` 下只准有 ' + BASELINE_FILE_NAME + ' 一个文件（规格 §三.4）。实得：' + JSON.stringify(dirFiles),
  );

  // ---- 单**实现**点 tripwire（audit `GAP-A1-02` 的机检面）----
  // 与上面「单写者」同一纪律：`decideBaselineExitCode` 只准有**一个**定义点（`scripts/dev/baseline-decide.mjs`），
  //   采集器（`--check`）与守卫都必须 import 它。两份实现正是本批 blocking 缺口的成因 ——
  //   一旦有人为了「顺手」在某个消费面再写一份，这条断言先红，而不是等到「CLI 判 2、门禁判 0」才发现。
  const DECIDE_DEF_RE = /(^|[^\w.])function\s+decideBaselineExitCode\s*\(/;
  const decideDefs = [];
  for (const abs of scanned) {
    const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
    const lines = fs.readFileSync(abs, 'utf8').split('\n');
    lines.forEach((line, index) => {
      if (COMMENT_RE.test(line)) return; // 注释里记录「曾有两份实现」不算定义点
      if (DECIDE_DEF_RE.test(line)) decideDefs.push(rel + ':' + (index + 1));
    });
  }
  assert.deepEqual(
    decideDefs.map((hit) => hit.split(':')[0]),
    ['scripts/dev/baseline-decide.mjs'],
    'B-6：`decideBaselineExitCode` 的定义点必须**唯一**（判定是唯一判定点，规格 §四；'
      + '两份实现会漂出「CLI 判 2、门禁判 0」）。实得：' + JSON.stringify(decideDefs),
  );

  // 两侧消费面都必须**import** 同一实现点（而不是各自实现）：采集器的 import 说明符 + 守卫的相对路径。
  const consumers = [
    { rel: 'scripts/dev/baseline-capture.mjs', spec: './baseline-decide.mjs' },
    { rel: 'test/baseline-run-freshness.test.js', spec: '../scripts/dev/baseline-decide.mjs' },
  ];
  for (const consumer of consumers) {
    const abs = path.join(ROOT, consumer.rel);
    assert.ok(fs.existsSync(abs), 'B-6：消费面文件必须在场：' + consumer.rel);
    const source = fs.readFileSync(abs, 'utf8');
    assert.ok(
      source.includes("from '" + consumer.spec + "'"),
      'B-6：' + consumer.rel + ' 必须 import 单一判定点（期望说明符 ' + consumer.spec + '）',
    );
  }
});

// ---------------------------------------------------------------------------
// B-7 stale 有出口
// ---------------------------------------------------------------------------

test('B-7 stale 有出口：登记名集比失败名集多 1 条 ⇒ exitCode 0，且 reasons 逐条点名 stale 项（禁聚合为计数）', () => {
  // 登记集 2 条、实测失败只有 1 条 ⇒ `fx-2` 是「登记红已转绿」。
  const baseline = makeFixtureBaseline({ ids: ['fx-1', 'fx-2'], failNames: ['fx-1 夹具失败名'] });
  const observed = makeFixtureObserved(baseline);
  const decision = decisionFor(baseline, observed);

  assert.equal(decision.exitCode, EXIT_GREEN, 'B-7：登记红转绿**不得**判红（变好要有出口，否则「重冻基线」永远排不上优先级）');
  const staleReasons = decision.reasons.filter((row) => row.code === 'STALE_REGISTERED');
  assert.equal(staleReasons.length, 1, 'B-7：stale 项必须逐条成行（1 条转绿 = 1 条 reason）');
  assert.ok(
    staleReasons[0].detail.includes('fx-2'),
    'B-7：stale 的 reason 必须点名具体是哪条转绿了（禁只写「N 条」—— 计数会让「哪条转绿了」不可点名）',
  );
  assert.ok(
    staleReasons[0].detail.includes('重冻'),
    'B-7：stale 必须带重冻提示（BASELINE_STALE_HINT 应重冻基线）',
  );
});

// ---------------------------------------------------------------------------
// B-8 旧量纲禁入
// ---------------------------------------------------------------------------

test('B-8 旧量纲禁入：基线 JSON 中旧词法量纲键（asserts/tautologies/blankLines/lines/metricSemantics/totals/durMs）出现次数 = 0', () => {
  const abs = assertBaselinePresent('B-8 旧量纲禁入');
  const raw = fs.readFileSync(abs, 'utf8');

  // **带引号**搜索键名：不带引号时 `lines` 会命中文件名值 `"baselines"`，那是假红。
  const offenders = FORBIDDEN_OLD_KEYS.filter((key) => raw.includes('"' + key + '"'));
  assert.deepEqual(
    offenders,
    [],
    'B-8：基线里出现了旧词法量纲键 ' + JSON.stringify(offenders)
      + ' ⇒ 违反规格 C-2（禁新增第二套量纲：旧量纲与运行器读数之间没有换算等式，带回来即坑①复发）',
  );
});

// ---------------------------------------------------------------------------
// P-6 登记集空集语义（Q-2=A；AC-9 的负例面）
// ---------------------------------------------------------------------------
//
// 背景（规格 §问题 P-6）：`test-chain.mjs#validateRegistry` 原在 `entries` 为空时 push 一条 reason
//   ⇒ `ok:false` ⇒ `decideExitCode` ⇒ **exit 2**。于是「10 条登记红全部转绿」这件**变好**的事会被
//   读成「未测量 / 环境坏了」—— 与旧基线坑③「变好没有出口」是同一病根的第二个出口。
// Q-2=A 的处置：空集**合法**。下面三条锁住这个处置的两侧 —— 合法面（空集不许判错）与**不失敏面**
//   （空集下新增红仍判 1；非法条目仍判错），防它退化成「空集 ⇒ 恒绿 / 空集 ⇒ 什么都放过」。

test('P-6-1 空集合法：entries=[] ⇒ validateRegistry ok:true 且 reasons 为空（不再被判成「未测量」）', () => {
  const result = validateRegistry({ schemaVersion: 1, match: 'prefix-boundary', entries: [] }, ROOT);
  assert.deepEqual(result.reasons, [], 'P-6-1：空登记集不得产生任何 reason（原实现会 push「entries 为空」）');
  assert.equal(result.ok, true, 'P-6-1：空登记集必须可用（ok:true）—— 否则 decideExitCode 会判 2，把变好读成环境坏了');
});

test('P-6-2 非法条目仍判错：空 id / 缺 cause / file 不在场 ⇒ 逐条 reason（空集合法不等于「什么都放过」）', () => {
  const result = validateRegistry(
    {
      schemaVersion: 1,
      match: 'prefix-boundary',
      entries: [
        { id: '   ', cause: '有原因但 id 是空白', file: 'package.json' },
        { id: 'fx-缺原因', cause: '', file: 'package.json' },
        { id: 'fx-文件不在场', cause: '有原因但文件不存在', file: 'test/__not-exist__.test.js' },
      ],
    },
    ROOT,
  );
  assert.equal(result.ok, false, 'P-6-2：非法条目必须整体判错（ok:false）');
  const joined = result.reasons.join(' | ');
  assert.ok(joined.includes('entries[0].id'), 'P-6-2：必须点名第 1 条的 id 面问题，实得：' + joined);
  assert.ok(joined.includes('entries[1].cause'), 'P-6-2：必须点名第 2 条的 cause 面问题，实得：' + joined);
  assert.ok(joined.includes('entries[2].file'), 'P-6-2：必须点名第 3 条的 file 在场性问题，实得：' + joined);
  assert.ok(!joined.includes('entries 为空'), 'P-6-2：非空集不得出现「entries 为空」这条已撤除的 reason');
});

test('P-6-3 灵敏度不失：空登记集下喂 1 条未知失败名 ⇒ exitCode 1；零失败 ⇒ 0', () => {
  const emptyRegistry = { schemaVersion: 1, match: 'prefix-boundary', entries: [] };

  // ① 喂 1 条**未登记**的失败名 ⇒ 名集差 = 它自己 ⇒ NEW_RED ⇒ 1
  const redTap = ['1..1', 'not ok 1 - fx-未知红名', '# tests 1', '# pass 0', '# fail 1', ''].join('\n');
  const red = evaluateTap(redTap, emptyRegistry);
  assert.deepEqual(red.newRed, ['fx-未知红名'], 'P-6-3①：空集下每条失败名都必须落进 newRed（空集不等于放过）');
  assert.equal(red.exitCode, EXIT_RED, 'P-6-3①：空集 ∧ 有失败 ⇒ 必须判 1（禁退化成 0 或 2）');

  // ② 零失败 ⇒ 0（对照组：证明上面的 1 来自失败名，不是「空集恒红」）
  const greenTap = ['1..0', '# tests 0', '# pass 0', '# fail 0', ''].join('\n');
  const green = evaluateTap(greenTap, emptyRegistry);
  assert.deepEqual(green.newRed, [], 'P-6-3②：零失败 ⇒ newRed 为空');
  assert.equal(green.exitCode, EXIT_GREEN, 'P-6-3②：空集 ∧ 零失败 ⇒ 必须判 0（变好要有出口）');
});

// ══ B-9 · 轨一码来源分类器 `trackOneSourceOf`（批 `punky-followup-pool-20261128` · F-3）════
//
// 它决定 `--check` 打印 `轨一码来源=CHAIN/DEGRADED/REUSED`。若它判错，读者会把「回落纯函数面」
// 的读数当成全链实测 —— 上一轮 `track1.exitCode` 1 vs 0 的分辨困难就源于「输出来路不可知」。
//
// ⑤ 是本例的核心：**判据必须取「最后一条来源 note」**，不是「有全链 note 即 CHAIN」。
// 若将来有人把实现改成后者，⑤ 会红。这是防止弱化判据的那一道。
test('B-9 轨一码来源三态 CHAIN/DEGRADED/REUSED 各可达，且判据取「最后一条来源 note」而非「有无全链 note」', () => {
  const PURITY = 'track1.exitCode 来源：test-chain 纯函数面（等价 `--segments=tests`）';
  const CHAIN = 'track1.exitCode 来源：全链实测（`test-chain.mjs --segments=<scripts.test>`）';

  // ① CHAIN：末条来源为全链实测
  assert.equal(trackOneSourceOf({ notes: [PURITY, CHAIN] }).code, 'CHAIN',
    '末条是全链实测时必须判 CHAIN');
  // ② DEGRADED：只有纯函数面来源
  assert.equal(trackOneSourceOf({ notes: [PURITY] }).code, 'DEGRADED',
    '只有纯函数面来源时必须判 DEGRADED（这是「全链取不到码」的正常形态）');
  // ③ 下限：空 notes 不得冒充 CHAIN
  assert.equal(trackOneSourceOf({ notes: [] }).code, 'DEGRADED',
    '空 notes 必须判 DEGRADED —— 无证据时不得宣称全链实测');
  // ④ REUSED 优先于任何 notes（轨一整体复用 `--track1`，本机根本没实测）
  assert.equal(trackOneSourceOf({ notes: [CHAIN], reused: true }).code, 'REUSED',
    'reused=true 时必须判 REUSED，哪怕 notes 里有全链实测痕迹');
  // ⑤ **顺序敏感（本例核心）**：先全链、后纯函数面 ⇒ 末条是纯函数面 ⇒ 必须 DEGRADED
  assert.equal(trackOneSourceOf({ notes: [CHAIN, PURITY] }).code, 'DEGRADED',
    '判据必须取最后一条来源 note：若此处为 CHAIN，说明实现退回了「有全链 note 即 CHAIN」的弱判据');
  // ⑥ detail 三态互不相同（不写死文案，只判可分辨）
  const details = [
    trackOneSourceOf({ notes: [CHAIN] }).detail,
    trackOneSourceOf({ notes: [PURITY] }).detail,
    trackOneSourceOf({ notes: [CHAIN], reused: true }).detail,
  ];
  for (const d of details) assert.ok(typeof d === 'string' && d.trim() !== '', '每态 detail 必须非空');
  assert.equal(new Set(details).size, 3, '三态 detail 必须互不相同，否则读者无法从输出分辨来源');
});

// ---------------------------------------------------------------------------
// B-10 早退（AG-3 · followup 2026-11-28）：轨二缺失 ⇒ **不跑全链**
// ---------------------------------------------------------------------------
// 背景（本批 p0 实测）：`--check` 裸跑改前 228.2s 才判「轨二未测量」，因为轨二 guard 原本落在
//   轨一全链采集之后。全链对这条 2 零贡献（无链对照 0.37s 且 reason 逐字相同）。
// 判据构造：用 `spawnSync.timeout` 做「有没有做全链」的机器判据 —— 超时即 `status=null` ⇒ 必红，
//   **不写时间阈值断言**（时间断言在慢机/冷启动上会假红）。
test('B-10 早退：轨二缺失 ⇒ 不跑全链（有界 spawn，改前会跑满全链 ~228s）', () => {
  const result = spawnSync(process.execPath,
    [path.join('scripts', 'dev', 'baseline-capture.mjs'), '--check'],
    { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  assert.equal(result.status, EXIT_UNMEASURED,
    '轨二缺失必须 exit 2；status=null 即 spawnSync 超时 ⇒ 早退未生效（仍在跑全链）：'
    + String(result.signal) + ' stderr=' + String(result.stderr));
  assert.ok(String(result.stderr).includes('轨二未测量：轨二未提供'),
    '必须点名「轨二未测量：轨二未提供」（可归因，不是泛化失败）：' + String(result.stderr));
  assert.ok(!String(result.stdout).includes('观察：'),
    '早退后不得出现任何 `观察：` 读数行（那行只在跑完轨一后才打印）');
});
