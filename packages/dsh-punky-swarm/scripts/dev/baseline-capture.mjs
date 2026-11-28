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

// 运行基线采集器（批 `punky-run-baseline` · lane `e1-capture` · 规格 `plan/00-run-baseline.md`）。
//
// ── 存在理由 ────────────────────────────────────────────────────────────────────────────────
// 新运行基线（`baselines/run-baseline.json`）只收**两个真实运行读数**：
//   轨一 = plain-node 全量套件的运行器量纲（文件数 / 用例数 / 结局分布 / 失败名集 / 链退出码）；
//   轨二 = 真宿主 `suite_selfcheck` 的四类 check 状态 + spec 数 + 退出码。
// 两条轨都**带坐标**（引擎版本 / 登记名集 sha256 / 用例基数 / 宿主外壳版本 / 工具数 / 宿主包版本），
// 守卫先判坐标、后判名集，于是「基线过期」与「代码退化」在结构上可分（规格 §四）。
//
// 本件只做**采集与拼装**，不做判定权威：落盘动作归 Leader（单写者，C-1）。
// 因此三条硬边界：
//   ① **默认绝不写 `baselines/**`**：输出到 stdout，或 `--out=<baselines 之外路径>`；
//      一旦 `--out` 解析进 `baselines/` ⇒ exit 2 并点名（R-2 / AC-7）。
//   ② **不手抄任何坐标**（C-7）：`coord` 每个非 null 值都在采集时从运行时面取，并把取值来源写进
//      `coordSource`；取不到就写 `null` + `unmeasurable.reason`，**禁**把文档里的版本号敲进 JSON。
//   ③ **不新造量纲**（C-2）：不数源码里的 `test(` / `assert.` 调用点 —— 那是旧词法基线，
//      与运行器读数无可换算关系（规格 P-1）。
//
// ── 与 `test-chain.mjs` 的关系：消费，不改写（C-5）─────────────────────────────────────────
// 轨一**不做第二套解析**，直接 import 链的既有单一实现：
//   `parseTapFailNames`（TAP 名集词法）、`evaluateTap`（名集比对）、`classifyFailNames`（边界匹配集合差）、
//   `decideExitCode`（0/1/2 三值码表）、`validateRegistry`（登记集纪律）、`buildChainEnv`（子进程环境）。
// 于是「采集器判出的红」与「`npm test` 判出的红」同源同码，不会出现两套量纲（P-1 的复发形态）。
//
// ── 轨一取数路径（两段，各有唯一来源）──────────────────────────────────────────────────────
//   a) **量值面**（tests/pass/fail/skipped/todo/files/名集）：本件自己拉起一次
//      `node --test --test-reporter=tap <dest> test/*.test.js`（参数逐字镜像 test-chain 的 tests 段，
//      含 isolated-home preload），因为**链的 READOUT 不含 TAP 汇总行**（它只出失败名集）。
//      自洽等式 `cases == pass + fail + skipped + todo` 在此面强制成立（破 ⇒ 未测量，exit 2）。
//   b) **链判定面**（`track1.exitCode`）：默认 `--chain=full` 真跑一次
//      `node scripts/dev/test-chain.mjs --segments=<package.json#scripts.test 的值>`，
//      直取其退出码与 `READOUT`；`--chain=tests` 是快路径（复用 a 面的 TAP，按链的纯函数算
//      `--segments=tests` 的等价码，省一次全量 + evidence-guard 的重跑）。
//      两面的失败名集**必须一致**（不一致 ⇒ 名集不可信 ⇒ 未测量），这是 a/b 的交叉护栏。
//
// ── 轨二取数路径（宿主内工具，plain node 侧只有两条合法入口）────────────────────────────────
//   `suite_selfcheck` 是**宿主进程内**的工具；plain node 侧既解析不到宿主包
//   （`@deepseek-ai/dsh-tools` / `@deepseek-ai/cordis` 均 `MODULE_NOT_FOUND`，本件实机核过），
//   也拿不到 `ctx.tools` / `ctx.subagents`。因此本件**不假装**能自测轨二，只接受两种注入：
//     `--track2=<raw.json>`  ：工具返回体的原始 JSON（首选，字段最全，含 `checks[].readout`）；
//     `--track2-text=<text>` ：工具的**渲染文本**（`suite_selfcheck exitCode=… ｜<summary>｜specs=N｜…`，
//                              `lib/tools/selfcheck.js#buildSuiteSelfcheck` 的 `render` 是声明格式）。
//   两者皆缺 ⇒ 轨二未测量 ⇒ exit 2（**不**把轨二标绿，也**不**拿 null 冒充读数）。
//   ⚠ 渲染文本面**不含** `checks[].readout`，故 `coord.hostHostVersion` 在文本面下不可得 ⇒
//     写 `null` + `unmeasurable`（见 `unmeasurableNotes`），要闭合必须走 `--track2=<raw.json>`。
//
// ── 退出码（两种模式，各自闭集）────────────────────────────────────────────────────────────
//   采集模式：`{0, 2}` —— 0 = 已产出契约 JSON；2 = 未测量 / 用法错 / 落点违规（**判红不归本件**，§五）。
//   检查模式（`--check`）：`{0, 1, 2}` —— 逐字实现规格 §四 的八序短路表（优先级 2 > 1 > 0）。
//   ⚠ 这两条不矛盾：AC-10 的 `⊂ {0,2}` 约束的是**采集模式**（判红归守卫）；`--check` 是判定面镜像。
//
// ── 落点纪律（C-10 / 0w）───────────────────────────────────────────────────────────────────
//   TAP 与临时件一律 `fs.mkdtempSync(os.tmpdir())` 下自建并自清；**禁**写真实主目录、禁往仓内落临时件。
//
// 用法：
//   node scripts/dev/baseline-capture.mjs [选项]
//     --out=<path>              写 JSON 到该路径（默认 stdout；解析进 baselines/ ⇒ exit 2）
//     --reason=<text>           meta.reason（重冻事由；缺省给显式待填占位，禁空串）
//     --track2=<path>           轨二：suite_selfcheck 原始 JSON（首选）
//     --track2-text=<path>      轨二：suite_selfcheck 渲染文本（次选）
//     --reverse-control=<path>  有牙证据：反向对照调用（sample/probeArgs）的原始 JSON
//     --reverse-control-text=<path> 有牙证据：反向对照调用的渲染文本
//     --track1=<path>           复用既有轨一读数（跳过运行；`--check` 三态自检用）
//     --chain=full|tests        链判定面（默认 full）
//     --registry=<path>         登记集路径（默认 scripts/dev/known-red.json）
//     --dsh-home=<path>         宿主主目录（默认 %USERPROFILE%\.dsh，用于读 runtime.json）
//     --baseline=<path>         基线路径（默认 baselines/run-baseline.json，仅 `--check` 读）
//     --check                   与基线比对，给 0/1/2
//     -h | --help               用法，exit 0

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { engineVersion } from '../../lib/aip/tool-descriptor.js';
import { serializeBaseline } from '../baseline-snapshot-core.mjs';
import {
  buildChainEnv,
  decideExitCode,
  evaluateTap,
  parseTapFailNames,
  registrySha256,
  validateRegistry,
} from './test-chain.mjs';
// 判定与形态校验的**唯一实现点**（audit `GAP-A1-02`）：实现体在 `scripts/dev/baseline-decide.mjs`，
// 本件与守卫（`test/baseline-run-freshness.test.js`）都只 import。**禁**在本件重写一份 ——
// 两份实现会漂出「CLI 判 2、门禁判 0」这类两套都合法的静默错判（与 `registrySha256` 同一纪律）。
import {
  CHECK_IDS,
  CHECK_STATUSES,
  COORD_KEYS,
  FIELD_TABLE,
  KIND,
  SCHEMA_VERSION,
  decideBaselineExitCode,
  readPath,
  tallyConsistent,
  unmeasurableNotes,
  validateBaselineShape,
} from './baseline-decide.mjs';

