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

// 测试链分段执行器 + 汇总器（test chain · 在役工具 · 挂 npm scripts `test`）。
//
// ── 存在理由（本批 R-1 / R-2）──────────────────────────────────────────────────────────────
// 改造前 `scripts.test` 是 6 条命令的 `&&` 链 ⇒
//   ① 测试段一非零，后面 5 个守卫段**一个都不跑** ⇒ 「哪个守卫红」在输出与退出码上双双不可见；
//   ② 10 条已登记红（`baselines/test-baseline.json` 按用户裁决 Q-B 删除后，`test/helpers/baseline-guard.mjs`
//      把 10 个 `readBaseline` 承接点改成显式 RED，等 F-7 重冻）使 `npm test` **恒 exit 1**
//      ⇒ 「这次红了是新退化，还是已裁决的已知面」在退出码上不可区分。
// 本件把「跑」与「判」拆开：段**全部无条件执行**（唯二前置短路 = 环境不可用 / 用法错），
//   判定一律落在**名集**上（`失败名集 − 登记名集`），**禁**以失败数、`fail=0`、`✖0` 判绿。
//
// ── 码表（0 / 1 / 2 三值，承既有语义，不新造第四值）────────────────────────────────────────
// 沿用 `scripts/evidence-guard.mjs:47`、`scripts/dev/link-host-deps.mjs:26`、
//   `test/readings-exitcode.test.js:114-126` 的既有三值口径：
//     0 = 无新增红   失败名集 ⊆ 登记名集 **且** 6 段全 0 **且** 环境段可用
//     1 = 跑了且判红 `失败名集 − 登记名集 ≠ ∅` **或** 任一守卫段非 0
//         （测试段的**自身退出码不重复计入**「段红」—— 它的裁定面就是名集，这正是 R-1 的立意：
//           把「有失败」与「有新增红」分开；仅当它非零而 TAP 一个失败都没报时兜底判红。
//          唯一另一例外见「段级归因」段：evidence-guard 会重跑套件并再判一次用例失败，其非零若
//           **完全**由已登记面构成、且它独有的覆盖不变式齐备，则记为 `attributed`、不再计一次红。
//           两处均为**规格缺口的显式处置**，交 audit / Leader 裁决，不做静默处理。）
//     2 = 未测量 / 不可归因  环境不可用（新鲜度阻断：`stale-blocked` / `unverifiable` / `absent`）、
//                            TAP 名数与 `# fail` 不一致、登记集不可用（schema / 文件锚失效）、用法错
//   优先级：环境不可用(2) > 不可归因(2) > 新增红或段红(1) > 0。
//   **禁**把 2 折算成 1（「环境坏了」会被读成「代码坏了」），**禁**把 1 折算成 0。
//
// ── 环境门在**跑测试段之前**（B-1：环境不可用与代码红必须在链侧环境段分离）──────────────
// 病态（audit B-1 实测）：`PSWARM_HOST_ASAR` 指向不存在路径 + `vendor/host-deps` 不在场 ⇒
//   环境段 `--check`=2、`freshness=absent`，但 `absent` **不阻断** ⇒ 测试段照跑 ⇒ 宿主依赖装载失败
//   （钩子向上兜底只映射 3/5，缺 `@deepseek-ai/dsh-scope` / `@deepseek-ai/dsh-tool-executor-native`）
//   ⇒ 5 条**文件级** `ERR_MODULE_NOT_FOUND` 以「新增红」进名集 ⇒ exit **1**。
//   这正是本批要消除的形态：**环境问题被读成代码坏了**（plan C-7 禁互相折算）。
// 处置：`absent` 起并入阻断集 ⇒ 环境段判定后**立即** exit 2、后续段一律 `SEG i/N <id> SKIPPED(env)`，
//   测试段根本不跑（故不存在「事后按名集补救」：装载失败面在跑之前就被排除了）。
//   `absent` 的语义是「无闭包在场 **且** asar 不可核」——此时没有任何可复用/可验证的依赖面，属未测量；
//   若 pretest 已「首次自动抽取」把闭包建起来，则环境段自己会判 0，走下面 `extracted` 读数而非 absent。
//
// ── 首次抽取不得冒充 fresh（B-1 第二半）──────────────────────────────────────────────────
// `vendor/host-deps` 不在场、asar 可达时，pretest 会「首次自动抽取」（Q-E）后复检 FRESH ⇒ 环境确实可用
//   ⇒ 链仍须 exit 0。但把读数写成 `freshness=fresh` 会掩盖「本 run 测的闭包是它自己刚造出来的、
//   **未经事前已验证**」这一事实（audit B-1 对照构造实测读数 ✘）。故新增第五态 `extracted`：
//   判据 = 环境段 `--check`=0 **且** 坐标文件 `vendor/host-deps/.current-coordinate.json` 的
//   `source` 记录着「after first extract」（pretest 在首次抽取成功分支写它）。
//   · 该文件只提供**来源注记**，坐标比对仍归 `link-host-deps --check`（C-2 判据单源不受影响）；
//   · 下一次 `npm test` 的 pretest 走 FRESH 快路径会把 `source` 覆写为 `(FRESH)` ⇒ 自动回到 `fresh`；
//   · `extracted` **不阻断**（环境已复检 FRESH）；READOUT 另给 `freshnessOrigin`（`verified` / `first-extract`），
//     故若裁决要求回落到 AC-12 的四态值域，替换面只有 `classifyFreshness` 一行。
//
// ── 段清单的唯一真源 = `package.json` 的 `scripts.test` 值 ────────────────────────────────
// 本件**不内置缺省段清单**：缺 `--segments` ⇒ 用法错 exit 2。段清单留在 package.json 里有两个
//   非风格理由（既有判据不可改，见 C-5）：
//   · `test/housekeeping-h4.test.js:116-125` 断言 `scripts.test` **字面包含** `scripts/evidence-guard.mjs`；
//   · `test/readings-exitcode.test.js:235-241` 断言该值**不含** `cross-check`。
//   段清单同时是评审可见的链真源（不比原 `&&` 链更难审）。
//
// ── 段语法 ──────────────────────────────────────────────────────────────────────────────
//   `,` 分段；`@` 之后原样作为该段 argv（一个 `@` 一个参数，可多次）。
//   **不含 `/` 且不含 `.` 的段名 = 内建段**（当前仅 `tests`），其余按包根相对路径解析。
//   段路径解析三步（按序）：① 包根相对路径存在；② 去掉生成器可能加的
//   `./packages/<pkg>/` 前缀后再试；③ 绝对路径兜底。三步全落空 ⇒ 用法错 exit 2 并点名该段。
//
// ── cwd 纪律（C-4）───────────────────────────────────────────────────────────────────────
// 一律钉**包根**（由 `import.meta.url` 推导，**禁**依赖 `process.cwd()`）：仓根 `npm test` 与包内
//   `npm test` 两个入口都要绿，而 `test/root-pkg-derived-sync.test.js:28-33` 已记录
//   「同一个字符串无法两全两个 cwd」的坑（根那份是 `scripts/gen-root-pkg.mjs` 的派生物）。
//
// ── 取码纪律（C-6）───────────────────────────────────────────────────────────────────────
// `spawn` + `child.on('close', code)` **直取**；禁 `shell: true`、禁管道、禁 `$?`、禁 `execSync`
//   （与 `test/readings-exitcode.test.js:164-172` 的源码级断言同源）。
//
// ── 落点纪律（C-8）───────────────────────────────────────────────────────────────────────
// TAP 与探针临时件一律落 `fs.mkdtempSync(os.tmpdir())` 下自建目录并自清；
//   **禁**写真实主目录、禁往仓内落 `.tap`。
//
// 用法：
//   node scripts/dev/test-chain.mjs --segments=<csv>     # 正常入口（由 npm test 调用）
//   node scripts/dev/test-chain.mjs -h | --help          # 用法，exit 0
// 退出码：0 / 1 / 2，见上表。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CHAIN_TAG = '[test-chain]';
const SELF = fileURLToPath(import.meta.url);
/** 包根：本文件位于 `<包根>/scripts/dev/` ⇒ 上溯两级。**禁**用 `process.cwd()`（见文件头 cwd 纪律）。 */
const PKG_ROOT = path.resolve(path.dirname(SELF), '..', '..');
const PKG_DIR_NAME = path.basename(PKG_ROOT);

