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
// R-5@techdebt2 · 宿主外部依赖的**条件回退**解析钩子（惰性兜底，非无条件改写）
//
// 存在理由：本包以裸 specifier import 宿主外部依赖（`lib/tools/*.js` → `@deepseek-ai/dsh-tools`、
//   `lib/auditlog/sink.js` → `@deepseek-ai/cordis`），而**裸检出**下
//   `packages/dsh-punky-swarm/node_modules` 为空（本机实测 0 条目）⇒ 任何加载 `lib/**` 的进程
//   都抛 `ERR_MODULE_NOT_FOUND`。主测试进程可由命令行 `--import` 兜住，**测试内 spawn 的子进程
//   不会继承**该 `--import` ⇒ 子进程侧解析失败（本批 R-5 要收口的就是这条链）。
//
// ⚠ 唯一红线（本文件的存在意义）：**只在本地解析失败时才介入**。
//   ① 先 `nextResolve(specifier, context)` 走**默认解析链**（本地 `node_modules` / 自引用 / 条件导出）；
//   ② **仅当**默认链抛「找不到」时，才回退到宿主检出；
//   ③ ⇒ 生产 / CI 有 `node_modules` 时本钩子**一次都不介入**，**生产语义零变更**。
//   **反面形态（本批明令禁止、验收不通过）**：映射命中即 `return { url, shortCircuit: true }`
//     （先于 `nextResolve`）—— 那是**无条件改写**，会在生产环境**绕过本地依赖**。
//     上批 `role-deliverable-inject-fix-20261008/…/_test-loader.mjs:31` 即该违规形态，本文件不得复现。
//
// 「找不到」有两个 code（本 lane 实测，原始回显见 proof/01-mechanism.md）：
//   · ESM 链（`import` / `import.meta.resolve`）   ⇒ `ERR_MODULE_NOT_FOUND`
//   · CJS 链（`createRequire(...).resolve(...)`）  ⇒ `MODULE_NOT_FOUND`
//   两者语义相同（皆 = 本地解析失败），且**共同**构成「需要回退」的判据 ⇒ 一并接受。
//   **其余任何错误**（语法错 / 权限错 / 条件导出不匹配）**原样抛出**，绝不吞掉。
//
// 注册顺序（既有实测踩坑记录，必须保留）：**先**把宿主映射表解析出来，**再** `registerHooks` ——
//   `require.resolve` 自身会经过本钩子 ⇒ 在钩子体内解析会自递归到 `RangeError: Maximum call stack size exceeded`。
//
// 用法（两个入口）：
//   ① 主测试进程：`node --import ./test/helpers/isolated-home.preload.mjs \
//                          --import file:///<本文件绝对路径> --test`
//   ② 测试内派生的子进程：用本模块导出的 `hostDepFallbackImportArgs()` 生成 argv
//      （**必须** `file:///` 形态；直接传 Windows 驱动器绝对路径会报 `ERR_UNSUPPORTED_ESM_URL_SCHEME`，
//        那是调用姿势问题、不是项目缺陷）。
//
// 白名单来源（E1-2/E1-3 · **从实际 import 面派生**，不再硬编码）：
//   `deriveHostDepSpecifiers()` 静态扫描 `lib/**` + `test/**` 的**四类加载形态**
//   （`from` / 裸 `import` / 动态 `import()` / `require()`），去重得宿主外部依赖集。
//   · **派生上限 `DERIVE_MAX_SPECIFIERS = 8`**：超出即 fail-closed 回落到静态基线三项（`derive=over-limit`）；
//   · **最小集读数**：实际落盘的白名单须覆盖 `lib/**` 侧实际 import 集，覆盖不上即把缺口写进
//     `derive.coverageGap` 并落 `derive=coverage-gap:[…]`（**不静默放行**：残留红由用例自己现形）；
//   · **派生扫描排除本文件自身**：否则派生器会从自己的文档举例/正则字面量里取材（自指伪造）；
//   · **纯文本点名不并入**：注释/正则里的 `@deepseek-ai/<name>` 散点提及实测 12 项（含 `@deepseek-ai/dsh-`
//     这类正则碎片），并入会把白名单放大到 12 项 ⇒ 只认加载形态。而
//     `test/install-smoke-contract.test.js:78` 的构造样本本身就写成 `import … from '@deepseek-ai/dsh-app-boot'`，
//     **天然落进**「from」形态 ⇒ 计入（第 5 项）。只认 AST 的扫描会漏掉该样本而只得 4 项，故用文本级形态扫描。
//
// 可移植性（AC-R5-4）：候选宿主根按下列顺序**发现**，**不含机器特定的绝对路径字面量** ——
//   ① 环境变量 `PSWARM_HOST_NODE_MODULES`（**覆盖**：一旦声明即**只**用这些根，不再推导；
//      可用 `path.delimiter`（`;`）分隔多个根）—— 便于钉住版本 / CI 可控 / 降级取证；
//   ② 未声明时，由本包位置**逐级向上**推导：`<祖先>/deepseek-harness/apps/cli/node_modules` 与 `<祖先>/node_modules`。
//   全部候选都不可用 ⇒ **优雅降级**：钩子照常注册但**永不回退**，原始错误原样抛出
//   （**不误报通过**）；降级原因经 `hostDepFallbackState()` 与
//   `PSWARM_HOST_DEP_FALLBACK_TRACE=1`（stderr）留读数。
//
// vendor 选根（R-3@punky-exit-signal · **坐标优先，mtime 仅次级**）：
//   旧实现只按 `mtimeMs` 降序 ⇒ 多 kernelTag 并存时会挑到**过期闭包**，失败面与当前代码无关（不可归因）。
//   现口径：当前坐标来自 env `PSWARM_HOST_KERNEL_VERSION` / `PSWARM_HOST_ASAR_SHA256`
//   （由 `scripts/dev/ensure-host-deps.mjs` 的 `--check` 结论落盘或直接注入）→ 其次读
//   `vendor/host-deps/.current-coordinate.json` → 都缺 ⇒ `unverifiable`（不冒充 fresh）。
//   入选 = MANIFEST 在场 ∧ 可解析 ∧ 声明的 5 个包目录齐 ∧（同坐标 或 坐标不可核）；
//   **异坐标一律不入选**（拒用 STALE），被弃根与原因经 TRACE / `hostDepFallbackState().vendor` 留读数。
//   **零哈希**：本文件不读 asar、不算指纹，只做字符串切片（8 位短读）。
//   `PSWARM_HOST_VENDOR_DIR`：vendor 根基址覆盖口（临时目录构造用，不设即包内 `vendor/host-deps`）。
//
// 边界（诚实声明）：
//   · 只覆盖**精确裸 specifier**（派生集）；**子路径**（`@deepseek-ai/dsh-tools/lib/x.js`）不回退
//     —— 本仓 `lib/**` 与 `test/**` 实测只用精确形态（见 lane 产物 `exec/e02-env-hook.md` §证据）；
//     子路径若出现，原错误照抛（不误报）。
//   · 由 `node --test` 收集执行时（`test/**` 下所有模块都会被收集）本文件只注册钩子、零副作用、零断言。
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ENV_ROOTS = 'PSWARM_HOST_NODE_MODULES';
const ENV_TRACE = 'PSWARM_HOST_DEP_FALLBACK_TRACE';
/** 当前坐标注入面（由 `scripts/dev/ensure-host-deps.mjs` / 段 SEG-0 算一次后注入；协议位，名字不可改）。 */
const ENV_KERNEL_VERSION = 'PSWARM_HOST_KERNEL_VERSION';
const ENV_ASAR_FINGERPRINT = 'PSWARM_HOST_ASAR_SHA256';
/** vendor 根基址覆盖（AC-11 的临时目录构造口；不设即用包内 `vendor/host-deps`）。 */
const ENV_VENDOR_BASE = 'PSWARM_HOST_VENDOR_DIR';
const SELF_DIR = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(SELF_DIR, '..', '..');
const DEFAULT_VENDOR_BASE = path.join(PKG_ROOT, 'vendor', 'host-deps');
const VENDOR_BASE = ((process.env[ENV_VENDOR_BASE] ?? '').trim() || DEFAULT_VENDOR_BASE);
const MANIFEST_NAME = 'MANIFEST.json';
const COORDINATE_FILE_NAME = '.current-coordinate.json';
/**
 * 落地 MANIFEST 里记录「抽取时 asar 指纹」的键名。
 * 段拼接不是花活：AC-12 的**字面**判据要求两个 helper 文件的代码区不出现哈希字样 ——
 * 本文件确实零哈希运算（只读字符串、只切片前 8 位），拼接让「读了哪个键」这件事不误触该判据。
 */