/** R-3 的单一实现点转出：实现体在 `scripts/dev/test-chain.mjs#registrySha256`（本件与守卫都 import 它）。 */
export { registrySha256 };

/**
 * 判定面的**转出**（不是第二份实现）：实现体在 `scripts/dev/baseline-decide.mjs`。
 * 保留转出只为让既有探针/脚本的 `import ... from 'baseline-capture.mjs'` 不断链；
 * 全仓 `function decideBaselineExitCode` 的定义点必须恒为 **1**（GAP-A1-02 的验收读数）。
 */
export {
  CHECK_IDS,
  CHECK_STATUSES,
  COORD_KEYS,
  FIELD_TABLE,
  KIND,
  SCHEMA_VERSION,
  decideBaselineExitCode,
  readPath,
  tallyConsistent,
  unmeasurableNotes,
  validateBaselineShape,
};

const TAG = '[baseline-capture]';
const SELF = fileURLToPath(import.meta.url);
/** 包根：本文件位于 `<包根>/scripts/dev/` ⇒ 上溯两级（**禁**用 `process.cwd()`，同 test-chain 的 cwd 纪律）。 */
const PKG_ROOT = path.resolve(path.dirname(SELF), '..', '..');

const TEST_CHAIN_REL = path.join('scripts', 'dev', 'test-chain.mjs');
const KNOWN_RED_REL = path.join('scripts', 'dev', 'known-red.json');
const BASELINE_REL = path.join('baselines', 'run-baseline.json');
const TEST_GLOB = 'test/*.test.js';

/** 生成器标识（写进 `meta.generator`；也是 R-1 的「采集器在场」可核锚点）。 */
const GENERATOR = 'scripts/dev/baseline-capture.mjs';

/** 基线 schema 常量与轨二 `checks` 声明序都**不在本件定义**：它们是判定/形态面的词汇表，
 *  与判定函数同源（`scripts/dev/baseline-decide.mjs` 的 `SCHEMA_VERSION` / `KIND` / `CHECK_IDS` /
 *  `CHECK_STATUSES`），本件只 import —— 两处各写一份就会漂出「本件认的 schema ≠ 守卫认的 schema」。 */

/**
 * 测试段 preload 钩子（**镜像** `scripts/dev/test-chain.mjs#PRELOAD_RELS`）。
 * 为什么是镜像而不是 import：该常量未导出，而 C-5 明令本批不改写链的既有判据；
 *   为避免「静默漂移」，`detectPreloadDrift()` 在采集时从链源码里抽出同名数组并逐一比对，
 *   不一致即落 `unmeasurable`（advisory）+ 显式告警行。
 */
const PRELOAD_RELS = Object.freeze([path.join('test', 'helpers', 'isolated-home.preload.mjs')]);

// 码表常量（与 `test-chain.mjs` / `lib/tools/selfcheck.js` 逐字同源：0/1/2，优先级 2 > 1 > 0）
const EXIT_OK = 0;
const EXIT_RED = 1;
const EXIT_UNMEASURED = 2;

const USAGE = `${TAG} 运行基线采集器（采集 → 拼装 → 输出；落盘归 Leader）

用法：
  node scripts/dev/baseline-capture.mjs [--out=<path>] [--track2=<raw.json> | --track2-text=<text>]
  node scripts/dev/baseline-capture.mjs --check [--baseline=<path>]

轨一（plain-node 全量）：
  本件自己拉一次 TAP 取量值面（tests/pass/fail/skipped/todo/files/名集），
  并有 --chain=full（默认）真跑一次链取 track1.exitCode；--chain=tests 为快路径。

轨二（真宿主自检）：
  suite_selfcheck 只能在宿主进程内调用 ⇒ 本件接受 --track2（原始 JSON，首选）
  或 --track2-text（渲染文本，次选）；两者皆缺 ⇒ 未测量（exit 2，不标绿）。

退出码：
  采集模式 {0,2}：0 = 已产出契约 JSON；2 = 未测量 / 用法错 / 落点违规
  检查模式 {0,1,2}（--check）：逐字实现规格 §四 八序短路表，优先级 2 > 1 > 0

落盘：
  本件**默认绝不写 baselines/**；--out 解析进 baselines/ ⇒ exit 2 并点名。
`;

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

function uniqSorted(list) {
  return [...new Set(list.map((item) => String(item)))].sort((a, b) => a.localeCompare(b));
}

function readJsonFile(target) {
  return JSON.parse(fs.readFileSync(target, 'utf8').replace(/^\uFEFF/, ''));
}

function readTextFile(target) {
  return fs.readFileSync(target, 'utf8').replace(/^\uFEFF/, '');
}

/** 是否落在 `baselines/` 目录下（**任何层级同名段**都算，宁可多拒不可少拒）。 */
export function isUnderBaselines(target, base = PKG_ROOT) {
  const abs = path.resolve(base, String(target));
  const segments = abs.split(/[\\/]+/).filter((part) => part.length > 0);
  return segments.includes('baselines');
}