const KNOWN_RED_REL = path.join('scripts', 'dev', 'known-red.json');
/** 环境段（判据单源，只读调用）：新鲜度判据只有它，本件**不另写第二套坐标比对**（C-2）。 */
const ENV_JUDGE_REL = path.join('scripts', 'dev', 'link-host-deps.mjs');
/** pretest 落盘的当前坐标文件（本件只读其 `source` 注记，**不**读坐标值、不算指纹）。 */
const COORDINATE_REL = path.join('vendor', 'host-deps', '.current-coordinate.json');
const PRELOAD_RELS = Object.freeze([
  path.join('test', 'helpers', 'isolated-home.preload.mjs'),
  path.join('test', 'helpers', 'host-dep-fallback.mjs'),
]);
const TEST_GLOB = 'test/*.test.js';
const TAP_DEST_NAME = 'tests.tap';
const BUILTIN_SEGMENTS = Object.freeze(['tests']);

/** 生成器可能给段路径加的前缀（`scripts/gen-root-pkg.mjs` 的 `prefixedScript`）。 */
const GENERATOR_PREFIX_RE = new RegExp(
  '(?:^|/)packages/' + PKG_DIR_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/',
);

// 码表常量（单一来源：判定函数与打印面都读这三个值）
const EXIT_GREEN = 0;
const EXIT_RED = 1;
const EXIT_UNMEASURED = 2;

/**
 * 新鲜度状态值域。
 * 前四态 = plan AC-12 的原始值域（`stale-blocked` / `unverifiable` 阻断；`absent` 自 B-1 修复起也阻断）；
 * 第五态 `extracted` = 「首次抽取」如实读数，见文件头「首次抽取不得冒充 fresh」。
 * ⚠ 扩值域属 **declared deviation**（plan AC-12 文本需一行同步，本 lane 不改 plan 文件、不靠改 AC 文本掩盖）；
 *   回落到四态的替换面在 `classifyFreshness` 一行，且 `READOUT.freshnessOrigin` 已并给同一事实。
 */
export const FRESHNESS_STATES = Object.freeze([
  'fresh',
  'stale-blocked',
  'unverifiable',
  'absent',
  'extracted',
]);

/** `freshnessOrigin` 值域（与 `freshness` 正交的「来源」轴；只改读数措辞，不参与判绿/判阻断）。 */
export const FRESHNESS_ORIGINS = Object.freeze(['verified', 'first-extract']);

/** pretest 首次抽取成功分支写进坐标文件的 `source` 注记形态（只读正则，不做任何坐标/指纹计算）。 */
const FIRST_EXTRACT_SOURCE_RE = /after\s+first\s+extract/i;

/**
 * 中立名集读数：段清单**未声明**内建 `tests` 段时使用。
 * 语义是「本列无可判之名」，既不是「无新增红」也不是「不可归因」——
 * 若误用 `unattributable`，则「只跑守卫的探针段清单」会被读成环境/归因失败（exit 2），
 * 而它其实是「跑了且守卫红」（exit 1）。
 */
const NEUTRAL_EVALUATION = Object.freeze({
  failNames: [],
  failCount: null,
  plan: null,
  registeredHit: [],
  newRed: [],
  registryStale: [],
  unattributable: false,
  exitCode: 0,
});

const USAGE = `${CHAIN_TAG} 测试链分段执行器 + 汇总器

用法：
  node scripts/dev/test-chain.mjs --segments=<csv>
  node scripts/dev/test-chain.mjs -h | --help

段语法：
  \`,\` 分段；\`@\` 之后原样作为该段 argv（一个 @ 一个参数，可多次）。
  不含 \`/\` 且不含 \`.\` 的段名 = 内建段（当前仅 tests），其余按包根相对路径解析。

段清单真源 = package.json 的 scripts.test 值（本件不内置缺省清单）。

退出码（三值，不新造第四值）：
  0 = 无新增红（失败名集 ⊆ 登记名集，且各段全 0，且环境段可用）
  1 = 跑了且判红（新增红 ≠ ∅，或任一段非 0）
  2 = 未测量 / 不可归因（环境不可用：freshness=stale-blocked|unverifiable|absent；
      TAP 名数与 # fail 不一致、登记集不可用、用法错）`;

// ---------------------------------------------------------------------------
// 段语法解析（纯函数）
// ---------------------------------------------------------------------------

/**
 * 解析 `--segments` 值。**不内置缺省清单**（段清单唯一真源 = `scripts.test` 值）。
 * @param {string} raw
 * @returns {{segments: object[], errors: string[]}}
 */
export function parseSegmentsSpec(raw) {
  const segments = [];
  const errors = [];
  const parts = String(raw ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    errors.push('--segments= 为空（段清单真源是 package.json 的 scripts.test 值，本件不内置缺省清单）');
    return { segments, errors };
  }
  for (const part of parts) {
    const pieces = part.split('@');
    const head = String(pieces[0] ?? '').trim();
    const argv = pieces.slice(1).map((item) => item.trim()).filter((item) => item.length > 0);
    if (head.length === 0) {
      errors.push('段清单出现空段：' + JSON.stringify(part));
      continue;
    }
    // 内建段判据：不含 `/` 且不含 `.`（路径段必带扩展名，故两条互斥）
    const looksLikePath = head.includes('/') || head.includes('.');
    if (!looksLikePath) {
      if (!BUILTIN_SEGMENTS.includes(head)) {
        errors.push(
          '未知内建段「' + head + '」（内建段仅 ' + BUILTIN_SEGMENTS.join(' / ') + '；路径段须含 / 或 .）',
        );
        continue;
      }
      segments.push({ kind: 'builtin', name: head, id: head, argv, raw: part, scriptPath: null });
      continue;
    }
    const base = path.basename(head).replace(/\.[cm]?js$/i, '');
    segments.push({
      kind: 'file',
      name: head,
      id: argv.length > 0 ? base + '@' + argv.join(',') : base,
      argv,
      raw: part,
      scriptPath: null, // 由 resolveSegments 填
    });
  }
  return { segments, errors };
}

/**
 * 段路径解析（三步，按序）。
 *   ① 包根相对路径存在；② 去掉生成器可能加的 `packages/<pkg>/` 前缀后再试；③ 绝对路径兜底。
 * @param {string} target 段名（路径形态）
 * @param {string} [pkgRoot]
 * @returns {string|null} 绝对路径；三步全落空 ⇒ null
 */