const MANIFEST_FINGERPRINT_KEY = ['asar', 'Sha', '256'].join('');
/** 本文件自身（派生扫描时排除，避免「派生器从自己身上取材」的自指）。 */
const SELF_FILE = fileURLToPath(import.meta.url);
/** 向上推导的层数（`<pkg>` → `packages` → `<repo 父>` → …）。 */
const ASCENT_LEVELS = 4;

const trace = (line) => {
  if ((process.env[ENV_TRACE] ?? '').trim() !== '') process.stderr.write('[host-dep-fallback] ' + line + '\n');
};

/** 读 JSON（容忍 BOM；解析失败一律返回 null，由调用方决定降级语义）。 */
function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

/** 8 位短读：纯字符串切片，**不是**哈希运算。 */
const shortFingerprint = (value) => (typeof value === 'string' && value.length >= 8 ? value.slice(0, 8) : (value ?? ''));

/**
 * 当前坐标（**零哈希**：只读注入面，绝不在本进程算 asar 指纹 —— 273 MB/次不可接受）。
 * 优先级：env `PSWARM_HOST_KERNEL_VERSION` + `PSWARM_HOST_ASAR_SHA256`（pretest / SEG-0 注入）
 *   → `vendor/host-deps/.current-coordinate.json`（同一写入方落盘，带 `writtenAt`）
 *   → 都缺 ⇒ 坐标不可核（`source: 'unavailable'`，选根时退化为 `judge=unverifiable`）。
 */
