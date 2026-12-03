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

// test/provider-facade-guard.test.js —— **宿主门面守卫**（批 `punky-provider-facade` · lane `e3-guard`）
//
// 判据源：`plan/00-provider-facade.md`
//   · **AC-2**（节选）：全仓 `lib/**` 内对宿主包的硬编码 specifier 只允许出现在门面里；
//   · **AC-3**（判据 A）：`lib/**` 的静态加载面归零（`libSpecifiers === []` / `libSiteCount === 0`），
//     且须有**反向对照**（单行字面量 import 必须能被判红 —— 防「正则失效 = 假绿」）；
//   · **AC-4**（判据 B）：`node_modules` 空、无回退钩子时 `import('./lib/index.js')` exit 0。
//
// 本文件守的是**回归**：解耦本身由 e1（门面）与 e2（退役）落地，交付后最怕的是
//   「以后有人新增文件，直接 `import … from '@deepseek-ai/…'`」——那会让干净检出重新崩掉，
//   而且**测试进程里有回退钩子兜着** ⇒ 本地永远不红（这正是要静态守卫而不是只留运行期探针的理由）。
//
// 两条规则（刻意分开，别混读）：
//   **R1（静态 import 守卫）**：`lib/**` 内**静态**加载形态（`import … from '<宿主包>'` / 裸 `import '<宿主包>'`
//     / `export … from '<宿主包>'`）在**门面之外**必须为 **0**。
//     唯一豁免 = `lib/provider-dsh/host-sdk.js`（`lib/**` 内唯一允许承载宿主包名的文件，AC-2）。
//     **变量形态 `import(spec)` 允许**：门面的两条绑定路径（`createRequire(...)(spec)` / `import(spec)`）
//     都是变量形态 ⇒ 不进派生器的静态加载面（这是判据 A 能成立的技术前提），本规则**不误伤**它。
//   **R2（字面量加载形态归零 = AC-3 形状）**：`lib/**` 内**任何**字面量加载形态（含 `import('<宿主包>')`
//     与 `require('<宿主包>')`）必须为 **0**。为什么比 R1 更严：本文件下方的四类形态扫描（与批
//     `punky-engine-pure-spec` 之前那个解析钩子的 `LOAD_FORM_PATTERNS` 同源）把**字面量** dynamic /
//     require **也**计入 `libSiteCount` ⇒ 它们同样会让 AC-3 变红。
//     「dynamic 允许」指的是**变量形态**，不是「写成字面量的 dynamic」。
//
// 扫描口径（与派生器同源，**故意的**）：文本级逐行匹配、**不剥注释**。理由：注释里留一行
//   `// 原：import … from '@deepseek-ai/dsh-tools'` 会被派生器计入 `libSiteCount` ⇒ AC-3 同样红；
//   本守卫与之一致，才不会出现「守卫绿、判据红」的双真源。
//   扫描面 = `lib/**` 的 `*.js|*.mjs|*.cjs`；跳过 `node_modules` / `.git` / `_archive`。
//   **不扫** `vendor/`（依赖落地目录，与 `lib/` 同级 ⇒ 天然不在扫描面内）。
//
// 反向对照（0v 纪律：探针即证据，且必须带对照组）：
//   PF-3 / PF-4 / PF-4b 在**临时夹具**里构造「一行字面量静态 import」⇒ 必须判红（守卫有牙）；
//   同时构造「变量形态 dynamic import」⇒ 必须不判红（不误伤门面形态）；
//   PF-4b 更进一步：把**真 `lib/**` 整份复制**到夹具，未注入时须 0 处、注入 1 行后须**恰 1 处**判红。
//   对照组在、真面为 0，两条都成立才允许判 R1/R2 成立。
//
// 判据 B 的运行期证据由 `scripts/dev/check-clean-import.mjs` 给出（PF-5 真跑、PF-6 证它既不恒绿也不恒红、
//   PF-7 证前提不成立时它判 2 而不冒充绿）：
//   探针自己起**干净子进程**（洗 `PSWARM_*` / `NODE_OPTIONS` / 不带 `--import`），断言
//   `lib/index.js` + 3 个工具模块 import 成功、且宿主两包在该环境**确实解析不到**（否则 exit 2 = 未测量）。
//   退出码三值（0 通过 / 1 判红 / 2 未测量）与本仓 `scripts/evidence-guard.mjs` 同口径。
//
// 本文件**只读**真仓（零写入）；夹具全部落 `fs.mkdtempSync(os.tmpdir())` 并自清（0w：不写真实主目录）。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** 包根（**基于本文件位置**派生，不依赖 cwd —— 仓根 / 包内两个入口都要跑）。 */
const PKG_ROOT = path.resolve(HERE, '..');
/** 门面：`lib/**` 内**唯一**允许承载宿主包名的文件（R1 的唯一豁免点）。 */
const FACADE_REL = 'lib/provider-dsh/host-sdk.js';
/** 探针脚本（判据 B 的运行期证据；已在仓内，本文件只调用它）。 */
const PROBE_REL = path.join('scripts', 'dev', 'check-clean-import.mjs');