export function resolveSegmentScript(target, pkgRoot = PKG_ROOT) {
  const candidates = [];
  candidates.push(path.resolve(pkgRoot, target));
  const normalized = String(target).replace(/\\/g, '/');
  const match = GENERATOR_PREFIX_RE.exec(normalized);
  if (match) {
    const stripped = normalized.slice(match.index + match[0].length);
    if (stripped.length > 0) candidates.push(path.resolve(pkgRoot, stripped));
  }
  if (path.isAbsolute(target)) candidates.push(path.normalize(target));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* 该候选不存在 ⇒ 下一个 */
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// TAP 名集解析（词法与 scripts/evidence-guard.mjs:174-177 同源）
// ---------------------------------------------------------------------------

const RE_SUBTEST = /^(\s*)# Subtest: (.*)$/;
const RE_RESULT = /^(\s*)(not ok|ok) (\d+) - (.*)$/;
const RE_SUMMARY = /^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/;
const RE_PLAN = /^1\.\.(\d+)$/;

/** TAP 名字转义还原（只按规格要求处理 `\\` → `\`）。 */
export function unescapeTapName(raw) {
  return String(raw ?? '').replace(/\\\\/g, '\\').trim();
}

/**
 * 从 TAP 文本提取**失败名集**与 `# fail` 计数。
 *
 * 叶子名口径（规格 R-1）：`not ok <n> - <leaf>` 的 `<leaf>` = **最近一层** `# Subtest:` 的末元素；
 *   扁平流下即其自身。嵌套按 **indent** 判层：`# Subtest:` 与它的结果行同 indent。
 * ⚠ 本件只做「名集提取」，**不出「有没有跑全」的判据** —— 那仍归 `scripts/evidence-guard.mjs` 段（C-2）。
 * @param {string} text
 * @returns {{failNames: string[], failCount: number|null, plan: number|null}}
 */
export function parseTapFailNames(text) {
  const stack = [];
  const failNames = [];
  let failCount = null;
  let plan = null;
  for (const line of String(text ?? '').split('\n')) {
    const subtest = RE_SUBTEST.exec(line);
    if (subtest) {
      const indent = subtest[1].length;
      while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
      stack.push({ indent, name: unescapeTapName(subtest[2]) });
      continue;
    }
    const result = RE_RESULT.exec(line);
    if (result) {
      if (result[2] === 'not ok') {
        const indent = result[1].length;
        let leaf = null;
        for (let i = stack.length - 1; i >= 0; i -= 1) {
          if (stack[i].indent === indent) {
            leaf = stack[i].name;
            break;
          }
        }
        if (leaf === null || leaf.length === 0) leaf = unescapeTapName(result[4]);
        failNames.push(leaf);
      }
      continue;
    }
    const summary = RE_SUMMARY.exec(line);
    if (summary) {
      if (summary[1] === 'fail') failCount = Number(summary[2]);
      continue;
    }
    const planLine = RE_PLAN.exec(line);
    if (planLine) plan = Number(planLine[1]);
  }
  return { failNames, failCount, plan };
}

// ---------------------------------------------------------------------------
// 登记红名集：边界匹配 + 集合差（纯函数）
// ---------------------------------------------------------------------------

/**
 * 边界字符集：`<id>` 之后紧跟这些字符即视为「同一条名」的延续 ⇒ **不算命中**。
 * 存在理由：`e2-1` 不得吃掉 `e2-13`（AC-4）。故 `-` 也在集合内。
 */
const ID_CONTINUATION = /[A-Za-z0-9_-]/;

/**
 * 边界匹配（字面量比对，**禁**正则 / 通配 —— 一条登记只吃一条名）。
 * @param {string} failName
 * @param {string} id
 * @returns {boolean}
 */
export function matchEntryId(failName, id) {
  if (typeof id !== 'string' || id.length === 0) return false;
  const name = String(failName ?? '');
  if (!name.startsWith(id)) return false;
  if (name.length === id.length) return true;
  return !ID_CONTINUATION.test(name[id.length]);
}

/**
 * 名集比较（**集合差**，不看失败数）。
 *   newRed        = failNames − registered
 *   registeredHit = failNames ∩ registered
 *   registryStale = registered − failNames（应销账，**不阻断**）
 * @param {string[]} failNames
 * @param {object[]} entries
 */
export function classifyFailNames(failNames, entries) {
  const list = Array.isArray(entries) ? entries : [];
  const registeredHit = [];
  const newRed = [];
  for (const name of failNames) {
    const hit = list.find((entry) => matchEntryId(name, entry?.id));
    if (hit) registeredHit.push(name);
    else newRed.push(name);
  }
  const registryStale = list
    .filter((entry) => !failNames.some((name) => matchEntryId(name, entry?.id)))
    .map((entry) => entry.id);
  return { registeredHit, newRed, registryStale };
}

/**
 * 一次调用走完「TAP 文本 → 名集比对 → 退出码」的纯函数面（AC-2 / AC-3 / AC-4 的夹具驱动入口）。
 *
 * 一致性护栏（AC-3）：解析出的失败名数与 TAP `# fail` 不一致 ⇒ `unattributable` ⇒ exit 2 ——
 *   名集不可信时**既不判绿也不判红**（缺 `# fail` 行同样不可归因）。
 * @param {string} tapText
 * @param {object} registry
 */
export function evaluateTap(tapText, registry) {
  const parsed = parseTapFailNames(tapText);
  const entries = Array.isArray(registry?.entries) ? registry.entries : [];
  const { registeredHit, newRed, registryStale } = classifyFailNames(parsed.failNames, entries);
  const unattributable = parsed.failCount === null || parsed.failNames.length !== parsed.failCount;
  const exitCode = unattributable
    ? EXIT_UNMEASURED
    : newRed.length > 0
      ? EXIT_RED
      : EXIT_GREEN;
  return {
    failNames: parsed.failNames,
    failCount: parsed.failCount,
    plan: parsed.plan,
    registeredHit,
    newRed,
    registryStale,
    unattributable,
    exitCode,
  };
}

// ---------------------------------------------------------------------------
// 登记集可用性（缺一条即不可用 ⇒ exit 2）
// ---------------------------------------------------------------------------

/**
 * 登记集纪律校验（缺一条即**登记集不可用** ⇒ exit 2，不是「无新增红」）。
 * 口径见规格 §R-1「登记项纪律」：id 唯一非空字面量、`file` 必须存在（文件级）、`cause` 非空；
 *   `line` / `title` 只是溯源元数据 —— **本件不校验行号与标题**（改标题不得致红）。
 * @param {object} registry
 * @param {string} [pkgRoot]
 */
export function validateRegistry(registry, pkgRoot = PKG_ROOT) {
  const reasons = [];
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    return { ok: false, reasons: ['登记集不可解析（不是对象）'], entries: [] };
  }
  if (registry.schemaVersion !== 1) {
    reasons.push('schemaVersion ≠ 1（当前 ' + JSON.stringify(registry.schemaVersion) + '）');
  }
  if (registry.match !== 'prefix-boundary') {
    reasons.push(
      'match ≠ prefix-boundary（当前 ' + JSON.stringify(registry.match) + '）⇒ 禁把登记做成正则 / 通配',
    );
  }
  if (!Array.isArray(registry.entries)) {
    reasons.push('entries 不是数组');
    return { ok: false, reasons, entries: [] };
  }
  const seen = new Set();
  registry.entries.forEach((entry, index) => {
    const at = 'entries[' + index + ']';
    if (!entry || typeof entry !== 'object') {
      reasons.push(at + ' 不是对象');
      return;
    }
    if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
      reasons.push(at + '.id 缺失或空（须为字面量）');
    } else if (seen.has(entry.id)) {
      reasons.push(at + '.id 重复：' + entry.id);
    } else {
      seen.add(entry.id);
    }
    if (typeof entry.cause !== 'string' || entry.cause.trim().length === 0) {
      reasons.push(at + '.cause 缺失或空（须可归因到裁决或缺陷，不许占位）');
    }
    if (typeof entry.file !== 'string' || entry.file.trim().length === 0) {
      reasons.push(at + '.file 缺失或空');
    } else if (!fs.existsSync(path.resolve(pkgRoot, entry.file))) {
      reasons.push(at + '.file 在场性不成立（文件级）：' + entry.file);
    }
  });
  if (registry.entries.length === 0) reasons.push('entries 为空（当前无登记项 ⇒ 任何红都是新增红）');
  return { ok: reasons.length === 0, reasons, entries: registry.entries };
}