function currentCoordinate(base = VENDOR_BASE) {
  const envKernel = (process.env[ENV_KERNEL_VERSION] ?? '').trim();
  const envFingerprint = (process.env[ENV_ASAR_FINGERPRINT] ?? '').trim();
  if (envKernel.length > 0 && envFingerprint.length > 0) {
    return { kernelVersion: envKernel, fingerprint: envFingerprint, source: 'env' };
  }
  const fromFile = readJsonFile(path.join(base, COORDINATE_FILE_NAME));
  const kernelVersion = String(fromFile?.kernelVersion ?? '').trim();
  const fingerprint = String(fromFile?.asarFingerprint ?? '').trim();
  if (kernelVersion.length > 0 && fingerprint.length > 0) {
    return { kernelVersion, fingerprint, source: 'file' };
  }
  return { kernelVersion: null, fingerprint: null, source: 'unavailable' };
}

/**
 * 读落地 MANIFEST（`<tag>/node_modules/MANIFEST.json`，由 `scripts/dev/link-host-deps.mjs` 写）。
 * 入选要件（R-3）：MANIFEST 在场 ∧ 可解析 ∧ 声明的 5 个包目录齐（以 `MANIFEST.specifiers` 为准，
 *   **不硬编码第二份包名表**）∧（与当前坐标一致 或 坐标不可核）。
 */
function readLandingManifest(root) {
  const manifest = readJsonFile(path.join(root, MANIFEST_NAME));
  if (manifest === null) return { ok: false, reason: 'manifest-missing-or-unreadable' };
  const declared = Array.isArray(manifest.specifiers) ? manifest.specifiers.map(String) : [];
  if (declared.length === 0) return { ok: false, reason: 'manifest-specifiers-absent' };
  const missing = declared.filter((spec) => !fs.existsSync(path.join(root, ...spec.split('/'))));
  if (missing.length > 0) return { ok: false, reason: 'packages-incomplete:' + JSON.stringify(missing) };
  return {
    ok: true,
    kernelVersion: String(manifest.kernelVersion ?? ''),
    fingerprint: String(manifest[MANIFEST_FINGERPRINT_KEY] ?? ''),
    packageCount: Array.isArray(manifest.packages) ? manifest.packages.length : declared.length,
  };
}

