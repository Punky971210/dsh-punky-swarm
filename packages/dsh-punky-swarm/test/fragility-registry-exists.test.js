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

// test/fragility-registry-exists.test.js —— 脆弱性台账的「悬空登记」守卫（批 `punky-r-closeout-20261127b` · lane `e2-n1-registry`）
//
// ## 为什么必须有这道守卫（实物证据）
//
// 撤 vendor 与测试桩的提交 `9cc27fb` 删掉 14 件测试文件，但 `scripts/audit/fragility-registry.json`
// 未同步 ⇒ 台账残留一条指向**已删文件**的登记
// （`test/auditlog-mount.test.js#14067c44#F-count`，本次已按 id 精确删除）。
// 该失真**不会自己变红**：台账与仓是两份真源，文件没了，登记照样在位；而 fragility 的 `--check`
// 只判「仓内有命中但未登记」，判不了「登记了但仓里没有」反方向 —— 于是死条目可以长期静默共存。
// 本文件补的就是这个反方向。
//
// ## 判据（行为读数，不锚符号名与行号）
//
//   每条登记的 `file` 字段必须在仓内**存在**；`file` 缺失/非非空字符串 / 指向不存在的文件，
//   一律**点名**（带上该条 `id`）并判红。点名而非只报总数：红的时候必须告诉人「删哪一条」。
//
// ## 对照组（防「断言空集」恒绿 —— 本仓已实证的坑③）
//
// 「违例集合为空」这一断言有两种绿法：① 台账确实干净 ② 检测器坏了/台账被读成空数组。
// 故 G1 之外自带三向对照，**全部走同一份实现**（存在性谓词与仓根均可注入）：
//   · G2 注入一条指向不存在文件的登记 ⇒ **必红且点名该 id**；删掉该条（复原）⇒ **回绿**
//   · G3 台账 `entries` 为 `[]` ⇒ **必红**（空台账不许恒绿）
//   · G4 登记条目 `file` 字段缺席 ⇒ **必红**（不许因字段缺失而跳过核对）
// 夹具一律落 `os.tmpdir()` 下的临时仓根（不写仓内任何文件，不改真实台账）。
//
// ## 跑法（已进现有跑批路径：`test/*.test.js` 由 `npm test` 的 `tests` 段自动收集，无独立入口）
//
//   node --import ./test/helpers/isolated-home.preload.mjs --test test/fragility-registry-exists.test.js
//
// ## 计价纪律
//
// 不做数量断言（本仓已实证：条数断言会造成假绿/假红）。下限只用**结构性**判据：台账必须是非空数组。
// 代码面不出现「目录/文件名.扩展名」整段字面量（路径一律拼接），本文件自身也在 fragility 扫描面内。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 台账位置（拼接形态：避免在代码面写整段仓内路径字面量 ⇒ 不自造 F-path 站点）。 */
const REGISTRY_SEGMENTS = ['scripts', 'audit', 'fragility-registry.json'];

/** 仓根 + 台账位置 ⇒ 台账绝对路径（仓根可注入，供对照组用临时仓根）。 */
function registryAbsOf(root) {
  return path.join(root, ...REGISTRY_SEGMENTS);
}

/** 仓内相对路径 ⇒ 在给定仓根下的绝对路径。 */
function absInRoot(root, rel) {
  return path.join(root, ...String(rel).split('/'));
}

/**
 * 违例判定（**纯函数**，存在性谓词注入 ⇒ 真实台账与对照组走同一实现）。
 * @param {unknown} entries 台账条目数组
 * @param {(rel: string) => boolean} fileExists 仓内相对路径的存在性谓词
 * @returns {{id: string, file: string|null, kind: string, message: string}[]} 违例清单（空 = 全绿）
 */