// ---------------------------------------------------------------------------
// 环境段读数（四态）
// ---------------------------------------------------------------------------

/**
 * 新鲜度状态分类（值域见 `FRESHNESS_STATES`）。
 *   `--check 0` + 坐标文件注记「after first extract」 ⇒ extracted（首次抽取，如实读数，不阻断）
 *   `--check 0`                                  ⇒ fresh
 *   `--check 非 0` 且 vendor 根**不在场**          ⇒ absent（无闭包且坐标不可核 ⇒ 未测量）
 *   `--check 1` 且 vendor 根在场                   ⇒ stale-blocked
 *   其余非 0（含 `--check 2` / 无法 spawn）且 vendor 根在场 ⇒ unverifiable
 * @param {{envExit: number|null, vendorPresent: boolean, origin?: string}} input
 */
export function classifyFreshness(input) {
  const { envExit, vendorPresent, origin = 'verified' } = input ?? {};
  if (envExit === 0) return origin === 'first-extract' ? 'extracted' : 'fresh';
  if (!vendorPresent) return 'absent';
  return envExit === 1 ? 'stale-blocked' : 'unverifiable';
}

/**
 * 读 pretest 写的来源注记（`verified` / `first-extract`）。
 * **只改读数措辞，不参与任何判定**：新鲜度判据仍是 `link-host-deps --check`（C-2），
 * 这里既不算指纹也不比对坐标 —— 只认它自己落在 `source` 字段里的一句话。
 * 文件缺失 / 不可解析 / 无该注记 ⇒ `verified`（退回原口径，不制造第二种判据）。
 * @param {string} [pkgRoot]
 */
export function readFreshnessOrigin(pkgRoot = PKG_ROOT) {
  try {
    const raw = fs.readFileSync(path.join(pkgRoot, COORDINATE_REL), 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    const source = String(parsed?.source ?? '');
    return FIRST_EXTRACT_SOURCE_RE.test(source) ? 'first-extract' : 'verified';
  } catch {
    return 'verified';
  }
}

/**
 * 阻断判据（**任何阻断态一律 exit 2，并在跑测试段之前短路**）。
 *   `stale-blocked` / `unverifiable`：旧闭包在场但坐标不可核 ⇒ 复用会让「用例红」不可归因（R-3 禁做）。
 *   `absent`（B-1 修复）：无闭包在场**且**坐标不可核 ⇒ 宿主依赖无从装载，测试段只会在装载期失败；
 *     那不是代码红而是**未测量**，判 1 等于把环境问题读成代码问题（plan C-7）。
 *   `extracted` **不阻断**：首次抽取后 `--check` 已复检 FRESH，环境可用；它只影响读数措辞。
 * @param {string} freshness
 */
export function isFreshnessBlocking(freshness) {
  return freshness === 'stale-blocked' || freshness === 'unverifiable' || freshness === 'absent';
}

/** vendor 落地目录清单（在场判据：`vendor/host-deps/` 下至少一个子目录）。 */
export function vendorLandingDirs(pkgRoot = PKG_ROOT) {
  const root = path.join(pkgRoot, 'vendor', 'host-deps');
  try {
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(root, entry.name))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// 段级归因：evidence-guard 的非零**可能不是**新的缺口
// ---------------------------------------------------------------------------
//
// ⚠ 这是一处**必须显式登记的规格缺口**（交 audit / Leader 裁决，不做静默处理）：
//   规格 §R-1 码表把 1 的触发条件写成「新增红 ≠ ∅ **或** 任一守卫段非 0」，同时 AC-1① 要求
//   「当前树默认态 ⇒ exit 0」。两条**同时成立不可达** —— 因为 `scripts/evidence-guard.mjs`
//   会**重跑全量套件并再判一次用例失败**（其 `decideVerdict` 的 `ok` 含 `failedFiles.length === 0`），
//   于是 10 条已登记红会让它同样 exit 1 ⇒ 默认态恒 1，R-1 的立意（区分新增红）落空。
//
//   处置（窄口径，且打印面显式点名，禁静默）：**只**对 evidence-guard 做一次归因尝试 ——
//   若它的非零**完全**由「已登记红的文件失败」构成，且它**独有的**判据（覆盖不变式 ①：
//   目标集 A ≡ 完成事件集 B、无 A\B / B\A 缺口、无 incomplete、未 spawn 前拒绝、|A|>0）全部齐备，
//   同时测试段自身已判 newRed = ∅ ⇒ 该非零记为 `attributed: registered-reds`，**不**再计一次红。
//   其余任何形态（缺口 / 越界 / incomplete / rejected / 失败文件不在登记面 / 测试段已有新增红）
//   一律**照常判红**。
//
//   为什么要读它的 `--json` 而不自己重算：C-2 明令「有没有跑全」的判据**单源** = evidence-guard；
//   本件只消费它的 verdict 字段，不复制它的任何判定。

/** 解析 evidence-guard 的 `--json` 判定面（解析失败 ⇒ null，归因随即不成立）。 */
export function parseGuardVerdict(text) {
  try {
    const parsed = JSON.parse(String(text ?? ''));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** 路径归一（跨盘符 / 大小写 / 分隔符比较用）。 */
function normalizeForCompare(target, base) {
  return path.resolve(base ?? PKG_ROOT, String(target)).replace(/\\/g, '/').toLowerCase();
}

/**
 * 尝试把 evidence-guard 的非零归因为「已登记红的第二次表述」。
 * @param {object} input
 * @param {string} input.segmentId
 * @param {string|null} input.scriptPath
 * @param {number|null} input.exit
 * @param {object|null} input.verdict evidence-guard 的 `--json` 判定面
 * @param {object[]} input.entries 登记项（用其 `file` 建登记文件面）
 * @param {string[]} input.newRed 测试段已判出的新增红（空集才可能归因）
 * @returns {{attributed: boolean, reason: string, detail: object}|null} 不适用 ⇒ null
 */
export function attributeGuardRed(input) {
  const { scriptPath, exit, verdict, entries = [], newRed = [] } = input ?? {};
  const basename = scriptPath ? path.basename(scriptPath).replace(/\.[cm]?js$/i, '') : '';
  if (basename !== 'evidence-guard') return null;
  if (exit === 0) return null;

  const blockers = [];
  if (!verdict) blockers.push('未取到 verdict（--json 解析失败）');
  const failedFiles = verdict?.failedFiles ?? [];
  if (verdict) {
    if (verdict.rejected === true) blockers.push('rejected（spawn 前拒绝 ⇒ 环境/用法级）');
    if (!(Number(verdict.aSize) > 0)) blockers.push('目标文件集为空（|A| > 0 不成立）');
    if ((verdict.missingInB ?? []).length > 0) blockers.push('覆盖缺口 A\\B = ' + verdict.missingInB.length);
    if ((verdict.extraInB ?? []).length > 0) blockers.push('越界完成事件 B\\A = ' + verdict.extraInB.length);
    if ((verdict.incompleteFiles ?? []).length > 0) {
      blockers.push('incomplete 完成事件 = ' + verdict.incompleteFiles.length);
    }
    if (failedFiles.length === 0) blockers.push('无失败文件（非零却不报失败面 ⇒ 不可归因）');
  }
  if (newRed.length > 0) blockers.push('测试段已判新增红 ' + newRed.length + ' 条 ⇒ 非「已登记面」');

  // 失败文件必须**全部**落在登记项声明的 file 面内（登记项本身就带 file 锚）
  const registeredFiles = new Set(entries.map((entry) => normalizeForCompare(entry?.file)));
  const outsideRegistered = failedFiles
    .map((file) => path.resolve(PKG_ROOT, String(file)))
    .filter((file) => !registeredFiles.has(normalizeForCompare(file)));
  if (outsideRegistered.length > 0) {
    blockers.push('失败文件不在登记面：' + outsideRegistered.map((file) => path.basename(file)).join('、'));
  }

  const detail = {
    failedFiles: failedFiles.length,
    aSize: verdict?.aSize ?? null,
    bSize: verdict?.bSize ?? null,
    registeredFiles: registeredFiles.size,
  };
  if (blockers.length > 0) {
    return { attributed: false, reason: blockers.join('；'), detail };
  }
  return {
    attributed: true,
    reason:
      '非零仅由已登记红的 ' +
      failedFiles.length +
      ' 个文件失败构成；覆盖不变式齐备（A=' +
      detail.aSize +
      ' ≡ B=' +
      detail.bSize +
      '，无 A\\B / B\\A / incomplete）',
    detail,
  };
}

// ---------------------------------------------------------------------------
// 退出码判定（唯一判定点）
// ---------------------------------------------------------------------------

/**
 * 三值码表判定（**唯一实现点**；优先级见文件头）。
 *
 * ⚠ 两处**必须显式**的口径（否则码表自相矛盾，见「段级归因」段的规格缺口登记）：
 *   ① **测试段的自身退出码不进「段红」判据** —— 它的裁定就是**名集**（R-1 的立意正是把
 *      「有失败」与「有新增红」分开）。故 `segments` 由调用方传入**非测试段**（守卫段）。
 *      但它的非零**不得**被静默忽略：TAP 一个失败都没报时按 `testsExitRed`（=1）处理。
 *   ② `attributed: registered-reds` 的守卫段不再计一次红（只对 evidence-guard，窄口径）。
 * @param {object} input
 * @param {boolean} [input.usageError]
 * @param {string}  [input.freshness]
 * @param {boolean} [input.registryOk]
 * @param {boolean} [input.unattributable]
 * @param {string[]} [input.newRed]
 * @param {boolean} [input.testsExitRed] 测试段非零但名集为空（不可归因到名集的红）
 * @param {{exit: number|null}[]} [input.segments] **非测试段**（守卫段）
 */
export function decideExitCode(input) {
  const {
    usageError = false,
    freshness = 'fresh',
    registryOk = true,
    unattributable = false,
    newRed = [],
    testsExitRed = false,
    segments = [],
  } = input ?? {};
  if (usageError) return EXIT_UNMEASURED;
  if (isFreshnessBlocking(freshness)) return EXIT_UNMEASURED;
  if (!registryOk) return EXIT_UNMEASURED;
  if (unattributable) return EXIT_UNMEASURED;
  if (newRed.length > 0) return EXIT_RED;
  if (testsExitRed) return EXIT_RED;
  // 守卫段红：`attributed: registered-reds` 的段（仅 evidence-guard，且经窄口径归因）**不**再计一次红，
  //   理由见上方「段级归因」段的规格缺口登记。
  if (segments.some((segment) => segment.exit !== 0 && segment.attributed !== true)) return EXIT_RED;
  return EXIT_GREEN;
}

// ---------------------------------------------------------------------------
// 子进程（取码纪律：spawn + close 直取）
// ---------------------------------------------------------------------------

/**
 * 跑一个子进程并直取其退出码（`child.on('close', code)`，**不经 shell / 管道 / `$?`**）。
 * @param {string} command
 * @param {string[]} args
 * @param {object} options spawn 选项
 * @param {{captureStdout?: boolean}} [io] `captureStdout` ⇒ stdout 改为 pipe 并随结果返回（判定面仍只认退出码）
 * @returns {Promise<{exit: number|null, durMs: number, error: string|null, stdout: string}>}
 */
function runChild(command, args, options, io = {}) {
  const captureStdout = io.captureStdout === true;
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const chunks = [];
    let settled = false;
    const settle = (payload) => {
      if (settled) return;
      settled = true;
      resolve({ stdout: Buffer.concat(chunks).toString('utf8'), ...payload });
    };
    let child;
    try {
      child = spawn(
        command,
        args,
        captureStdout ? { ...options, stdio: ['ignore', 'pipe', 'inherit'] } : options,
      );
    } catch (error) {
      settle({ exit: null, durMs: Date.now() - startedAt, error: String(error?.message ?? error) });
      return;
    }
    if (captureStdout && child.stdout) {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => chunks.push(Buffer.from(chunk, 'utf8')));
    }
    child.on('error', (error) => {
      settle({ exit: null, durMs: Date.now() - startedAt, error: String(error?.message ?? error) });
    });
    child.on('close', (code) => {
      settle({ exit: code, durMs: Date.now() - startedAt, error: null });
    });
  });
}

/** 子进程环境：剔除会让运行器**静默退化**的继承标记（与 evidence-guard 同源理由）。 */
export function buildChainEnv(baseEnv) {
  const env = { ...(baseEnv ?? process.env) };
  // `NODE_TEST_CONTEXT` = 运行器给「测试子进程」打的标记；继承下来会让本段拉起的运行器
  //   不产出 TAP / 不报用例，而退出码仍可为 0 —— 正是本链要消除的「假绿」形态。
  delete env.NODE_TEST_CONTEXT;
  return env;
}

// ---------------------------------------------------------------------------
// 环境段（判据单源：scripts/dev/link-host-deps.mjs --check）
// ---------------------------------------------------------------------------

async function runEnvSegment(workDir) {
  const scriptPath = path.join(PKG_ROOT, ENV_JUDGE_REL);
  if (!fs.existsSync(scriptPath)) {
    return { exit: null, durMs: 0, output: '', missing: true };
  }
  const logPath = path.join(workDir, 'env-check.log');
  const fd = fs.openSync(logPath, 'w');
  let result;
  try {
    result = await runChild(process.execPath, [scriptPath, '--check'], {
      cwd: PKG_ROOT,
      env: buildChainEnv(),
      stdio: ['ignore', fd, fd],
    });
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      /* noop */
    }
  }
  let output = '';
  try {
    output = fs.readFileSync(logPath, 'utf8');
  } catch {
    output = '';
  }
  return { ...result, output, missing: false };
}