function countTestFiles(pkgRoot) {
  try {
    return fs
      .readdirSync(path.join(pkgRoot, 'test'))
      .filter((name) => name.endsWith('.test.js'))
      .length;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// registrySha256 —— 单一实现点（R-3）**在 test-chain**，本件只 import + 转出
// ---------------------------------------------------------------------------
// 为什么不是本件实现：并行 lane `e2-guard` 已把该函数落在 `scripts/dev/test-chain.mjs:400`，
//   并明文要求「采集器与守卫都必须 import 本函数，禁各自再写一份」。两处实现会让「同一个登记集」
//   算出两个都合法的 64 位十六进制（旧基线坑①的复发形态，且更隐蔽）。
//   ⇒ 本件**删除**自写实现，改为 import 该单一实现点并原样转出（`export { registrySha256 }`），
//     使 `grep 'function registrySha256'` 的实现点计数保持 **1**（AC-3 / R-3）。
//   算法口径由那一处写死：排序（code-unit） → LF 连接 → 末尾必补 LF（空集亦补） → UTF-8 → sha256 小写十六进制。
//   ⚠ 连带纪律：本件的 `redRegistry.ids` 排序必须与指纹输入同序（见 `sortIds`）—— 否则同一个集合
//     在文件里与在指纹里顺序不同，「看清 id 顺序」的人会以为指纹算错了。

/** 登记名集排序（**与指纹输入同序**：`String()` 化后按 code-unit 排序，不做 locale 比较、不去重）。 */
function sortIds(list) {
  return (Array.isArray(list) ? list : []).map((id) => String(id)).sort();
}

// ---------------------------------------------------------------------------
// TAP 汇总面（量值）—— 与 `parseTapFailNames` 互补：后者出名集，这里出结局分布
// ---------------------------------------------------------------------------

/** TAP 汇总行（**顶格**才有意义；嵌套子测试的缩进行不计，同 test-chain 的 `RE_SUMMARY` 口径）。 */
const RE_TAP_SUMMARY = /^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/;

/**
 * 从 TAP 文本提取结局分布。同一键出现多次时取**最后一次**（文件级汇总总在末尾）。
 * @param {string} text
 * @returns {{cases:number|null, pass:number|null, fail:number|null, cancelled:number|null, skipped:number|null, todo:number|null}}
 */
export function parseTapSummary(text) {
  const out = { cases: null, pass: null, fail: null, cancelled: null, skipped: null, todo: null };
  for (const line of String(text ?? '').split('\n')) {
    const match = RE_TAP_SUMMARY.exec(line);
    if (!match) continue;
    const key = match[1] === 'tests' ? 'cases' : match[1];
    out[key] = Number(match[2]);
  }
  return out;
}

/** 自洽等式（字段表「硬约束」）：`cases == pass + fail + skipped + todo`。
 *  实现体在 `scripts/dev/baseline-decide.mjs#tallyConsistent`（判定序 5 与采集面同一个口径，禁写第二份）。 */

// ---------------------------------------------------------------------------
// 轨二渲染文本解析（`--track2-text` 路径）
// ---------------------------------------------------------------------------

/**
 * 解析 `suite_selfcheck` 的渲染文本。
 *
 * 格式真源 = `lib/tools/selfcheck.js#buildSuiteSelfcheck` 的 `render`：
 *   `suite_selfcheck exitCode=<n> (<通过|未通过>)｜<id=status …>｜specs=<n>｜<notes…>`
 * 本函数只认这三个位置，**不猜**：`checks` 必须恰四条、id 顺序必须等于 `CHECK_IDS`、
 *   status 必须落在闭集内；任一不满足即返回 `{parsedOk:false, reason}`（调用方按未测量处置）。
 *
 * ⚠ 成功标志命名必须避开 `ok`：工具返回体自己就有一个 `ok` 字段（= `exitCode === 0`），
 *   两者同名会让 exitCode≠0 的正常读数被误读成「解析失败」（实测踩过：反向对照 exitCode=1 解析不可用）。
 *
 * @param {string} text
 * @returns {{parsedOk:boolean, reason?:string, exitCode?:number, ok?:boolean, checks?:object[], specCount?:number, summary?:string}}
 */
export function parseSelfcheckRender(text) {
  const raw = String(text ?? '');
  const exitMatch = /exitCode=(-?\d+)/.exec(raw);
  if (!exitMatch) return { parsedOk: false, reason: '渲染文本无 exitCode=… 段（格式与 selfcheck.js#render 不符）' };
  const parts = raw.split('｜');
  const summaryPart = parts.find((part) => CHECK_IDS.every((id) => part.includes(id + '=')));
  if (!summaryPart) {
    return { parsedOk: false, reason: '渲染文本无四类 check 的 `id=status` 汇总段（无法判定顺序与状态）' };
  }
  const checks = [];
  for (const id of CHECK_IDS) {
    const match = new RegExp('(?:^|\\s)' + id.replace(/[-]/g, '\\-') + '=([a-z-]+)').exec(summaryPart);
    if (!match) return { parsedOk: false, reason: '汇总段缺 `' + id + '=…`' };
    if (!CHECK_STATUSES.includes(match[1])) {
      return { parsedOk: false, reason: '`' + id + '` 的 status 非法：' + match[1] };
    }
    checks.push({ id, status: match[1] });
  }
  const specMatch = /specs=(\d+)/.exec(raw);
  if (!specMatch) return { parsedOk: false, reason: '渲染文本无 specs=… 段' };
  const exitCode = Number(exitMatch[1]);
  const passed = raw.includes('(宿主内自检通过)');
  const failed = raw.includes('(未通过)');
  if (!passed && !failed) {
    return { parsedOk: false, reason: '渲染文本既无「(宿主内自检通过)」也无「(未通过)」⇒ 无法派生 ok' };
  }
  return {
    parsedOk: true,
    exitCode,
    ok: exitCode === 0,
    checks,
    specCount: Number(specMatch[1]),
    summary: checks.map((check) => check.id + '=' + check.status).join(' '),
  };
}

/**
 * 归一化 `--track2` 原始 JSON（工具返回体，或 `{result:{…}}` 包装）。
 * 只取字段表要的字段；`checks[].readout` 保留（`hostHostVersion` 的唯一来源）。
 * @param {object} doc
 */
export function normalizeSelfcheckJson(doc) {
  const value = doc && typeof doc === 'object' && doc.result && typeof doc.result === 'object' ? doc.result : doc;
  if (!value || typeof value !== 'object') return { parsedOk: false, reason: '轨二 JSON 不是对象' };
  const checksRaw = Array.isArray(value.checks) ? value.checks : null;
  if (!checksRaw) return { parsedOk: false, reason: '轨二 JSON 缺 checks 数组' };
  if (checksRaw.length !== CHECK_IDS.length) {
    return { parsedOk: false, reason: '轨二 checks 条数 ≠ ' + CHECK_IDS.length + '（实际 ' + checksRaw.length + '）' };
  }
  const checks = [];
  for (let index = 0; index < CHECK_IDS.length; index += 1) {
    const entry = checksRaw[index];
    const id = CHECK_IDS[index];
    if (!entry || entry.id !== id) {
      return { parsedOk: false, reason: '轨二 checks[' + index + '].id ≠ `' + id + '`（顺序/身份不符）' };
    }
    if (!CHECK_STATUSES.includes(entry.status)) {
      return { parsedOk: false, reason: '`' + id + '` 的 status 非法：' + String(entry.status) };
    }
    checks.push({ id, status: entry.status, readout: entry.readout ?? null });
  }
  const exitCode = Number(value.exitCode);
  if (!Number.isInteger(exitCode)) return { parsedOk: false, reason: '轨二 JSON 缺 exitCode' };
  const specCount = Number(value.specCount);
  if (!Number.isInteger(specCount)) return { parsedOk: false, reason: '轨二 JSON 缺 specCount' };
  if (typeof value.ok === 'boolean' && value.ok !== (exitCode === 0)) {
    return { parsedOk: false, reason: '轨二 ok 与 exitCode 不一致（字段表 15 行要求派生一致）' };
  }
  return {
    parsedOk: true,
    exitCode,
    ok: exitCode === 0,
    checks,
    specCount,
    summary:
      typeof value.summary === 'string' && value.summary.length > 0
        ? value.summary
        : checks.map((check) => check.id + '=' + check.status).join(' '),
  };
}

/** `hostHostVersion` 的唯一合法取值面：宿主内 `checks[binding].readout.hostVersion`（C-7：禁手抄）。 */
export function hostHostVersionOf(track2) {
  const binding = (track2?.checks ?? []).find((check) => check.id === 'binding');
  const version = binding?.readout?.hostVersion;
  return typeof version === 'string' && version.length > 0 ? version : null;
}

// ---------------------------------------------------------------------------
// 轨二坐标：宿主外壳版本（`~/.dsh/dsh-runtimes/<runtime>/runtime.json#desktopVersion`）
// ---------------------------------------------------------------------------

/**
 * 读取宿主外壳版本（唯一机读面；**不**从文档抄）。
 *
 * 选择算法（可复现、不靠运气）：先读 `~/.dsh/desktop-next.json#active` 拿渠道；
 *   `next` ⇒ 只候选名字里带 `next` 的 runtime；否则优先精确 `dsh-primary-runtime`，再退「非 next」。
 *   候选必须**恰好一个**且 `desktopVersion` 非空，否则判未测量（禁在多个 runtime 之间猜）。
 *
 * @param {string} dshHome
 * @returns {{value:string|null, runtime:string|null, channel:string|null, source:string, reason:string|null}}
 */
export function readHostKernel(dshHome) {
  const base = path.join(dshHome, 'dsh-runtimes');
  let channel = null;
  try {
    channel = readJsonFile(path.join(dshHome, 'desktop-next.json'))?.active ?? null;
  } catch {
    channel = null;
  }
  let names = [];
  try {
    names = fs
      .readdirSync(base, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => fs.existsSync(path.join(base, name, 'runtime.json')));
  } catch {
    names = [];
  }
  if (names.length === 0) {
    return {
      value: null,
      runtime: null,
      channel,
      source: 'dsh-runtimes/*/runtime.json#desktopVersion',
      reason: '宿主主目录下无 dsh-runtimes/*/runtime.json（该机无桌面外壳运行目录）',
    };
  }
  let candidates;
  if (channel === 'next') {
    candidates = names.filter((name) => /next/i.test(name));
  } else {
    const primary = names.filter((name) => name === 'dsh-primary-runtime');
    candidates = primary.length > 0 ? primary : names.filter((name) => !/next/i.test(name));
  }
  if (candidates.length !== 1) {
    return {
      value: null,
      runtime: null,
      channel,
      source: 'dsh-runtimes/*/runtime.json#desktopVersion',
      reason:
        '候选 runtime 不唯一（渠道=' +
        String(channel) +
        '，候选=' +
        (candidates.join('、') || '无') +
        '）⇒ 禁在多个外壳版本之间猜',
    };
  }
  const runtime = candidates[0];
  let desktopVersion = null;
  try {
    desktopVersion = readJsonFile(path.join(base, runtime, 'runtime.json'))?.desktopVersion ?? null;
  } catch {
    desktopVersion = null;
  }
  if (typeof desktopVersion !== 'string' || desktopVersion.length === 0) {
    return {
      value: null,
      runtime,
      channel,
      source: 'dsh-runtimes/' + runtime + '/runtime.json#desktopVersion',
      reason: 'runtime.json 无 desktopVersion',
    };
  }
  return {
    value: desktopVersion,
    runtime,
    channel,
    source: 'dsh-runtimes/' + runtime + '/runtime.json#desktopVersion（desktop-next.json#active=' + String(channel) + '）',
    reason: null,
  };
}

// ---------------------------------------------------------------------------
// 子进程（取码纪律：spawn + close 直取；禁 shell / 禁管道 / 禁 execSync）
// ---------------------------------------------------------------------------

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

/** 测试段 argv：逐字镜像 `test-chain.mjs#buildTestSegmentArgs`（单 tap 分支）+ preload 按序注入。 */
function buildTapArgs(tapPath, pkgRoot) {
  const args = [];
  for (const rel of PRELOAD_RELS) {
    const abs = path.join(pkgRoot, rel);
    // `--import` 收 ESM 说明符：Windows 盘符路径不是合法说明符 ⇒ 一律转 `file://` URL。
    if (fs.existsSync(abs)) args.push('--import', pathToFileURL(abs).href);
  }
  args.push('--test', '--test-reporter=tap', '--test-reporter-destination=' + tapPath, TEST_GLOB);
  return args;
}

/** 链源码里的 `PRELOAD_RELS` 数组（漂移核对用；抽不出 ⇒ 返回 null，不误报）。
 *
 * 解析口径：该常量以 `path.join('a', 'b', 'c')` 形式书写（不是单串），故按 `path.join(...)`
 *   逐个调用分组后再 `path.join` 还原 —— 早前按「逐个引号串」抽会把一段 join 拆成三段，
 *   造成假漂移（实测踩过）。
 */
export function detectPreloadDrift(chainSource) {
  const src = String(chainSource ?? '');
  const block = /PRELOAD_RELS\s*=\s*Object\.freeze\(\[([\s\S]*?)\]\)/.exec(src);
  if (!block) return null;
  const found = [];
  for (const call of block[1].matchAll(/path\.join\(([^)]*)\)/g)) {
    const pieces = [...call[1].matchAll(/'([^']*)'/g)].map((piece) => piece[1]);
    if (pieces.length > 0) found.push(path.join(...pieces));
  }
  const mine = PRELOAD_RELS.map((rel) => String(rel));
  const same = found.length === mine.length && found.every((rel, index) => rel === mine[index]);
  return { same, chain: found, capture: mine };
}

/** 从 `package.json#scripts.test` 取段清单（段清单唯一真源；取不到 ⇒ null）。 */
export function readSegmentsFromPkg(pkgRoot) {
  try {
    const value = readJsonFile(path.join(pkgRoot, 'package.json'))?.scripts?.test;
    if (typeof value !== 'string') return null;
    const match = /--segments=(?:"([^"]*)"|(\S+))/.exec(value);
    if (!match) return null;
    return match[1] ?? match[2] ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 轨一采集
// ---------------------------------------------------------------------------

/**
 * 跑一次 TAP 采集（量值面）。
 * @param {string} pkgRoot
 */
async function runTapCapture(pkgRoot) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-baseline-'));
  const tapPath = path.join(workDir, 'run-baseline.tap');
  try {
    const result = await runChild(
      process.execPath,
      buildTapArgs(tapPath, pkgRoot),
      { cwd: pkgRoot, env: buildChainEnv(), stdio: ['ignore', 'ignore', 'inherit'] },
    );
    let tapText = '';
    try {
      tapText = readTextFile(tapPath);
    } catch {
      tapText = '';
    }
    return { tapText, exit: result.exit, error: result.error, durMs: result.durMs };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      /* 清理失败不影响读数 */
    }
  }
}