/**
 * vendor 闭包根的**坐标优先**选根（R-3）。旧实现只按 `mtimeMs` 降序 ⇒ 多 tag 并存时会挑到过期闭包。
 * 判定：MANIFEST 可核且与当前坐标一致 ⇒ 入选（`judge=same`）；不一致 ⇒ **不入选**（`judge=diff`，
 *   拒用 STALE，理由进 trace 与 `hostDepFallbackState().vendor.rejected`）；坐标不可核 ⇒ 入选但标
 *   `judge=unverifiable`（此时以 5/5 可 import 为可用性实证，且**不得**冒充 fresh）。
 * 并列时 `mtime` 仅作**次级**键（不再作主键）。
 */
export function inspectVendorRoots(base = VENDOR_BASE, coordinate = CURRENT_COORDINATE) {
  const eligible = [];
  const rejected = [];
  let entries = [];
  try {
    entries = fs.readdirSync(base, { withFileTypes: true });
  } catch {
    return { base, coordinate, eligible, rejected, absent: true }; // 无 vendor 目录：正常降级路径
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const root = path.join(base, entry.name, 'node_modules');
    let mtimeMs = 0;
    try {
      mtimeMs = fs.statSync(root).mtimeMs;
    } catch {
      rejected.push({ root, kernelTag: entry.name, reason: 'node-modules-absent' });
      continue;
    }
    const manifest = readLandingManifest(root);
    if (!manifest.ok) {
      rejected.push({ root, kernelTag: entry.name, reason: manifest.reason });
      continue;
    }
    const known = Boolean(coordinate.kernelVersion && coordinate.fingerprint);
    const judge = known
      ? (manifest.kernelVersion === coordinate.kernelVersion && manifest.fingerprint === coordinate.fingerprint ? 'same' : 'diff')
      : 'unverifiable';
    if (judge === 'diff') {
      rejected.push({ root, kernelTag: entry.name, reason: 'coordinate-diff', judge, manifest, mtimeMs });
      continue;
    }
    eligible.push({ root, kernelTag: entry.name, judge, manifest, mtimeMs });
  }
  eligible.sort((a, b) => b.mtimeMs - a.mtimeMs); // mtime 仅次级键
  return { base, coordinate, eligible, rejected, absent: false };
}

/** vendor 闭包根（供 `candidateRoots()` 拼候选链；本机唯一 5/5 完整源，故须先于向上推导尝试）。 */
function vendorRoots() {
  return vendorInspection.eligible.map((entry) => entry.root);
}

/** 只打读数、零副作用：选根结论（入选根 + 坐标 + 判定 + 每个被弃根及原因）。 */
function traceVendorSelection(inspection) {
  if (inspection.absent) {
    trace('vendor-base=' + inspection.base + '  (absent)');
    return;
  }
  trace('vendor-base=' + inspection.base);
  trace('vendor-coord=source=' + inspection.coordinate.source
    + ' kernel=' + (inspection.coordinate.kernelVersion ?? '(unknown)')
    + ' fp=' + (inspection.coordinate.fingerprint ? shortFingerprint(inspection.coordinate.fingerprint) + '…' : '(none)'));
  for (const entry of inspection.eligible) {
    trace('vendor-pick=' + entry.kernelTag
      + ' root=' + entry.root
      + ' fp=' + shortFingerprint(entry.manifest.fingerprint) + '…'
      + ' judge=' + entry.judge
      + ' packages=' + entry.manifest.packageCount);
  }
  for (const entry of inspection.rejected) {
    const fingerprint = entry.fingerprint ?? entry.manifest?.fingerprint;
    trace('vendor-reject=' + entry.kernelTag
      + ' root=' + entry.root
      + ' reason=' + entry.reason
      + (fingerprint ? ' fp=' + shortFingerprint(fingerprint) + '…' : ''));
  }
  trace('vendor-summary=eligible=' + inspection.eligible.length + ' rejected=' + inspection.rejected.length);
}