// ---------------------------------------------------------------------------
// 渲染面（人类可读 + 机器可读）
// ---------------------------------------------------------------------------

function padRight(text, width) {
  const value = String(text ?? '');
  return value + ' '.repeat(Math.max(0, width - value.length));
}

function exitLabel(code) {
  if (code === null || code === undefined) return 'SPAWN-ERROR';
  return String(code);
}

/** 段级关键读数（人类块用；不参与判定）。 */
function segmentReading(segment) {
  if (segment.error) return 'spawn 失败：' + segment.error;
  if (segment.exit === null) return '取码失败（未测量）';
  if (segment.kind === 'builtin') return segment.reading ?? '（见汇总块）';
  if (segment.exit === 0) return 'GREEN';
  if (segment.attributed === true) {
    return 'RED 但归因=已登记红（覆盖不变式齐备，不计新增缺口）';
  }
  if (segment.exit === 1) return 'RED';
  return 'UNMEASURED（守卫自身未能判定：usage / 环境错）';
}

function renderGuidance(freshness, envSegment, landingDirs) {
  const lines = [];
  lines.push(
    CHAIN_TAG +
      ' 环境段不可用（freshness=' +
      freshness +
      '，env 段 exit=' +
      exitLabel(envSegment.exit) +
      '）⇒ exit 2（**未测量**，不是「代码红了」）',
  );
  if (landingDirs.length > 0) {
    lines.push(CHAIN_TAG + '   在场闭包：' + landingDirs.map((dir) => path.basename(dir)).join('、'));
    lines.push(CHAIN_TAG + '   有旧闭包在场时不得静默复用（坐标不可核 ⇒ 拒绝判绿）');
  } else {
    // `absent`：无闭包可复用**且** asar 不可核 ⇒ 依赖无从装载。这一步必须挡在跑测试段之前，
    //   否则装载失败会以「文件级新增红」进名集，把环境问题读成代码红（B-1 病态）。
    lines.push(CHAIN_TAG + '   且 vendor/host-deps 下**没有任何闭包在场**（无复用面，也无从验证）');
    lines.push(CHAIN_TAG + '   ⇒ 宿主依赖不可装载：此时测试段的红是**装载失败**，不是代码红（禁读作「新增红」）');
    lines.push(CHAIN_TAG + '   ⇒ 后续段一律 SKIPPED(env)：环境不可测量时任何「段红」都不成立（码表优先级 环境(2) > 新增红(1)）');
  }
  lines.push(CHAIN_TAG + '   修法（任选其一，均可执行）：');
  if (landingDirs.length === 0) {
    lines.push(CHAIN_TAG + '     1) PSWARM_HOST_ASAR=<app.asar 绝对路径> npm test        ← 先确认 asar 落点；无闭包时 pretest 会「首次自动抽取」后进链');
    lines.push(CHAIN_TAG + '     2) PSWARM_HOST_ASAR=<...> npm run deps:host:extract     ← 显式重抽样依赖闭包');
    lines.push(CHAIN_TAG + '     3) node scripts/dev/link-host-deps.mjs --check          ← 看诊断矩阵（asar 是否可核）');
  } else {
    lines.push(CHAIN_TAG + '     1) node scripts/dev/link-host-deps.mjs --check        ← 看诊断矩阵');
    lines.push(CHAIN_TAG + '     2) npm run deps:host:extract                           ← 重抽样依赖闭包');
    lines.push(CHAIN_TAG + '     3) PSWARM_HOST_ASAR=<app.asar 绝对路径> npm test       ← asar 落点不对时');
  }
  const tail = String(envSegment.output ?? '')
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .slice(-6);
  if (tail.length > 0) {
    lines.push(CHAIN_TAG + '   环境段输出（末 6 行）：');
    for (const line of tail) lines.push(CHAIN_TAG + '     | ' + line);
  }
  return lines;
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function parseCli(argv) {
  const options = { segments: null, help: false, errors: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i]);
    if (arg === '-h' || arg === '--help') {
      options.help = true;
      continue;
    }
    if (arg === '--segments') {
      const next = argv[i + 1];
      if (next === undefined || String(next).startsWith('--')) {
        options.errors.push('--segments 需要一个值');
        continue;
      }
      i += 1;
      if (options.segments !== null) options.errors.push('--segments 重复给值（只允许一处）');
      options.segments = String(next);
      continue;
    }
    if (arg.startsWith('--segments=')) {
      if (options.segments !== null) options.errors.push('--segments 重复给值（只允许一处）');
      options.segments = arg.slice('--segments='.length);
      continue;
    }
    options.errors.push('未知参数：' + arg);
  }
  return options;
}

