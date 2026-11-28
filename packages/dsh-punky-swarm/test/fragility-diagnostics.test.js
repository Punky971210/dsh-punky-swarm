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

// fragility 诊断面回归套件（批 `punky-fragility-diagnostics-20261125` · lane `E3` · 判据 A-4）。
//
// 覆盖面（每条用例 = 判据源 `## 验收标准` 里的一问，无凑数项）：
//   S-1  结构残缺登记条目两面点名（`:909-923` invalidEntries 旁路）        → AC-1 / AC-2 的诊断面
//   S-2  同 file#family 多条登记点名 + 取第一条（`:924-926` / `:1050-1054`）→ S-2 语义（2026-11-16 既定）
//   A-1  纯空白 family 判无效（`:912` trim 后走既有 missing.push('family')）→ AC-1 / AC-2
//   A-2  报告面计数字段 entriesCount（`:1591` / `:1103`）与候选骨架面 entries（`:1117-1135`）不再同名异型 → AC-3
//   S-3  人读面「将 exit N」与进程真实退出码同源，`--check` / `--strict-all` 两档各核一次 → AC-5
//
// 纪律（本文件自身就在 fragility 的扫描面内：`test/` 属 SCAN_ROOTS）：
//   · 夹具 hermetic：`--root` 一律 `os.tmpdir()` 下临时目录（**含 package.json 与 lib/**，否则适用环境门会拒），
//     `--registry` 亦为临时文件；**不扫全仓**（全仓扫描慢，且随仓内内容漂移产生假红）。
//   · 被测脚本用 `new URL(…)` 说明符定位（URL 说明符不构成 F-path 站点），经 `execFileSync` 调起；
//     **禁**把裸相对路径字符串当读目标。
//   · 断言一律集合成员关系（`.some` / `.includes` / `.every`），**禁**数量断言 ——
//     `invalidCount === N` / `conflicts === N` 一类在本仓已实证会造成假绿与假红。
//   · 本文件代码面不出现「读动词 + 仓内路径字面量」同窗、不出现「路径:行号」字符串，
//     夹具路径一律由常量拼接（`['test', <basename>].join('/')`），避免自造未登记 P1 命中。
//   · 夹具形态选型：F-list 判据②（≥4 条字面蛇形标识符）⇒ P2。选它的理由：P2 不参与 `--check` 门禁
//     （夹具本身不会把门打红），但足以让登记条目「生效 / 未生效」在两面上可观测（`registered` 面）。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** 被测脚本（URL 说明符定位，与 cwd 无关 ⇒ 同一份用例可指向变异体副本）。 */
const CLI = fileURLToPath(new URL('../scripts/audit/fragility.mjs', import.meta.url));

/** 夹具内被扫文件名与登记键（拼接形态：本文件不复写整段仓内路径字面量）。 */
const SURFACE_BASENAME = 'surface-hit.test.js';
const SURFACE_REL = ['test', SURFACE_BASENAME].join('/');
const CONTROL_REL = ['test', 'control-hit.test.js'].join('/');

/** 最小脆弱形态：F-list 判据②（4 条字面蛇形标识符）⇒ 每文件 1 条 P2 命中。 */
const LIST_SURFACE_LINES = [
  'const SAMPLE_NAMES = [',
  "  'alpha_beta',",
  "  'gamma_delta',",
  "  'epsilon_zeta',",
  "  'eta_theta',",
  '];',
  'module.exports = SAMPLE_NAMES;',
];

/** 最小脆弱形态：F-count 判据①（列 0 具名数量常量）⇒ 每文件 1 条 P1 命中（S-3 的 P1 方向用）。 */
const COUNT_SURFACE_LINES = [
  'const EXPECTED_SAMPLES = 3;',
  'module.exports = EXPECTED_SAMPLES;',
];

function invokeCli(args) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      status: typeof (err && err.status) === 'number' ? err.status : -1,
      stdout: String((err && err.stdout) || ''),
      stderr: String((err && err.stderr) || ''),
    };
  }
}