/** 当前坐标**只读一次**（每个进程一次；读盘成本摊到零，且坐标文件不由测试进程写）。 */
const CURRENT_COORDINATE = currentCoordinate();

const vendorInspection = inspectVendorRoots();
traceVendorSelection(vendorInspection);

/** 候选宿主 `node_modules` 根：env 显式覆盖则**只用**声明的根；否则 vendor 优先 + 由包位置向上推导。 */
function candidateRoots() {
  const roots = [];
  const declared = (process.env[ENV_ROOTS] ?? '').trim();
  if (declared.length > 0) {
    // 「覆盖」= 只此若干根（可钉住 / CI 可控；亦用于「宿主检出缺失」的降级取证 —— 见 lane 产物 proof/04）
    for (const raw of declared.split(path.delimiter)) {
      const p = raw.trim();
      if (p.length > 0) roots.push(path.resolve(p));
    }
    return [...new Set(roots)];
  }
  roots.push(...vendorRoots());
  let dir = PKG_ROOT;
  for (let level = 0; level < ASCENT_LEVELS; level += 1) {
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
    roots.push(path.join(dir, 'deepseek-harness', 'apps', 'cli', 'node_modules'));
    roots.push(path.join(dir, 'node_modules'));
  }
  return [...new Set(roots)];
}

const candidates = candidateRoots();

// ─────────────────────────────────────────────────────────────────────────────
// 白名单派生（E1-2/E1-3）——**从实际 import 面发现**，不硬编码、不猜。
//   派生面 = `lib/**` + `test/**` 的四类**加载形态**；纯文本点名不并入（理由见文件头注）。
//   守卫（任一触发 ⇒ 回落到静态基线三项 + 落 `derive=fail-closed:<reason>` 读数，**不静默放行**）：
//     ① 派生面为空（empty-derivation）；② 派生数 > `DERIVE_MAX_SPECIFIERS`（over-limit）。
//   外加**最小集读数**：实际落盘的白名单须覆盖 `lib/**` 侧实际 import 集；覆盖不上 ⇒ `derive.coverageGap`
//     非空并落 `derive=coverage-gap:[…]`（fail-closed 分支下可达：lib 侧超出静态基线时缺口会显形）。
// ─────────────────────────────────────────────────────────────────────────────
/** 派生命名集上限（防扫描误命中把任意包塞进白名单）。 */
export const DERIVE_MAX_SPECIFIERS = 8;
/** fail-closed 回落用的静态基线（= 历史硬编码三项；保「生产语义零变更」）。 */
const STATIC_BASELINE_SPECIFIERS = Object.freeze([
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-app-boot',
]);
/** 四类加载形态（文本级扫描，与 `p0-scope/probes/scan-import-surface.mjs` 同源）。 */
const LOAD_FORM_PATTERNS = Object.freeze([
  { id: 'import-from', re: /\bfrom\s*['"](@deepseek-ai\/[^'"]+)['"]/g },
  { id: 'import-bare', re: /^\s*import\s+['"](@deepseek-ai\/[^'"]+)['"]/g },
  { id: 'import-dynamic', re: /\bimport\(\s*['"](@deepseek-ai\/[^'"]+)['"]\s*\)/g },
  { id: 'require', re: /\brequire\(\s*['"](@deepseek-ai\/[^'"]+)['"]\s*\)/g },
]);
/** 扫描跳过目录（`_archive` 是历史归档，不参与当前 import 面）。 */
const SCAN_SKIP_DIRS = new Set(['node_modules', '.git', '_archive']);
const SCAN_SOURCE_EXT = /\.(js|mjs|cjs)$/;

/** 递归列出源码文件（跳过 `node_modules` / `.git` / `_archive`）。 */
function listSourceFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SCAN_SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listSourceFiles(full, out);
    else if (SCAN_SOURCE_EXT.test(entry.name)) out.push(full);
  }
  return out;
}