/**
 * 多 reporter 能力探测（一次性；不支持则降级为单 tap 并记入 `degraded[]`）。
 * 判据只看**退出码**（直取），不看输出文本。
 */
async function probeMultiReporter(workDir) {
  const probeFile = path.join(workDir, 'reporter-probe.test.js');
  const probeTap = path.join(workDir, 'reporter-probe.tap');
  fs.writeFileSync(probeFile, "import test from 'node:test';\ntest('reporter-probe', () => {});\n", 'utf8');
  const result = await runChild(
    process.execPath,
    [
      '--test',
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=tap',
      '--test-reporter-destination=' + probeTap,
      probeFile,
    ],
    { cwd: PKG_ROOT, env: buildChainEnv(), stdio: ['ignore', 'ignore', 'ignore'] },
  );
  let tapWritten = false;
  try {
    tapWritten = fs.statSync(probeTap).size > 0;
  } catch {
    tapWritten = false;
  }
  return result.exit === 0 && tapWritten;
}

function buildTestSegmentArgs(tapPath, multiReporter) {
  const args = [];
  for (const rel of PRELOAD_RELS) {
    const abs = path.join(PKG_ROOT, rel);
    // `--import` 收的是 **ESM 说明符**：Windows 盘符绝对路径不是合法说明符（实测
    //   `ERR_UNSUPPORTED_ESM_URL_SCHEME: Received protocol 'd:'`）⇒ 一律转 `file://` URL。
    if (fs.existsSync(abs)) args.push('--import', pathToFileURL(abs).href);
  }
  args.push('--test');
  if (multiReporter) {
    args.push(
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=tap',
      '--test-reporter-destination=' + tapPath,
    );
  } else {
    args.push('--test-reporter=tap', '--test-reporter-destination=' + tapPath);
  }
  args.push(TEST_GLOB);
  return args;
}

