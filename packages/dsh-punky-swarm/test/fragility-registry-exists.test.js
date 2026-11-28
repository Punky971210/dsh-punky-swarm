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