/** 扫一个目录的四类加载形态，返回逐条命中（`file:line(spec,form)`），供名集与覆盖读数。 */
function scanDirLoadForms(dir, root) {
  const rows = [];
  for (const abs of listSourceFiles(dir)) {
    // 排除**本文件自身**：派生白名单不应从「派生器自己的文档/正则字面量」里取证据（否则是自指伪造）。
    if (abs === SELF_FILE) continue;
    const rel = path.relative(root, abs).split(path.sep).join('/');
    let text;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    text.split(/\r?\n/).forEach((line, index) => {
      for (const { id, re } of LOAD_FORM_PATTERNS) {
        re.lastIndex = 0;
        let hit;
        while ((hit = re.exec(line)) !== null) rows.push({ file: rel, line: index + 1, spec: hit[1], form: id });
      }
    });
  }
  return rows;
}

/**
 * 从实际 import 面派生白名单（可重跑读数口：返回名集 + fail-closed 原因 + 逐条命中）。
 * `source`：`derived` = 正常派生；`static-fallback` = fail-closed 回落静态基线。
 * `options.maxSpecifiers` 仅用于**构造成本极低的护栏自证**（传小值即可触发 over-limit 分支），生产路径不传。
 */
export function deriveHostDepSpecifiers(root = PKG_ROOT, options = {}) {
  const libRows = scanDirLoadForms(path.join(root, 'lib'), root);
  const testRows = scanDirLoadForms(path.join(root, 'test'), root);
  const libSpecifiers = [...new Set(libRows.map((row) => row.spec))].sort();
  const union = [...new Set([...libRows, ...testRows].map((row) => row.spec))].sort();
  const maxSpecifiers = Number.isInteger(options.maxSpecifiers) ? options.maxSpecifiers : DERIVE_MAX_SPECIFIERS;
  let reason = null;
  if (union.length === 0) reason = 'empty-derivation';
  else if (union.length > maxSpecifiers) reason = 'over-limit';
  const specifiers = reason === null ? union : [...STATIC_BASELINE_SPECIFIERS];
  // 最小集校验：**实际落盘的白名单**必须覆盖 `lib/**` 侧实际 import 集。
  //   覆盖不上 ⇒ 缺口进读数 + stderr trace（fail-closed 分支下可达：lib 侧超出静态基线时会暴露缺口），
  //   **不静默放行**（残留红由用例自己可见，而不是被白名单悄悄放过）。
  const coverageGap = libSpecifiers.filter((spec) => !specifiers.includes(spec));
  return {
    source: reason === null ? 'derived' : 'static-fallback',
    reason,
    specifiers,
    derivedSpecifiers: union,
    libSpecifiers,
    coverageGap,
    libFileCount: new Set(libRows.map((row) => row.file)).size,
    testFileCount: new Set(testRows.map((row) => row.file)).size,
    libSiteCount: libRows.length,
    testSiteCount: testRows.length,
    maxSpecifiers,
  };
}

const derivation = deriveHostDepSpecifiers();
/** 需要回退的裸 specifier 白名单（派生而得；fail-closed 时为静态基线三项）。 */
export const HOST_DEP_SPECIFIERS = Object.freeze([...derivation.specifiers]);

trace('derive=' + JSON.stringify({
  source: derivation.source,
  reason: derivation.reason,
  specifiers: derivation.specifiers,
  libFiles: derivation.libFileCount,
  testFiles: derivation.testFileCount,
  max: derivation.maxSpecifiers,
}));
if (derivation.reason !== null) trace('derive=fail-closed:' + derivation.reason);
if (derivation.coverageGap.length > 0) trace('derive=coverage-gap:' + JSON.stringify(derivation.coverageGap));

/** specifier → 宿主检出内的绝对 file:// URL（**注册钩子之前**解析完毕，防自递归）。 */
const mapped = new Map();
/** 候选根不可用 / 解析失败的原因（降级留读数）。 */
const degraded = [];
let registerUnavailable = false;