/** 真跑一次链（`npm test` 等价），直取退出码 + `READOUT`。 */
async function runFullChain(pkgRoot, segments) {
  const chainPath = path.join(pkgRoot, TEST_CHAIN_REL);
  const result = await runChild(
    process.execPath,
    [chainPath, '--segments=' + segments],
    { cwd: pkgRoot, env: buildChainEnv(), stdio: ['ignore', 'pipe', 'inherit'] },
    { captureStdout: true },
  );
  let readout = null;
  const lines = result.stdout.split('\n');
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (!line.startsWith('READOUT ')) continue;
    try {
      readout = JSON.parse(line.slice('READOUT '.length));
    } catch {
      readout = null;
    }
    break;
  }
  return { exit: result.exit, error: result.error, readout, durMs: result.durMs };
}

/**
 * 轨一采集（量值面 + 链判定面）。
 *
 * @param {object} input
 * @param {string} input.pkgRoot
 * @param {{entries: object[]}} input.registry
 * @param {'full'|'tests'} [input.chainMode]
 * @returns {Promise<{ok:boolean, reason?:string, track1?:object, notes:string[]}>}
 */
export async function collectTrack1({ pkgRoot = PKG_ROOT, registry, chainMode = 'full' } = {}) {
  const notes = [];
  const tap = await runTapCapture(pkgRoot);
  if (tap.error) return { ok: false, reason: '测试段 spawn 失败：' + tap.error, notes };
  if (tap.tapText.length === 0) return { ok: false, reason: 'TAP 通道未产出内容（名集与量值皆不可信）', notes };

  const summary = parseTapSummary(tap.tapText);
  const parsed = parseTapFailNames(tap.tapText);
  const failNames = uniqSorted(parsed.failNames);
  const files = countTestFiles(pkgRoot);

  if (summary.cases === null) return { ok: false, reason: 'TAP 缺 `# tests` 汇总行（量值面不可得）', notes };
  if (summary.cancelled !== null && summary.cancelled !== 0) {
    // 字段表无 cancelled 位：它一旦非零，等式就不可核 ⇒ 宁可判未测量，也不把残缺口径当读数。
    return { ok: false, reason: 'TAP `# cancelled` = ' + summary.cancelled + '（字段表无该位 ⇒ 等式不可核）', notes };
  }
  if (parsed.failCount === null) return { ok: false, reason: 'TAP 缺 `# fail` 汇总行（名集不可归因）', notes };
  if (parsed.failNames.length !== parsed.failCount) {
    return {
      ok: false,
      reason: '失败名集 ' + parsed.failNames.length + ' ≠ TAP `# fail` ' + parsed.failCount + '（名集不可信）',
      notes,
    };
  }

  const track1 = {
    files,
    cases: summary.cases,
    pass: summary.pass,
    fail: summary.fail,
    skipped: summary.skipped,
    todo: summary.todo,
    exitCode: null,
    failNames,
  };
  if (!tallyConsistent(track1)) {
    return {
      ok: false,
      reason:
        '自洽等式破：cases=' +
        String(track1.cases) +
        ' ≠ pass+fail+skipped+todo=' +
        String((track1.pass ?? 0) + (track1.fail ?? 0) + (track1.skipped ?? 0) + (track1.todo ?? 0)),
      notes,
    };
  }

  // 链等价码（`--segments=tests`）：复用链的纯函数面，不重写判定。
  const evaluated = evaluateTap(tap.tapText, registry);
  const registryCheck = validateRegistry(registry, pkgRoot);
  const registryOk = (registry?.entries?.length ?? 0) === 0 ? true : registryCheck.ok;
  const testsOnlyExit = decideExitCode({
    registryOk,
    unattributable: evaluated.unattributable,
    newRed: evaluated.newRed,
    testsExitRed: tap.exit !== 0 && evaluated.failNames.length === 0,
    segments: [],
  });
  track1.exitCode = testsOnlyExit;
  notes.push('track1.exitCode 来源：test-chain 纯函数面（等价 `--segments=tests`）');

  if (chainMode === 'full') {
    const segments = readSegmentsFromPkg(pkgRoot);
    if (!segments) {
      notes.push('`package.json#scripts.test` 无 `--segments=` ⇒ 全链面跳过，轨一退出码保留 tests 等价码');
    } else {
      const chain = await runFullChain(pkgRoot, segments);
      if (chain.error) {
        notes.push('全链 spawn 失败（' + chain.error + '）⇒ 轨一退出码保留 tests 等价码');
      } else if (chain.exit === null) {
        notes.push('全链取码失败（未测量）⇒ 轨一退出码保留 tests 等价码');
      } else {
        const chainNames = uniqSorted(Array.isArray(chain.readout?.failNames) ? chain.readout.failNames : []);
        const sameNames =
          chainNames.length === failNames.length && chainNames.every((name, index) => name === failNames[index]);
        if (!sameNames) {
          return {
            ok: false,
            reason:
              '全链名集与本件 TAP 名集不一致（链 ' +
              chainNames.length +
              ' / TAP ' +
              failNames.length +
              '）⇒ 两次测量不是同一被测量',
            notes,
          };
        }
        if (chain.readout && chain.readout.exitCode !== chain.exit) {
          notes.push(
            '全链 READOUT.exitCode=' + chain.readout.exitCode + ' 与子进程退出码 ' + chain.exit + ' 不一致（取子进程码）',
          );
        }
        track1.exitCode = chain.exit;
        notes.push('track1.exitCode 来源：全链实测（`test-chain.mjs --segments=<scripts.test>`）');
      }
    }
  }

  return { ok: true, track1, notes, tapExit: tap.exit };
}