/** 宿主包族前缀（判据对象）。 */
const HOST_SCOPE = '@deepseek-ai/';

/**
 * 四类字面量加载形态（本文件即口径真源；形态集与批 `punky-engine-pure-spec` 之前那个解析钩子的
 *  `LOAD_FORM_PATTERNS` 逐条同源，钩子已随 vendor 链删除 ⇒ 判据不随之消失）。
 * `isStatic` 区分 R1 的判据面（ESM 静态 import / re-export）与 R2 的判据面（全部字面量形态）。
 */
const LOAD_FORMS = Object.freeze([
  { id: 'static-from', isStatic: true, re: /\bfrom\s*['"]@deepseek-ai\/([^'"]+)['"]/g },
  { id: 'static-bare', isStatic: true, re: /^\s*import\s+['"]@deepseek-ai\/([^'"]+)['"]/g },
  { id: 'dynamic-literal', isStatic: false, re: /\bimport\(\s*['"]@deepseek-ai\/([^'"]+)['"]\s*\)/g },
  { id: 'require-literal', isStatic: false, re: /\brequire\(\s*['"]@deepseek-ai\/([^'"]+)['"]\s*\)/g },
]);

const SCAN_SKIP_DIRS = new Set(['node_modules', '.git', '_archive']);
const SCAN_SOURCE_EXT = /\.(js|mjs|cjs)$/;

const toPosix = (rel) => rel.split(path.sep).join('/');