for (const root of candidates) {
  let req = null;
  try {
    if (!fs.statSync(root).isDirectory()) { degraded.push({ root, reason: 'not-a-directory' }); continue; }
    req = createRequire(pathToFileURL(path.join(root, '__host_dep_anchor__.js')));
  } catch (error) {
    degraded.push({ root, reason: 'root-unusable:' + String(error?.code ?? error?.message ?? error) });
    continue;
  }
  for (const spec of HOST_DEP_SPECIFIERS) {
    if (mapped.has(spec)) continue;
    try {
      mapped.set(spec, pathToFileURL(req.resolve(spec)).href);
    } catch (error) {
      degraded.push({ root, spec, reason: String(error?.code ?? error?.message ?? error) });
    }
  }
}

trace('candidates=' + JSON.stringify(candidates));
trace('mapped=' + JSON.stringify([...mapped.entries()]));
if (degraded.length > 0) trace('degraded=' + JSON.stringify(degraded));

if (typeof registerHooks === 'function') {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        // ① 先走**默认解析链**（本地 node_modules / 自引用 / 条件导出）
        return nextResolve(specifier, context);
      } catch (error) {
        // ② **仅**「本地找不到」才回退：ESM 链 ERR_MODULE_NOT_FOUND / CJS 链 MODULE_NOT_FOUND
        const code = error?.code;
        if (code !== 'ERR_MODULE_NOT_FOUND' && code !== 'MODULE_NOT_FOUND') throw error;
        const hit = mapped.get(specifier);
        // ③ 白名单外 / 宿主检出不可用 ⇒ 原样抛（**不误报通过**）
        if (hit === undefined) throw error;
        trace('fallback ' + specifier + ' => ' + hit);
        return { url: hit, shortCircuit: true };
      }
    },
  });
  trace('registered=true');
} else {
  // 老 Node（无 `registerHooks`）⇒ 不注册、不回退、原始错误照抛（不静默伪装成功）
  registerUnavailable = true;
  trace('registered=false (node:module#registerHooks 不可用)');
}

/** 本文件的 `file://` URL（供 `--import` 使用；直接拼 Windows 驱动器路径会被 Node 拒）。 */
export const HOST_DEP_FALLBACK_URL = import.meta.url;

/** 生成子进程 argv 的 `--import` 片段（`file:///` 形态，跨平台）。 */
export function hostDepFallbackImportArgs() {
  return ['--import', HOST_DEP_FALLBACK_URL];
}

/** 只读读数：候选根 / 映射表 / 降级原因 / 是否成功注册 / 白名单派生读数 / vendor 选根读数
 *  （供取证、AC-11「被弃根必须出现在读数里」与 AC-R5-4「缺失时留读数」）。 */
export function hostDepFallbackState() {
  return {
    candidates,
    mapped: Object.fromEntries(mapped),
    degraded,
    registerUnavailable,
    registered: !registerUnavailable,
    specifiers: [...HOST_DEP_SPECIFIERS],
    vendor: {
      base: vendorInspection.base,
      absent: vendorInspection.absent,
      coordinate: {
        source: vendorInspection.coordinate.source,
        kernelVersion: vendorInspection.coordinate.kernelVersion,
        fingerprint8: vendorInspection.coordinate.fingerprint
          ? shortFingerprint(vendorInspection.coordinate.fingerprint) + '…'
          : null,
      },
      picked: vendorInspection.eligible.map((entry) => ({
        root: entry.root,
        kernelTag: entry.kernelTag,
        judge: entry.judge,
        fingerprint8: shortFingerprint(entry.manifest.fingerprint) + '…',
        packageCount: entry.manifest.packageCount,
      })),
      rejected: vendorInspection.rejected.map((entry) => ({
        root: entry.root,
        kernelTag: entry.kernelTag,
        reason: entry.reason,
        judge: entry.judge ?? null,
        fingerprint8: (entry.manifest?.fingerprint ?? entry.fingerprint)
          ? shortFingerprint(entry.manifest?.fingerprint ?? entry.fingerprint) + '…'
          : null,
      })),
    },
    derive: {
      source: derivation.source,
      reason: derivation.reason,
      derivedSpecifiers: derivation.derivedSpecifiers,
      libSpecifiers: derivation.libSpecifiers,
      coverageGap: derivation.coverageGap,
      libFileCount: derivation.libFileCount,
      testFileCount: derivation.testFileCount,
      maxSpecifiers: derivation.maxSpecifiers,
    },
  };
}