function registryViolationsOf(entries, fileExists) {
  const violations = [];
  for (const entry of entries) {
    const rawId = entry && typeof entry.id === 'string' ? entry.id.trim() : '';
    const id = rawId === '' ? '(无 id 的登记条目)' : rawId;
    const rel = entry ? entry.file : undefined;
    if (typeof rel !== 'string' || rel.trim() === '') {
      violations.push({
        id,
        file: null,
        kind: 'file-field-missing',
        message: id + '：登记条目缺少 `file` 字段（或不是非空字符串）⇒ 无法核存在性，视为违例。'
          + '每条登记都必须点名其 `file`，否则「文件是否还在」无从机械核对。',
      });
      continue;
    }
    if (!fileExists(rel)) {
      violations.push({
        id,
        file: rel,
        kind: 'file-not-found',
        message: id + '：登记的 `file` = ' + rel + ' 在仓内**不存在**（悬空登记）。'
          + '若是文件已删除/改名 ⇒ 须一并删除或改写该条登记；否则台账会长期指着空气，'
          + '读者按它去核只会核到空处。',
      });
    }
  }
  return violations;
}

/**
 * 载入**给定仓根**的台账并核存在性（含结构性下限：台账必须是非空数组）。
 * @param {string} root 仓根（真实仓根或对照组临时仓根）
 */
function registryViolationsIn(root) {
  const abs = registryAbsOf(root);
  assert.ok(fs.existsSync(abs),
    '台账文件必须存在：' + abs + '。台账缺失时「悬空登记」无从判定 —— 不得静默跳过（跳过 = 恒绿）。');
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const entries = raw ? raw.entries : undefined;
  if (!Array.isArray(entries)) {
    return [{ id: '(顶层)', file: null, kind: 'entries-not-array', message: '台账顶层 `entries` 必须是数组。' }];
  }
  if (entries.length === 0) {
    return [{
      id: '(顶层)',
      file: null,
      kind: 'entries-empty',
      message: '台账 `entries` 为空数组 ⇒ 「违例为空」会恒真（空集恒真）。'
        + '台账被清空/读错时本守卫必须红，不许绿。',
    }];
  }
  return registryViolationsOf(entries, (rel) => fs.existsSync(absInRoot(root, rel)));
}

/**
 * 命中层腐化判定（**纯函数**，命中集可注入 ⇒ 真实台账与对照组走同一实现）。
 *
 * 与 G1 是反方向的两件事：G1 查「登记的 `file` 还在不在仓里」，本函数查「登记的
 * `file#family` 在扫描里还命中不命中」。文件还在、但该族的控制点被删除或迁走 ⇒
 * 登记成为**死条目**（腐化），同样会长期静默共存 —— 因为 fragility 的 `--check`
 * 只判「仓内有命中但未登记」，判不了「登记了但已无命中」这个反方向。
 *
 * **report-only**：本函数只产报告，**绝不删条目**（registry 是人工白名单，器不代劳）。
 * 是否删除由人按成因判断（控制点真没了 / 迁到别处 / 仍需保留）。
 *
 * @param {Array<{id?: string}>} entries 台账条目数组
 * @param {Set<string>} hitKeys 当前扫描产出的 `file#family` 命中键集
 * @returns {{id: string, key: string}[]} 腐化清单（空 = 无腐化）
 */
function staleRegistryEntriesOf(entries, hitKeys) {
  const stale = [];
  for (const entry of entries) {
    const id = entry && typeof entry.id === 'string' ? entry.id.trim() : '';
    const parts = id.split('#');
    if (parts.length < 3) continue;
    const key = parts[0] + '#' + parts[2];
    if (!hitKeys.has(key)) stale.push({ id, key });
  }
  return stale;
}

/** 在临时仓根下写一份台账（夹具，不碰仓内真实台账）。 */
function writeTempRegistry(root, entries, statics) {
  for (const rel of statics || []) {
    const abs = absInRoot(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, '// 夹具占位文件\n');
  }
  const abs = registryAbsOf(root);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify({ schemaVersion: 1, entries }, null, 2) + '\n');
}

const newTempRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), 'punky-registry-probe-'));

// ══ G1 · 真实台账：登记的 `file` 必须全部在仓内存在 ═════════════════════════════════
test('G1 真实台账零悬空登记：每条 `file` 都在仓内存在（否则点名判红）', () => {
  const violations = registryViolationsIn(PKG);
  const detail = violations.map((v) => '  · [' + v.kind + '] ' + v.message).join('\n');
  assert.deepEqual(violations.map((v) => v.id), [],
    '台账存在悬空登记（`file` 指向仓内不存在的文件）' + '：' + '\n' + detail
    + '\n⇒ 处置：文件已删/改名则一并删除或改写该条登记（**按 id 精确匹配**，勿按文件名批量删）。');
});

// ══ G2 · 对照组：注入悬空登记 ⇒ 必红并点名；复原 ⇒ 回绿 ═══════════════════════════════
test('G2 对照组：注入一条指向不存在文件的登记 ⇒ 守卫必红并点名该 id；复原 ⇒ 回绿', () => {
  const root = newTempRoot();
  try {
    const KEPT = 'test/kept-fixture.test.js';
    const SUSPECT = ['test', 'injected-dangling-fixture.test.js'].join('/');
    const SUSPECT_ID = SUSPECT + '#deadbeef#F-count';
    const CLEAN_ID = KEPT + '#cafebabe#F-count';

    // ① 干净台账（只含一条真实存在的 file）⇒ 绿
    writeTempRegistry(root, [{ id: CLEAN_ID, file: KEPT }], [KEPT]);
    assert.deepEqual(registryViolationsIn(root), [],
      '干净台账（file 都在场）必须判绿 —— 否则本守卫会把健康台账误判成红');

    // ② 注入一条悬空登记 ⇒ 必红，且**点名**那条 id（不是只报总数）
    writeTempRegistry(root, [{ id: CLEAN_ID, file: KEPT }, { id: SUSPECT_ID, file: SUSPECT }], [KEPT]);
    const injected = registryViolationsIn(root);
    assert.deepEqual(injected.map((v) => v.id), [SUSPECT_ID],
      '注入悬空登记后必须**只**点名那一条（在场的那条不得被连坐）：实际='
      + JSON.stringify(injected.map((v) => v.id)));
    assert.equal(injected[0].kind, 'file-not-found', '违例类别须为 file-not-found');
    assert.ok(injected[0].message.includes(SUSPECT), '报错文案必须点名悬空路径：' + injected[0].message);

    // ③ 复原（删掉那一条）⇒ 回绿（证明红绿由**台账内容**驱动，不是常量）
    writeTempRegistry(root, [{ id: CLEAN_ID, file: KEPT }], [KEPT]);
    assert.deepEqual(registryViolationsIn(root), [], '删掉悬空登记后必须回绿');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ══ G3 · 空台账 ⇒ 必红（不得「空集恒真」）════════════════════════════════════════════
test('G3 空台账 `entries: []` ⇒ 必红（空集恒真防线）', () => {
  const root = newTempRoot();
  try {
    writeTempRegistry(root, []);
    const violations = registryViolationsIn(root);
    assert.deepEqual(violations.map((v) => v.kind), ['entries-empty'],
      '台账为空数组时必须判红（否则「台账被清空」与「台账干净」不可区分）');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ══ G4 · `file` 字段缺席 ⇒ 必红（不得静默跳过）═══════════════════════════════════════
test('G4 登记条目 `file` 字段缺席/非字符串 ⇒ 必红并点名', () => {
  const root = newTempRoot();
  try {
    const NO_FILE_ID = 'test/no-file-field-fixture.test.js#0badf00d#F-count';
    writeTempRegistry(root, [{ id: NO_FILE_ID, family: 'F-count' }]);
    const violations = registryViolationsIn(root);
    assert.deepEqual(violations.map((v) => v.id), [NO_FILE_ID], '缺 `file` 的条目必须被点名');
    assert.equal(violations[0].kind, 'file-field-missing', '违例类别须为 file-field-missing');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ══ G5 · 命中层腐化检测（report-only：只报警，绝不删条目、绝不 fail）════════════════════
//
// 与 G1 是两个反方向：G1 查「登记的 `file` 还在不在仓里」，本用例查「登记的
// `file#family` 在扫描里还命中不命中」。文件在、但该族控制点被删/迁走 ⇒ 死条目。
// 判据只落在**纯函数有牙**（①②），真实台账那半走 **report-only**（③）：
// 归因为「控制点真没了 / 迁到别处 / 仍需保留」是人的判断，器不代劳，也不许把一个
// 逐周会漂的报告面塞进 `--check` 的退出码（否则「登记腐化」与「有未登记 P1」混成一码）。
test('G5 命中层腐化检测：登记的 `file#family` 扫描零命中 ⇒ 报警并点名（report-only，不删不 fail）', async () => {
  // ① 纯函数有牙：一条在场 + 一条腐化 ⇒ **只**报腐化那条（在场者不连坐）
  const hitKeys = new Set(['test/present-fixture.test.js#F-count']);
  const mixed = [
    { id: 'test/present-fixture.test.js#aabbccdd#F-count' },
    { id: 'test/vanished-fixture.test.js#11223344#F-path' },
  ];
  assert.deepEqual(staleRegistryEntriesOf(mixed, hitKeys).map((x) => x.id),
    ['test/vanished-fixture.test.js#11223344#F-path'],
    '腐化检测必须只点名零命中的那条，在场那条不得被连坐');
  assert.equal(staleRegistryEntriesOf(mixed, hitKeys)[0].key, 'test/vanished-fixture.test.js#F-path',
    '比较键必须是 `file#family`（不含 sha8 / 不含行号）—— 否则改一行内容就会误判成腐化');

  // ② 干净台账 ⇒ 报空（证明本函数不是恒报，也证明构造不是空集恒真）
  assert.deepEqual(
    staleRegistryEntriesOf([{ id: 'test/present-fixture.test.js#aabbccdd#F-count' }], hitKeys), [],
    '全部命中时必须报空 —— 否则本检测会把健康台账判成腐化');

  // ③ 真实台账：report-only。扫描不可达时只 warn 并跳过（环境问题不冒充腐化）。
  let realHitKeys;
  try {
    const { execFileSync } = await import('node:child_process');
    const scriptAbs = path.join(PKG, ...['scripts', 'audit', 'fragility.mjs']);
    const out = execFileSync(process.execPath, [scriptAbs, '--json'],
      { encoding: 'utf8', cwd: PKG, timeout: 180000, maxBuffer: 64 * 1024 * 1024 });
    const parsed = JSON.parse(out);
    const hits = Array.isArray(parsed.hits) ? parsed.hits : [];
    realHitKeys = new Set(hits.map((h) => h.file + '#' + h.family));
  } catch (err) {
    console.warn('[G5] 扫描不可达 ⇒ 本次跳过真实台账腐化检查（report-only，不 fail）：'
      + (err && err.message ? err.message : String(err)));
    return;
  }
  const rawRegistry = JSON.parse(fs.readFileSync(registryAbsOf(PKG), 'utf8'));
  const staleReal = staleRegistryEntriesOf(rawRegistry.entries || [], realHitKeys);
  if (staleReal.length > 0) {
    console.warn('[G5] 发现 ' + staleReal.length + ' 条腐化登记（登记了但扫描已无命中）。'
      + '按成因判断是否删除，本守卫不代劳：\n'
      + staleReal.map((s) => '  · ' + s.id).join('\n'));
  }
  // report-only：此处**不 assert**。防恒绿靠 ①② 的纯函数对照，不靠真实台账的当下读数。
});