/** hermetic 夹具：临时 `--root`（含 package.json + lib/ + 一个被扫文件）+ 临时 `--registry`。 */
function buildFixture(surfaceLines, registryEntries) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'frag-diag-'));
  const root = path.join(base, 'root');
  fs.mkdirSync(path.join(root, 'lib'), { recursive: true });
  fs.mkdirSync(path.join(root, 'test'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'frag-diag-fixture', version: '0.0.0' }, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'test', SURFACE_BASENAME), surfaceLines.join('\n') + '\n');
  const registry = path.join(base, 'registry.json');
  fs.writeFileSync(registry, JSON.stringify({ schemaVersion: 1, entries: registryEntries }, null, 2) + '\n');
  return {
    invoke: (extraArgs) => invokeCli(['--root', root, '--registry', registry, ...extraArgs]),
    disposes: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

// ── S-1：结构残缺登记条目 ────────────────────────────────────────────────────
test('S-1 结构残缺登记条目：json 与 human 两面点名，且不豁免任何命中', (t) => {
  const fx = buildFixture(LIST_SURFACE_LINES, [
    { file: SURFACE_REL, family: 'F-list', reason: 'fixture', note: '结构残缺探针：缺 hitSha8' },
  ]);
  t.after(fx.disposes);

  const json = fx.invoke(['--json']);
  assert.equal(json.status, 0, '--json 不做门禁（退出码应为 0）；stderr=' + json.stderr);
  const report = JSON.parse(json.stdout);
  const invalid = report.registry.invalid;
  assert.ok(Array.isArray(invalid), 'registry.invalid 须为数组（S-1 旁路的输出面）');
  assert.ok(
    invalid.some((e) => e.file === SURFACE_REL && (e.missing || []).includes('hitSha8')),
    '结构残缺条目须在 registry.invalid[] 被点名并写明缺 hitSha8；实际=' + JSON.stringify(invalid),
  );

  assert.ok(report.hits.some((h) => h.file === SURFACE_REL), '夹具须含该文件上的命中（否则「不豁免」无从判定）');
  assert.ok(
    !report.hits.some((h) => h.file === SURFACE_REL && h.registered),
    '结构残缺条目不得豁免任何命中（诊断面与豁免面物理分离）',
  );

  const human = fx.invoke([]);
  assert.equal(human.status, 0, 'stderr=' + human.stderr);
  assert.match(human.stdout, /条登记条目无效/, '人读面须给出「条目无效」告警（否则门红而说不出为什么）');
  assert.ok(
    human.stdout.split('\n').some((line) => line.includes(SURFACE_REL) && line.includes('hitSha8')),
    '人读面须逐条点名到「哪个条目 + 缺什么」；实际输出=\n' + human.stdout,
  );
});

// ── S-2：同 file#family 多条登记 ─────────────────────────────────────────────
test('S-2 同 file#family 多条登记：conflictKeys 点名，且命中按第一条登记生效', (t) => {
  const fx = buildFixture(LIST_SURFACE_LINES, [
    { file: SURFACE_REL, family: 'F-list', hitSha8: 'aaa11111', reason: 'fixture', note: 'first-entry-wins' },
    { file: SURFACE_REL, family: 'F-list', hitSha8: 'bbb22222', reason: 'superseded', note: 'second-entry-dropped' },
  ]);
  t.after(fx.disposes);

  const key = SURFACE_REL + '#F-list';
  const json = fx.invoke(['--json']);
  assert.equal(json.status, 0, 'stderr=' + json.stderr);
  const report = JSON.parse(json.stdout);
  assert.ok(
    report.registry.conflictKeys.includes(key),
    '同键多条登记须在 conflictKeys 点名该键；实际=' + JSON.stringify(report.registry.conflictKeys),
  );

  const hit = report.hits.find((h) => h.file === SURFACE_REL && h.family === 'F-list');
  assert.ok(hit, '夹具须含该键上的命中（否则「取第一条」无从判定）');
  assert.ok(hit.registered, '命中须按第一条登记生效（冲突 ≠ 拒绝）');
  assert.equal(hit.registered.reason, 'fixture', '取第一条：reason 须来自第一条登记');
  assert.equal(hit.registered.note, 'first-entry-wins', '取第一条：note 须来自第一条登记（被丢弃的第二条不得生效）');

  const human = fx.invoke([]);
  assert.ok(
    human.stdout.split('\n').some((line) => line.includes('registryConflict') && line.includes(key)),
    '人读面须点名被丢弃的重复登记（否则「取第一条」等于让重复静默消失）；实际输出=\n' + human.stdout,
  );
});

// ── A-1：纯空白 family ───────────────────────────────────────────────────────
test('A-1 纯空白 family：判无效并点名（空值对照组同判），且不进入匹配面', (t) => {
  const fx = buildFixture(LIST_SURFACE_LINES, [
    { file: SURFACE_REL, family: '   ', hitSha8: 'deadbeef', reason: 'fixture', note: '纯空白 family（应判无效）' },
    { file: CONTROL_REL, family: '', hitSha8: 'deadbeef', reason: 'fixture', note: '空值 family 对照组' },
  ]);
  t.after(fx.disposes);

  const json = fx.invoke(['--json']);
  assert.equal(json.status, 0, 'stderr=' + json.stderr);
  const report = JSON.parse(json.stdout);
  const invalid = report.registry.invalid;
  assert.ok(
    invalid.some((e) => e.file === SURFACE_REL && (e.missing || []).includes('family')),
    '纯空白 family 须被判无效并点名（改前为静默：既不豁免也无诊断）；实际=' + JSON.stringify(invalid),
  );
  assert.ok(
    invalid.some((e) => e.file === CONTROL_REL && (e.missing || []).includes('family')),
    '对照组 family:"" 改前改后均须被判无效（防「只修空白、反而放过空值」）；实际=' + JSON.stringify(invalid),
  );
  assert.ok(
    !report.registry.conflictKeys.some((k) => k.endsWith('#')),
    '无效条目不得到达匹配面（不得留下空 family 的冲突键）；实际=' + JSON.stringify(report.registry.conflictKeys),
  );
  assert.ok(!report.hits.some((h) => h.file === SURFACE_REL && h.registered), '无效条目不豁免任何命中');

  const human = fx.invoke([]);
  assert.ok(
    human.stdout.split('\n').some((line) => line.includes(SURFACE_REL) && line.includes('family')),
    '人读面须点名纯空白条目缺 family；实际输出=\n' + human.stdout,
  );
});

// ── A-2：报告面 entriesCount 与候选骨架面 entries ───────────────────────────
test('A-2 报告面 entriesCount（number）与候选骨架面 entries（array）不再同名异型', (t) => {
  const fx = buildFixture(LIST_SURFACE_LINES, []);
  t.after(fx.disposes);

  const json = fx.invoke(['--json']);
  assert.equal(json.status, 0, 'stderr=' + json.stderr);
  const registry = JSON.parse(json.stdout).registry;
  assert.equal(
    typeof registry.entriesCount,
    'number',
    '报告面计数字段须为 entriesCount 且为 number；实际键集=' + Object.keys(registry).join(','),
  );
  assert.ok(!('entries' in registry), '报告面不得再持有 entries 键（与候选骨架面的同名异型正是 A-2 缺陷）');
  for (const key of ['present', 'expired', 'conflicts', 'conflictKeys', 'invalid', 'invalidCount']) {
    assert.ok(key in registry, 'registry 面既有字段不得因改名而丢失：' + key);
  }

  const candidates = fx.invoke(['--print-registry-candidates']);
  assert.equal(candidates.status, 0, 'stderr=' + candidates.stderr);
  const skeleton = JSON.parse(candidates.stdout);
  assert.ok(Array.isArray(skeleton.entries), '候选骨架面的 entries 须仍是数组（改报告面不得波及此面）');
  assert.ok(
    skeleton.entries.some((e) => e.file === SURFACE_REL && e.family === 'F-list'),
    '候选骨架须列出未登记命中；实际=' + JSON.stringify(skeleton.entries),
  );
  assert.equal(typeof skeleton.schemaVersion, 'number', '候选骨架面 schemaVersion 保持在场');
});

// ── S-3：人读面「将 exit N」与真实退出码同源 ────────────────────────────────
/** 人读面门禁读数行（`── 未登记 P1 = …（<模式> 将 exit N）`）。 */
function gateLineOf(stdout) {
  return stdout.split('\n').find((line) => line.includes('未登记 P1')) || '';
}

/** 从人读面抠出「声称的退出码」；抠不到即 null（用例据此判红）。 */
function claimedExitOf(stdout) {
  const m = /将 exit (\d+)/.exec(gateLineOf(stdout));
  return m ? Number(m[1]) : null;
}

/** 从人读面抠出「声称的模式名」。 */
function claimedModeOf(stdout) {
  const m = /（(--check|--strict-all) 将 exit/.exec(gateLineOf(stdout));
  return m ? m[1] : null;
}

/** 同源判据：文案声称的退出码 / 模式名 == 本次实参 + 进程真实退出码。 */
function assertGateTextMatchesExit(mode, res) {
  const line = gateLineOf(res.stdout);
  assert.ok(line, mode + ' 人读面须含门禁读数行；实际输出=\n' + res.stdout);
  const claimed = claimedExitOf(res.stdout);
  assert.notEqual(claimed, null, mode + ' 人读面须给出「将 exit N」；实际行=' + line);
  assert.equal(
    claimed,
    res.status,
    mode + ' 人读面声称 exit ' + claimed + '，而进程真实退出码为 ' + res.status + '（文案与退出码必须同源）',
  );
  assert.equal(claimedModeOf(res.stdout), mode, '人读面的模式名须与实际实参一致；实际行=' + line);
}

test('S-3 仅 P2/P3 未登记：--check 与 --strict-all 两档退出码有别，且人读面各说对自己的退出码', (t) => {
  const fx = buildFixture(LIST_SURFACE_LINES, []);
  t.after(fx.disposes);

  const check = fx.invoke(['--check']);
  const strict = fx.invoke(['--strict-all']);
  assert.equal(check.status, 0, '仅 P2/P3 未登记时 --check 须放行（它只看 P1）；stderr=' + check.stderr);
  assert.equal(strict.status, 1, '--strict-all 把 P2/P3 也计入 ⇒ 须拒；stderr=' + strict.stderr);

  assertGateTextMatchesExit('--check', check);
  assertGateTextMatchesExit('--strict-all', strict);
  assert.notEqual(
    gateLineOf(check.stdout),
    gateLineOf(strict.stdout),
    '两档人读面须体现口径差异（不得在两种模式下打印同一句）',
  );
});

test('S-3 存在未登记 P1：两档退出码同为 1，且人读面都声称 exit 1', (t) => {
  const fx = buildFixture(COUNT_SURFACE_LINES, []);
  t.after(fx.disposes);

  const check = fx.invoke(['--check']);
  const strict = fx.invoke(['--strict-all']);
  assert.equal(check.status, 1, '--check 遇未登记 P1 须拒；stderr=' + check.stderr);
  assert.equal(strict.status, 1, '--strict-all 遇未登记 P1 亦须拒；stderr=' + strict.stderr);

  assertGateTextMatchesExit('--check', check);
  assertGateTextMatchesExit('--strict-all', strict);
});

// ── F-7：registry 读取面（批 punky-followup-pool-20261128 · lane e1-f7）──────
//
// 缺陷形态：改前 `loadRegistry` 是裸 `catch {}` ⇒ **五种失败形态一律静默成空表**
//   （① UTF-8 BOM ② JSON 语法错 ③ EISDIR 目录 ④ 缺 entries ⑤ entries 非数组），
//   于是一个坏掉的账本会被读成「账本是空的」⇒ 「表坏了」冒充成「有 N 条未登记 P1」。
// 本组用例锁三条不变式（对应判据源 `## 验收标准` 的 V-1..V-5）：
//   · 带 BOM 的账本与无 BOM 的账本**读数与退出码一致**（剥 BOM 生效，不是靠放宽判定）;
//   · 文件**不存在**仍是合法空表 ⇒ 退出码仍按未登记项数给 0/1，且不出现 `REGISTRY_UNREADABLE`;
//   · 文件**存在但不可用** ⇒ stderr 带稳定 token + 路径 + 成因，退出码 2，且 stdout 不留假读数。

/** F-7 夹具：只造 hermetic `--root`（package.json + lib/ + 一个被扫文件），账本由用例自行落盘。 */
function buildBareRootFixture(surfaceLines) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'frag-diag-reg-'));
  const root = path.join(base, 'root');
  fs.mkdirSync(path.join(root, 'lib'), { recursive: true });
  fs.mkdirSync(path.join(root, 'test'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'frag-diag-reg-fixture', version: '0.0.0' }, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'test', SURFACE_BASENAME), surfaceLines.join('\n') + '\n');
  return {
    base,
    root,
    fileOf: (name) => path.join(base, name),
    invoke: (args) => invokeCli(['--root', root, ...args]),
    invokeWithRegistry: (registryPath, extraArgs = []) => invokeCli(['--root', root, '--registry', registryPath, ...extraArgs]),
    disposes: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

/** 落一份账本；`bom: true` 时在文首写 UTF-8 BOM（`U+FEFF`，落盘即 `EF BB BF`）。 */
function writeRegistryFile(file, doc, options = {}) {
  const text = JSON.stringify(doc, null, 2) + '\n';
  fs.writeFileSync(file, options.bom ? '\uFEFF' + text : text, 'utf8');
}

/** 覆盖夹具命中的**完整**登记条目（F-count P1）；`hitSha8` 是记录位，不参与匹配。 */
const F7_REGISTRY_ENTRY = {
  file: SURFACE_REL,
  family: 'F-count',
  hitSha8: 'deadbeef',
  reason: 'fixture',
  note: 'F-7 夹具：账本读取面对照（BOM / 不存在 / 损坏 / 不可读 / 形状残缺）',
};

test('F-7 带 BOM 的账本与无 BOM 版读数一致、登记生效（对照组：空表仍 exit 1）', (t) => {
  const fx = buildBareRootFixture(COUNT_SURFACE_LINES);
  t.after(fx.disposes);

  const regPlain = fx.fileOf('registry-plain.json');
  const regBom = fx.fileOf('registry-bom.json');
  const regEmpty = fx.fileOf('registry-empty.json');
  writeRegistryFile(regPlain, { schemaVersion: 1, entries: [F7_REGISTRY_ENTRY] });
  writeRegistryFile(regBom, { schemaVersion: 1, entries: [F7_REGISTRY_ENTRY] }, { bom: true });
  writeRegistryFile(regEmpty, { schemaVersion: 1, entries: [] });

  // 文件字节断言：夹具真的带 BOM（否则「BOM 容错」用例是空的）
  const bomBytes = fs.readFileSync(regBom);
  assert.ok(
    bomBytes[0] === 0xef && bomBytes[1] === 0xbb && bomBytes[2] === 0xbf,
    'BOM 夹具前置条件不成立：该文件首三字节不是 EF BB BF',
  );
  const plainBytes = fs.readFileSync(regPlain);
  assert.ok(!(plainBytes[0] === 0xef && plainBytes[1] === 0xbb && plainBytes[2] === 0xbf), '无 BOM 对照件不得带 BOM');

  const empty = fx.invokeWithRegistry(regEmpty, ['--check']);
  assert.equal(empty.status, 1, '对照组：未登记 P1 存在时 --check 须 exit 1（证明后面两个 0 来自登记生效）；stderr=' + empty.stderr);

  const plain = fx.invokeWithRegistry(regPlain, ['--check']);
  const bom = fx.invokeWithRegistry(regBom, ['--check']);
  assert.equal(plain.status, 0, '无 BOM 账本登记后 --check 须放行；stderr=' + plain.stderr);
  assert.equal(bom.status, 0, 'BOM 账本剥 BOM 后须与无 BOM 版同样放行（改前此处为 exit 1：BOM 被当语法错）；stderr=' + bom.stderr);
  assert.equal(bom.status, plain.status, 'BOM 版与无 BOM 版退出码必须一致');

  const json = fx.invokeWithRegistry(regBom, ['--json']);
  assert.equal(json.status, 0, 'stderr=' + json.stderr);
  const report = JSON.parse(json.stdout);
  assert.equal(report.registry.present, true, 'BOM 账本剥 BOM 后应可解析 ⇒ registry.present 为 true');
  const hit = report.hits.find((h) => h.file === SURFACE_REL && h.family === 'F-count');
  assert.ok(hit, '夹具须含该 file#family 上的命中（否则「登记生效」无从判定）');
  assert.ok(hit.registered, 'BOM 账本中的登记条目须真正生效（不只是能解析）');
  assert.equal(hit.registered.reason, 'fixture', '生效的登记须取自该账本条目');
});

test('F-7 账本不存在 = 合法空表：退出码仍按未登记项数给 1，且不出现 REGISTRY_UNREADABLE', (t) => {
  const fx = buildBareRootFixture(COUNT_SURFACE_LINES);
  t.after(fx.disposes);

  const absent = fx.invokeWithRegistry(fx.fileOf('no-such-registry.json'), ['--check']);
  assert.equal(absent.status, 1, '账本不存在 ≠ 账本坏：仍按「未登记 P1 = N」给 exit 1；stderr=' + absent.stderr);
  assert.ok(!absent.stderr.includes('REGISTRY_UNREADABLE'), '账本不存在不得触发坏表告警（AC-9①：缺省无账本属正常态）');
  assert.ok(absent.stdout.includes('未登记 P1 ='), '账本不存在时门禁读数行须照常出现；实际输出=\n' + absent.stdout);

  const human = fx.invokeWithRegistry(fx.fileOf('no-such-registry.json'), []);
  assert.equal(human.status, 0, '人读模式不因缺账本而失败（行为与改前一致）；stderr=' + human.stderr);
});

test('F-7 账本存在但内容损坏：exit 2 + 稳定 token + 路径 + 成因，且 stdout 不留假读数', (t) => {
  const fx = buildBareRootFixture(COUNT_SURFACE_LINES);
  t.after(fx.disposes);

  const broken = fx.fileOf('registry-broken.json');
  fs.writeFileSync(broken, '{ "entries": [ /* oops */ ] }', 'utf8');

  const res = fx.invokeWithRegistry(broken, ['--check']);
  assert.equal(res.status, 2, '坏表须判「不可归因」exit 2（既不是 0 放行，也不是 1 的「有未登记 P1」）；stderr=' + res.stderr);
  assert.ok(res.stderr.includes('REGISTRY_UNREADABLE'), '坏表告警须带稳定 token REGISTRY_UNREADABLE；stderr=' + res.stderr);
  assert.ok(res.stderr.includes('registry-broken.json'), '坏表告警须点名被解析的路径；stderr=' + res.stderr);
  assert.match(res.stderr, /JSON|Unexpected|token|位置/i, '坏表告警须给出解析成因（JSON.parse 消息 / errno code）；stderr=' + res.stderr);
  assert.ok(res.stderr.includes('不是「未登记 P1 = N」读数'), '坏表告警须明写「这不是未登记 P1 读数」（混淆风险主要在文案）；stderr=' + res.stderr);
  assert.ok(!res.stdout.includes('未登记 P1 ='), '坏表下 stdout 不得出现门禁读数行（该行必假）；实际输出=\n' + res.stdout);
});

test('F-7 账本给了目录（EISDIR）：同样判不可归因 exit 2 并点名成因', (t) => {
  const fx = buildBareRootFixture(COUNT_SURFACE_LINES);
  t.after(fx.disposes);

  const dirAsRegistry = path.join(fx.base, 'registry-is-a-directory');
  fs.mkdirSync(dirAsRegistry);
  const res = fx.invokeWithRegistry(dirAsRegistry, ['--check']);
  assert.equal(res.status, 2, '目录当账本属「存在但读不了」⇒ exit 2；stderr=' + res.stderr);
  assert.ok(res.stderr.includes('REGISTRY_UNREADABLE'), '须带稳定 token；stderr=' + res.stderr);
  assert.ok(res.stderr.includes('registry-is-a-directory'), '须点名被解析的路径；stderr=' + res.stderr);
  assert.match(res.stderr, /EISDIR|EACCES|EPERM/, '须给出 errno 成因（EISDIR = 传了目录）；stderr=' + res.stderr);
  assert.ok(!res.stdout.includes('未登记 P1 ='), '坏表下 stdout 不得出现门禁读数行；实际输出=\n' + res.stdout);
});

test('F-7 账本形状残缺（缺 entries / entries 非数组）：与坏表同判 exit 2', (t) => {
  const fx = buildBareRootFixture(COUNT_SURFACE_LINES);
  t.after(fx.disposes);

  const cases = [
    { name: '缺 entries 字段', file: fx.fileOf('registry-no-entries.json'), doc: { schemaVersion: 1 } },
    { name: 'entries 非数组', file: fx.fileOf('registry-bad-entries.json'), doc: { schemaVersion: 1, entries: {} } },
  ];
  for (const c of cases) {
    writeRegistryFile(c.file, c.doc);
    const res = fx.invokeWithRegistry(c.file, ['--check']);
    assert.equal(res.status, 2, c.name + ' 属形状残缺 ⇒ exit 2（改前静默成空表）；stderr=' + res.stderr);
    assert.ok(res.stderr.includes('REGISTRY_UNREADABLE'), c.name + ' 须带稳定 token；stderr=' + res.stderr);
    assert.ok(res.stderr.includes('形状残缺'), c.name + ' 须点名「形状残缺」（而非含混的「读不到」）；stderr=' + res.stderr);
    assert.ok(!res.stdout.includes('未登记 P1 ='), c.name + ' 下 stdout 不得出现门禁读数行；实际输出=\n' + res.stdout);
  }
});

test('F-7 USAGE 退出码契约：help 文本写明「registry 存在但不可解析」属 exit 2', () => {
  const help = invokeCli(['--help']);
  assert.equal(help.status, 0, '--help 须零副作用 exit 0；stderr=' + help.stderr);
  assert.ok(help.stdout.includes('registry 存在但不可解析'), 'USAGE 退出码行须逐字写明新增的 exit 2 成因；实际输出=\n' + help.stdout);
  assert.ok(help.stdout.includes('0 = 无未登记 P1'), 'USAGE 须保留 exit 0 的原有语义（不得被新语义挤掉）');
  assert.ok(help.stdout.includes('1 = 有未登记命中'), 'USAGE 须保留 exit 1 的原有语义');
});