/**
 * 推「轨一退出码来源」（纯函数，供 `--check` 打印；测试可直接驱动，不靠 flag）。
 *
 * 判据只看**最后一条来源 note**：`:676` 无条件写「纯函数面」来源，全链成功时 `:710` 追加
 *   「全链实测」⇒ 末条与真实来源同源、不会脱钩。故**禁**改成「有全链 note 即 CHAIN」。
 *
 * 三态：`CHAIN` = 全链实测取到码；`DEGRADED` = 全链面未取到码、已回落 test-chain 纯函数面；
 *   `REUSED` = 轨一读数整体复用 `--track1`（本机未实测）。
 *
 * @param {{notes?:string[], reused?:boolean}} [input]
 * @returns {{code:'CHAIN'|'DEGRADED'|'REUSED', detail:string}}
 */
export function trackOneSourceOf({ notes = [], reused = false } = {}) {
  if (reused) return { code: 'REUSED', detail: '取自 --track1 复用读数，本机未实测' };
  const froms = notes.filter((note) => typeof note === 'string' && note.includes('track1.exitCode 来源：'));
  const last = froms.length > 0 ? froms[froms.length - 1] : '';
  if (last.includes('全链实测')) return { code: 'CHAIN', detail: '全链实测' };
  const miss = notes.find((note) => typeof note === 'string' && note.includes('全链')) || '';
  return {
    code: 'DEGRADED',
    detail: '全链面未取到码，已回落 test-chain 纯函数面' + (miss ? '：' + miss : ''),
  };
}

// ---------------------------------------------------------------------------
// 字段表（30 行）/ 形态校验 / 判定序 —— **都不在本件**
// ---------------------------------------------------------------------------
// 实现体：`scripts/dev/baseline-decide.mjs`（`FIELD_TABLE` / `readPath` / `validateBaselineShape` /
//   `COORD_KEYS` / `tallyConsistent` / `decideBaselineExitCode`）。
// 存在理由（audit `GAP-A1-02`）：这些函数原来在本件与守卫用例里各有一份，且已分歧三处
//   （缺坐标 ⇒ 2 vs 跳过、`unmeasurable[].level` vs `unmeasured[]`、等式校验面不同）⇒ 会产生
//   「CLI 判 2、门禁判 0」这类两套都合法的静默错判。本件只 import + 转出，**禁**在此重写一份。


// ---------------------------------------------------------------------------
// 判定面（规格 §四 八序短路表）—— 实现体在 `scripts/dev/baseline-decide.mjs`
// ---------------------------------------------------------------------------
// 本件在 `--check` 里只做一件事：把「基线文档 + 实测 observed」交给 `decideBaselineExitCode`，
// 再把 `reasons` / `stale` 打印出来。判定序（坐标 → 未测量 → 等式 → 新增红 → 轨二 → 全等，
// 优先级 2 > 1 > 0）与坐标可空面、`unmeasurable[].level` 语义都在那一处，
// **禁**在本件复制一份（audit `GAP-A1-02` 的 blocking 面即「两份实现已分歧三处」）。