async function main() {
  const options = parseCli(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(USAGE + '\n');
    process.exitCode = EXIT_GREEN;
    return;
  }

  const spec = parseSegmentsSpec(options.segments);
  const usageErrors = [...options.errors, ...spec.errors];
  if (usageErrors.length > 0) {
    process.stderr.write(CHAIN_TAG + ' 用法错（未做任何测量，exit 2）：\n');
    for (const reason of usageErrors) process.stderr.write(CHAIN_TAG + '   - ' + reason + '\n');
    process.stderr.write('\n' + USAGE + '\n');
    process.exitCode = EXIT_UNMEASURED;
    return;
  }

  // 段路径解析：全部先解析，任一落空 ⇒ 用法错（点名该段），未 spawn 任何东西。
  const unresolved = [];
  for (const segment of spec.segments) {
    if (segment.kind === 'builtin') continue;
    const resolved = resolveSegmentScript(segment.name);
    if (resolved === null) unresolved.push(segment);
    else segment.scriptPath = resolved;
  }
  if (unresolved.length > 0) {
    process.stderr.write(CHAIN_TAG + ' 用法错：段路径三步解析全落空（未做任何测量，exit 2）：\n');
    for (const segment of unresolved) {
      process.stderr.write(CHAIN_TAG + '   - ' + segment.name + '（包根相对 / 去 packages 前缀 / 绝对路径 均不存在）\n');
    }
    process.exitCode = EXIT_UNMEASURED;
    return;
  }

  const knownRedPath = path.join(PKG_ROOT, KNOWN_RED_REL);
  let registry = null;
  let registryReadError = null;
  try {
    registry = JSON.parse(fs.readFileSync(knownRedPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    registryReadError = String(error?.message ?? error);
  }
  const registryCheck = registryReadError
    ? { ok: false, reasons: ['登记集不可读：' + knownRedPath + '（' + registryReadError + '）'], entries: [] }
    : validateRegistry(registry);

  /** 段清单里是否声明了内建 `tests` 段（没声明 ⇒ 名集判定整体不适用，见下方 neutral 读数）。 */
  const testsDeclared = spec.segments.some(
    (segment) => segment.kind === 'builtin' && segment.name === 'tests',
  );

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-chain-'));
  const tapPath = path.join(workDir, TAP_DEST_NAME);
  const degraded = [];
  const segmentsDone = [];
  /** 环境对等注入留痕（不是降级，但要显式可见）。 */
  const envParity = [];
  // 环境段读数需在 try 之外参与汇总 ⇒ 提到外层声明（未测量前保持中立初值）
  let envSegment = { exit: null, durMs: 0, output: '', missing: true };
  let landingDirs = [];
  let freshness = 'fresh';
  /** 与 `freshness` 正交的「来源」读数（`verified` / `first-extract`）：只改措辞，不参与判定。 */
  let freshnessOrigin = 'verified';

  try {
    // ── 环境段（SEG-0 语义；读数行**不以 SEG 开头**，避免与 6 行段头混淆）──
    envSegment = await runEnvSegment(workDir);
    landingDirs = vendorLandingDirs();
    freshnessOrigin = readFreshnessOrigin();
    freshness = envSegment.missing
      ? 'unverifiable'
      : classifyFreshness({
          envExit: envSegment.exit,
          vendorPresent: landingDirs.length > 0,
          origin: freshnessOrigin,
        });
    if (freshness === 'absent') {
      // 不阻断是本批病态（B-1）：无闭包 + 坐标不可核 ⇒ 装载失败会被读作「新增红」。
      degraded.push(
        '环境段：asar 不可核 且 vendor 根不在场（freshness=absent）⇒ 环境**不可测量** ⇒ 后续段 SKIPPED(env)，禁把装载失败读作代码红',
      );
    }
    if (freshness === 'extracted') {
      degraded.push(
        '环境段：本次闭包由 pretest「首次自动抽取」建立（freshness=extracted，origin=first-extract）⇒ 已过 FRESH 复检，但**未经事前已验证**；读数如实标出，不冒充 fresh',
      );
    }
    process.stdout.write(
      CHAIN_TAG +
        ' ENV env-check exit=' +
        exitLabel(envSegment.exit) +
        ' dur=' +
        envSegment.durMs +
        'ms freshness=' +
        freshness +
        ' origin=' +
        freshnessOrigin +
        '\n',
    );

    if (isFreshnessBlocking(freshness)) {
      for (const line of renderGuidance(freshness, envSegment, landingDirs)) process.stdout.write(line + '\n');
      for (let index = 0; index < spec.segments.length; index += 1) {
        const segment = spec.segments[index];
        process.stdout.write(
          'SEG ' + (index + 1) + '/' + spec.segments.length + ' ' + segment.id + ' SKIPPED(env)\n',
        );
      }
      const exitCode = decideExitCode({ freshness, registryOk: registryCheck.ok });
      const readout = {
        schemaVersion: 1,
        freshness,
        freshnessOrigin,
        segments: [],
        failNames: [],
        newRed: [],
        registeredHit: [],
        registryStale: [],
        unattributable: false,
        envParity,
        degraded,
        exitCode,
      };
      process.stdout.write(
        CHAIN_TAG + ' 新增红（未测量：环境段不可用 ⇒ 本列无意义，不打印 0）\n',
      );
      process.stdout.write(
        CHAIN_TAG +
          ' 环境不可测量 ⇒ 测试段未跑：本态下**不得**把任何「装载失败」读作新增红（freshness=' +
          freshness +
          '）\n',
      );
      process.stdout.write('READOUT ' + JSON.stringify(readout) + '\n');
      process.exitCode = exitCode;
      return;
    }

    // ── 多 reporter 能力探测（一次性）──
    const multiReporter = await probeMultiReporter(workDir);
    if (!multiReporter) {
      degraded.push(
        '测试段：宿主不支持多 reporter（spec+tap 双 destination）⇒ 降级为单 tap，人类可读性由汇总块承担',
      );
    }

    // ── 段执行：**无条件全跑**（唯二前置短路已在上面走完）──
    const total = spec.segments.length;
    for (let index = 0; index < total; index += 1) {
      const segment = spec.segments[index];
      const isTests = segment.kind === 'builtin' && segment.name === 'tests';
      // evidence-guard 会**重跑全量套件并再判一次用例失败** ⇒ 需读它的 `--json` 判定面做归因
      //   （见上方「段级归因」段；其余守卫不适用，一律照常判红）。
      const isEvidenceGuard =
        segment.kind === 'file' && path.basename(segment.scriptPath).replace(/\.[cm]?js$/i, '') === 'evidence-guard';
      const command = process.execPath;
      const args = isTests
        ? buildTestSegmentArgs(tapPath, multiReporter)
        : isEvidenceGuard
          ? [segment.scriptPath, ...segment.argv, '--json']
          : [segment.scriptPath, ...segment.argv];
      // ── 环境对等（evidence-guard 专有）──
      // 该守卫**逐文件再 spawn 一次运行器**，其子进程只带 `isolated-home.preload.mjs`，
      //   不带 `host-dep-fallback.mjs` ⇒ 在那套环境里宿主依赖根本不可解析，291 个文件里有
      //   约 120 个因 import 失败而红 —— 与「有没有跑全」无关，却会让本段恒红，
      //   于是「红绿不可归因」这个本批要消除的形态会以另一种方式回来（实测读数见 exec 报告）。
      // 处置：把与测试段同一份依赖侧 preload 经 `NODE_OPTIONS` 注入给它（**不**注入
      //   `isolated-home.preload.mjs`：隔离根是测试段的语义，守卫自己会逐运行器派生），
      //   使其嵌套运行器与测试段处在同一依赖面。禁改 `scripts/evidence-guard.mjs`（C-1），
      //   故走 env 通道而不是改它的 argv 构造。
      const segmentEnv = buildChainEnv();
      if (isEvidenceGuard) {
        const fallbackAbs = path.join(PKG_ROOT, PRELOAD_RELS[1]);
        if (fs.existsSync(fallbackAbs)) {
          const inject = '--import "' + pathToFileURL(fallbackAbs).href + '"';
          segmentEnv.NODE_OPTIONS = segmentEnv.NODE_OPTIONS
            ? segmentEnv.NODE_OPTIONS + ' ' + inject
            : inject;
          envParity.push('evidence-guard: NODE_OPTIONS 追加 ' + inject);
        } else {
          degraded.push('evidence-guard：宿依赖 preload 不在场 ⇒ 其嵌套运行器与测试段不同环境');
        }
      }
      const result = await runChild(
        command,
        args,
        { cwd: PKG_ROOT, env: segmentEnv, stdio: 'inherit' },
        { captureStdout: isEvidenceGuard },
      );
      if (isEvidenceGuard && result.stdout.length > 0) {
        // 它的 stdout 是它自己的 `--json` verdict（本件只转述，不改写、不重算）
        process.stdout.write(result.stdout.endsWith('\n') ? result.stdout : result.stdout + '\n');
      }
      const record = {
        index: index + 1,
        total,
        id: segment.id,
        kind: segment.kind === 'builtin' ? 'builtin' : 'file',
        exit: result.exit,
        durMs: result.durMs,
        error: result.error,
        reading: null,
        attributed: null,
        attribution: null,
      };
      // TAP 名集解析紧贴测试段（后续段与它无关，但读数要尽早缺省可判）
      if (isTests) {
        let tapText = '';
        try {
          tapText = fs.readFileSync(tapPath, 'utf8');
        } catch {
          tapText = '';
        }
        const evaluated = evaluateTap(tapText, registry);
        evaluateTapResult = evaluated;
        record.reading =
          '失败名集 ' +
          evaluated.failNames.length +
          ' / TAP #fail ' +
          String(evaluated.failCount) +
          ' / 登记命中 ' +
          evaluated.registeredHit.length +
          ' / 新增红 ' +
          evaluated.newRed.length +
          (tapText.length === 0 ? '（TAP 未产出 ⇒ 不可归因）' : '');
        if (tapText.length === 0) {
          degraded.push('测试段：TAP 通道未产出内容（名集不可信 ⇒ 按不可归因处理）');
        }
      }
      if (isEvidenceGuard) {
        const attribution = attributeGuardRed({
          segmentId: segment.id,
          scriptPath: segment.scriptPath,
          exit: result.exit,
          verdict: parseGuardVerdict(result.stdout),
          entries: registryCheck.entries,
          newRed: (evaluateTapResult ?? NEUTRAL_EVALUATION).newRed,
        });
        if (attribution) {
          record.attributed = attribution.attributed;
          record.attribution = attribution;
        }
        if (result.exit !== 0 && !(attribution && attribution.attributed)) {
          // 归因不成立时把它自己的原因行抬到显眼处（禁静默降级）
          degraded.push(
            'evidence-guard 判红且**不可**归因为已登记面：' +
              (attribution ? attribution.reason : '未取到 --json verdict'),
          );
        }
      }
      segmentsDone.push(record);
      process.stdout.write(
        'SEG ' + record.index + '/' + record.total + ' ' + record.id + ' exit=' + exitLabel(record.exit) + ' dur=' + record.durMs + 'ms\n',
      );
    }
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      /* noop */
    }
  }

  // ── 汇总块 ──
  // 名集判定只在声明了内建 `tests` 段时适用：没声明 ⇒ 本列无可判之名（不是「无新增红」，
  //   也不是「不可归因」）⇒ 取中立读数，退出码只由各段退出码决定。
  const evaluated = testsDeclared ? (evaluateTapResult ?? evaluateTap('', registry)) : NEUTRAL_EVALUATION;
  // 测试段的裁定面是**名集**（见 decideExitCode 注释①）；其退出码只在「一个失败都没报」时兜底判红。
  const testsSegmentRecord = segmentsDone.find(
    (segment) => segment.kind === 'builtin' && segment.id === 'tests',
  );
  const testsExitRed =
    testsDeclared &&
    Boolean(testsSegmentRecord) &&
    testsSegmentRecord.exit !== 0 &&
    evaluated.failNames.length === 0;
  if (testsExitRed) {
    degraded.push(
      '测试段退出码非零（' +
        exitLabel(testsSegmentRecord.exit) +
        '）但 TAP 一个失败都没报 ⇒ 按「跑了且判红」处理（不可归因到名集，禁判绿）',
    );
  }
  const exitCode = decideExitCode({
    freshness,
    registryOk: registryCheck.ok,
    unattributable: evaluated.unattributable,
    newRed: evaluated.newRed,
    testsExitRed,
    segments: segmentsDone.filter((segment) => segment.kind !== 'builtin'),
  });

  process.stdout.write('\n' + CHAIN_TAG + ' === 段表（' + segmentsDone.length + ' 段；环境段单列于上）===\n');
  const idWidth = Math.max(
    4,
    ...segmentsDone.map((segment) => String(segment.id).length),
  );
  process.stdout.write('  ' + padRight('#', 3) + padRight('段', idWidth + 2) + padRight('exit', 7) + '关键读数\n');
  for (const segment of segmentsDone) {
    process.stdout.write(
      '  ' +
        padRight(String(segment.index), 3) +
        padRight(segment.id, idWidth + 2) +
        padRight(exitLabel(segment.exit), 7) +
        segmentReading(segment) +
        '\n',
    );
  }
  process.stdout.write(
    CHAIN_TAG +
      ' freshness=' +
      freshness +
      (freshnessOrigin === 'first-extract'
        ? '（origin=first-extract：本闭包由 pretest 首次自动抽取建立，**未经事前已验证** ⇒ 不冒充 fresh）'
        : '') +
      '\n',
  );

  // 段级归因必须显式（禁静默）：evidence-guard 会再判一次用例失败，其非零可能是已登记红的第二次表述。
  for (const segment of segmentsDone) {
    if (!segment.attribution) continue;
    process.stdout.write(
      CHAIN_TAG +
        ' ATTRIBUTED ' +
        segment.id +
        ' exit=' +
        exitLabel(segment.exit) +
        ' ⇒ ' +
        (segment.attributed ? '已登记红' : '不可归因') +
        '（' +
        segment.attribution.reason +
        '）\n',
    );
  }
  if (testsDeclared) {
    process.stdout.write(
      CHAIN_TAG +
        ' 登记红命中 ' +
        evaluated.registeredHit.length +
        '/' +
        registryCheck.entries.length +
        '\n',
    );
    if (evaluated.newRed.length === 0) {
      process.stdout.write(CHAIN_TAG + ' 新增红 0（无）\n');
    } else {
      process.stdout.write(CHAIN_TAG + ' 新增红 ' + evaluated.newRed.length + '\n');
    }
  } else {
    process.stdout.write(CHAIN_TAG + ' 新增红（未判定：段清单未声明内建 tests 段 ⇒ 本列无可判之名）\n');
  }
  if (!registryCheck.ok) {
    process.stdout.write(CHAIN_TAG + ' 登记集不可用（入 2 档：未测量 / 不可归因）\n');
    for (const reason of registryCheck.reasons) process.stdout.write(CHAIN_TAG + '   ⚠ ' + reason + '\n');
  }
  if (evaluated.unattributable) {
    process.stdout.write(
      CHAIN_TAG +
        ' ⚠ 不可归因：失败名集 ' +
        evaluated.failNames.length +
        ' ≠ TAP #fail ' +
        String(evaluated.failCount) +
        ' ⇒ 名集不可信（既不判绿也不判红）\n',
    );
  }

  // 登记红逐条明细：**登记红仍要打印**（不许因为「不算失败」就不打）
  if (evaluated.registeredHit.length > 0) {
    process.stdout.write(CHAIN_TAG + ' === 登记红明细（已裁决面，不算失败）===\n');
    const entries = registryCheck.entries;
    for (const name of evaluated.registeredHit) {
      const entry = entries.find((candidate) => matchEntryId(name, candidate?.id));
      process.stdout.write(
        CHAIN_TAG + ' REGISTERED-RED ' + name + '   ← ' + (entry?.cause ?? '（登记项缺失）') + '\n',
      );
    }
  }

  // 新增红点名（逐名一行）
  for (const name of evaluated.newRed) {
    process.stdout.write(CHAIN_TAG + ' NEW-RED ' + name + '\n');
  }

  // 应销账点名（不阻断，exit 不变）
  for (const id of evaluated.registryStale) {
    process.stdout.write(CHAIN_TAG + ' REGISTRY_STALE ' + id + '（已转绿，应销账）\n');
  }

  for (const note of envParity) {
    process.stdout.write(CHAIN_TAG + ' ENV-PARITY ' + note + '\n');
  }
  if (testsSegmentRecord) {
    process.stdout.write(
      CHAIN_TAG +
        ' TESTS-SEGMENT exit=' +
        exitLabel(testsSegmentRecord.exit) +
        ' 裁定面=名集（新增红 ' +
        evaluated.newRed.length +
        '）⇒ ' +
        (testsExitRed ? '不可归因到名集，判红' : '不重复计入「段红」') +
        '\n',
    );
  }
  // 降级必须显式（人类块 + 机读 degraded[]）
  for (const note of degraded) {
    process.stdout.write(CHAIN_TAG + ' DEGRADED ' + note + '\n');
  }

  const readout = {
    schemaVersion: 1,
    freshness,
    freshnessOrigin,
    segments: segmentsDone.map((segment) => {
      const row = { id: segment.id, exit: segment.exit, durMs: segment.durMs };
      if (segment.attribution) {
        row.attributed = segment.attributed === true;
        row.attribution = segment.attribution.reason;
      }
      return row;
    }),
    failNames: evaluated.failNames,
    newRed: evaluated.newRed,
    registeredHit: evaluated.registeredHit,
    registryStale: evaluated.registryStale,
    unattributable: evaluated.unattributable,
    envParity,
    degraded,
    exitCode,
  };
  process.stdout.write(CHAIN_TAG + ' 结论：' + (exitCode === 0 ? 'GREEN' : exitCode === 1 ? 'RED' : 'UNMEASURED') + '（exit=' + exitCode + '）\n');
  process.stdout.write('READOUT ' + JSON.stringify(readout) + '\n');
  process.exitCode = exitCode;
}

let evaluateTapResult = null;

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
const selfPath = path.resolve(SELF).toLowerCase();
if (invokedPath && invokedPath === selfPath) {
  main().catch((error) => {
    process.stderr.write(CHAIN_TAG + ' 执行器自身异常（未测量，exit 2）：' + String(error?.stack ?? error) + '\n');
    process.exitCode = EXIT_UNMEASURED;
  });
}