/** 递归列出源码文件（跳过 `node_modules` / `.git` / `_archive`）。 */
function listSources(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out; // 目录不在场 ⇒ 空面（由调用方的「扫描面非空」断言兜住，不静默当绿）
  }
  for (const entry of entries) {
    if (SCAN_SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listSources(full, out);
    else if (SCAN_SOURCE_EXT.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * 扫 `pkgRoot/lib/**` 的四类**字面量**加载形态，逐条返回 `{file,line,spec,form,isStatic}`。
 * **不剥注释**（口径见文件头）；`vendor/` 与 `lib/` 同级 ⇒ 天然不在扫描面内。
 */
function scanLoadForms(pkgRoot) {
  const rows = [];
  const sources = listSources(path.join(pkgRoot, 'lib'));
  for (const abs of sources) {
    const rel = toPosix(path.relative(pkgRoot, abs));
    const text = fs.readFileSync(abs, 'utf8');
    text.split(/\r?\n/).forEach((line, index) => {
      for (const form of LOAD_FORMS) {
        form.re.lastIndex = 0;
        let hit;
        while ((hit = form.re.exec(line)) !== null) {
          rows.push({ file: rel, line: index + 1, spec: HOST_SCOPE + hit[1], form: form.id, isStatic: form.isStatic });
        }
      }
    });
  }
  return { rows, scannedFiles: sources.length };
}

/** R1 判据面：静态形态 ∧ 不在门面内。 */
const staticViolationsOf = (rows) => rows.filter((row) => row.isStatic && row.file !== FACADE_REL);

const fmtRow = (row) => row.file + ':' + row.line + ' ' + row.form + ' ' + row.spec;

/**
 * 期望值里的「文件:行」文本按**运行期拼接**。
 *
 * 为什么断言里不能写这个形态的字面量：下面各用例的夹具文件由 `makeFixtureRoot` / `fs.mkdtempSync`
 *   在 `os.tmpdir()` 内生成，是**合成件**（真仓从未存在过）。而 `scripts/audit/fragility.mjs` 的
 *   F-line 判据只按文本形态匹配 `*.js:NN`、**不看语境** ⇒ 字面量会被当作「指向仓内文件的失效行号」
 *   判 P1 `stale-missing`（4 条），使 `fragility --check` 恒 exit 1。
 *
 * ⚠ 使用边界（红线）：**只允许用于夹具合成路径**。真实仓内文件的引用**不得**用它包装 ——
 *   包装真引用等于把 F-line 守卫关掉（那才是弱化判据）。见 `exec/fixture.md` 的「不弱化」自证。
 */
const atLine = (file, line) => file + ':' + line;

/** 建一次性夹具根（自清）。 */
function makeFixtureRoot(prefix, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  for (const [rel, body] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body, 'utf8');
  }
  return root;
}

/**
 * 跑空环境探针（`--json`：末行给机读读数）。
 * 退出码 0 / 1 / 2 由探针自己判（2 = 前提不成立 = 未测量）。
 */
function runProbe(pkgRoot) {
  const script = path.join(pkgRoot, PROBE_REL);
  const res = spawnSync(process.execPath, [script, '--json'], {
    cwd: pkgRoot,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    timeout: 120000,
  });
  const stdout = String(res.stdout ?? '');
  const marker = '[check-clean-import] readout: ';
  const line = stdout.split(/\r?\n/).filter((l) => l.startsWith(marker)).pop() ?? '';
  let summary = null;
  try {
    summary = line.length > 0 ? JSON.parse(line.slice(marker.length)) : null;
  } catch {
    summary = null;
  }
  return {
    status: res.status,
    spawnError: res.error ? String(res.error.message ?? res.error) : null,
    stdout,
    stderr: String(res.stderr ?? ''),
    summary,
    child: summary?.readout ?? null,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// R1 · 真树：`lib/**` 静态 import 面归零（门面唯一豁免）
// ═══════════════════════════════════════════════════════════════════════════════

test('PF-1 真树：lib/** 内静态宿主 import（门面之外）= 0（AC-2/AC-3 的静态面）', () => {
  assert.ok(fs.existsSync(path.join(PKG_ROOT, FACADE_REL)),
    '门面文件不在场 ⇒ R1 的豁免点成了空指针（应存在：' + FACADE_REL + '）');

  const { rows, scannedFiles } = scanLoadForms(PKG_ROOT);
  // 反恒真前置：扫描器必须**真的走过** lib（否则「零命中」只说明它没扫）
  assert.ok(scannedFiles > 100, 'lib/** 扫描面异常偏小（应 >100 件源码）：' + scannedFiles);

  const offenders = staticViolationsOf(rows);
  assert.deepEqual(
    offenders.map(fmtRow), [],
    'lib/**（门面除外）不得静态 import 宿主包 —— 命中 ' + offenders.length
      + ' 处（改法：走 `cx.host` / `deps.host` 注入，或落门面内变量形态）：\n  ' + offenders.map(fmtRow).join('\n  '),
  );
});

// ═══════════════════════════════════════════════════════════════════════════════
// R2 · 真树：`lib/**` 字面量加载形态归零（AC-3 形状，含门面）
// ═══════════════════════════════════════════════════════════════════════════════

test('PF-2 真树：lib/** 内字面量加载形态（含 dynamic/require 字面量）= 0（AC-3 形状）', () => {
  const { rows, scannedFiles } = scanLoadForms(PKG_ROOT);
  assert.ok(scannedFiles > 100, 'lib/** 扫描面异常偏小（应 >100 件源码）：' + scannedFiles);
  // 门面的两条绑定路径都是**变量形态**（`REQUIRE_FROM_HERE(spec)` / `import(spec)`）⇒ 不计入本判据。
  // 若有人把门面改成字面量，本行必红 —— 且派生器的 `libSiteCount` 同样会非 0（同一件事两个读数）。
  assert.deepEqual(
    rows.map(fmtRow), [],
    'lib/** 不得出现字面量宿主加载形态（判据 A 的派生面就建在这些形态上）—— 命中 ' + rows.length
      + ' 处：\n  ' + rows.map(fmtRow).join('\n  '),
  );
});

// ═══════════════════════════════════════════════════════════════════════════════
// PF-3 · 有牙：夹具里一行字面量静态 import 必须判红
// ═══════════════════════════════════════════════════════════════════════════════

test('PF-3 有牙：夹具内一行字面量静态 import（from / 裸 import）⇒ 判红并点名文件:行', (t) => {
  const root = makeFixtureRoot('pf-guard-static-', {
    'lib/tools/clean.js': 'export const clean = 1;\n',
    // 形态①：`import … from '…'`
    'lib/tools/regressed.js': [
      "import { defineTool } from '@deepseek-ai/dsh-tools';",
      'export const regressed = defineTool;',
      '',
    ].join('\n'),
    // 形态②：裸 `import '…'`
    'lib/tools/bare.js': ["import '@deepseek-ai/cordis';", 'export const bare = 1;', ''].join('\n'),
  });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const { rows } = scanLoadForms(root);
  const offenders = staticViolationsOf(rows);
  assert.deepEqual(
    offenders.map(fmtRow).sort(),
    [
      atLine('lib/tools/bare.js', 1) + ' static-bare @deepseek-ai/cordis',
      atLine('lib/tools/regressed.js', 1) + ' static-from @deepseek-ai/dsh-tools',
    ].sort(),
    '夹具内两行字面量静态 import **必须**被判红（否则守卫恒真、真实回归照样漏）',
  );
});

// ═══════════════════════════════════════════════════════════════════════════════
// PF-4 · 反向对照：变量形态不判红 / 字面量 dynamic 入 R2 / node_modules 不扫 / 豁免只对门面路径
// ═══════════════════════════════════════════════════════════════════════════════

test('PF-4 反向对照：变量形态 dynamic 不误伤；字面量 dynamic 入 R2；node_modules 不扫；豁免只对门面路径', (t) => {
  const root = makeFixtureRoot('pf-guard-scope-', {
    // 门面形态（真仓同款）：变量形态 `import(spec)` —— R1 与 R2 都不得命中
    'lib/tools/variable-form.js': [
      'const spec = "@deepseek-ai/dsh-tools";',
      'export async function bind() { return import(spec); }',
      '',
    ].join('\n'),
    // 字面量 dynamic：不属 R1（非静态），但属 R2（派生器会把它计入 libSiteCount）
    'lib/tools/dynamic-literal.js': "export const load = () => import('@deepseek-ai/dsh-tools');\n",
    // 门面路径：R1 豁免（允许），R2 仍会计入 —— 证明「豁免有界，且 R2 更严」
    [FACADE_REL]: "import { Logger } from '@deepseek-ai/cordis';\nexport const LoggerRef = Logger;\n",
    // node_modules：不在扫描面内（依赖落地目录不是 lib 源）
    'lib/node_modules/vendored.js': "import '@deepseek-ai/dsh-tools';\n",
  });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const { rows } = scanLoadForms(root);
  const files = rows.map((row) => row.file);

  // ① 变量形态：R1/R2 都零命中（这是门面能过 R1 的技术前提，误伤即「守卫把正解判红」）
  assert.deepEqual(files.filter((f) => f === 'lib/tools/variable-form.js'), [],
    '变量形态 import(spec) 不得被判红');

  // ② 字面量 dynamic：属 R2（派生面）但**不**属 R1
  assert.deepEqual(
    rows.filter((row) => row.file === 'lib/tools/dynamic-literal.js').map((row) => row.form),
    ['dynamic-literal'],
    '字面量 import(\'…\') 须被 R2 计入（与派生器同口径）',
  );
  assert.deepEqual(staticViolationsOf(rows).filter((row) => row.file === 'lib/tools/dynamic-literal.js'), [],
    '字面量 dynamic 不属 R1 判据面（R1 只判静态形态）');

  // ③ node_modules 不扫
  assert.deepEqual(files.filter((f) => f.includes('node_modules')), [],
    'lib/**/node_modules 属依赖落地面，不在扫描面内');

  // ④ 门面豁免有界：门面路径的静态 import 只从 R1 漏过，不扩散到其它文件
  assert.deepEqual(
    rows.filter((row) => row.isStatic).map((row) => row.file),
    [FACADE_REL],
    '夹具里静态字面量只应出现在门面路径上（R1 豁免仅此一处）',
  );
  assert.deepEqual(staticViolationsOf(rows), [], '门面路径的静态 import 应按 R1 豁免');
  assert.deepEqual(rows.map(fmtRow).sort(), [
    atLine('lib/tools/dynamic-literal.js', 1) + ' dynamic-literal @deepseek-ai/dsh-tools',
    FACADE_REL + ':1 static-from @deepseek-ai/cordis',
  ].sort(), 'R2 面（全部字面量形态）应恰为这条 dynamic + 门面那条 static');
});

// ═══════════════════════════════════════════════════════════════════════════════
// PF-4b · 有牙（真树副本）：把真 `lib/**` 整份复制到夹具 + 注入一行 ⇒ 恰好 1 处判红
//   比 PF-3 的「3 文件夹具」更硬：证明扫描器在**真树规模**上仍然只命中注入的那一行
//   （不会因为某个真实文件的注释/字符串而假红，也不会漏掉新增文件）。
// ═══════════════════════════════════════════════════════════════════════════════

test('PF-4b 有牙（真树副本）：真 lib/** 复制后注入一行静态宿主 import ⇒ 恰 1 处命中并点名', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-guard-realcopy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(PKG_ROOT, 'lib'), path.join(root, 'lib'), { recursive: true });

  // 副本（未注入）必须与原树同样干净 —— 否则「注入后恰 1 处」的归因不成立
  const before = scanLoadForms(root);
  assert.ok(before.scannedFiles > 100, '副本扫描面异常偏小：' + before.scannedFiles);
  assert.deepEqual(before.rows.map(fmtRow), [], '未注入的副本必须与真树同样干净（0 处字面量加载形态）');

  // 模拟「以后有人新增文件，直接静态 import 宿主包」
  const injected = path.join(root, 'lib', 'tools', 'injected-regression.js');
  fs.writeFileSync(injected, [
    "import { defineTool } from '@deepseek-ai/dsh-tools';",
    'export const injected = defineTool;',
    '',
  ].join('\n'), 'utf8');

  const after = scanLoadForms(root);
  const offenders = staticViolationsOf(after.rows);
  assert.deepEqual(offenders.map(fmtRow), [atLine('lib/tools/injected-regression.js', 1) + ' static-from @deepseek-ai/dsh-tools'],
    '真树副本注入一行后须**恰好**命中那一处（多命中 = 假红，少命中 = 假绿）');
});

// ═══════════════════════════════════════════════════════════════════════════════
// PF-5 · 判据 B 的运行期证据：空环境 import 探针必须 exit 0
// ═══════════════════════════════════════════════════════════════════════════════

test('PF-5 空环境探针（判据 B）：引擎入口 + 至少 3 个工具模块 import 成功', (t) => {
  const res = runProbe(PKG_ROOT);
  // 前提不成立（本机可解析宿主包 / 环境带钩子）⇒ 探针自判 exit 2「未测量」
  //   不伪造通过：显式 skip 并带理由（与本仓 `f2-artifact-containment-link` 的环境前提处置同口径）。
  if (res.status === 2) {
    t.skip('未测量：空环境前提不成立 ⇒ ' + JSON.stringify(res.child?.premiseReasons ?? res.stderr.slice(0, 400)));
    return;
  }
  assert.equal(res.spawnError, null, '探针 spawn 失败：' + String(res.spawnError));
  assert.equal(res.status, 0,
    '空环境 import 探针须 exit 0（判据 B）；stderr=' + res.stderr.slice(0, 800) + ' stdout=' + res.stdout.slice(0, 1200));
  assert.equal(res.child?.premiseClean, true, '读数须自证环境干净（无 PSWARM_* / NODE_OPTIONS / --import 钩子）');
  assert.equal(res.child?.premise?.hostResolvable, false, '宿主要解析不到才算干净环境（否则 B 的通过无意义）');

  const okModules = (res.child?.imports ?? []).filter((row) => row.ok === true).map((row) => row.rel);
  assert.ok(okModules.includes('lib/index.js'), '引擎入口须 import 成功：' + JSON.stringify(okModules));
  const toolModules = okModules.filter((rel) => rel.startsWith('lib/tools/'));
  assert.ok(toolModules.length >= 3, '至少 3 个工具模块须 import 成功（实际 ' + JSON.stringify(toolModules) + '）');

  // 未绑定态 fail-fast（禁静默降级成空对象 / 默认实现）
  assert.equal(res.child?.facade?.unbound, true, '未绑定态 `hostSdk()` 须抛 HOST_SDK_UNBOUND');
  assert.equal(res.child?.redReasons?.length ?? -1, 0, '读数不应含判红理由：' + JSON.stringify(res.child?.redReasons));
});

// ═══════════════════════════════════════════════════════════════════════════════
// PF-6 · 探针有牙：夹具含静态宿主 import ⇒ exit 1（不是恒绿脚本）
// ═══════════════════════════════════════════════════════════════════════════════

/** 合成一个**最小可测包根**：探针在它上面跑（不碰真仓 lib/**，写域纪律）。 */
function syntheticPkgRoot(prefix, entryBody, extraFiles = {}) {
  const probeSrc = fs.readFileSync(path.join(PKG_ROOT, PROBE_REL), 'utf8');
  const root = makeFixtureRoot(prefix, {
    'lib/index.js': entryBody,
    'lib/tools/core.js': 'export const createCoreTools = () => {};\n',
    'lib/tools/task-tools.js': 'export const buildTaskTools = () => {};\n',
    'lib/tools/wave-plan-tools.js': 'export const buildWavePlanTools = () => {};\n',
    // 最小门面：契约是「未绑定即抛 HOST_SDK_UNBOUND」（探针只在未绑定分支断言，够用）
    [FACADE_REL]: [
      "export const HOST_SDK_SPECIFIERS = Object.freeze(['@deepseek-ai/dsh-tools', '@deepseek-ai/cordis']);",
      'const unbound = () => Object.assign(new Error(\'unbound\'), { code: \'HOST_SDK_UNBOUND\' });',
      'export function loadHostSdk() { return Promise.reject(unbound()); }',
      'export function hostSdk() { throw unbound(); }',
      '',
    ].join('\n'),
    [PROBE_REL]: probeSrc,
    ...extraFiles,
  });
  return root;
}

test('PF-6 探针有牙：合成包根（干净 ⇒ 0 / 含静态宿主 import ⇒ 1）不恒绿也不恒红', (t) => {
  const cleanRoot = syntheticPkgRoot('pf-probe-clean-', 'export const apply = () => {};\n');
  const redRoot = syntheticPkgRoot('pf-probe-red-', [
    "import '@deepseek-ai/dsh-tools';",
    'export const apply = () => {};',
    '',
  ].join('\n'));
  t.after(() => fs.rmSync(cleanRoot, { recursive: true, force: true }));
  t.after(() => fs.rmSync(redRoot, { recursive: true, force: true }));

  // 正控：干净合成根 ⇒ exit 0（证明探针不是恒红脚本，且它的通过面可达）
  const clean = runProbe(cleanRoot);
  assert.equal(clean.status, 0,
    '干净合成根须 exit 0；stderr=' + clean.stderr.slice(0, 600) + ' stdout=' + clean.stdout.slice(0, 900));
  assert.equal(clean.child?.ok, true);

  // 负控：同一合成根 + 一行静态宿主 import ⇒ exit 1（证明探针真的会因「静态加载面长回宿主」判红）
  const red = runProbe(redRoot);
  assert.equal(red.status, 1,
    '含静态宿主 import 的合成根须 exit 1（当前 ' + String(red.status) + '）；stdout=' + red.stdout.slice(0, 900));
  assert.equal(red.child?.ok, false, '读数须自报 ok:false');
  const failed = (red.child?.imports ?? []).filter((row) => row.ok === false).map((row) => row.rel);
  assert.deepEqual(failed, ['lib/index.js'], '判红须点名到出问题的模块：' + JSON.stringify(failed));
});

// ═══════════════════════════════════════════════════════════════════════════════
// PF-7 · 前提门有牙：本机宿主可解析 ⇒ 探针判 exit 2（未测量），**不冒充绿**
//   动机：若「宿主装得上」的环境里探针照样 exit 0，那条 0 说明不了任何事（宿主本来就能解析）。
//   故前提不成立必须是**可区分**的第三态（2），而不是 0 —— 与
//   `scripts/dev/test-chain.mjs`「禁把 2 折算成 1 / 禁把 1 折算成 0」同一条纪律。
// ═══════════════════════════════════════════════════════════════════════════════

test('PF-7 前提门有牙：合成根内装出可解析的宿主包 ⇒ 探针 exit 2（未测量，不冒充绿）', (t) => {
  const fakePackage = (name) => ({
    ['node_modules/@deepseek-ai/' + name + '/package.json']: JSON.stringify({
      name: '@deepseek-ai/' + name, version: '0.0.0-probe-fixture', type: 'module', main: './index.js',
    }),
    ['node_modules/@deepseek-ai/' + name + '/index.js']: 'export const defineTool = () => {};\nexport const Logger = {};\n',
  });
  const root = syntheticPkgRoot('pf-probe-premise-', 'export const apply = () => {};\n', {
    ...fakePackage('dsh-tools'),
    ...fakePackage('cordis'),
  });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const res = runProbe(root);
  assert.equal(res.status, 2,
    '宿主包可解析时探针须判 2（未测量）；当前 ' + String(res.status) + ' stdout=' + res.stdout.slice(0, 900));
  assert.equal(res.child?.premiseClean, false, '前提读数须自报不干净');
  assert.equal(res.child?.premise?.hostResolvable, true, '前提读数须点出「宿主可解析」这一事实');
  assert.ok(
    (res.child?.premiseReasons ?? []).some((reason) => reason.startsWith('host-resolvable:')),
    '未测量理由须点名 host-resolvable：' + JSON.stringify(res.child?.premiseReasons ?? []),
  );
});