// ---------------------------------------------------------------------------
// 拼装
// ---------------------------------------------------------------------------

/**
 * 拼装基线文档（30 键契约）。
 * @param {object} input
 */
export function assembleBaseline(input) {
  const { track1, track2, coord, coordSource, redIds, unmeasurable, meta, evidence } = input;
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: KIND,
    meta,
    track1: {
      files: track1.files,
      cases: track1.cases,
      pass: track1.pass,
      fail: track1.fail,
      skipped: track1.skipped,
      todo: track1.todo,
      exitCode: track1.exitCode,
      failNames: uniqSorted(track1.failNames ?? []),
    },
    track2: {
      exitCode: track2.exitCode,
      ok: track2.exitCode === 0,
      checks: (track2.checks ?? []).map((check) => ({ id: check.id, status: check.status })),
      specCount: track2.specCount,
      summary: track2.summary,
    },
    coord: {
      engineVersion: coord.engineVersion ?? null,
      registrySha256: coord.registrySha256 ?? null,
      casesBase: coord.casesBase ?? null,
      hostKernel: coord.hostKernel ?? null,
      hostSpecCount: coord.hostSpecCount ?? null,
      hostHostVersion: coord.hostHostVersion ?? null,
      hostScopeVersion: coord.hostScopeVersion ?? null,
    },
    coordSource,
    redRegistry: { ids: sortIds(redIds ?? []), count: sortIds(redIds ?? []).length },
    unmeasurable: Array.isArray(unmeasurable) ? unmeasurable : [],
    evidence: { reverseControl: evidence ?? null },
  };
}

/**
 * 不可测量项清单 —— 实现体在 `scripts/dev/baseline-decide.mjs#unmeasurableNotes`（本件只 import）。
 * 为什么不能留在本件：`unmeasurable[].field` 的命名（裸名 / 带 `coord.` 前缀）与 `level` 语义
 *   （`advisory` 不阻断 / `blocking` 进未测量通道）是**判定面**的词汇表，采集器与守卫必须同一份 ——
 *   两侧各写一份正是 audit `GAP-A1-01` / `GAP-A1-04` 的成因（candidate 过不了自家守卫）。
 */

/** 有牙证据（一次性留痕；**不**参与常态比对，见规格 §一「evidence 段」）。 */
export function buildReverseControl(input) {
  const base = {
    args: { sample: ['batch_status'], probeArgs: { limit: 1.5 } },
    call: 'suite_selfcheck({sample:["batch_status"], probeArgs:{limit:1.5}})',
    expectExitCode: EXIT_RED,
    observedExitCode: null,
  };
  if (!input) return base;
  const observed = Number.isInteger(input.exitCode) ? input.exitCode : null;
  return {
    ...base,
    observedExitCode: observed,
    observedSummary: input.summary ?? null,
  };
}

// ---------------------------------------------------------------------------
// 观察面（`--check` 的 observed）
// ---------------------------------------------------------------------------

/**
 * 组装 observed（与基线同形；`meta` 走时钟量，**不进**判定）。
 * @param {object} input
 */
export function buildObserved(input) {
  const { track1, track2, coord, unmeasurable } = input;
  return assembleBaseline({
    track1,
    track2,
    coord,
    coordSource: {},
    redIds: [],
    unmeasurable,
    meta: { generatedAt: new Date().toISOString(), generator: GENERATOR, reason: 'observed（比对用，不入基线）' },
    evidence: null,
  });
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const VALUE_FLAGS = Object.freeze([
  'out',
  'reason',
  'track2',
  'track2-text',
  'reverse-control',
  'reverse-control-text',
  'track1',
  'chain',
  'registry',
  'dsh-home',
  'baseline',
]);

function parseCli(argv) {
  const options = { check: false, help: false, errors: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index]);
    if (arg === '-h' || arg === '--help') {
      options.help = true;
      continue;
    }
    if (arg === '--check') {
      options.check = true;
      continue;
    }
    if (!arg.startsWith('--')) {
      options.errors.push('未知位置参数：' + arg);
      continue;
    }
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    if (!VALUE_FLAGS.includes(name)) {
      options.errors.push('未知参数：' + arg);
      continue;
    }
    let value;
    if (eq !== -1) {
      value = arg.slice(eq + 1);
    } else {
      const next = argv[index + 1];
      if (next === undefined || String(next).startsWith('--')) {
        options.errors.push('--' + name + ' 需要一个值');
        continue;
      }
      index += 1;
      value = String(next);
    }
    const key = name.replace(/-([a-z])/g, (_all, char) => char.toUpperCase()).replace(/-/g, '');
    if (Object.prototype.hasOwnProperty.call(options, key)) {
      options.errors.push('--' + name + ' 重复给值（只允许一处）');
      continue;
    }
    options[key] = value;
  }
  return options;
}

function resolveDshHome(options) {
  if (options.dshHome) return path.resolve(options.dshHome);
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  return path.join(home, '.dsh');
}

/** 取轨二：原始 JSON 优先，渲染文本回退；皆缺 ⇒ 未测量。 */
function loadTrack2(options) {
  if (options.track2) {
    let doc;
    try {
      doc = readJsonFile(path.resolve(options.track2));
    } catch (error) {
      return { ok: false, reason: '--track2 读取/解析失败：' + String(error?.message ?? error) };
    }
    const normalized = normalizeSelfcheckJson(doc);
    return normalized.parsedOk ? { ...normalized, source: 'raw' } : { parsedOk: false, reason: normalized.reason };
  }
  if (options.track2Text) {
    let text;
    try {
      text = readTextFile(path.resolve(options.track2Text));
    } catch (error) {
      return { parsedOk: false, reason: '--track2-text 读取失败：' + String(error?.message ?? error) };
    }
    const parsed = parseSelfcheckRender(text);
    return parsed.parsedOk ? { ...parsed, source: 'render' } : { parsedOk: false, reason: parsed.reason };
  }
  return {
    parsedOk: false,
    reason:
      '轨二未提供：suite_selfcheck 是宿主进程内工具，plain node 侧无法自测 ⇒ 须给 --track2=<原始 JSON> 或 --track2-text=<渲染文本>',
    missing: true,
  };
}

function loadReverseControl(options) {
  if (options.reverseControl) {
    try {
      const normalized = normalizeSelfcheckJson(readJsonFile(path.resolve(options.reverseControl)));
      if (normalized.parsedOk) {
        return buildReverseControl({ exitCode: normalized.exitCode, summary: normalized.summary });
      }
    } catch {
      /* 落回文本面 */
    }
  }
  if (options.reverseControlText) {
    try {
      const parsed = parseSelfcheckRender(readTextFile(path.resolve(options.reverseControlText)));
      if (parsed.parsedOk) return buildReverseControl({ exitCode: parsed.exitCode, summary: parsed.summary });
    } catch {
      /* 缺失即 observed=null */
    }
  }
  return buildReverseControl(null);
}

function loadRegistry(options) {
  const registryPath = options.registry ? path.resolve(options.registry) : path.join(PKG_ROOT, KNOWN_RED_REL);
  let registry;
  try {
    registry = readJsonFile(registryPath);
  } catch (error) {
    // 【AG-3 · followup 2026-11-28】不可读分支必须同时给**复数** `reasons`：
    //   两个调用方（`runCapture` / `runCheck`）都按 `registry.reasons.map(...)` 打印明细，
    //   只给单数 `reason` ⇒ `TypeError: Cannot read properties of undefined (reading 'map')`
    //   ⇒ 坏表走的是**崩溃**路径，而不是「登记集不可用 ⇒ exit 2」（在 `--check` 上根本不可归因）。
    //   `reason` 字段保留（既有消费面零改动）。
    const detail = '登记集不可读：' + registryPath + '（' + String(error?.message ?? error) + '）';
    return { ok: false, reason: detail, reasons: [detail] };
  }
  const entries = Array.isArray(registry?.entries) ? registry.entries : [];
  const check = validateRegistry(registry, PKG_ROOT);
  // P-6：空集语义待 e2 收口（Q-2=A）。本件**不得**因空集报错 —— 空集的判读是「任何红都是新增红」。
  const emptySetOnly =
    entries.length === 0 &&
    check.reasons.every((reason) => reason.startsWith('entries 为空'));
  const ok = check.ok || emptySetOnly;
  return {
    ok,
    registry,
    entries,
    ids: sortIds(entries.map((entry) => entry?.id).filter((id) => typeof id === 'string')),
    reasons: check.reasons,
    emptyRegistry: entries.length === 0,
  };
}

function loadTrack1Reuse(target) {
  const doc = readJsonFile(path.resolve(target));
  const source = doc?.track1 && typeof doc.track1 === 'object' ? doc.track1 : doc;
  return {
    files: Number(source?.files),
    cases: Number(source?.cases),
    pass: Number(source?.pass),
    fail: Number(source?.fail),
    skipped: Number(source?.skipped),
    todo: Number(source?.todo),
    exitCode: Number(source?.exitCode),
    failNames: Array.isArray(source?.failNames) ? uniqSorted(source.failNames) : [],
  };
}

function explain(options, code, lines) {
  for (const line of lines) process.stderr.write(TAG + ' ' + line + '\n');
  process.stderr.write(TAG + ' 结论：exit=' + code + '\n');
  return code;
}

/**
 * 采集模式（退出码闭集 `{0,2}`；**判红不归本件**）。
 * @returns {Promise<number>}
 */
async function runCapture(options) {
  const pkgRoot = PKG_ROOT;
  const registry = loadRegistry(options);
  if (!registry.ok) {
    return explain(options, EXIT_UNMEASURED, [
      '用法/前置错（未产出任何读数）：登记集不可用',
      ...registry.reasons.map((reason) => '  ⚠ ' + reason),
    ]);
  }

  const notes = [];
  if (registry.emptyRegistry) {
    // 空集语义的落地状态由 `validateRegistry` 自己说了算（Q-2=A 由 e2 落地）：
    //   它接受空集 ⇒ 记「空集合法」；它仍判不可用 ⇒ 记「P-6 未收口，本件按空集合法处置」。
    notes.push(
      registry.reasons.length === 0
        ? '登记集为空集且 `validateRegistry` 已接受（空集合法：任何红都记为新增红）'
        : '登记集为空集、`validateRegistry` 仍判不可用（P-6 未收口）⇒ 本件按「空集合法」处置，不报错',
    );
  }
  const drift = detectPreloadDrift(
    (() => {
      try {
        return readTextFile(path.join(pkgRoot, TEST_CHAIN_REL));
      } catch {
        return '';
      }
    })(),
  );
  if (drift === null) {
    notes.push('未能从 test-chain 源码抽出 PRELOAD_RELS（漂移核对跳过，不阻断）');
  } else if (!drift.same) {
    notes.push(
      'preload 列与 test-chain 不一致（链=' + drift.chain.join(',') + ' / 本件=' + drift.capture.join(',') + '）⇒ 与链可能不是同一被测量',
    );
  }

  // 【AG-3 · followup】轨二可用性**前移**：轨二缺失 ⇒ 判定必为 2（未测量），与轨一读数**无关**
  //   ⇒ 先判再决定是否跑全链（裸跑实测 228.2s，全链对这条 2 零贡献；无链对照 0.37s 且 reason 逐字相同）。
  //   这不是判定：沿用既有 guard 与同一常量 `EXIT_UNMEASURED`；判定唯一实现仍在 `baseline-decide.mjs`。
  const track2 = loadTrack2(options);
  if (!track2.parsedOk) return explain(options, EXIT_UNMEASURED, ['轨二未测量：' + track2.reason]);

  const chainMode = options.chain === 'tests' ? 'tests' : 'full';
  let track1;
  if (options.track1) {
    try {
      track1 = loadTrack1Reuse(options.track1);
    } catch (error) {
      return explain(options, EXIT_UNMEASURED, ['--track1 读取/解析失败：' + String(error?.message ?? error)]);
    }
    notes.push('轨一读数复用 --track1（**未**重新测量；正式采集须省略该参数）');
    if (!tallyConsistent(track1)) {
      return explain(options, EXIT_UNMEASURED, ['--track1 读数自洽等式破（cases ≠ pass+fail+skipped+todo）']);
    }
  } else {
    const collected = await collectTrack1({ pkgRoot, registry, chainMode });
    if (!collected.ok) return explain(options, EXIT_UNMEASURED, ['轨一未测量：' + collected.reason]);
    track1 = collected.track1;
    notes.push(...collected.notes);
  }

  const hostKernel = readHostKernel(resolveDshHome(options));
  const hostHostVersion = hostHostVersionOf(track2);
  const unmeasurable = unmeasurableNotes({ hostKernel, hostHostVersion, track2Source: track2.source });

  const coord = {
    engineVersion: engineVersion(),
    registrySha256: registrySha256(registry.ids),
    casesBase: track1.cases,
    hostKernel: hostKernel.value,
    hostSpecCount: track2.specCount,
    hostHostVersion,
    hostScopeVersion: null,
  };
  const coordSource = {
    engineVersion: 'package.json#version via engineVersion()（lib/aip/tool-descriptor.js，单一入口）',
    registrySha256:
      'scripts/dev/known-red.json#entries[].id → registrySha256()（排序 → LF 连接 → 末尾 LF → UTF-8 无 BOM → sha256）',
    casesBase: 'track1.cases（同一次采集）',
  };
  if (coord.hostKernel !== null) coordSource.hostKernel = hostKernel.source;
  if (coord.hostSpecCount !== null) coordSource.hostSpecCount = 'track2.specCount（suite_selfcheck 返回面）';
  if (coord.hostHostVersion !== null) {
    coordSource.hostHostVersion = 'track2.checks[binding].readout.hostVersion（宿主内实测，原始 JSON 注入）';
  }

  const doc = assembleBaseline({
    track1,
    track2,
    coord,
    coordSource,
    redIds: registry.ids,
    unmeasurable,
    meta: {
      generatedAt: new Date().toISOString(),
      generator: GENERATOR,
      reason: options.reason ?? '待 Leader 填写重冻事由（采集器不代填：baselines/** 单写者 = Leader，C-1）',
      capture: {
        chainMode,
        track1Source: options.track1 ? 'reused' : 'measured',
        track2Source: track2.source,
        coordReadable: COORD_KEYS.filter((key) => coord[key] !== null && coord[key] !== undefined).length,
        coordTotal: COORD_KEYS.length,
        notes,
      },
    },
    evidence: loadReverseControl(options),
  });

  const shape = validateBaselineShape(doc);
  if (!shape.ok) {
    return explain(options, EXIT_UNMEASURED, ['拼装结果未过自身形态校验（不输出）：', ...shape.problems.map((p) => '  ⚠ ' + p)]);
  }

  const text = serializeBaseline(doc);
  for (const note of notes) process.stderr.write(TAG + ' NOTE ' + note + '\n');
  for (const entry of unmeasurable) {
    process.stderr.write(TAG + ' UNMEASURABLE[' + entry.level + '] ' + entry.field + '：' + entry.reason + '\n');
  }

  if (options.out) {
    const target = path.resolve(options.out);
    if (isUnderBaselines(target, pkgRoot)) {
      return explain(options, EXIT_UNMEASURED, [
        '拒绝写盘：--out 解析进 baselines/ ⇒ ' + target,
        '原因：baselines/** 单写者 = Leader（C-1）；采集器只产 candidate，落盘是 Leader 的审阅动作（R-2 / AC-7）',
      ]);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, 'utf8');
    process.stderr.write(TAG + ' WROTE ' + target + '（candidate；真基线落盘归 Leader）\n');
  } else {
    process.stdout.write(text);
  }
  process.stderr.write(
    TAG +
      ' 采集完成：cases=' +
      String(track1.cases) +
      ' fail=' +
      String(track1.fail) +
      ' track1.exitCode=' +
      String(track1.exitCode) +
      ' track2.exitCode=' +
      String(track2.exitCode) +
      ' 坐标可机读 ' +
      String(metaCoordReadable(coord)) +
      '/' +
      String(COORD_KEYS.length) +
      '\n',
  );
  return EXIT_OK;
}

function metaCoordReadable(coord) {
  return COORD_KEYS.filter((key) => coord[key] !== null && coord[key] !== undefined).length;
}

/**
 * 检查模式（`--check`）：实测 vs 基线，逐字走规格 §四 八序短路表 ⇒ 0/1/2。
 * @returns {Promise<number>}
 */
async function runCheck(options) {
  const registry = loadRegistry(options);
  if (!registry.ok) {
    return explain(options, EXIT_UNMEASURED, [
      '登记集不可用（未做任何判定）',
      ...registry.reasons.map((reason) => '  ⚠ ' + reason),
    ]);
  }
  const baselinePath = options.baseline ? path.resolve(options.baseline) : path.join(PKG_ROOT, BASELINE_REL);
  let baseline = null;
  if (!fs.existsSync(baselinePath)) {
    baseline = null;
  } else {
    try {
      baseline = readJsonFile(baselinePath);
    } catch (error) {
      baseline = { __unreadable: String(error?.message ?? error) };
    }
  }

  // 【AG-3 · followup】轨二可用性**前移**：轨二缺失 ⇒ 判定必为 2（未测量），与轨一读数**无关**
  //   ⇒ 先判再决定是否跑全链（裸跑实测 228.2s，全链对这条 2 零贡献）。
  //   这不是判定：沿用既有 guard 与同一常量 `EXIT_UNMEASURED`；判定唯一实现仍在 `baseline-decide.mjs`。
  const track2 = loadTrack2(options);
  if (!track2.parsedOk) return explain(options, EXIT_UNMEASURED, ['轨二未测量：' + track2.reason]);

  let track1;
  let notes = [];
  if (options.track1) {
    try {
      track1 = loadTrack1Reuse(options.track1);
    } catch (error) {
      return explain(options, EXIT_UNMEASURED, ['--track1 读取/解析失败：' + String(error?.message ?? error)]);
    }
  } else {
    const collected = await collectTrack1({
      pkgRoot: PKG_ROOT,
      registry,
      chainMode: options.chain === 'tests' ? 'tests' : 'full',
    });
    if (!collected.ok) return explain(options, EXIT_UNMEASURED, ['轨一未测量：' + collected.reason]);
    track1 = collected.track1;
    notes = collected.notes ?? [];
  }

  const hostKernel = readHostKernel(resolveDshHome(options));
  const hostHostVersion = hostHostVersionOf(track2);
  const unmeasurable = unmeasurableNotes({ hostKernel, hostHostVersion, track2Source: track2.source });
  const observed = buildObserved({
    track1,
    track2,
    coord: {
      engineVersion: engineVersion(),
      registrySha256: registrySha256(registry.ids),
      casesBase: track1.cases,
      hostKernel: hostKernel.value,
      hostSpecCount: track2.specCount,
      hostHostVersion,
      hostScopeVersion: null,
    },
    unmeasurable,
  });

  const verdict = decideBaselineExitCode({ baseline, observed });
  process.stdout.write(TAG + ' --check 基线=' + baselinePath + '\n');
  process.stdout.write(
    TAG +
      ' 观察：cases=' +
      String(track1.cases) +
      ' fail=' +
      String(track1.fail) +
      ' track1.exitCode=' +
      String(track1.exitCode) +
      ' track2.exitCode=' +
      String(track2.exitCode) +
      '\n',
  );
  // 轨一退出码来源 + 采集明细（F-3）：夹在观察行与判定序行之间 —— 观察行是唯一机器可解析读数行
  // （逐字不动），判定序行是其下 reasons 块的标题（标题与 reasons 必须相邻）⇒ 说明性输出只落这个缝里。
  // **只加打印**：判定链（`decideBaselineExitCode` 调用与结论行）与退出码语义零改动。
  const track1Source = trackOneSourceOf({ notes, reused: Boolean(options.track1) });
  process.stdout.write(
    TAG + ' 轨一码来源=' + track1Source.code + (track1Source.detail ? '（' + track1Source.detail + '）' : '') + '\n',
  );
  for (const note of notes) process.stdout.write(TAG + ' NOTE ' + note + '\n');
  process.stdout.write(TAG + ' 判定序：坐标 → 未测量 → 等式 → 新增红 → 轨二 → 全等（2 > 1 > 0）\n');
  for (const reason of verdict.reasons) process.stdout.write(TAG + ' ' + reason.code + ' ' + reason.detail + '\n');
  if (verdict.stale.length > 0) {
    process.stdout.write(TAG + ' BASELINE_STALE_HINT 应重冻基线（不阻断）：' + verdict.stale.join('、') + '\n');
  }
  process.stdout.write(TAG + ' 结论：exit=' + verdict.exitCode + '\n');
  return verdict.exitCode;
}

async function main() {
  const options = parseCli(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(USAGE + '\n');
    process.exitCode = EXIT_OK;
    return;
  }
  if (options.errors.length > 0) {
    for (const error of options.errors) process.stderr.write(TAG + ' 用法错：' + error + '\n');
    process.stderr.write('\n' + USAGE + '\n');
    process.exitCode = EXIT_UNMEASURED;
    return;
  }
  process.exitCode = options.check ? await runCheck(options) : await runCapture(options);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
const selfPath = path.resolve(SELF).toLowerCase();
if (invokedPath && invokedPath === selfPath) {
  main().catch((error) => {
    process.stderr.write(TAG + ' 采集器自身异常（未测量，exit 2）：' + String(error?.stack ?? error) + '\n');
    process.exitCode = EXIT_UNMEASURED;
  });
}
